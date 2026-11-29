import {
  Brain,
  Camera,
  Code2,
  MessageCircle,
  MonitorCog,
  MonitorPlay,
  Music2,
  Settings2,
  Sparkles,
  type LucideIcon
} from 'lucide-react'
import type { NavigationTarget } from '@shared/types'

export interface NavItem {
  id: NavigationTarget
  label: string
  icon: LucideIcon
  shortcut?: string
  description: string
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Inicio', icon: Sparkles, shortcut: 'Ctrl+1', description: 'Tu panel con Eduardo' },
  { id: 'chat', label: 'Chat', icon: MessageCircle, shortcut: 'Ctrl+2', description: 'Conversa con Eduardo' },
  { id: 'editor', label: 'Editor', icon: Code2, shortcut: 'Ctrl+3', description: 'Documentos, notas y código' },
  { id: 'system', label: 'Sistema', icon: MonitorCog, shortcut: 'Ctrl+4', description: 'Apps, archivos y ventanas' },
  { id: 'spotify', label: 'Música', icon: Music2, shortcut: 'Ctrl+5', description: 'Spotify' },
  { id: 'youtube', label: 'YouTube', icon: MonitorPlay, shortcut: 'Ctrl+6', description: 'Buscar y ver vídeos' },
  { id: 'camera', label: 'Cámara', icon: Camera, shortcut: 'Ctrl+7', description: 'Vista previa de webcam' },
  { id: 'memory', label: 'Memoria', icon: Brain, shortcut: 'Ctrl+8', description: 'Lo que Eduardo recuerda' },
  { id: 'settings', label: 'Ajustes', icon: Settings2, shortcut: 'Ctrl+,', description: 'Configuración de EDWARD' }
]

export const NAV_BY_ID = Object.fromEntries(NAV_ITEMS.map((i) => [i.id, i])) as Record<NavigationTarget, NavItem>
