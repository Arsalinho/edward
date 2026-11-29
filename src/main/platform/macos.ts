import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { FileSearchHit, MediaKey, OpenWindowInfo, SystemInfo } from '../../shared/types'

/**
 * Integración con macOS. Igual que en Windows con PowerShell, sólo se ejecutan scripts
 * fijos definidos aquí; los datos variables se pasan como argumentos (argv), nunca como código.
 */

export function run(cmd: string, args: string[], timeoutMs = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr?.toString().trim() || err.message))
      else resolve(stdout.toString().trim())
    })
  })
}

/** JavaScript for Automation (JXA). El script define `run(argv)` y recibe los datos en argv. */
export function jxa(script: string, args: string[] = []): Promise<string> {
  return run('osascript', ['-l', 'JavaScript', '-e', script, ...args])
}

// ─────────────────────────────── Aplicaciones ───────────────────────────────

const APP_DIRS = () => [
  '/Applications',
  '/Applications/Utilities',
  '/System/Applications',
  '/System/Applications/Utilities',
  path.join(os.homedir(), 'Applications')
]

/** Busca paquetes .app (también un nivel dentro de carpetas como "/Applications/Adobe X/"). */
export async function listMacApps(): Promise<{ name: string; launchTarget: string }[]> {
  const found = new Map<string, { name: string; launchTarget: string }>()
  for (const dir of APP_DIRS()) {
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.name.endsWith('.app')) {
        found.set(full, { name: e.name.replace(/\.app$/, ''), launchTarget: full })
      } else if (e.isDirectory() && !e.name.startsWith('.') && dir === '/Applications') {
        try {
          for (const inner of await fs.readdir(full)) {
            if (inner.endsWith('.app')) found.set(path.join(full, inner), { name: inner.replace(/\.app$/, ''), launchTarget: path.join(full, inner) })
          }
        } catch {
          /* carpeta inaccesible */
        }
      }
    }
  }
  // Finder no está en /Applications.
  const finder = '/System/Library/CoreServices/Finder.app'
  try {
    await fs.access(finder)
    found.set(finder, { name: 'Finder', launchTarget: finder })
  } catch {
    /* no es macOS */
  }
  return [...found.values()]
}

// ──────────────────────────────── Ventanas ────────────────────────────────

const LIST_WINDOWS = `function run() {
  const se = Application('System Events');
  const out = [];
  for (const p of se.processes.whose({ backgroundOnly: false })()) {
    let title = '';
    try { const w = p.windows(); if (w.length) title = w[0].name() || ''; } catch (e) {}
    try { out.push({ pid: p.unixId(), processName: p.name(), title: title || p.name() }); } catch (e) {}
  }
  return JSON.stringify(out);
}`

const FOCUS = `function run(argv) {
  const p = Application('System Events').processes.whose({ unixId: Number(argv[0]) })[0];
  p.visible = true; p.frontmost = true; return 'ok';
}`

const HIDE = `function run(argv) {
  Application('System Events').processes.whose({ unixId: Number(argv[0]) })[0].visible = false; return 'ok';
}`

const QUIT = `function run(argv) {
  const name = Application('System Events').processes.whose({ unixId: Number(argv[0]) })[0].name();
  Application(name).quit(); return 'ok';
}`

export async function listMacWindows(): Promise<OpenWindowInfo[]> {
  const raw = await jxa(LIST_WINDOWS)
  return parseMacWindows(raw).filter((w) => w.pid !== process.pid)
}

export function parseMacWindows(raw: string): OpenWindowInfo[] {
  try {
    const list = JSON.parse(raw) as OpenWindowInfo[]
    return list.filter((w) => Number.isInteger(w.pid) && typeof w.processName === 'string')
  } catch {
    return []
  }
}

export const focusMacWindow = (pid: number) => jxa(FOCUS, [String(pid)])
export const hideMacWindow = (pid: number) => jxa(HIDE, [String(pid)])
export const quitMacApp = (pid: number) => jxa(QUIT, [String(pid)])

// ──────────────────────────────── Multimedia ────────────────────────────────

/** Reproducción: Spotify si está abierto; si no, Música. Volumen: el del sistema. */
const MEDIA = `function run(argv) {
  const key = argv[0], times = Number(argv[1] || 1);
  const sa = Application.currentApplication(); sa.includeStandardAdditions = true;
  if (key === 'volume_up' || key === 'volume_down') {
    const v = sa.getVolumeSettings().outputVolume;
    const next = Math.max(0, Math.min(100, v + (key === 'volume_up' ? 2 : -2) * times));
    sa.setVolume(null, { outputVolume: next }); return String(next);
  }
  if (key === 'mute') { const m = sa.getVolumeSettings().outputMuted; sa.setVolume(null, { outputMuted: !m }); return 'ok'; }
  let player = null;
  for (const name of ['Spotify', 'Music']) { const a = Application(name); if (a.running()) { player = a; break; } }
  if (!player) throw new Error('No hay ningún reproductor abierto (Spotify o Música)');
  if (key === 'play_pause') player.playpause();
  else if (key === 'next') player.nextTrack();
  else if (key === 'previous') player.previousTrack();
  else if (key === 'stop') player.pause();
  return 'ok';
}`

export async function sendMacMediaKey(key: MediaKey, times = 1): Promise<void> {
  await jxa(MEDIA, [key, String(times)])
}

// ──────────────────────────────── Archivos ────────────────────────────────

/** Búsqueda por nombre con Spotlight (mdfind), limitada a la carpeta de usuario. */
export async function searchSpotlight(terms: string[], signal?: AbortSignal): Promise<FileSearchHit[]> {
  if (signal?.aborted) return []
  const out = await run('mdfind', ['-onlyin', os.homedir(), '-name', terms[0]], 12_000)
  const paths = out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((p) => terms.every((t) => path.basename(p).toLowerCase().includes(t.toLowerCase())))
    .slice(0, 80)
  const hits: FileSearchHit[] = []
  for (const p of paths) {
    try {
      const st = await fs.stat(p)
      hits.push({ path: p, name: path.basename(p), directory: path.dirname(p), size: st.size, modifiedAt: st.mtimeMs, isDirectory: st.isDirectory() })
    } catch {
      /* desapareció */
    }
  }
  return hits
}

// ──────────────────────────────── Sistema ────────────────────────────────

export function parsePmset(out: string): SystemInfo['battery'] {
  const m = /(\d+)%;\s*([a-z ]+);/i.exec(out)
  if (!m) return undefined
  return { percent: Number(m[1]), charging: /charging|charged|AC attached/i.test(m[2]) && !/discharging/i.test(m[2]) }
}

export async function macBattery(): Promise<SystemInfo['battery']> {
  try {
    return parsePmset(await run('pmset', ['-g', 'batt'], 5000))
  } catch {
    return undefined
  }
}

export async function macVolumes(): Promise<string[]> {
  const list = ['/']
  try {
    for (const v of await fs.readdir('/Volumes')) {
      const p = path.join('/Volumes', v)
      try {
        if ((await fs.realpath(p)) !== '/') list.push(p)
      } catch {
        /* volumen no listo */
      }
    }
  } catch {
    /* sin /Volumes */
  }
  return list
}
