import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BrowserWindow, screen, session, shell } from 'electron'
import { EVENTS } from '../../shared/api'
import type { Settings } from '../../shared/settings'
import type { KvRepository } from '../database/repositories'

const here = path.dirname(fileURLToPath(import.meta.url))

interface SavedBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

function visibleBounds(saved: SavedBounds | undefined): SavedBounds {
  const fallback: SavedBounds = { width: 1440, height: 900, maximized: false }
  if (!saved) return fallback
  if (saved.x === undefined || saved.y === undefined) return { ...fallback, ...saved }
  const onScreen = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    return saved.x! + 100 < a.x + a.width && saved.x! + saved.width - 100 > a.x && saved.y! >= a.y - 10 && saved.y! < a.y + a.height - 50
  })
  return onScreen ? saved : { ...fallback, width: saved.width, height: saved.height }
}

export function devServerUrl(): string | undefined {
  return process.env['ELECTRON_RENDERER_URL']
}

export function createMainWindow(opts: {
  kv: KvRepository
  settings: Settings
  iconPath: string
  show: boolean
}): BrowserWindow {
  const bounds = visibleBounds(opts.kv.get<SavedBounds>('window_bounds'))
  const material = opts.settings.appearance.windowMaterial
  const isMac = process.platform === 'darwin'
  // Mica/acrílico son exclusivos de Windows 11; en macOS se usan los botones de semáforo nativos.
  const chrome = isMac
    ? { frame: true, titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 14 }, backgroundColor: '#060807' }
    : {
        frame: false,
        titleBarStyle: 'hidden' as const,
        backgroundColor: material === 'none' ? '#060807' : '#00000000',
        backgroundMaterial: material === 'none' ? ('none' as const) : material
      }
  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: Math.max(1024, bounds.width),
    height: Math.max(680, bounds.height),
    minWidth: 1024,
    minHeight: 680,
    ...chrome,
    show: false,
    title: 'EDWARD',
    icon: opts.iconPath,
    webPreferences: {
      preload: path.join(here, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  })

  if (bounds.maximized) win.maximize()

  win.once('ready-to-show', () => {
    if (opts.show) {
      win.show()
      win.focus()
    }
  })

  // Persistencia de tamaño y posición.
  let saveTimer: NodeJS.Timeout | null = null
  const saveBounds = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      if (win.isDestroyed() || win.isMinimized()) return
      const b = win.getNormalBounds()
      opts.kv.set('window_bounds', { ...b, maximized: win.isMaximized() } satisfies SavedBounds)
    }, 500)
  }
  win.on('resize', saveBounds)
  win.on('move', saveBounds)
  win.on('maximize', () => {
    saveBounds()
    win.webContents.send(EVENTS.windowMaximized, true)
  })
  win.on('unmaximize', () => {
    saveBounds()
    win.webContents.send(EVENTS.windowMaximized, false)
  })

  // Seguridad de navegación: la ventana principal nunca navega fuera de la app.
  const dev = devServerUrl()
  win.webContents.on('will-navigate', (event, url) => {
    if (dev && url.startsWith(dev)) return
    event.preventDefault()
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())

  if (dev) void win.loadURL(dev)
  else void win.loadFile(path.join(here, '../renderer/index.html'))

  return win
}

/** Permisos del navegador: sólo cámara/micrófono para la ventana principal y sólo cuando la UI los pide. */
export function configureSessionPermissions(isMainContents: (id: number) => boolean): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const allowed = ['media', 'clipboard-sanitized-write', 'fullscreen']
    if (!isMainContents(wc.id) || !allowed.includes(permission)) return callback(false)
    if (permission === 'media') {
      const types = (details as { mediaTypes?: string[] }).mediaTypes ?? []
      return callback(types.every((t) => t === 'audio' || t === 'video'))
    }
    callback(true)
  })
  ses.setPermissionCheckHandler((wc, permission) => {
    if (!wc || !isMainContents(wc.id)) return false
    return permission === 'media' || permission === 'clipboard-sanitized-write'
  })
}
