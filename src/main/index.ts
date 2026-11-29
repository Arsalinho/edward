import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { app, BrowserWindow, Notification, safeStorage } from 'electron'
import { EVENTS } from '../shared/api'
import type { AppInfo, AppNotification } from '../shared/types'
import { AppDatabase } from './database/database'
import {
  ActionLogRepository,
  AppRepository,
  ConversationRepository,
  KvRepository,
  MemoryRepository,
  SecretRepository
} from './database/repositories'
import { emit } from './infra/events'
import { setTrustedSenderCheck } from './infra/ipc'
import { createLogger, initLogger } from './infra/logger'
import { SettingsService } from './settings/settingsService'
import { SecretStore } from './settings/secretStore'
import { PermissionService } from './permissions/permissionService'
import { AppRegistry } from './windows/appRegistry'
import { SpotifyService } from './media/spotify/spotifyService'
import { YouTubeService } from './media/youtube/youtubeService'
import { EditorService } from './editor/editorService'
import { MemoryService } from './memory/memoryService'
import { VoiceService } from './voice/voiceService'
import { Assistant } from './core/assistant'
import { AssistantStateManager } from './core/assistantState'
import type { Services } from './app/services'
import { configureSessionPermissions, createMainWindow } from './window/mainWindow'
import { AppTray } from './window/tray'
import { registerAppIpc, repairMisplacedKeys } from './ipc/appIpc'
import { registerChatIpc } from './ipc/chatIpc'
import { registerSystemIpc } from './ipc/systemIpc'
import { registerMediaIpc } from './ipc/mediaIpc'
import { registerEditorIpc } from './ipc/editorIpc'
import type { Settings } from '../shared/settings'
import { handleAssetProtocol, registerAssetScheme } from './window/assetProtocol'
import { WakeWindow } from './voice/wakeWindow'
import type { WakeEvent } from '../shared/wake'

if (process.env.EDWARD_USER_DATA_DIR) app.setPath('userData', path.resolve(process.env.EDWARD_USER_DATA_DIR))
app.setAppUserModelId('com.edward.assistant')
registerAssetScheme()

const log = createLogger('main')
const startHidden = process.argv.includes('--hidden')
let mainWindow: BrowserWindow | null = null
let isQuitting = false
let db: AppDatabase | null = null
let services: Services | null = null
let tray: AppTray | null = null
let wake: WakeWindow | null = null
const EPHEMERAL_KEY = 'ephemeral_conversations'

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  app.whenReady().then(start).catch((err) => {
    log.error('Fallo crítico al iniciar', err)
    app.quit()
  })
}

function iconPath(): string {
  return path.join(app.getAppPath(), 'resources', 'icon.png')
}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function systemNotify(title: string, body: string, onClick?: () => void): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, icon: iconPath(), silent: false })
  n.on('click', () => {
    showWindow()
    onClick?.()
  })
  n.show()
}

function applySystemSettings(s: Settings, previous?: Settings): void {
  if (app.isPackaged && (!previous || previous.system.launchAtStartup !== s.system.launchAtStartup)) {
    app.setLoginItemSettings({ openAtLogin: s.system.launchAtStartup, args: ['--hidden'] })
  }
  if (tray) {
    if (s.system.trayEnabled && !tray.enabled) tray.enable()
    if (!s.system.trayEnabled && tray.enabled) tray.disable()
  }
  if (process.platform === 'win32' && mainWindow && previous && previous.appearance.windowMaterial !== s.appearance.windowMaterial) {
    const m = s.appearance.windowMaterial
    mainWindow.setBackgroundColor(m === 'none' ? '#060807' : '#00000000')
    mainWindow.setBackgroundMaterial(m === 'none' ? 'none' : m)
  }
}

