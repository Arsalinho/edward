import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { dialog, shell, type BrowserWindow } from 'electron'
import type { FileContent, FsEntry, TextSearchHit, Workspace } from '../../shared/types'
import type { SettingsService } from '../settings/settingsService'
import { UserFacingError } from '../infra/ipc'
import { isPathInside, validateFileName } from './pathGuard'

const MAX_FILE_SIZE = 8 * 1024 * 1024
const HIDDEN = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db', '$RECYCLE.BIN', 'desktop.ini'])
const SEARCH_SKIP = new Set(['.git', 'node_modules', 'dist', 'build', 'out', '.next', '.cache', 'obj', 'bin', '.vs'])
const BINARY_EXT = /\.(png|jpe?g|gif|webp|bmp|ico|mp[34]|wav|ogg|flac|zip|rar|7z|gz|exe|dll|bin|pdf|docx?|xlsx?|pptx?|psd|blend|fbx|glb|woff2?|ttf|otf|sqlite|db)$/i

function looksBinary(buf: Buffer): boolean {
  const len = Math.min(buf.length, 8000)
  for (let i = 0; i < len; i++) if (buf[i] === 0) return true
  return false
}

/**
 * Espacio de trabajo del editor. Todas las operaciones de archivo quedan
 * restringidas a las carpetas de trabajo registradas por el usuario.
 */
export class EditorService {
  private readonly sessionFiles = new Set<string>()

  constructor(
    private readonly settings: SettingsService,
    readonly notesDir: string,
    private readonly getWindow: () => BrowserWindow | null
  ) {
    fs.mkdirSync(notesDir, { recursive: true })
  }

  workspaces(): Workspace[] {
    const list: Workspace[] = [{ path: this.notesDir, name: 'Notas de EDWARD', isDefault: true }]
    for (const p of this.settings.get().editor.workspaces) {
      if (fs.existsSync(p)) list.push({ path: p, name: path.basename(p) || p, isDefault: false })
    }
    return list
  }

  async addWorkspace(): Promise<Workspace | null> {
    const win = this.getWindow()
    const opts = { title: 'Añadir carpeta de trabajo', properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[] }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    return this.registerWorkspace(r.filePaths[0])
  }

