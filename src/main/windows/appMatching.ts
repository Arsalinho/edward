import type { AppEntry } from '../../shared/types'
import { matchScore, normalizeText } from '../../shared/text'

/** Alias habituales → nombres con los que Windows suele registrar la app. */
export const BUILTIN_ALIASES: Record<string, string[]> = {
  navegador: ['Google Chrome', 'Microsoft Edge', 'Firefox', 'Brave', 'Opera', 'Opera GX', 'Safari'],
  // Nombres de macOS (los paquetes .app usan el nombre en inglés)
  finder: ['Finder'],
  safari: ['Safari'],
  'editor de texto': ['TextEdit', 'Bloc de notas', 'Notepad'],
  'preferencias del sistema': ['System Settings', 'System Preferences', 'Configuración'],
  'ajustes del sistema': ['System Settings', 'System Preferences', 'Configuración'],
  'monitor de actividad': ['Activity Monitor', 'Administrador de tareas'],
  musica: ['Music', 'Spotify'],
  mensajes: ['Messages'],
  notas: ['Notes'],
  chrome: ['Google Chrome'],
  edge: ['Microsoft Edge'],
  firefox: ['Firefox', 'Mozilla Firefox'],
  'vs code': ['Visual Studio Code'],
  vscode: ['Visual Studio Code'],
  code: ['Visual Studio Code'],
  'visual studio': ['Visual Studio 2022', 'Visual Studio 2026', 'Visual Studio'],
  explorador: ['Explorador de archivos', 'File Explorer', 'Finder'],
  archivos: ['Explorador de archivos', 'File Explorer', 'Finder'],
  terminal: ['Terminal', 'Windows Terminal', 'Símbolo del sistema', 'Command Prompt'],
  consola: ['Terminal', 'Windows PowerShell', 'Símbolo del sistema'],
  cmd: ['Símbolo del sistema', 'Command Prompt'],
  powershell: ['Windows PowerShell', 'PowerShell 7'],
  'bloc de notas': ['Bloc de notas', 'Notepad'],
  notepad: ['Bloc de notas', 'Notepad'],
  calculadora: ['Calculadora', 'Calculator'],
  calculator: ['Calculadora', 'Calculator'],
  configuracion: ['Configuración', 'Settings', 'System Settings'],
  ajustes: ['Configuración', 'Settings', 'System Settings'],
  settings: ['Configuración', 'Settings', 'System Settings'],
  'administrador de tareas': ['Administrador de tareas', 'Task Manager'],
  'task manager': ['Administrador de tareas', 'Task Manager'],
  paint: ['Paint'],
  fotos: ['Fotos', 'Photos'],
  camara: ['Cámara', 'Camera'],
  correo: ['Outlook', 'Outlook (new)', 'Correo', 'Mail'],
  word: ['Word'],
  excel: ['Excel'],
  powerpoint: ['PowerPoint'],
  teams: ['Microsoft Teams', 'Teams'],
  obs: ['OBS Studio'],
  unity: ['Unity Hub', 'Unity'],
  whatsapp: ['WhatsApp'],
  epic: ['Epic Games Launcher'],
  'epic games': ['Epic Games Launcher'],
  'xbox': ['Xbox']
}

export interface AppMatch {
  app: AppEntry
  score: number
}

/** Ordena las apps registradas por similitud con la consulta del usuario. */
export function rankApps(query: string, apps: AppEntry[]): AppMatch[] {
  const q = normalizeText(query).replace(/^(la |el |mi |the )/, '')
  if (!q) return []
  const builtin = BUILTIN_ALIASES[q] ?? []
  const results: AppMatch[] = []
  for (const app of apps) {
    let score = matchScore(q, app.name)
    for (const alias of app.aliases) score = Math.max(score, matchScore(q, alias) * 0.99)
    const builtinIdx = builtin.findIndex((b) => normalizeText(b) === normalizeText(app.name))
    if (builtinIdx >= 0) score = Math.max(score, 0.95 - builtinIdx * 0.01)
    // Ligero sesgo hacia las apps más usadas para desempatar.
    if (score > 0) score += Math.min(app.launchCount, 50) / 5000
    if (score >= 0.6) results.push({ app, score })
  }
  return results.sort((a, b) => b.score - a.score)
}

/** Devuelve la mejor coincidencia si es suficientemente fiable. */
export function resolveApp(query: string, apps: AppEntry[]): { best?: AppEntry; alternatives: AppEntry[] } {
  const ranked = rankApps(query, apps).filter((m) => m.app.status !== 'blocked' || m.score >= 0.9)
  if (!ranked.length) return { alternatives: [] }
  const [first, ...rest] = ranked
  if (first.score < 0.7) return { alternatives: ranked.slice(0, 5).map((m) => m.app) }
  return { best: first.app, alternatives: rest.slice(0, 4).map((m) => m.app) }
}

const NOISE = /(uninstall|desinstalar|readme|léame|leame|help|ayuda|documentation|documentación|manual|website|sitio web|license|licencia|release notes|changelog)/i
const NOISE_TARGET = /\.(url|chm|txt|pdf|html?|rtf|md)$/i

/** Filtra entradas del menú Inicio que no son aplicaciones (desinstaladores, documentos…). */
export function isLaunchableStartEntry(name: string, appId: string): boolean {
  if (!name || !appId) return false
  if (NOISE.test(name)) return false
  if (NOISE_TARGET.test(appId)) return false
  if (/^https?:\/\//i.test(appId)) return false
  return true
}
