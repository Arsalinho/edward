import type { BrowserWindow } from 'electron'
import type { AppInfo } from '../../shared/types'
import type { Services } from '../app/services'
import type { Assistant } from '../core/assistant'
import type { AssistantStateManager } from '../core/assistantState'
import type { VoiceService } from '../voice/voiceService'
import type { WakeWindow } from '../voice/wakeWindow'

export interface IpcDeps {
  services: Services
  assistant: Assistant
  state: AssistantStateManager
  voice: VoiceService
  wake: WakeWindow
  getWindow(): BrowserWindow | null
  appInfo(): AppInfo
  systemNotify(title: string, body: string): void
}
