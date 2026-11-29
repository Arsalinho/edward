import type { AppNotification, NavigationTarget } from '../../shared/types'
import type { AppDatabase } from '../database/database'
import type { ConversationRepository } from '../database/repositories'
import type { EditorService } from '../editor/editorService'
import type { SpotifyService } from '../media/spotify/spotifyService'
import type { YouTubeService } from '../media/youtube/youtubeService'
import type { MemoryService } from '../memory/memoryService'
import type { PermissionService } from '../permissions/permissionService'
import type { SecretStore } from '../settings/secretStore'
import type { SettingsService } from '../settings/settingsService'
import type { AppRegistry } from '../windows/appRegistry'

export interface UiBridge {
  navigate(target: NavigationTarget): void
  openInEditor(path: string): void
  notify(n: Omit<AppNotification, 'id'>): void
}

/** Contenedor de servicios del proceso principal (inyección de dependencias manual). */
export interface Services {
  db: AppDatabase
  settings: SettingsService
  secrets: SecretStore
  permissions: PermissionService
  apps: AppRegistry
  spotify: SpotifyService
  youtube: YouTubeService
  editor: EditorService
  memory: MemoryService
  conversations: ConversationRepository
  ui: UiBridge
}
