import type {
  ActionLogEntry,
  AppEntry,
  AppInfo,
  AppNotification,
  AppStatus,
  AssistantActivity,
  AssistantState,
  Attachment,
  ChatEvent,
  ChatMessage,
  Conversation,
  FileContent,
  FileSearchHit,
  FsEntry,
  KnownFolder,
  MediaKey,
  MemoryCategory,
  MemoryItem,
  MessageSearchHit,
  NavigationTarget,
  OpenWindowInfo,
  PermissionDecision,
  PermissionRequest,
  SendMessageInput,
  SpotifyDevice,
  SpotifyPlayback,
  SpotifyStatus,
  SystemInfo,
  TextSearchHit,
  Workspace,
  YouTubePlayerAction,
  YouTubePlayerState,
  YouTubeSearchResult,
  YouTubeStatus,
  YouTubeVideo
} from './types'
import type { DeepPartial, SecretKey, Settings } from './settings'
import type { WakeControl, WakeEvent } from './wake'

/**
 * Canales IPC de tipo request/response (ipcRenderer.invoke ↔ ipcMain.handle).
 * El preload sólo permite estos canales.
 */
export const IPC = {
  // Ventana
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  windowSetAlwaysOnTop: 'window:set-always-on-top',
  windowShow: 'window:show',
  // App
  appInfo: 'app:info',
  appNotify: 'app:notify',
  appOpenUserData: 'app:open-user-data',
  // Ajustes y secretos
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsReset: 'settings:reset',
  secretsStatus: 'secrets:status',
  secretsSet: 'secrets:set',
  secretsClear: 'secrets:clear',
  // Chat
  chatList: 'chat:list',
  chatCreate: 'chat:create',
  chatRename: 'chat:rename',
  chatDelete: 'chat:delete',
  chatPin: 'chat:pin',
  chatMessages: 'chat:messages',
  chatSend: 'chat:send',
  chatCancel: 'chat:cancel',
  chatSearch: 'chat:search',
  chatPickAttachments: 'chat:pick-attachments',
  chatClearAll: 'chat:clear-all',
  aiTest: 'ai:test',
  aiListModels: 'ai:list-models',
  // Asistente
  assistantSetActivity: 'assistant:set-activity',
  assistantGetState: 'assistant:get-state',
  // Editor
  editorWorkspaces: 'editor:workspaces',
  editorAddWorkspace: 'editor:add-workspace',
  editorRemoveWorkspace: 'editor:remove-workspace',
  editorReadDir: 'editor:read-dir',
  editorReadFile: 'editor:read-file',
  editorWriteFile: 'editor:write-file',
  editorCreateFile: 'editor:create-file',
  editorCreateFolder: 'editor:create-folder',
  editorRename: 'editor:rename',
  editorTrash: 'editor:trash',
  editorOpenDialog: 'editor:open-dialog',
  editorSaveAsDialog: 'editor:save-as-dialog',
  editorSearch: 'editor:search',
  editorReveal: 'editor:reveal',
  // Windows
  systemInfo: 'system:info',
  appsList: 'apps:list',
  appsRescan: 'apps:rescan',
  appsSetStatus: 'apps:set-status',
  appsAddManual: 'apps:add-manual',
  appsRemove: 'apps:remove',
  appsLaunch: 'apps:launch',
  appsSetAliases: 'apps:set-aliases',
  windowsList: 'windows:list',
  windowsFocus: 'windows:focus',
  windowsMinimize: 'windows:minimize',
  windowsClose: 'windows:close',
  filesSearch: 'files:search',
  filesOpen: 'files:open',
  filesReveal: 'files:reveal',
  filesOpenKnown: 'files:open-known',
  filesPickFolder: 'files:pick-folder',
  webOpen: 'web:open',
  mediaKey: 'media:key',
  // Permisos
  permissionRespond: 'permission:respond',
  permissionPending: 'permission:pending',
  actionLogList: 'action-log:list',
  actionLogClear: 'action-log:clear',
  actionCancel: 'action:cancel',
  // Spotify
  spotifyStatus: 'spotify:status',
  spotifyConnect: 'spotify:connect',
  spotifyDisconnect: 'spotify:disconnect',
  spotifyPlayback: 'spotify:playback',
  spotifyPlay: 'spotify:play',
  spotifyPause: 'spotify:pause',
  spotifyNext: 'spotify:next',
  spotifyPrevious: 'spotify:previous',
  spotifyVolume: 'spotify:volume',
  spotifySeek: 'spotify:seek',
  spotifyDevices: 'spotify:devices',
  spotifyTransfer: 'spotify:transfer',
  spotifyPlaySearch: 'spotify:play-search',
  // YouTube
  youtubeStatus: 'youtube:status',
  youtubeSearch: 'youtube:search',
  youtubeDetails: 'youtube:details',
  youtubeOpenBrowser: 'youtube:open-browser',
  youtubePlayInApp: 'youtube:play-in-app',
  youtubeControl: 'youtube:control',
  youtubePlayerState: 'youtube:player-state',
  // Voz
  voiceTranscribe: 'voice:transcribe',
  voiceSynthesize: 'voice:synthesize',
  voiceListVoices: 'voice:list-voices',
  wakeSend: 'wake:send',
  wakeRecognize: 'wake:recognize',
  // Memoria
  memoryList: 'memory:list',
  memoryCreate: 'memory:create',
  memoryUpdate: 'memory:update',
  memoryDelete: 'memory:delete',
  memoryClear: 'memory:clear'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]

