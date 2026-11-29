import http from 'node:http'
import { shell } from 'electron'
import type { SpotifyDevice, SpotifyPlayback, SpotifyStatus } from '../../../shared/types'
import type { SecretStore } from '../../settings/secretStore'
import type { SettingsService } from '../../settings/settingsService'
import { UserFacingError } from '../../infra/ipc'
import { createLogger } from '../../infra/logger'
import { createCodeChallenge, createCodeVerifier, createState } from './pkce'

const log = createLogger('spotify')

export const SPOTIFY_REDIRECT_PORT = 43821
export const SPOTIFY_REDIRECT_URI = `http://127.0.0.1:${SPOTIFY_REDIRECT_PORT}/callback`
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-read-private'
]
const TOKEN_KEY = 'spotify_tokens'
const API = 'https://api.spotify.com/v1'

interface Tokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
  scope: string
}

interface SpotifyApiDevice {
  id: string | null
  name: string
  type: string
  is_active: boolean
  volume_percent: number | null
  supports_volume?: boolean
}

const mapDevice = (d: SpotifyApiDevice): SpotifyDevice => ({
  id: d.id ?? '',
  name: d.name,
  type: d.type,
  isActive: d.is_active,
  volumePercent: d.volume_percent,
  supportsVolume: d.supports_volume ?? d.volume_percent !== null
})

