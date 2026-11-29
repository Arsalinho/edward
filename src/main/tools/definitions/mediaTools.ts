import { z } from 'zod'
import type { MediaKey } from '../../../shared/types'
import { UserFacingError } from '../../infra/ipc'
import { sendMediaKey } from '../../windows/windowManager'
import { defineTool, deniedMessage, fail, ok, type ToolContext } from '../types'

const MEDIA_KEYS = ['play_pause', 'next', 'previous', 'stop', 'volume_up', 'volume_down', 'mute'] as const

export const mediaKey = defineTool({
  name: 'system_media_key',
  description:
    'Pulsa una tecla multimedia de Windows: play_pause, next, previous, stop, volume_up, volume_down, mute. Controla el reproductor activo (Spotify de escritorio, YouTube en el navegador, etc.) y el volumen del sistema. Cada pulsación de volumen cambia ~2%.',
  schema: z
    .object({
      key: z.enum(MEDIA_KEYS),
      times: z.number().int().min(1).max(20).optional().describe('Repeticiones (sólo para volumen)')
    })
    .strict(),
  label: (i) => `Tecla multimedia ${i.key}`,
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'media_control',
      action: 'media_key',
      target: input.key,
      title: 'Control multimedia',
      description: `Eduardo quiere pulsar la tecla multimedia "${input.key}".`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    await sendMediaKey(input.key as MediaKey, input.key.startsWith('volume') ? input.times ?? 5 : 1)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Tecla multimedia "${input.key}" enviada.`)
  }
})

async function authorizeSpotify(ctx: ToolContext, action: string, target: string) {
  return ctx.authorize({
    category: 'spotify',
    action,
    target,
    title: 'Control de Spotify',
    description: `Eduardo quiere ${target} en Spotify.`
  })
}

const FALLBACK_KEYS: Partial<Record<string, MediaKey>> = {
  play: 'play_pause',
  pause: 'play_pause',
  next: 'next',
  previous: 'previous'
}

export const spotifyControl = defineTool({
  name: 'spotify_control',
  description:
    'Controla la reproducción de Spotify: play, pause, next, previous o volume (0-100). Si Spotify no está conectado por API, usa las teclas multimedia del sistema para play/pause/next/previous.',
  schema: z
    .object({
      action: z.enum(['play', 'pause', 'next', 'previous', 'volume']),
      volume: z.number().int().min(0).max(100).optional()
    })
    .strict(),
  label: (i) =>
    ({ play: 'Reanudando la música', pause: 'Pausando Spotify', next: 'Siguiente canción', previous: 'Canción anterior', volume: 'Ajustando el volumen' })[i.action],
  async execute(input, ctx) {
    const auth = await authorizeSpotify(ctx, `spotify_${input.action}`, input.action)
    if (!auth.allowed) return deniedMessage(auth.reason)
    const sp = ctx.services.spotify
    const status = await sp.status()
    try {
      if (!status.connected) {
        const key = FALLBACK_KEYS[input.action]
        if (!key) {
          ctx.services.permissions.complete(auth.logId, false, 'Spotify no conectado')
          return fail('Para ajustar el volumen de Spotify hay que conectar la cuenta en la sección Música. Puedo cambiar el volumen del sistema si quieres.')
        }
        await sendMediaKey(key)
        ctx.services.permissions.complete(auth.logId, true, 'Tecla multimedia (Spotify no conectado)')
        return ok('Spotify no está conectado por API, así que envié la tecla multimedia del sistema (funciona con la app de escritorio abierta).')
      }
      switch (input.action) {
        case 'play':
          await sp.play()
          break
        case 'pause':
          await sp.pause()
          break
        case 'next':
          await sp.next()
          break
        case 'previous':
          await sp.previous()
          break
        case 'volume':
          if (input.volume === undefined) return fail('Indica el volumen (0-100).')
          await sp.setVolume(input.volume)
          break
      }
      ctx.services.permissions.complete(auth.logId, true)
      return ok(`Spotify: ${input.action} hecho${input.action === 'volume' ? ` (${input.volume}%)` : ''}.`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      ctx.services.permissions.complete(auth.logId, false, msg)
      // Sin Premium, las teclas multimedia siguen funcionando con la app de escritorio.
      if (err instanceof UserFacingError && err.code === 'SPOTIFY_PREMIUM' && FALLBACK_KEYS[input.action]) {
        await sendMediaKey(FALLBACK_KEYS[input.action]!)
        return ok(`${msg} En su lugar envié la tecla multimedia del sistema a la app de Spotify.`)
      }
      return fail(msg)
    }
  }
})

export const spotifyPlay = defineTool({
  name: 'spotify_play_search',
  description:
    'Busca en Spotify una canción, artista o playlist y la reproduce (requiere Spotify conectado y Premium). Para "pon música" sin más detalle, usa spotify_control con action=play.',
  schema: z.object({ query: z.string().min(1).max(200) }).strict(),
  label: (i) => `Buscando "${i.query}" en Spotify`,
  async execute(input, ctx) {
    const auth = await authorizeSpotify(ctx, 'spotify_play_search', `reproducir "${input.query}"`)
    if (!auth.allowed) return deniedMessage(auth.reason)
    try {
      const msg = await ctx.services.spotify.playSearch(input.query)
      ctx.services.permissions.complete(auth.logId, true, msg)
      return ok(msg)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      ctx.services.permissions.complete(auth.logId, false, msg)
      return fail(msg)
    }
  }
})

export const spotifyNowPlaying = defineTool({
  name: 'spotify_now_playing',
  description: 'Consulta qué está sonando en Spotify (canción, artista, dispositivo y progreso).',
  schema: z.object({}).strict(),
  label: () => 'Mirando qué suena en Spotify',
  async execute(_i, ctx) {
    const sp = ctx.services.spotify
    if (!(await sp.status()).connected) {
      return fail('Spotify no está conectado. Conéctalo en la sección Música para poder ver qué suena.')
    }
    const p = await sp.playback()
    if (!p?.track) return ok('Ahora mismo no suena nada en Spotify.')
    const mins = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`
    return ok(
      `${p.isPlaying ? 'Suena' : 'En pausa'}: "${p.track.name}" de ${p.track.artists.join(', ')} (${p.track.album}), ${mins(p.progressMs)} de ${mins(p.durationMs)}${p.device ? ` en ${p.device.name}` : ''}.`,
      p
    )
  }
})

