import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { FileSearchHit } from '../../shared/types'
import { normalizeText } from '../../shared/text'
import { createLogger } from '../infra/logger'
import { runPowerShellJson } from './powershell'
import { searchSpotlight } from '../platform/macos'

const log = createLogger('file-search')

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'appdata',
  '$recycle.bin',
  'system volume information',
  '.cache',
  '.vs',
  '.idea',
  '__pycache__',
  'library',
  'temp',
  'tmp',
  'obj',
  'dist',
  'build'
])

/** Limpia el término para usarlo en la consulta del índice de Windows. */
export function sanitizeSearchTerm(term: string): string {
  return term
    .replace(/[^\p{L}\p{N} ._-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

const INDEX_QUERY = `
$terms = $env:EDWARD_TERMS -split '\\|'
$scope = $env:EDWARD_SCOPE.Replace("'", "''")
$conds = ($terms | Where-Object { $_ } | ForEach-Object { "System.FileName LIKE '%" + $_.Replace("'", "''") + "%'" }) -join ' AND '
$sql = "SELECT TOP 80 System.ItemPathDisplay, System.ItemNameDisplay, System.Size, System.DateModified, System.ItemType FROM SYSTEMINDEX WHERE " + $conds + " AND SCOPE='file:" + $scope + "' ORDER BY System.DateModified DESC"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
$rs = $conn.Execute($sql)
$out = New-Object System.Collections.ArrayList
while (-not $rs.EOF) {
  $m = $rs.Fields.Item('System.DateModified').Value
  [void]$out.Add([pscustomobject]@{
    path = [string]$rs.Fields.Item('System.ItemPathDisplay').Value
    name = [string]$rs.Fields.Item('System.ItemNameDisplay').Value
    size = [double]($rs.Fields.Item('System.Size').Value)
    modified = if ($m) { ([datetime]$m).ToUniversalTime().ToString('o') } else { '' }
    type = [string]$rs.Fields.Item('System.ItemType').Value
  })
  $rs.MoveNext()
}
$rs.Close(); $conn.Close()
ConvertTo-Json -InputObject @($out) -Compress
`

interface IndexRow {
  path: string
  name: string
  size: number
  modified: string
  type: string
}

/** Busca en el índice de Windows Search (rápido, cubre la carpeta de usuario). */
async function searchIndex(terms: string[], scope: string, signal?: AbortSignal): Promise<FileSearchHit[]> {
  const rows = await runPowerShellJson<IndexRow>(INDEX_QUERY, {
    env: { EDWARD_TERMS: terms.join('|'), EDWARD_SCOPE: scope.replace(/\\/g, '/') },
    timeoutMs: 12_000,
    signal
  })
  return rows
    .filter((r) => r.path)
    .map((r) => ({
      path: r.path,
      name: r.name || path.basename(r.path),
      directory: path.dirname(r.path),
      size: r.size || 0,
      modifiedAt: r.modified ? Date.parse(r.modified) : 0,
      isDirectory: r.type === 'Directory' || r.type === 'Folder'
    }))
}

/** Recorrido del sistema de archivos con límites de profundidad, tiempo y resultados. */
async function walk(
  roots: string[],
  terms: string[],
  opts: { maxResults: number; maxDepth: number; deadline: number; signal?: AbortSignal }
): Promise<FileSearchHit[]> {
  const hits: FileSearchHit[] = []
  const queue: { dir: string; depth: number }[] = roots.map((r) => ({ dir: r, depth: 0 }))
  const normTerms = terms.map((t) => normalizeText(t))
  while (queue.length && hits.length < opts.maxResults && Date.now() < opts.deadline) {
    if (opts.signal?.aborted) break
    const { dir, depth } = queue.shift()!
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      if (e.name.startsWith('.') && e.isDirectory()) continue
      const full = path.join(dir, e.name)
      const nameNorm = normalizeText(e.name)
      if (normTerms.every((t) => nameNorm.includes(t))) {
        try {
          const st = await fs.stat(full)
          hits.push({
            path: full,
            name: e.name,
            directory: dir,
            size: st.size,
            modifiedAt: st.mtimeMs,
            isDirectory: e.isDirectory()
          })
        } catch {
          /* ignorar archivos inaccesibles */
        }
        if (hits.length >= opts.maxResults) break
      }
      if (e.isDirectory() && depth < opts.maxDepth && !SKIP_DIRS.has(e.name.toLowerCase())) {
        queue.push({ dir: full, depth: depth + 1 })
      }
    }
  }
  return hits
}

export interface FileSearchOptions {
  extraRoots: string[]
  signal?: AbortSignal
  maxResults?: number
}

/**
 * Busca archivos y carpetas por nombre. Combina el índice de Windows (carpeta
 * de usuario) con un recorrido acotado de las carpetas de proyectos configuradas.
 */
export async function searchFiles(query: string, opts: FileSearchOptions): Promise<FileSearchHit[]> {
  const clean = sanitizeSearchTerm(query)
  if (clean.length < 2) return []
  const terms = clean.split(' ').filter((t) => t.length >= 2).slice(0, 4)
  if (!terms.length) return []
  const maxResults = opts.maxResults ?? 60
  const home = os.homedir()
  const results = new Map<string, FileSearchHit>()

  let indexOk = false
  try {
    // Windows: índice de Windows Search. macOS: Spotlight (mdfind).
    const indexed = process.platform === 'darwin' ? await searchSpotlight(terms, opts.signal) : await searchIndex(terms, home, opts.signal)
    for (const h of indexed) results.set(h.path.toLowerCase(), h)
    indexOk = true
  } catch (err) {
    log.warn('Índice del sistema no disponible, se usa recorrido de archivos', err)
  }

  const roots = [...opts.extraRoots]
  // Si el índice no está disponible o no tiene indexada la carpeta de usuario, se recorren las carpetas personales.
  if (!indexOk || results.size === 0) {
    roots.push(
      path.join(home, 'Desktop'),
      path.join(home, 'Documents'),
      path.join(home, 'Downloads'),
      path.join(home, 'OneDrive'),
      path.join(home, 'Pictures'),
      path.join(home, 'Videos'),
      path.join(home, 'Music')
    )
  }
  const existingRoots: string[] = []
  for (const r of roots) {
    try {
      if ((await fs.stat(r)).isDirectory()) existingRoots.push(r)
    } catch {
      /* raíz inexistente */
    }
  }
  if (existingRoots.length) {
    const walked = await walk(existingRoots, terms, {
      maxResults,
      maxDepth: 7,
      deadline: Date.now() + 5000,
      signal: opts.signal
    })
    for (const h of walked) if (!results.has(h.path.toLowerCase())) results.set(h.path.toLowerCase(), h)
  }

  const q = normalizeText(clean)
  return [...results.values()]
    .sort((a, b) => {
      const ea = normalizeText(a.name).startsWith(q) ? 1 : 0
      const eb = normalizeText(b.name).startsWith(q) ? 1 : 0
      return eb - ea || b.modifiedAt - a.modifiedAt
    })
    .slice(0, maxResults)
}
