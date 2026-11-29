import { BrowserWindow, shell } from 'electron'
import type {
  YouTubePlayerAction,
  YouTubePlayerState,
  YouTubeSearchResult,
  YouTubeStatus,
  YouTubeVideo
} from '../../../shared/types'
import type { SecretStore } from '../../settings/secretStore'
import { UserFacingError } from '../../infra/ipc'

const API = 'https://www.googleapis.com/youtube/v3'
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const ALLOWED_HOSTS = /(^|\.)(youtube\.com|youtube-nocookie\.com|google\.com|googlevideo\.com|ytimg\.com|gstatic\.com|accounts\.google\.com)$/

export function assertVideoId(id: string): string {
  if (!VIDEO_ID.test(id)) throw new UserFacingError('Identificador de vídeo de YouTube inválido')
  return id
}

/** Convierte una duración ISO 8601 (PT1H2M3S) a "1:02:03". */
export function formatIsoDuration(iso: string): string {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso)
  if (!m) return ''
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2] ?? 0), Number(m[3] ?? 0)]
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`
}

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

/** Scripts fijos que se ejecutan en la ventana del reproductor (nunca código externo). */
const PLAYER_SCRIPTS: Record<YouTubePlayerAction | 'state', string> = {
  state: `(() => { const v = document.querySelector('video'); if (!v) return null;
    return { paused: v.paused, currentTime: v.currentTime, duration: v.duration || 0,
    title: (document.querySelector('h1.ytd-watch-metadata yt-formatted-string') || {}).textContent || document.title }; })()`,
  play: `(() => { const v = document.querySelector('video'); if (v) v.play(); return !!v; })()`,
  pause: `(() => { const v = document.querySelector('video'); if (v) v.pause(); return !!v; })()`,
  toggle: `(() => { const v = document.querySelector('video'); if (!v) return false; v.paused ? v.play() : v.pause(); return true; })()`,
  forward: `(() => { const v = document.querySelector('video'); if (v) v.currentTime = Math.min(v.duration, v.currentTime + 10); return !!v; })()`,
  rewind: `(() => { const v = document.querySelector('video'); if (v) v.currentTime = Math.max(0, v.currentTime - 10); return !!v; })()`,
  mute: `(() => { const v = document.querySelector('video'); if (v) v.muted = true; return !!v; })()`,
  unmute: `(() => { const v = document.querySelector('video'); if (v) v.muted = false; return !!v; })()`,
  close: 'true'
}

/**
 * Módulo de YouTube. La búsqueda usa YouTube Data API v3 si hay clave; si no,
 * abre la búsqueda en el navegador (y lo indica). La reproducción integrada se
 * hace en una ventana aislada que carga youtube.com directamente.
 */
export class YouTubeService {
  private player: BrowserWindow | null = null
  private playerVideo: { id: string; title?: string } | null = null
  private poll: NodeJS.Timeout | null = null

  constructor(
    private readonly secrets: SecretStore,
    private readonly onPlayerState: (s: YouTubePlayerState) => void,
    private readonly iconPath?: string
  ) {}

  status(): YouTubeStatus {
    return { apiKeyConfigured: this.secrets.has('youtube_api_key'), playerOpen: !!this.player }
  }

  private async api<T>(path: string, params: Record<string, string>): Promise<T> {
    const key = this.secrets.get('youtube_api_key')
    if (!key) throw new UserFacingError('Configura una clave de YouTube Data API en Ajustes → Integraciones')
    const url = new URL(`${API}/${path}`)
    url.search = new URLSearchParams({ ...params, key }).toString()
    const res = await fetch(url)
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T
    if (!res.ok) {
      throw new UserFacingError(`YouTube: ${body.error?.message?.replace(/<[^>]+>/g, '') ?? `error ${res.status}`}`)
    }
    return body
  }

  async search(query: string): Promise<YouTubeSearchResult> {
    const q = query.trim().slice(0, 150)
    if (!q) throw new UserFacingError('Indica qué quieres buscar')
    if (!this.secrets.has('youtube_api_key')) {
      await shell.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`)
      return { mode: 'browser', videos: [], query: q }
    }
    const search = await this.api<{
      items: { id: { videoId: string }; snippet: { title: string; channelTitle: string; description: string; publishedAt: string; thumbnails: Record<string, { url: string }> } }[]
    }>('search', { part: 'snippet', type: 'video', maxResults: '12', q, safeSearch: 'moderate' })
    const ids = search.items.map((i) => i.id.videoId).filter((id) => VIDEO_ID.test(id))
    const details = ids.length ? await this.detailsMap(ids) : new Map<string, Partial<YouTubeVideo>>()
    return {
      mode: 'api',
      query: q,
      videos: search.items
        .filter((i) => VIDEO_ID.test(i.id.videoId))
        .map((i) => ({
          id: i.id.videoId,
          title: decodeEntities(i.snippet.title),
          channel: decodeEntities(i.snippet.channelTitle),
          description: decodeEntities(i.snippet.description),
          thumbnailUrl: i.snippet.thumbnails.high?.url ?? i.snippet.thumbnails.medium?.url ?? i.snippet.thumbnails.default?.url ?? '',
          publishedAt: i.snippet.publishedAt,
          ...details.get(i.id.videoId)
        }))
    }
  }

  private async detailsMap(ids: string[]): Promise<Map<string, Partial<YouTubeVideo>>> {
    const r = await this.api<{
      items: { id: string; contentDetails: { duration: string }; statistics: { viewCount?: string } }[]
    }>('videos', { part: 'contentDetails,statistics', id: ids.join(',') })
    return new Map(
      r.items.map((v) => [
        v.id,
        { duration: formatIsoDuration(v.contentDetails.duration), viewCount: Number(v.statistics.viewCount ?? 0) }
      ])
    )
  }

  async details(id: string): Promise<YouTubeVideo> {
    assertVideoId(id)
    const r = await this.api<{
      items: {
        id: string
        snippet: { title: string; channelTitle: string; description: string; publishedAt: string; thumbnails: Record<string, { url: string }> }
        contentDetails: { duration: string }
        statistics: { viewCount?: string }
      }[]
    }>('videos', { part: 'snippet,contentDetails,statistics', id })
    const v = r.items[0]
    if (!v) throw new UserFacingError('Vídeo no encontrado')
    return {
      id: v.id,
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      description: v.snippet.description,
      thumbnailUrl: v.snippet.thumbnails.high?.url ?? v.snippet.thumbnails.default?.url ?? '',
      publishedAt: v.snippet.publishedAt,
      duration: formatIsoDuration(v.contentDetails.duration),
      viewCount: Number(v.statistics.viewCount ?? 0)
    }
  }

  async openInBrowser(id: string): Promise<void> {
    await shell.openExternal(`https://www.youtube.com/watch?v=${assertVideoId(id)}`)
  }

  async openHome(): Promise<void> {
    await shell.openExternal('https://www.youtube.com/')
  }

  /** Reproduce dentro de EDWARD en una ventana aislada (sin preload ni acceso a Node). */
  playInApp(id: string, title?: string): void {
    assertVideoId(id)
    if (!this.player || this.player.isDestroyed()) {
      this.player = new BrowserWindow({
        width: 1100,
        height: 680,
        minWidth: 480,
        minHeight: 300,
        title: 'EDWARD · YouTube',
        backgroundColor: '#000000',
        autoHideMenuBar: true,
        icon: this.iconPath,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          partition: 'persist:edward-youtube'
        }
      })
      const wc = this.player.webContents
      wc.setWindowOpenHandler(({ url }) => {
        if (/^https:\/\//.test(url)) void shell.openExternal(url)
        return { action: 'deny' }
      })
      wc.on('will-navigate', (e, url) => {
        try {
          if (!ALLOWED_HOSTS.test(new URL(url).hostname)) {
            e.preventDefault()
            void shell.openExternal(url)
          }
        } catch {
          e.preventDefault()
        }
      })
      this.player.on('closed', () => {
        this.player = null
        this.playerVideo = null
        if (this.poll) clearInterval(this.poll)
        this.poll = null
        this.onPlayerState({ open: false })
      })
      this.poll = setInterval(() => void this.emitState(), 2000)
    }
    this.playerVideo = { id, title }
    void this.player.loadURL(`https://www.youtube.com/watch?v=${id}`)
    this.player.show()
    this.player.focus()
  }

  private async readState(): Promise<YouTubePlayerState> {
    if (!this.player || this.player.isDestroyed()) return { open: false }
    try {
      const s = (await this.player.webContents.executeJavaScript(PLAYER_SCRIPTS.state, true)) as
        | { paused: boolean; currentTime: number; duration: number; title: string }
        | null
      return {
        open: true,
        videoId: this.playerVideo?.id,
        title: s?.title?.trim() || this.playerVideo?.title,
        paused: s?.paused,
        currentTime: s?.currentTime,
        duration: s?.duration
      }
    } catch {
      return { open: true, videoId: this.playerVideo?.id, title: this.playerVideo?.title }
    }
  }

  private async emitState(): Promise<void> {
    this.onPlayerState(await this.readState())
  }

  playerState(): Promise<YouTubePlayerState> {
    return this.readState()
  }

  async control(action: YouTubePlayerAction): Promise<void> {
    if (!this.player || this.player.isDestroyed()) {
      throw new UserFacingError('No hay ningún vídeo abierto en el reproductor de EDWARD')
    }
    if (action === 'close') {
      this.player.close()
      return
    }
    const ok = (await this.player.webContents.executeJavaScript(PLAYER_SCRIPTS[action], true)) as boolean
    if (!ok) throw new UserFacingError('El vídeo todavía se está cargando')
    await this.emitState()
  }

  dispose(): void {
    if (this.poll) clearInterval(this.poll)
    if (this.player && !this.player.isDestroyed()) this.player.destroy()
  }
}