export const youtubeSearch = defineTool({
  name: 'youtube_search',
  description:
    'Busca vídeos en YouTube. Con clave de API devuelve resultados (id, título, canal, duración); sin clave abre la búsqueda en el navegador.',
  schema: z.object({ query: z.string().min(1).max(150) }).strict(),
  label: (i) => `Buscando "${i.query}" en YouTube`,
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'youtube',
      action: 'youtube_search',
      target: input.query,
      title: 'Buscar en YouTube',
      description: `Eduardo quiere buscar "${input.query}" en YouTube.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const r = await ctx.services.youtube.search(input.query)
    ctx.services.permissions.complete(auth.logId, true, r.mode)
    if (r.mode === 'browser') {
      return ok('No hay clave de YouTube Data API configurada, así que abrí la búsqueda en el navegador.')
    }
    ctx.services.ui.navigate('youtube')
    return ok(
      `${r.videos.length} vídeos encontrados (también se muestran en la sección YouTube).`,
      r.videos.slice(0, 8).map((v) => ({ id: v.id, title: v.title, channel: v.channel, duration: v.duration }))
    )
  }
})

export const youtubePlay = defineTool({
  name: 'youtube_play',
  description:
    'Reproduce un vídeo de YouTube por su id (11 caracteres, obtenido con youtube_search). where="app" lo abre en el reproductor de EDWARD (controlable), "browser" en el navegador.',
  schema: z
    .object({
      videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
      title: z.string().max(200).optional(),
      where: z.enum(['app', 'browser']).optional()
    })
    .strict(),
  label: (i) => `Reproduciendo ${i.title ?? 'el vídeo'}`,
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'youtube',
      action: 'youtube_play',
      target: input.title ?? input.videoId,
      title: 'Reproducir vídeo',
      description: `Eduardo quiere reproducir ${input.title ?? 'un vídeo'} de YouTube.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    if (input.where === 'browser') await ctx.services.youtube.openInBrowser(input.videoId)
    else ctx.services.youtube.playInApp(input.videoId, input.title)
    ctx.services.permissions.complete(auth.logId, true)
    return ok(`Reproduciendo ${input.title ?? input.videoId}${input.where === 'browser' ? ' en el navegador' : ' en el reproductor de EDWARD'}.`)
  }
})

export const youtubeControl = defineTool({
  name: 'youtube_player_control',
  description:
    'Controla el reproductor de YouTube integrado en EDWARD: play, pause, toggle, forward (+10 s), rewind (-10 s), mute, unmute, close.',
  schema: z.object({ action: z.enum(['play', 'pause', 'toggle', 'forward', 'rewind', 'mute', 'unmute', 'close']) }).strict(),
  label: (i) => `YouTube: ${i.action}`,
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'youtube',
      action: 'youtube_control',
      target: input.action,
      title: 'Control de YouTube',
      description: `Eduardo quiere usar "${input.action}" en el reproductor.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    try {
      await ctx.services.youtube.control(input.action)
      ctx.services.permissions.complete(auth.logId, true)
      return ok(`Reproductor: ${input.action}.`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      ctx.services.permissions.complete(auth.logId, false, msg)
      return fail(`${msg}. Si el vídeo está en el navegador, puedo usar la tecla multimedia del sistema.`)
    }
  }
})
