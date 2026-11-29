/**
 * Preload: único puente entre el renderer (sin Node, con sandbox) y el proceso principal.
 * Sólo expone canales de la lista blanca IPC/EVENTS y desenvuelve los Result<T>.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { EVENTS, IPC, type EdwardApi, type EventChannel, type IpcChannel } from '../shared/api'
import type { Result } from '../shared/types'

const allowedChannels = new Set<string>(Object.values(IPC))
const allowedEvents = new Set<string>(Object.values(EVENTS))

async function invoke<T>(channel: IpcChannel, ...args: unknown[]): Promise<T> {
  if (!allowedChannels.has(channel)) throw new Error(`Canal IPC no permitido: ${channel}`)
  const result = (await ipcRenderer.invoke(channel, ...args)) as Result<T>
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new Error('Respuesta IPC inválida')
  }
  if (!result.ok) {
    const err = new Error(result.error)
    if (result.code) err.name = result.code
    throw err
  }
  return result.data
}

const c =
  <T>(channel: IpcChannel) =>
  (...args: unknown[]) =>
    invoke<T>(channel, ...args)

const api: EdwardApi = {
  platform: process.platform,
  window: {
    minimize: c(IPC.windowMinimize),
    toggleMaximize: c(IPC.windowToggleMaximize),
    close: c(IPC.windowClose),
    isMaximized: c(IPC.windowIsMaximized),
    setAlwaysOnTop: c(IPC.windowSetAlwaysOnTop),
    show: c(IPC.windowShow)
  },
  app: {
    info: c(IPC.appInfo),
    notify: c(IPC.appNotify),
    openUserData: c(IPC.appOpenUserData)
  },
  settings: {
    get: c(IPC.settingsGet),
    update: c(IPC.settingsUpdate),
    reset: c(IPC.settingsReset)
  },
  secrets: {
    status: c(IPC.secretsStatus),
    set: c(IPC.secretsSet),
    clear: c(IPC.secretsClear)
  },
  chat: {
    list: c(IPC.chatList),
    create: c(IPC.chatCreate),
    rename: c(IPC.chatRename),
    remove: c(IPC.chatDelete),
    pin: c(IPC.chatPin),
    messages: c(IPC.chatMessages),
    send: c(IPC.chatSend),
    cancel: c(IPC.chatCancel),
    search: c(IPC.chatSearch),
    pickAttachments: c(IPC.chatPickAttachments),
    clearAll: c(IPC.chatClearAll)
  },
  ai: {
    test: c(IPC.aiTest),
    listModels: c(IPC.aiListModels)
  },
  assistant: {
    setActivity: c(IPC.assistantSetActivity),
    getState: c(IPC.assistantGetState)
  },
  editor: {
    workspaces: c(IPC.editorWorkspaces),
    addWorkspace: c(IPC.editorAddWorkspace),
    removeWorkspace: c(IPC.editorRemoveWorkspace),
    readDir: c(IPC.editorReadDir),
    readFile: c(IPC.editorReadFile),
    writeFile: c(IPC.editorWriteFile),
    createFile: c(IPC.editorCreateFile),
    createFolder: c(IPC.editorCreateFolder),
    rename: c(IPC.editorRename),
    trash: c(IPC.editorTrash),
    openDialog: c(IPC.editorOpenDialog),
    saveAsDialog: c(IPC.editorSaveAsDialog),
    search: c(IPC.editorSearch),
    reveal: c(IPC.editorReveal)
  },
  system: {
    info: c(IPC.systemInfo),
    apps: {
      list: c(IPC.appsList),
      rescan: c(IPC.appsRescan),
      setStatus: c(IPC.appsSetStatus),
      addManual: c(IPC.appsAddManual),
      remove: c(IPC.appsRemove),
      launch: c(IPC.appsLaunch),
      setAliases: c(IPC.appsSetAliases)
    },
    windows: {
      list: c(IPC.windowsList),
      focus: c(IPC.windowsFocus),
      minimize: c(IPC.windowsMinimize),
      close: c(IPC.windowsClose)
    },
    files: {
      search: c(IPC.filesSearch),
      open: c(IPC.filesOpen),
      reveal: c(IPC.filesReveal),
      openKnown: c(IPC.filesOpenKnown),
      pickFolder: c(IPC.filesPickFolder)
    },
    openUrl: c(IPC.webOpen),
    mediaKey: c(IPC.mediaKey)
  },
  permissions: {
    respond: c(IPC.permissionRespond),
    pending: c(IPC.permissionPending),
    log: c(IPC.actionLogList),
    clearLog: c(IPC.actionLogClear),
    cancelAction: c(IPC.actionCancel)
  },
  spotify: {
    status: c(IPC.spotifyStatus),
    connect: c(IPC.spotifyConnect),
    disconnect: c(IPC.spotifyDisconnect),
    playback: c(IPC.spotifyPlayback),
    play: c(IPC.spotifyPlay),
    pause: c(IPC.spotifyPause),
    next: c(IPC.spotifyNext),
    previous: c(IPC.spotifyPrevious),
    setVolume: c(IPC.spotifyVolume),
    seek: c(IPC.spotifySeek),
    devices: c(IPC.spotifyDevices),
    transfer: c(IPC.spotifyTransfer),
    playSearch: c(IPC.spotifyPlaySearch)
  },
  youtube: {
    status: c(IPC.youtubeStatus),
    search: c(IPC.youtubeSearch),
    details: c(IPC.youtubeDetails),
    openInBrowser: c(IPC.youtubeOpenBrowser),
    playInApp: c(IPC.youtubePlayInApp),
    control: c(IPC.youtubeControl),
    playerState: c(IPC.youtubePlayerState)
  },
  voice: {
    transcribe: c(IPC.voiceTranscribe),
    synthesize: c(IPC.voiceSynthesize),
    listVoices: c(IPC.voiceListVoices)
  },
  wake: {
    send: c(IPC.wakeSend),
    recognize: c(IPC.wakeRecognize)
  },
  memory: {
    list: c(IPC.memoryList),
    create: c(IPC.memoryCreate),
    update: c(IPC.memoryUpdate),
    remove: c(IPC.memoryDelete),
    clear: c(IPC.memoryClear)
  },
  on(event: EventChannel, listener: (payload: never) => void) {
    if (!allowedEvents.has(event)) throw new Error(`Evento no permitido: ${event}`)
    const wrapped = (_e: IpcRendererEvent, payload: unknown) => listener(payload as never)
    ipcRenderer.on(event, wrapped)
    return () => {
      ipcRenderer.removeListener(event, wrapped)
    }
  }
} as EdwardApi

contextBridge.exposeInMainWorld('edward', api)
