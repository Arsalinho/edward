import fs from 'node:fs'
import path from 'node:path'
import { dialog, shell } from 'electron'
import { z } from 'zod'
import { IPC } from '../../shared/api'
import { handle, noArgs, UserFacingError } from '../infra/ipc'
import { isExecutablePath } from '../editor/pathGuard'
import { knownFolderPath } from '../tools/definitions/fileTools'
import { normalizeUrl } from '../tools/definitions/webTools'
import { searchFiles } from '../windows/fileSearch'
import { getSystemInfo } from '../windows/systemInfo'
import { closeWindow, focusWindow, listWindows, minimizeWindow, sendMediaKey } from '../windows/windowManager'
import type { IpcDeps } from './deps'

const uuid = z.string().uuid()
const pid = z.number().int().positive()

/**
 * Acciones iniciadas por el usuario desde la propia interfaz. Se registran en el
 * historial de acciones con origen "user" (el clic del usuario es la confirmación).
 */
export function registerSystemIpc(d: IpcDeps): void {
  const { apps, permissions, settings } = d.services
  const record = (category: Parameters<typeof permissions.record>[0]['category'], action: string, target: string, ok = true, detail?: string) =>
    permissions.record({ category, action, target, origin: 'user' }, ok, detail)

  handle(IPC.systemInfo, noArgs, () => getSystemInfo())

  // ── Aplicaciones
  handle(IPC.appsList, noArgs, async () => {
    if (!apps.list().length) return apps.scan(true)
    return apps.list()
  })
  handle(IPC.appsRescan, noArgs, () => apps.scan(true))
  handle(IPC.appsSetStatus, z.tuple([uuid, z.enum(['authorized', 'pending', 'blocked'])]), ([id, status]) => {
    const app = apps.setStatus(id, status)
    record('launch_app', `app_${status}`, app.name)
    return app
  })
  handle(IPC.appsSetAliases, z.tuple([uuid, z.array(z.string().max(60)).max(12)]), ([id, aliases]) => apps.setAliases(id, aliases))
  handle(IPC.appsAddManual, noArgs, async () => {
    const win = d.getWindow()
    const opts = {
      title: 'Añadir aplicación',
      properties: ['openFile'] as 'openFile'[],
      filters: [{ name: 'Aplicaciones', extensions: process.platform === 'darwin' ? ['app'] : ['exe', 'lnk', 'appref-ms', 'bat', 'cmd'] }]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    let target = r.filePaths[0]
    let name: string | undefined
    if (process.platform === 'win32' && target.toLowerCase().endsWith('.lnk')) {
      try {
        const link = shell.readShortcutLink(target)
        name = path.basename(target, '.lnk')
        if (link.target && fs.existsSync(link.target)) target = link.target
      } catch {
        /* se usa el propio acceso directo */
      }
    }
    const app = apps.addManual(target, name)
    record('launch_app', 'app_added', app.name)
    return app
  })
  handle(IPC.appsRemove, z.tuple([uuid]), ([id]) => apps.remove(id))
  handle(IPC.appsLaunch, z.tuple([uuid]), async ([id]) => {
    const app = apps.get(id)
    try {
      await apps.launch(id)
      record('launch_app', 'launch_app', app.name)
    } catch (err) {
      record('launch_app', 'launch_app', app.name, false, err instanceof Error ? err.message : String(err))
      throw err
    }
  })

  // ── Ventanas
  handle(IPC.windowsList, noArgs, () => listWindows())
  handle(IPC.windowsFocus, z.tuple([pid]), async ([p]) => {
    const w = await focusWindow(p)
    record('window_control', 'focus_window', w.title)
  })
  handle(IPC.windowsMinimize, z.tuple([pid]), async ([p]) => {
    const w = await minimizeWindow(p)
    record('window_control', 'minimize_window', w.title)
  })
  handle(IPC.windowsClose, z.tuple([pid]), async ([p]) => {
    const w = await closeWindow(p)
    record('close_app', 'close_window', w.title)
  })

  // ── Archivos
  handle(IPC.filesSearch, z.tuple([z.string().min(1).max(80)]), ([q]) => {
    const f = settings.get().files
    return searchFiles(q, { extraRoots: [...f.projectFolders.map((p) => p.path), ...f.extraSearchRoots] })
  })
  handle(IPC.filesOpen, z.tuple([z.string().min(3).max(600)]), async ([p]) => {
    const target = path.resolve(p)
    if (!fs.existsSync(target)) throw new UserFacingError('El archivo ya no existe')
    if (isExecutablePath(target) && !fs.statSync(target).isDirectory()) {
      // Ejecutables: sólo se muestran en su carpeta, nunca se ejecutan desde la búsqueda.
      shell.showItemInFolder(target)
      return
    }
    const err = await shell.openPath(target)
    record('open_file', 'open_file', target, !err, err || undefined)
    if (err) throw new UserFacingError(err)
  })
  handle(IPC.filesReveal, z.tuple([z.string().min(3).max(600)]), ([p]) => {
    if (!fs.existsSync(p)) throw new UserFacingError('La ruta no existe')
    shell.showItemInFolder(path.resolve(p))
  })
  handle(IPC.filesOpenKnown, z.tuple([z.enum(['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'home'])]), async ([f]) => {
    const target = knownFolderPath(f)
    const err = await shell.openPath(target)
    record('open_folder', 'open_folder', target, !err, err || undefined)
    if (err) throw new UserFacingError(err)
  })
  handle(IPC.filesPickFolder, noArgs, async () => {
    const win = d.getWindow()
    const opts = { title: 'Elegir carpeta', properties: ['openDirectory'] as 'openDirectory'[] }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  handle(IPC.webOpen, z.tuple([z.string().min(1).max(2000)]), async ([u]) => {
    const url = normalizeUrl(u)
    if (!url) throw new UserFacingError('Dirección web no válida')
    await shell.openExternal(url)
  })
  handle(IPC.mediaKey, z.tuple([z.enum(['play_pause', 'next', 'previous', 'stop', 'volume_up', 'volume_down', 'mute'])]), ([k]) =>
    sendMediaKey(k, k.startsWith('volume') ? 2 : 1)
  )

  // ── Permisos e historial
  handle(IPC.permissionRespond, z.tuple([uuid, z.enum(['allow_once', 'allow_always', 'deny'])]), ([id, decision]) =>
    permissions.respond(id, decision)
  )
  handle(IPC.permissionPending, noArgs, () => permissions.pending())
  handle(IPC.actionLogList, noArgs, () => permissions.list())
  handle(IPC.actionLogClear, noArgs, () => permissions.clearLog())
  handle(IPC.actionCancel, z.tuple([uuid]), ([id]) => permissions.cancel(id))
}
