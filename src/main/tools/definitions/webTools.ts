import { shell } from 'electron'
import { z } from 'zod'
import { defineTool, deniedMessage, fail, ok } from '../types'

const SITES: Record<string, string> = {
  youtube: 'https://www.youtube.com/',
  google: 'https://www.google.com/',
  gmail: 'https://mail.google.com/',
  github: 'https://github.com/',
  twitter: 'https://x.com/',
  x: 'https://x.com/',
  reddit: 'https://www.reddit.com/',
  wikipedia: 'https://es.wikipedia.org/',
  netflix: 'https://www.netflix.com/',
  twitch: 'https://www.twitch.tv/',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  amazon: 'https://www.amazon.es/',
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/',
  maps: 'https://www.google.com/maps',
  'google maps': 'https://www.google.com/maps',
  drive: 'https://drive.google.com/',
  outlook: 'https://outlook.live.com/'
}

/** Normaliza y valida una URL web. Sólo se permiten http(s). */
export function normalizeUrl(input: string): string | null {
  const trimmed = input.trim()
  const site = SITES[trimmed.toLowerCase()]
  if (site) return site
  let candidate = trimmed
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    if (!/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(candidate)) return null
    candidate = `https://${candidate}`
  }
  try {
    const u = new URL(candidate)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (u.username || u.password) return null
    return u.toString()
  } catch {
    return null
  }
}

export const openUrl = defineTool({
  name: 'open_website',
  description:
    'Abre una página web en el navegador predeterminado. Acepta una URL (https://…), un dominio (ejemplo.com) o un sitio conocido (youtube, gmail, github, wikipedia, netflix, twitch…).',
  schema: z.object({ url: z.string().min(1).max(2000) }).strict(),
  label: (i) => `Abriendo ${i.url}`,
  async execute(input, ctx) {
    const url = normalizeUrl(input.url)
    if (!url) return fail('Esa dirección web no es válida (sólo se permiten enlaces http/https).')
    const auth = await ctx.authorize({
      category: 'open_url',
      action: 'open_url',
      target: url,
      title: 'Abrir página web',
      description: `Eduardo quiere abrir ${new URL(url).hostname} en tu navegador.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    await shell.openExternal(url)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Abierto ${url} en el navegador.`)
  }
})

export const webSearch = defineTool({
  name: 'web_search_in_browser',
  description: 'Abre una búsqueda de Google en el navegador del usuario con el texto indicado.',
  schema: z.object({ query: z.string().min(1).max(300) }).strict(),
  label: (i) => `Buscando "${i.query}" en internet`,
  async execute(input, ctx) {
    const url = `https://www.google.com/search?q=${encodeURIComponent(input.query)}`
    const auth = await ctx.authorize({
      category: 'open_url',
      action: 'web_search',
      target: url,
      title: 'Buscar en internet',
      description: `Eduardo quiere buscar "${input.query}" en Google.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    await shell.openExternal(url)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Búsqueda de "${input.query}" abierta en el navegador.`)
  }
})
