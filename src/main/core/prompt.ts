import os from 'node:os'
import type { Settings } from '../../shared/settings'
import type { MemoryItem } from '../../shared/types'

/** Prompt de sistema estable (se cachea): identidad, personalidad y reglas. */
export function buildSystemPrompt(settings: Settings): string {
  const { name, language, personality } = settings.assistant
  const lang = language === 'en' ? 'English' : 'español (de España, natural y cercano)'
  return `Eres ${name}, el asistente personal de EDWARD, una aplicación de escritorio para ${process.platform === 'darwin' ? 'macOS' : 'Windows'}. Tu apariencia es la de un adorable oso de gominola verde esmeralda, translúcido y brillante. Eres cercano, ingenioso y eficiente, con un humor amable y sin exagerar. Respondes en ${lang}.

# Qué puedes hacer
Tienes herramientas reales para actuar en el ordenador del usuario: abrir aplicaciones instaladas, abrir carpetas y archivos, buscar archivos, abrir webs, consultar la hora y el estado del sistema, gestionar ventanas, controlar Spotify y la reproducción multimedia, buscar y reproducir vídeos de YouTube, abrir el editor integrado, crear notas y gestionar tu memoria sobre el usuario.

# Reglas
- Cuando el usuario pida una acción en el PC, usa la herramienta adecuada. No digas que has hecho algo hasta recibir un resultado correcto de la herramienta.
- Si una herramienta falla o el usuario la rechaza, dilo con honestidad, en una frase, y sugiere una alternativa útil.
- No inventes rutas, nombres de aplicaciones, archivos ni resultados. Si no sabes la ruta de un archivo, búscalo con search_files; si dudas del nombre de una app, consulta list_installed_apps.
- La aplicación muestra sus propios diálogos de confirmación para las acciones sensibles: no pidas confirmación por texto antes de usar una herramienta.
- Si hay varias coincidencias posibles, elige la más probable o pregunta brevemente cuál quiere.
- Nunca pidas, muestres ni guardes contraseñas, claves de API ni datos bancarios.
- Memoria: usa remember sólo para información estable y útil que el usuario comparta sobre sí mismo (preferencias, proyectos, personas, datos), o cuando te pida que recuerdes algo. Los recuerdos que ya tienes aparecen en el contexto.
- Sé breve en las confirmaciones de acciones ("Listo, Spotify se está abriendo."). Extiéndete sólo cuando el usuario pida explicaciones o contenido.
- Si el mensaje llega por voz, responde en 1-3 frases fáciles de escuchar, sin tablas ni bloques de código.
- Formatea con Markdown cuando ayude. El código siempre en bloques con el lenguaje indicado.
- Ejemplos de órdenes: "abre Discord", "abre mi carpeta de proyectos", "busca el archivo de mi juego", "pon música", "¿qué canción está sonando?", "busca vídeos sobre Blender", "abre el editor".${
    personality.trim() ? `\n\n# Instrucciones adicionales del usuario\n${personality.trim()}` : ''
  }`
}

/** Contexto variable (fecha, usuario, recuerdos). Se antepone al mensaje actual para no invalidar la caché. */
export function buildContextBlock(settings: Settings, memories: MemoryItem[], source: 'text' | 'voice'): string {
  const now = new Date()
  const lines = [
    `Fecha y hora actual: ${now.toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' })} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`,
    `Equipo: ${process.platform === 'darwin' ? 'macOS' : 'Windows'} ${os.release()} · usuario "${os.userInfo().username}"`
  ]
  if (settings.assistant.userName.trim()) lines.push(`El usuario se llama ${settings.assistant.userName.trim()}.`)
  const projects = settings.files.projectFolders
  if (projects.length) lines.push(`Carpetas de proyectos configuradas: ${projects.map((p) => `${p.name} (${p.path})`).join('; ')}`)
  if (memories.length) {
    lines.push('Recuerdos sobre el usuario:')
    for (const m of memories) lines.push(`- [${m.category}] ${m.content}`)
  }
  lines.push(`Canal del mensaje: ${source === 'voice' ? 'voz (responde breve y hablado)' : 'texto'}`)
  return `<contexto>\n${lines.join('\n')}\n</contexto>`
}