/** Eventos push (main → renderer). */
export const EVENTS = {
  windowMaximized: 'evt:window-maximized',
  settingsChanged: 'evt:settings-changed',
  chat: 'evt:chat',
  assistantState: 'evt:assistant-state',
  permissionRequest: 'evt:permission-request',
  permissionResolved: 'evt:permission-resolved',
  actionLog: 'evt:action-log',
  navigate: 'evt:navigate',
  notification: 'evt:notification',
  editorOpen: 'evt:editor-open',
  youtubePlayer: 'evt:youtube-player',
  spotifyChanged: 'evt:spotify-changed',
  speak: 'evt:speak',
  appsChanged: 'evt:apps-changed',
  wake: 'evt:wake'
} as const

export type EventChannel = (typeof EVENTS)[keyof typeof EVENTS]

export interface SpeakRequest {
  text: string
  conversationId?: string
}

export interface EventPayloads {
  [EVENTS.windowMaximized]: boolean
  [EVENTS.settingsChanged]: Settings
  [EVENTS.chat]: ChatEvent
  [EVENTS.assistantState]: AssistantState
  [EVENTS.permissionRequest]: PermissionRequest
  [EVENTS.permissionResolved]: { id: string }
  [EVENTS.actionLog]: ActionLogEntry
  [EVENTS.navigate]: NavigationTarget
  [EVENTS.notification]: AppNotification
  [EVENTS.editorOpen]: { path: string }
  [EVENTS.youtubePlayer]: YouTubePlayerState
  [EVENTS.spotifyChanged]: SpotifyStatus
  [EVENTS.speak]: SpeakRequest
  [EVENTS.appsChanged]: AppEntry[]
  [EVENTS.wake]: Exclude<WakeEvent, { type: 'recognized' }>
}

export interface ElevenVoice {
  id: string
  name: string
  description: string
  previewUrl?: string
}

export interface MemoryInput {
  content: string
  category: MemoryCategory
  pinned?: boolean
}

export type Unsubscribe = () => void

