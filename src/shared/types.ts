/**
 * Tipos de dominio compartidos entre el proceso principal, el preload y el renderer.
 * Ningún tipo aquí depende de Node ni del DOM.
 */

export type Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }

// ───────────────────────────── Asistente / Avatar ─────────────────────────────

export type AssistantActivity = 'idle' | 'listening' | 'thinking' | 'speaking'
export type Emotion = 'neutral' | 'happy' | 'sad' | 'surprised' | 'curious' | 'excited' | 'confused'

export interface AssistantState {
  activity: AssistantActivity
  emotion: Emotion
  /** Texto corto que describe lo que está haciendo (p. ej. "Abriendo Spotify"). */
  detail?: string
}

// ───────────────────────────────── Chat ──────────────────────────────────────

export type AttachmentKind = 'image' | 'text' | 'pdf'

export interface Attachment {
  id: string
  name: string
  mimeType: string
  size: number
  kind: AttachmentKind
  /** Base64 para imágenes y PDF. */
  data?: string
  /** Contenido para archivos de texto/código. */
  text?: string
}

export type ToolStatus =
  | 'running'
  | 'awaiting_confirmation'
  | 'success'
  | 'error'
  | 'denied'
  | 'cancelled'

export interface ToolActivity {
  id: string
  name: string
  label: string
  status: ToolStatus
  summary?: string
}

export type MessageStatus = 'complete' | 'streaming' | 'error' | 'cancelled'

export interface ChatMessage {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  attachments: Attachment[]
  tools: ToolActivity[]
  createdAt: number
  status: MessageStatus
  error?: string
  provider?: string
  model?: string
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  pinned: boolean
  messageCount: number
  lastMessage?: string
}

export interface MessageSearchHit {
  messageId: string
  conversationId: string
  conversationTitle: string
  role: 'user' | 'assistant'
  snippet: string
  createdAt: number
}

export type ChatEvent =
  | { type: 'message-start'; conversationId: string; message: ChatMessage }
  | { type: 'delta'; conversationId: string; messageId: string; text: string }
  | { type: 'tool'; conversationId: string; messageId: string; tool: ToolActivity }
  | { type: 'message-complete'; conversationId: string; message: ChatMessage }
  | { type: 'user-message'; conversationId: string; message: ChatMessage }
  | { type: 'conversation-updated'; conversation: Conversation }

export interface SendMessageInput {
  conversationId: string
  text: string
  attachments: Attachment[]
  /** Origen del mensaje: determina si la respuesta se lee en voz alta. */
  source: 'text' | 'voice'
}

// ─────────────────────────────── Permisos ────────────────────────────────────

export const PERMISSION_CATEGORIES = [
  'launch_app',
  'close_app',
  'open_folder',
  'open_file',
  'open_url',
  'search_files',
  'system_info',
  'window_control',
  'media_control',
  'spotify',
  'youtube',
  'editor',
  'memory_write'
] as const

export type PermissionCategory = (typeof PERMISSION_CATEGORIES)[number]
export type PermissionPolicy = 'allow' | 'ask' | 'deny'

export interface PermissionRequest {
  id: string
  category: PermissionCategory
  title: string
  description: string
  /** Detalles técnicos que se muestran al usuario (ruta, app, URL…). */
  target?: string
  /** Si es true, el diálogo ofrece "Permitir siempre". */
  allowRemember: boolean
  createdAt: number
  expiresAt: number
}

export type PermissionDecision = 'allow_once' | 'allow_always' | 'deny'

export type ActionStatus =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'executed'
  | 'failed'
  | 'cancelled'

export interface ActionLogEntry {
  id: string
  category: PermissionCategory
  action: string
  target: string
  status: ActionStatus
  origin: 'assistant' | 'user' | 'command'
  detail?: string
  createdAt: number
  updatedAt: number
}

// ───────────────────────────── Windows / Apps ────────────────────────────────

export type AppStatus = 'authorized' | 'pending' | 'blocked'
export type AppSource = 'start_menu' | 'manual'