async function start(): Promise<void> {
  const userData = app.getPath('userData')
  initLogger(path.join(userData, 'logs'))
  log.info(`EDWARD ${app.getVersion()} iniciando (Electron ${process.versions.electron})`)

  handleAssetProtocol()
  db = await AppDatabase.open(path.join(userData, 'edward.db'))
  const kv = new KvRepository(db)
  const conversations = new ConversationRepository(db)
  const settings = new SettingsService(kv)

  // Conversaciones creadas con el historial desactivado: se borran en cada arranque.
  for (const id of kv.get<string[]>(EPHEMERAL_KEY) ?? []) conversations.delete(id)
  kv.set(EPHEMERAL_KEY, [])

  const secrets = new SecretStore(new SecretRepository(db), {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b)
  })

  try {
    const moved = repairMisplacedKeys({ secrets, settings })
    if (moved.length) log.info(`Claves recolocadas en su apartado: ${moved.join(', ')}`)
  } catch (err) {
    log.warn('No se pudieron revisar las claves guardadas', err)
  }

  const notifyUi = (n: Omit<AppNotification, 'id'>) => emit(EVENTS.notification, { id: randomUUID(), ...n })

  const permissions = new PermissionService(settings, new ActionLogRepository(db), {
    request: (req) => {
      emit(EVENTS.permissionRequest, req)
      if (mainWindow && !mainWindow.isFocused()) {
        mainWindow.flashFrame(true)
        if (settings.get().system.notifications) systemNotify('Eduardo necesita tu confirmación', req.title)
      }
    },
    resolved: (id) => emit(EVENTS.permissionResolved, { id }),
    log: (entry) => emit(EVENTS.actionLog, entry)
  })

  const notesDir = process.env.EDWARD_NOTES_DIR
    ? path.resolve(process.env.EDWARD_NOTES_DIR)
    : path.join(app.getPath('documents'), 'EDWARD', 'Notas')

  services = {
    db,
    settings,
    secrets,
    permissions,
    conversations,
    apps: new AppRegistry(new AppRepository(db), (apps) => emit(EVENTS.appsChanged, apps)),
    spotify: new SpotifyService(settings, secrets, (s) => emit(EVENTS.spotifyChanged, s)),
    youtube: new YouTubeService(secrets, (s) => emit(EVENTS.youtubePlayer, s), iconPath()),
    editor: new EditorService(settings, notesDir, () => mainWindow),
    memory: new MemoryService(new MemoryRepository(db)),
    ui: {
      navigate: (target) => {
        showWindow()
        emit(EVENTS.navigate, target)
      },
      openInEditor: (p) => emit(EVENTS.editorOpen, { path: p }),
      notify: notifyUi
    }
  }

  const state = new AssistantStateManager((s) => emit(EVENTS.assistantState, s))
  const assistant = new Assistant(services, state, {
    emit: (e) => emit(EVENTS.chat, e),
    speak: (text, conversationId) => emit(EVENTS.speak, { text, conversationId }),
    notifyIfHidden: (title, body) => {
      if (mainWindow && !mainWindow.isFocused() && settings.get().system.notifications) systemNotify(title, body)
    },
    markEphemeral: (id) => {
      const list = new Set(kv.get<string[]>(EPHEMERAL_KEY) ?? [])
      list.add(id)
      kv.set(EPHEMERAL_KEY, [...list])
    }
  })

  const appInfo = (): AppInfo => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    userDataPath: userData,
    isPackaged: app.isPackaged,
    safeStorageAvailable: safeStorage.isEncryptionAvailable()
  })

  const s = settings.get()
  // Inicio oculto (arranque con Windows o "iniciar minimizado"): a la bandeja si está activa; si no, minimizado.
  const wantHidden = startHidden || s.system.startMinimized
  mainWindow = createMainWindow({ kv, settings: s, iconPath: iconPath(), show: !wantHidden || !s.system.trayEnabled })
  if (wantHidden && !s.system.trayEnabled) mainWindow.once('show', () => mainWindow?.minimize())

  const mainId = mainWindow.webContents.id
  const wakeWindow = new WakeWindow((e) => emit(EVENTS.wake, e as Exclude<WakeEvent, { type: 'recognized' }>))
  wake = wakeWindow
  // El micrófono sólo se concede a la ventana principal y a la ventana aislada de "Oye Edward".
  configureSessionPermissions((id) => id === mainId || id === wakeWindow.webContentsId)
  setTrustedSenderCheck((event) => event.sender.id === mainId && event.senderFrame === mainWindow?.webContents.mainFrame)

  const deps = {
    services,
    assistant,
    state,
    voice: new VoiceService(settings, secrets),
    wake: wakeWindow,
    getWindow: () => mainWindow,
    appInfo,
    systemNotify: (title: string, body: string) => systemNotify(title, body)
  }
  registerAppIpc(deps)
  registerChatIpc(deps)
  registerSystemIpc(deps)
  registerMediaIpc(deps)
  registerEditorIpc(deps)

  tray = new AppTray(iconPath(), {
    show: showWindow,
    openSection: (section) => services?.ui.navigate(section),
    quit: () => {
      isQuitting = true
      app.quit()
    }
  })
  applySystemSettings(s)
  settings.on('change', (next: Settings, prev: Settings) => {
    applySystemSettings(next, prev)
    // Al retirar el consentimiento, el micrófono de "Oye Edward" se cierra desde aquí también.
    if (prev.voice.wakeWordEnabled && !next.voice.wakeWordEnabled) void wake?.send({ type: 'stop' })
    emit(EVENTS.settingsChanged, next)
  })

  mainWindow.on('close', (e) => {
    const cfg = settings.get().system
    if (!isQuitting && cfg.closeToTray && cfg.trayEnabled) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    log.error('El renderer se cerró inesperadamente', details)
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) mainWindow.reload()
  })

  // Detección inicial de aplicaciones en segundo plano.
  setTimeout(() => {
    services?.apps.scan().catch((err) => log.warn('Escaneo inicial de apps fallido', err))
  }, 2500)
}

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('will-quit', () => {
  try {
    services?.youtube.dispose()
    wake?.dispose()
    tray?.disable()
    db?.close()
  } catch (err) {
    log.error('Error al cerrar', err)
  }
})

process.on('uncaughtException', (err) => log.error('Excepción no controlada', err))
process.on('unhandledRejection', (err) => log.error('Promesa rechazada sin controlar', err))
