import { z } from 'zod'
import { defineTool, deniedMessage, fail, ok } from '../types'

export const listApps = defineTool({
  name: 'list_installed_apps',
  description:
    'Busca entre las aplicaciones instaladas detectadas en Windows. Úsala para comprobar si existe una app antes de abrirla o cuando el nombre sea ambiguo.',
  schema: z.object({ query: z.string().max(80).optional().describe('Filtro por nombre (opcional)') }).strict(),
  label: () => 'Consultando aplicaciones instaladas',
  async execute(input, ctx) {
    const apps = ctx.services.apps
    if (!apps.list().length) await apps.scan(true)
    const list = input.query ? apps.resolve(input.query) : { best: undefined, alternatives: apps.list().slice(0, 60) }
    const items = [list.best, ...list.alternatives].filter(Boolean).map((a) => ({ name: a!.name, status: a!.status }))
    return ok(`${items.length} aplicaciones encontradas.`, items)
  }
})

export const openApp = defineTool({
  name: 'open_app',
  description:
    'Abre una aplicación instalada en Windows por su nombre (p. ej. "Spotify", "Discord", "Visual Studio Code", "calculadora"). Las apps no autorizadas piden confirmación al usuario.',
  schema: z.object({ name: z.string().min(1).max(80).describe('Nombre de la aplicación') }).strict(),
  label: (i) => `Abriendo ${i.name}`,
  async execute(input, ctx) {
    const registry = ctx.services.apps
    let match = registry.resolve(input.name)
    if (!match.best) {
      await registry.scan(true)
      match = registry.resolve(input.name)
    }
    const app = match.best
    if (!app) {
      const suggestions = match.alternatives.map((a) => a.name)
      return fail(
        `No encontré ninguna aplicación instalada llamada "${input.name}".${suggestions.length ? ` Quizá: ${suggestions.join(', ')}.` : ''} Puedes añadirla manualmente en la sección Sistema.`,
        { suggestions }
      )
    }
    if (app.status === 'blocked') return fail(`${app.name} está bloqueada en los permisos de EDWARD.`)
    const auth = await ctx.authorize({
      category: 'launch_app',
      action: 'launch_app',
      target: app.name,
      title: app.status === 'pending' ? `¿Autorizar ${app.name}?` : `Abrir ${app.name}`,
      description:
        app.status === 'pending'
          ? `Eduardo quiere abrir ${app.name}. Es la primera vez: puedes permitirlo una vez o autorizar la aplicación para siempre.`
          : `Eduardo quiere abrir ${app.name}.`,
      forceConfirm: app.status === 'pending',
      onRemember: () => registry.setStatus(app.id, 'authorized')
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    try {
      await registry.launch(app.id)
      ctx.services.permissions.complete(auth.logId, true)
      return ok(`${app.name} se está abriendo.`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      ctx.services.permissions.complete(auth.logId, false, msg)
      return fail(msg)
    }
  }
})