export interface AppEntry {
  id: string
  name: string
  /** AppUserModelID (Get-StartApps) o ruta de ejecutable para apps manuales. */
  launchTarget: string
  source: AppSource
  status: AppStatus
  aliases: string[]
  lastLaunchedAt?: number
  launchCount: number
}

export interface SystemInfo {
  hostname: string
  username: string
  platform: string
  release: string
  arch: string
  cpuModel: string
  cpuCores: number
  cpuLoadPercent: number
  totalMemory: number
  freeMemory: number
  uptimeSeconds: number
  disks: { mount: string; total: number; free: number }[]
  battery?: { percent: number; charging: boolean }
  now: number
  timezone: string
  locale: string
}

export interface OpenWindowInfo {
  pid: number
  processName: string
  title: string
}

export interface FileSearchHit {
  path: string
  name: string
  directory: string
  size: number
  modifiedAt: number
  isDirectory: boolean
}

export type KnownFolder = 'desktop' | 'documents' | 'downloads' | 'pictures' | 'music' | 'videos' | 'home'

export type MediaKey = 'play_pause' | 'next' | 'previous' | 'stop' | 'volume_up' | 'volume_down' | 'mute'

// ─────────────────────────────── Editor ──────────────────────────────────────

export interface Workspace {
  path: string
  name: string
  isDefault: boolean
}

export interface FsEntry {
  path: string
  name: string
  isDirectory: boolean
  size: number
  modifiedAt: number
}

export interface FileContent {
  path: string
  name: string
  content: string
  modifiedAt: number
  size: number
}

export interface TextSearchHit {
  path: string
  name: string
  line: number
  column: number
  preview: string
}

// ─────────────────────────────── Spotify ─────────────────────────────────────

export interface SpotifyStatus {
  configured: boolean
  connected: boolean
  user?: { displayName: string; product: string }
  redirectUri: string
}

export interface SpotifyDevice {
  id: string
  name: string
  type: string
  isActive: boolean
  volumePercent: number | null
  supportsVolume: boolean
}

export interface SpotifyPlayback {
  isPlaying: boolean
  progressMs: number
  durationMs: number
  track?: {
    id: string
    name: string
    artists: string[]
    album: string
    imageUrl?: string
    uri: string
  }
  device?: SpotifyDevice
  shuffle: boolean
  repeat: 'off' | 'track' | 'context'
  fetchedAt: number
}

// ─────────────────────────────── YouTube ─────────────────────────────────────

export interface YouTubeStatus {
  apiKeyConfigured: boolean
  playerOpen: boolean
}

export interface YouTubeVideo {
  id: string
  title: string
  channel: string
  description: string
  thumbnailUrl: string
  publishedAt: string
  duration?: string
  viewCount?: number
}

export interface YouTubeSearchResult {
  /** 'api' si se usó YouTube Data API, 'browser' si se abrió la búsqueda en el navegador. */
  mode: 'api' | 'browser'
  videos: YouTubeVideo[]
  query: string
}

export interface YouTubePlayerState {
  open: boolean
  videoId?: string
  title?: string
  paused?: boolean
  currentTime?: number
  duration?: number
}

export type YouTubePlayerAction = 'play' | 'pause' | 'toggle' | 'forward' | 'rewind' | 'close' | 'mute' | 'unmute'

// ─────────────────────────────── Memoria ─────────────────────────────────────

export type MemoryCategory = 'preference' | 'fact' | 'person' | 'project' | 'other'

export interface MemoryItem {
  id: string
  content: string
  category: MemoryCategory
  source: 'user' | 'assistant'
  pinned: boolean
  createdAt: number
  updatedAt: number
}

// ───────────────────────────── Notificaciones ────────────────────────────────

export interface AppNotification {
  id: string
  kind: 'info' | 'success' | 'warning' | 'error'
  title: string
  body?: string
}

export type NavigationTarget =
  | 'home'
  | 'chat'
  | 'editor'
  | 'system'
  | 'spotify'
  | 'youtube'
  | 'camera'
  | 'memory'
  | 'settings'

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  userDataPath: string
  isPackaged: boolean
  safeStorageAvailable: boolean
}