  registerWorkspace(dir: string): Workspace {
    const resolved = path.resolve(dir)
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new UserFacingError('La carpeta no existe')
    }
    const current = this.settings.get().editor.workspaces
    if (!current.some((p) => path.resolve(p).toLowerCase() === resolved.toLowerCase()) && !isPathInside(resolved, this.notesDir)) {
      this.settings.update({ editor: { workspaces: [...current, resolved] } })
    }
    return { path: resolved, name: path.basename(resolved), isDefault: false }
  }

  removeWorkspace(dir: string): void {
    const resolved = path.resolve(dir).toLowerCase()
    this.settings.update({
      editor: { workspaces: this.settings.get().editor.workspaces.filter((p) => path.resolve(p).toLowerCase() !== resolved) }
    })
  }

  /** Lanza un error si la ruta no pertenece a un espacio de trabajo o archivo autorizado. */
  guard(target: string): string {
    if (!target || typeof target !== 'string') throw new UserFacingError('Ruta inválida')
    const resolved = path.resolve(target)
    let real = resolved
    try {
      real = fs.realpathSync.native(resolved)
    } catch {
      // Puede no existir todavía (creación). Se valida el directorio padre.
      try {
        real = path.join(fs.realpathSync.native(path.dirname(resolved)), path.basename(resolved))
      } catch {
        /* se valida la ruta tal cual */
      }
    }
    const allowed =
      this.workspaces().some((w) => isPathInside(real, w.path)) ||
      [...this.sessionFiles].some((f) => f.toLowerCase() === real.toLowerCase())
    if (!allowed) throw new UserFacingError('Esa ruta está fuera de tus carpetas de trabajo')
    return real
  }

  isAllowed(target: string): boolean {
    try {
      this.guard(target)
      return true
    } catch {
      return false
    }
  }

  async readDir(dir: string): Promise<FsEntry[]> {
    const safe = this.guard(dir)
    const entries = await fsp.readdir(safe, { withFileTypes: true })
    const out: FsEntry[] = []
    for (const e of entries) {
      if (HIDDEN.has(e.name)) continue
      const full = path.join(safe, e.name)
      try {
        const st = await fsp.stat(full)
        out.push({ path: full, name: e.name, isDirectory: st.isDirectory(), size: st.size, modifiedAt: st.mtimeMs })
      } catch {
        /* entrada inaccesible */
      }
    }
    return out.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name, 'es'))
  }

  async readFile(file: string): Promise<FileContent> {
    const safe = this.guard(file)
    const st = await fsp.stat(safe)
    if (st.isDirectory()) throw new UserFacingError('Es una carpeta, no un archivo')
    if (st.size > MAX_FILE_SIZE) throw new UserFacingError('El archivo es demasiado grande para el editor (máx. 8 MB)')
    const buf = await fsp.readFile(safe)
    if (looksBinary(buf)) throw new UserFacingError('Es un archivo binario y no se puede editar como texto')
    return { path: safe, name: path.basename(safe), content: buf.toString('utf8'), modifiedAt: st.mtimeMs, size: st.size }
  }

  async writeFile(file: string, content: string): Promise<FileContent> {
    const safe = this.guard(file)
    const tmp = `${safe}.edward-tmp`
    await fsp.writeFile(tmp, content, 'utf8')
    await fsp.rename(tmp, safe)
    const st = await fsp.stat(safe)
    return { path: safe, name: path.basename(safe), content, modifiedAt: st.mtimeMs, size: st.size }
  }

  private async entry(p: string): Promise<FsEntry> {
    const st = await fsp.stat(p)
    return { path: p, name: path.basename(p), isDirectory: st.isDirectory(), size: st.size, modifiedAt: st.mtimeMs }
  }

  async createFile(dir: string, name: string, content = ''): Promise<FsEntry> {
    const invalid = validateFileName(name)
    if (invalid) throw new UserFacingError(invalid)
    const target = this.guard(path.join(this.guard(dir), name.trim()))
    if (fs.existsSync(target)) throw new UserFacingError('Ya existe un archivo con ese nombre')
    await fsp.writeFile(target, content, { encoding: 'utf8', flag: 'wx' })
    return this.entry(target)
  }

  async createFolder(dir: string, name: string): Promise<FsEntry> {
    const invalid = validateFileName(name)
    if (invalid) throw new UserFacingError(invalid)
    const target = this.guard(path.join(this.guard(dir), name.trim()))
    if (fs.existsSync(target)) throw new UserFacingError('Ya existe una carpeta con ese nombre')
    await fsp.mkdir(target)
    return this.entry(target)
  }

  async rename(p: string, newName: string): Promise<FsEntry> {
    const invalid = validateFileName(newName)
    if (invalid) throw new UserFacingError(invalid)
    const safe = this.guard(p)
    if (this.workspaces().some((w) => path.resolve(w.path).toLowerCase() === safe.toLowerCase())) {
      throw new UserFacingError('No se puede renombrar la raíz de un espacio de trabajo')
    }
    const target = this.guard(path.join(path.dirname(safe), newName.trim()))
    if (fs.existsSync(target) && target.toLowerCase() !== safe.toLowerCase()) throw new UserFacingError('Ya existe un elemento con ese nombre')
    await fsp.rename(safe, target)
    return this.entry(target)
  }

  /** Envía a la Papelera de reciclaje (recuperable), nunca borra definitivamente. */
  async trash(p: string): Promise<void> {
    const safe = this.guard(p)
    if (this.workspaces().some((w) => path.resolve(w.path).toLowerCase() === safe.toLowerCase())) {
      throw new UserFacingError('No se puede eliminar la raíz de un espacio de trabajo')
    }
    await shell.trashItem(safe)
  }

  async openDialog(): Promise<FileContent | null> {
    const win = this.getWindow()
    const opts = { title: 'Abrir archivo', properties: ['openFile'] as 'openFile'[] }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    return this.openExternalFile(r.filePaths[0])
  }

  /** Autoriza un archivo concreto elegido explícitamente por el usuario. */
  async openExternalFile(file: string): Promise<FileContent> {
    this.sessionFiles.add(fs.realpathSync.native(path.resolve(file)))
    return this.readFile(file)
  }

  async saveAsDialog(content: string, suggestedName: string): Promise<FileContent | null> {
    const win = this.getWindow()
    const opts = { title: 'Guardar como', defaultPath: path.join(this.notesDir, suggestedName || 'sin-titulo.md') }
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    await fsp.writeFile(r.filePath, content, 'utf8')
    this.sessionFiles.add(fs.realpathSync.native(r.filePath))
    return this.readFile(r.filePath)
  }

  async search(query: string, root: string, signal?: AbortSignal): Promise<TextSearchHit[]> {
    const q = query.trim()
    if (q.length < 2) return []
    const safeRoot = this.guard(root)
    const needle = q.toLowerCase()
    const hits: TextSearchHit[] = []
    const deadline = Date.now() + 6000
    const stack = [safeRoot]
    while (stack.length && hits.length < 300 && Date.now() < deadline && !signal?.aborted) {
      const dir = stack.pop()!
      let entries: fs.Dirent[]
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const e of entries) {
        const full = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (!SEARCH_SKIP.has(e.name) && !e.name.startsWith('.')) stack.push(full)
          continue
        }
        if (BINARY_EXT.test(e.name)) continue
        if (e.name.toLowerCase().includes(needle)) {
          hits.push({ path: full, name: e.name, line: 0, column: 0, preview: '(coincidencia en el nombre)' })
        }
        let buf: Buffer
        try {
          const st = await fsp.stat(full)
          if (st.size > 1024 * 1024) continue
          buf = await fsp.readFile(full)
        } catch {
          continue
        }
        if (looksBinary(buf)) continue
        const lines = buf.toString('utf8').split(/\r?\n/)
        for (let i = 0; i < lines.length && hits.length < 300; i++) {
          const col = lines[i].toLowerCase().indexOf(needle)
          if (col >= 0) {
            hits.push({ path: full, name: e.name, line: i + 1, column: col + 1, preview: lines[i].trim().slice(0, 200) })
          }
        }
      }
    }
    return hits
  }

  async reveal(p: string): Promise<void> {
    shell.showItemInFolder(this.guard(p))
  }

  /** Crea una nota Markdown en la carpeta de notas y devuelve su ruta. */
  async createNote(title: string, content: string): Promise<string> {
    const base =
      title
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
        .trim()
        .slice(0, 80) || `Nota ${new Date().toISOString().slice(0, 10)}`
    let name = `${base}.md`
    let i = 2
    while (fs.existsSync(path.join(this.notesDir, name))) name = `${base} (${i++}).md`
    const target = path.join(this.notesDir, name)
    await fsp.writeFile(target, content.startsWith('#') ? content : `# ${base}\n\n${content}`, 'utf8')
    return target
  }
}