const PAGE = (title: string, body: string) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#0b0f0e;color:#e7fff4;font-family:Segoe UI,sans-serif}
.card{padding:40px 48px;border-radius:24px;background:rgba(16,217,138,.08);border:1px solid rgba(16,217,138,.35);text-align:center}
h1{color:#10d98a;margin:0 0 8px}</style></head><body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`

/**
 * Integración real con la Web API de Spotify (OAuth 2.0 Authorization Code + PKCE).
 * El control de reproducción requiere Spotify Premium y un dispositivo activo:
 * estos casos se comunican tal cual al usuario, nunca se simulan.
 */
export class SpotifyService {
  private me: SpotifyStatus['user']
  private authInProgress: Promise<SpotifyStatus> | null = null

  constructor(
    private readonly settings: SettingsService,
    private readonly secrets: SecretStore,
    private readonly onChange: (s: SpotifyStatus) => void
  ) {}

  private clientId(): string {
    return this.settings.get().integrations.spotifyClientId.trim()
  }

  private tokens(): Tokens | undefined {
    return this.secrets.getJson<Tokens>(TOKEN_KEY)
  }

  async status(): Promise<SpotifyStatus> {
    const configured = this.clientId().length > 0
    const connected = configured && !!this.tokens()
    if (connected && !this.me) {
      try {
        const me = await this.request<{ display_name: string; product: string }>('GET', '/me')
        this.me = { displayName: me?.display_name ?? 'Spotify', product: me?.product ?? 'unknown' }
      } catch (err) {
        log.warn('No se pudo leer el perfil de Spotify', err)
      }
    }
    return { configured, connected, user: connected ? this.me : undefined, redirectUri: SPOTIFY_REDIRECT_URI }
  }

  /** Inicia el flujo OAuth en el navegador del sistema y espera la redirección local. */
  connect(): Promise<SpotifyStatus> {
    if (this.authInProgress) return this.authInProgress
    const clientId = this.clientId()
    if (!clientId) {
      throw new UserFacingError('Configura primero el Client ID de tu app de Spotify en Ajustes → Integraciones')
    }
    this.authInProgress = this.runAuthFlow(clientId).finally(() => {
      this.authInProgress = null
    })
    return this.authInProgress
  }

  private runAuthFlow(clientId: string): Promise<SpotifyStatus> {
    const verifier = createCodeVerifier()
    const state = createState()
    const url = new URL('https://accounts.spotify.com/authorize')
    url.search = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: SPOTIFY_REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge: createCodeChallenge(verifier),
      scope: SCOPES.join(' '),
      state
    }).toString()

    return new Promise<SpotifyStatus>((resolve, reject) => {
      let settled = false
      const server = http.createServer(async (req, res) => {
        const reqUrl = new URL(req.url ?? '/', SPOTIFY_REDIRECT_URI)
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404).end()
          return
        }
        const finish = (ok: boolean, msg: string) => {
          res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(PAGE(ok ? 'Spotify conectado' : 'No se pudo conectar', msg))
        }
        try {
          if (reqUrl.searchParams.get('state') !== state) throw new UserFacingError('Respuesta OAuth inválida (state)')
          const error = reqUrl.searchParams.get('error')
          if (error) throw new UserFacingError(error === 'access_denied' ? 'Acceso denegado en Spotify' : error)
          const code = reqUrl.searchParams.get('code')
          if (!code) throw new UserFacingError('Spotify no devolvió el código de autorización')
          await this.exchange({
            grant_type: 'authorization_code',
            code,
            redirect_uri: SPOTIFY_REDIRECT_URI,
            client_id: clientId,
            code_verifier: verifier
          })
          this.me = undefined
          finish(true, 'Ya puedes volver a EDWARD.')
          settled = true
          const status = await this.status()
          this.onChange(status)
          resolve(status)
        } catch (err) {
          finish(false, err instanceof Error ? err.message : 'Error desconocido')
          settled = true
          reject(err)
        } finally {
          setTimeout(() => server.close(), 500)
        }
      })
      server.on('error', (err: NodeJS.ErrnoException) => {
        reject(
          new UserFacingError(
            err.code === 'EADDRINUSE'
              ? `El puerto ${SPOTIFY_REDIRECT_PORT} está ocupado. Cierra la aplicación que lo usa e inténtalo de nuevo.`
              : 'No se pudo iniciar el servidor local de autorización'
          )
        )
      })
      server.listen(SPOTIFY_REDIRECT_PORT, '127.0.0.1', () => {
        void shell.openExternal(url.toString())
      })
      setTimeout(() => {
        if (!settled) {
          server.close()
          reject(new UserFacingError('Tiempo de espera agotado para la autorización de Spotify'))
        }
      }, 180_000)
    })
  }

  private async exchange(params: Record<string, string>): Promise<Tokens> {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params)
    })
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string
      refresh_token?: string
      expires_in?: number
      scope?: string
      error_description?: string
      error?: string
    }
    if (!res.ok || !body.access_token) {
      throw new UserFacingError(`Spotify rechazó la autorización: ${body.error_description ?? body.error ?? res.status}`)
    }
    const previous = this.tokens()
    const tokens: Tokens = {
      accessToken: body.access_token,
      refreshToken: body.refresh_token ?? previous?.refreshToken ?? '',
      expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 - 60_000,
      scope: body.scope ?? previous?.scope ?? ''
    }
    this.secrets.setJson(TOKEN_KEY, tokens)
    return tokens
  }

  async disconnect(): Promise<SpotifyStatus> {
    this.secrets.delete(TOKEN_KEY)
    this.me = undefined
    const status = await this.status()
    this.onChange(status)
    return status
  }

  private async accessToken(forceRefresh = false): Promise<string> {
    const t = this.tokens()
    if (!t) throw new UserFacingError('Spotify no está conectado. Conéctalo en la sección Música.', 'SPOTIFY_NOT_CONNECTED')
    if (!forceRefresh && Date.now() < t.expiresAt) return t.accessToken
    if (!t.refreshToken) throw new UserFacingError('La sesión de Spotify caducó. Vuelve a conectar.', 'SPOTIFY_NOT_CONNECTED')
    const refreshed = await this.exchange({
      grant_type: 'refresh_token',
      refresh_token: t.refreshToken,
      client_id: this.clientId()
    })
    return refreshed.accessToken
  }

  private async request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T | null> {
    const token = await this.accessToken()
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    })
    if (res.status === 401 && !retried) {
      await this.accessToken(true)
      return this.request<T>(method, path, body, true)
    }
    if (res.status === 429 && !retried) {
      const wait = Math.min(Number(res.headers.get('retry-after') ?? '1'), 5) * 1000
      await new Promise((r) => setTimeout(r, wait))
      return this.request<T>(method, path, body, true)
    }
    if (res.status === 204 || res.status === 202) return null
    const text = await res.text()
    const json = text ? (JSON.parse(text) as unknown) : null
    if (!res.ok) {
      const err = (json as { error?: { message?: string; reason?: string } } | null)?.error
      if (res.status === 403 && (err?.reason === 'PREMIUM_REQUIRED' || /premium/i.test(err?.message ?? ''))) {
        throw new UserFacingError('Controlar la reproducción requiere una cuenta de Spotify Premium.', 'SPOTIFY_PREMIUM')
      }
      if (res.status === 404 && (err?.reason === 'NO_ACTIVE_DEVICE' || /device/i.test(err?.message ?? ''))) {
        throw new UserFacingError(
          'No hay ningún dispositivo de Spotify activo. Abre Spotify en tu PC o móvil y vuelve a intentarlo.',
          'SPOTIFY_NO_DEVICE'
        )
      }
      throw new UserFacingError(`Spotify: ${err?.message ?? `error ${res.status}`}`)
    }
    return json as T
  }

  async playback(): Promise<SpotifyPlayback | null> {
    const p = await this.request<{
      is_playing: boolean
      progress_ms: number | null
      shuffle_state: boolean
      repeat_state: 'off' | 'track' | 'context'
      device: SpotifyApiDevice
      item: {
        id: string
        name: string
        uri: string
        duration_ms: number
        artists?: { name: string }[]
        album?: { name: string; images?: { url: string; width: number }[] }
        show?: { name: string; images?: { url: string }[] }
      } | null
    }>('GET', '/me/player?additional_types=episode')
    if (!p) return null
    const images = p.item?.album?.images ?? p.item?.show?.images ?? []
    return {
      isPlaying: p.is_playing,
      progressMs: p.progress_ms ?? 0,
      durationMs: p.item?.duration_ms ?? 0,
      track: p.item
        ? {
            id: p.item.id,
            name: p.item.name,
            artists: p.item.artists?.map((a) => a.name) ?? (p.item.show ? [p.item.show.name] : []),
            album: p.item.album?.name ?? p.item.show?.name ?? '',
            imageUrl: images[0]?.url,
            uri: p.item.uri
          }
        : undefined,
      device: p.device ? mapDevice(p.device) : undefined,
      shuffle: p.shuffle_state,
      repeat: p.repeat_state,
      fetchedAt: Date.now()
    }
  }

  async devices(): Promise<SpotifyDevice[]> {
    const r = await this.request<{ devices: SpotifyApiDevice[] }>('GET', '/me/player/devices')
    return (r?.devices ?? []).filter((d) => d.id).map(mapDevice)
  }

  /** Ejecuta una orden; si no hay dispositivo activo pero sí disponible, lo activa primero. */
  private async withDevice(fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn()
    } catch (err) {
      if (err instanceof UserFacingError && err.code === 'SPOTIFY_NO_DEVICE') {
        const [first] = await this.devices()
        if (!first) throw err
        await this.transfer(first.id, true)
        await new Promise((r) => setTimeout(r, 600))
        await fn()
        return
      }
      throw err
    }
  }

  play(): Promise<void> {
    return this.withDevice(() => this.request('PUT', '/me/player/play'))
  }

  pause(): Promise<void> {
    return this.withDevice(() => this.request('PUT', '/me/player/pause'))
  }

  next(): Promise<void> {
    return this.withDevice(() => this.request('POST', '/me/player/next'))
  }

  previous(): Promise<void> {
    return this.withDevice(() => this.request('POST', '/me/player/previous'))
  }

  async setVolume(percent: number): Promise<void> {
    const v = Math.round(Math.max(0, Math.min(100, percent)))
    await this.withDevice(() => this.request('PUT', `/me/player/volume?volume_percent=${v}`))
  }

  async seek(positionMs: number): Promise<void> {
    const p = Math.max(0, Math.round(positionMs))
    await this.withDevice(() => this.request('PUT', `/me/player/seek?position_ms=${p}`))
  }

  async transfer(deviceId: string, play = false): Promise<void> {
    if (!/^[a-zA-Z0-9]+$/.test(deviceId)) throw new UserFacingError('Dispositivo inválido')
    await this.request('PUT', '/me/player', { device_ids: [deviceId], play })
  }

  /** Busca una canción, artista o playlist y la reproduce. Devuelve una descripción de lo que suena. */
  async playSearch(query: string): Promise<string> {
    const q = query.trim().slice(0, 200)
    if (!q) throw new UserFacingError('Indica qué quieres escuchar')
    const r = await this.request<{
      tracks?: { items: { uri: string; name: string; artists: { name: string }[] }[] }
      playlists?: { items: ({ uri: string; name: string } | null)[] }
      artists?: { items: { uri: string; name: string }[] }
    }>('GET', `/search?type=track,artist,playlist&limit=3&q=${encodeURIComponent(q)}`)
    const norm = q.toLowerCase()
    const artist = r?.artists?.items.find((a) => a.name.toLowerCase() === norm)
    const playlist = r?.playlists?.items.find((p) => p && p.name.toLowerCase().includes(norm))
    const track = r?.tracks?.items[0]
    if (artist) {
      await this.withDevice(() => this.request('PUT', '/me/player/play', { context_uri: artist.uri }))
      return `Reproduciendo a ${artist.name}`
    }
    if (track) {
      await this.withDevice(() => this.request('PUT', '/me/player/play', { uris: [track.uri] }))
      return `Reproduciendo "${track.name}" de ${track.artists.map((a) => a.name).join(', ')}`
    }
    if (playlist) {
      await this.withDevice(() => this.request('PUT', '/me/player/play', { context_uri: playlist.uri }))
      return `Reproduciendo la playlist "${playlist.name}"`
    }
    throw new UserFacingError(`No encontré "${q}" en Spotify`)
  }
}