/** API expuesta al renderer en `window.edward`. */
export interface EdwardApi {
  /** Sistema operativo ('win32', 'darwin'…), para adaptar la interfaz. */
  platform: string
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<boolean>
    close(): Promise<void>
    isMaximized(): Promise<boolean>
    setAlwaysOnTop(value: boolean): Promise<void>
    /** Trae la ventana al frente (p. ej. al oír "Oye Edward"). */
    show(): Promise<void>
  }
  app: {
    info(): Promise<AppInfo>
    notify(title: string, body: string): Promise<void>
    openUserData(): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    update(patch: DeepPartial<Settings>): Promise<Settings>
    reset(): Promise<Settings>
  }
  secrets: {
    status(): Promise<{ available: boolean; keys: Record<SecretKey, boolean> }>
    /** Guarda la clave cifrada. Devuelve los ajustes que se activaron automáticamente. */
    set(key: SecretKey, value: string): Promise<string[]>
    clear(key: SecretKey): Promise<void>
  }
  chat: {
    list(query?: string): Promise<Conversation[]>
    create(): Promise<Conversation>
    rename(id: string, title: string): Promise<Conversation>
    remove(id: string): Promise<void>
    pin(id: string, pinned: boolean): Promise<Conversation>
    messages(id: string): Promise<ChatMessage[]>
    send(input: SendMessageInput): Promise<void>
    cancel(conversationId: string): Promise<void>
    search(query: string): Promise<MessageSearchHit[]>
    pickAttachments(): Promise<Attachment[]>
    clearAll(): Promise<void>
  }
  ai: {
    test(): Promise<{ provider: string; model: string; reply: string }>
    listModels(provider: 'openai' | 'groq' | 'compatible'): Promise<string[]>
  }
  assistant: {
    setActivity(activity: AssistantActivity): Promise<void>
    getState(): Promise<AssistantState>
  }
  editor: {
    workspaces(): Promise<Workspace[]>
    addWorkspace(): Promise<Workspace | null>
    removeWorkspace(path: string): Promise<void>
    readDir(path: string): Promise<FsEntry[]>
    readFile(path: string): Promise<FileContent>
    writeFile(path: string, content: string): Promise<FileContent>
    createFile(dir: string, name: string, content?: string): Promise<FsEntry>
    createFolder(dir: string, name: string): Promise<FsEntry>
    rename(path: string, newName: string): Promise<FsEntry>
    trash(path: string): Promise<void>
    openDialog(): Promise<FileContent | null>
    saveAsDialog(content: string, suggestedName: string): Promise<FileContent | null>
    search(query: string, root: string): Promise<TextSearchHit[]>
    reveal(path: string): Promise<void>
  }
  system: {
    info(): Promise<SystemInfo>
    apps: {
      list(): Promise<AppEntry[]>
      rescan(): Promise<AppEntry[]>
      setStatus(id: string, status: AppStatus): Promise<AppEntry>
      addManual(): Promise<AppEntry | null>
      remove(id: string): Promise<void>
      launch(id: string): Promise<void>
      setAliases(id: string, aliases: string[]): Promise<AppEntry>
    }
    windows: {
      list(): Promise<OpenWindowInfo[]>
      focus(pid: number): Promise<void>
      minimize(pid: number): Promise<void>
      close(pid: number): Promise<void>
    }
    files: {
      search(query: string): Promise<FileSearchHit[]>
      open(path: string): Promise<void>
      reveal(path: string): Promise<void>
      openKnown(folder: KnownFolder): Promise<void>
      pickFolder(): Promise<string | null>
    }
    openUrl(url: string): Promise<void>
    mediaKey(key: MediaKey): Promise<void>
  }
  permissions: {
    respond(id: string, decision: PermissionDecision): Promise<void>
    pending(): Promise<PermissionRequest[]>
    log(): Promise<ActionLogEntry[]>
    clearLog(): Promise<void>
    cancelAction(id: string): Promise<void>
  }
  spotify: {
    status(): Promise<SpotifyStatus>
    connect(): Promise<SpotifyStatus>
    disconnect(): Promise<SpotifyStatus>
    playback(): Promise<SpotifyPlayback | null>
    play(): Promise<void>
    pause(): Promise<void>
    next(): Promise<void>
    previous(): Promise<void>
    setVolume(percent: number): Promise<void>
    seek(positionMs: number): Promise<void>
    devices(): Promise<SpotifyDevice[]>
    transfer(deviceId: string): Promise<void>
    playSearch(query: string): Promise<string>
  }
  youtube: {
    status(): Promise<YouTubeStatus>
    search(query: string): Promise<YouTubeSearchResult>
    details(id: string): Promise<YouTubeVideo>
    openInBrowser(id: string): Promise<void>
    playInApp(id: string, title?: string): Promise<void>
    control(action: YouTubePlayerAction): Promise<void>
    playerState(): Promise<YouTubePlayerState>
  }
  voice: {
    transcribe(audio: ArrayBuffer, mimeType: string): Promise<string>
    synthesize(text: string): Promise<ArrayBuffer>
    listVoices(): Promise<ElevenVoice[]>
  }
  /** "Oye Edward": control del reconocedor local aislado. */
  wake: {
    send(ctrl: Exclude<WakeControl, { type: 'recognize' }>): Promise<void>
    recognize(samples: number[], rate: number): Promise<string>
  }
  memory: {
    list(query?: string): Promise<MemoryItem[]>
    create(input: MemoryInput): Promise<MemoryItem>
    update(id: string, patch: Partial<MemoryInput>): Promise<MemoryItem>
    remove(id: string): Promise<void>
    clear(): Promise<void>
  }
  on<E extends EventChannel>(event: E, listener: (payload: EventPayloads[E]) => void): Unsubscribe
}
