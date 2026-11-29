import { z } from 'zod'
import type { NavigationTarget } from '../../../shared/types'
import { formatBytes, matchScore } from '../../../shared/text'
import { getSystemInfo } from '../../windows/systemInfo'
import { closeWindow, focusWindow, listWindows, minimizeWindow } from '../../windows/windowManager'
import { defineTool, deniedMessage, fail, ok } from '../types'

export const getDateTime = defineTool({
  name: 'get_datetime',
  description: 'Devuelve la fecha y hora actuales del ordenador del usuario, con su zona horaria.',
  schema: z.object({}).strict(),
  label: () => 'Consultando la hora',
  async execute() {
    const now = new Date()
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    const date = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    const time = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    return ok(`Son las ${time} del ${date}.`, { iso: now.toISOString(), timezone: tz })
  }
})

export const getSystemInfoTool = defineTool({
  name: 'get_system_info',
  description: 'Consulta información básica del PC: CPU, uso de memoria, discos, batería, tiempo encendido y versión de Windows.',
  schema: z.object({}).strict(),
  label: () => 'Leyendo el estado del sistema',
  async execute(_input, ctx) {
    const auth = await ctx.authorize({
      category: 'system_info',
      action: 'system_info',
      target: 'Información del sistema',
      title: 'Consultar información del sistema',
      description: 'Eduardo quiere leer el estado de tu PC (CPU, memoria, discos).'
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const info = await getSystemInfo()
    ctx.services.permissions.complete(auth.logId, true)
    const used = info.totalMemory - info.freeMemory
    const disks = info.disks.map((d) => `${d.mount} ${formatBytes(d.free)} libres de ${formatBytes(d.total)}`).join('; ')
    return ok(
      `CPU ${info.cpuModel} (${info.cpuCores} hilos) al ${info.cpuLoadPercent}%. Memoria: ${formatBytes(used)} de ${formatBytes(info.totalMemory)}. Discos: ${disks}.${info.battery ? ` Batería: ${info.battery.percent}%${info.battery.charging ? ' (cargando)' : ''}.` : ''}`,
      info
    )
  }
})

const SECTIONS = ['home', 'chat', 'editor', 'system', 'spotify', 'youtube', 'camera', 'memory', 'settings'] as const

export const navigate = defineTool({
  name: 'open_edward_section',
  description:
    'Abre una sección de la interfaz de EDWARD: home (inicio), chat, editor, system (Windows/apps), spotify (música), youtube, camera, memory, settings.',
  schema: z.object({ section: z.enum(SECTIONS) }).strict(),
  label: (i) => `Abriendo la sección ${i.section}`,
  async execute(input, ctx) {
    ctx.services.ui.navigate(input.section as NavigationTarget)
    return ok(`Sección ${input.section} abierta.`)
  }
})

export const listOpenWindows = defineTool({
  name: 'list_open_windows',
  description: 'Lista las ventanas abiertas en Windows (proceso, título y PID).',
  schema: z.object({}).strict(),
  label: () => 'Revisando las ventanas abiertas',
  async execute() {
    const wins = await listWindows()
    return ok(`Hay ${wins.length} ventanas abiertas.`, wins.slice(0, 40))
  }
})

const windowTarget = z
  .object({
    query: z.string().min(1).max(120).describe('Nombre de la aplicación o parte del título de la ventana')
  })
  .strict()

async function findWindow(query: string) {
  const wins = await listWindows()
  const ranked = wins
    .map((w) => ({ w, s: Math.max(matchScore(query, w.processName), matchScore(query, w.title)) }))
    .filter((x) => x.s >= 0.6)
    .sort((a, b) => b.s - a.s)
  return ranked[0]?.w
}

export const focusWindowTool = defineTool({
  name: 'focus_window',
  description: 'Trae al frente una ventana abierta (restaurándola si estaba minimizada).',
  schema: windowTarget,
  label: (i) => `Mostrando ${i.query}`,
  async execute(input, ctx) {
    const win = await findWindow(input.query)
    if (!win) return fail(`No encontré ninguna ventana abierta que coincida con "${input.query}".`)
    const auth = await ctx.authorize({
      category: 'window_control',
      action: 'focus_window',
      target: `${win.processName} — ${win.title}`,
      title: 'Traer ventana al frente',
      description: `Eduardo quiere mostrar la ventana "${win.title}".`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    await focusWindow(win.pid)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Ventana "${win.title}" al frente.`)
  }
})

export const minimizeWindowTool = defineTool({
  name: 'minimize_window',
  description: 'Minimiza una ventana abierta.',
  schema: windowTarget,
  label: (i) => `Minimizando ${i.query}`,
  async execute(input, ctx) {
    const win = await findWindow(input.query)
    if (!win) return fail(`No encontré ninguna ventana que coincida con "${input.query}".`)
    const auth = await ctx.authorize({
      category: 'window_control',
      action: 'minimize_window',
      target: `${win.processName} — ${win.title}`,
      title: 'Minimizar ventana',
      description: `Eduardo quiere minimizar "${win.title}".`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    await minimizeWindow(win.pid)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Ventana "${win.title}" minimizada.`)
  }
})

export const closeWindowTool = defineTool({
  name: 'close_app_window',
  description:
    'Pide a una aplicación que cierre su ventana principal (como pulsar la X; la app puede pedir guardar). Requiere confirmación del usuario.',
  schema: windowTarget,
  label: (i) => `Cerrando ${i.query}`,
  async execute(input, ctx) {
    const win = await findWindow(input.query)
    if (!win) return fail(`No encontré ninguna ventana que coincida con "${input.query}".`)
    const auth = await ctx.authorize({
      category: 'close_app',
      action: 'close_window',
      target: `${win.processName} — ${win.title}`,
      title: `¿Cerrar ${win.processName}?`,
      description: `Eduardo quiere cerrar la ventana "${win.title}". Si tiene cambios sin guardar, la aplicación te preguntará.`,
      forceConfirm: true,
      allowRemember: false
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    await closeWindow(win.pid)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Se pidió a ${win.processName} que se cierre.`)
  }
})
