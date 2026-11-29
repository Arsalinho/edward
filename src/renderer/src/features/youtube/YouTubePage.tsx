import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ExternalLink, FastForward, KeyRound, MonitorPlay, Pause, Play, Rewind, Search, Volume2, VolumeX, X } from 'lucide-react'
import type { YouTubePlayerState, YouTubeSearchResult, YouTubeStatus, YouTubeVideo } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { formatTime } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useUi } from '../../stores/uiStore'
import { Panel, PageHeader } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { Modal } from '../../components/ui/Modal'

function PlayerBar({ state }: { state: YouTubePlayerState }) {
  if (!state.open) return null
  const ctl = (a: Parameters<typeof api.youtube.control>[0]) => void api.youtube.control(a).catch((err) => notify('error', 'Reproductor', errorMessage(err)))
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass mb-5 flex items-center gap-4 rounded-2xl px-5 py-3">
      <MonitorPlay size={20} className="shrink-0 text-accent" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{state.title ?? 'Reproductor de EDWARD'}</div>
        <div className="text-xs text-muted">
          {state.currentTime !== undefined ? `${formatTime(state.currentTime * 1000)} / ${formatTime((state.duration ?? 0) * 1000)}` : 'Cargando…'}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button size="icon-sm" variant="ghost" onClick={() => ctl('rewind')} title="-10 s">
          <Rewind size={15} />
        </Button>
        <Button size="icon-sm" variant="primary" onClick={() => ctl('toggle')} title={state.paused ? 'Reproducir' : 'Pausar'}>
          {state.paused ? <Play size={15} /> : <Pause size={15} />}
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => ctl('forward')} title="+10 s">
          <FastForward size={15} />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => ctl('mute')} title="Silenciar">
          <VolumeX size={15} />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => ctl('unmute')} title="Activar sonido">
          <Volume2 size={15} />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => ctl('close')} title="Cerrar reproductor">
          <X size={15} />
        </Button>
      </div>
    </motion.div>
  )
}

function VideoCard({ v, onDetails }: { v: YouTubeVideo; onDetails(): void }) {
  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="group overflow-hidden rounded-2xl border border-line bg-[rgb(var(--surface-rgb)/0.5)]">
      <button className="relative block aspect-video w-full overflow-hidden" onClick={() => void api.youtube.playInApp(v.id, v.title)} title="Reproducir en EDWARD">
        <img src={v.thumbnailUrl} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        {v.duration && <span className="absolute right-2 bottom-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[0.7rem] font-semibold">{v.duration}</span>}
        <span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition group-hover:opacity-100">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-accent text-black shadow-[0_0_30px_var(--accent)]">
            <Play size={24} className="ml-1" />
          </span>
        </span>
      </button>
      <div className="p-3.5">
        <div className="line-clamp-2 text-sm leading-snug font-medium">{v.title}</div>
        <div className="mt-1 flex items-center gap-2 text-xs text-muted">
          <span className="truncate">{v.channel}</span>
          {v.viewCount ? <span className="shrink-0 text-faint">· {new Intl.NumberFormat('es-ES', { notation: 'compact' }).format(v.viewCount)} vistas</span> : null}
        </div>
        <div className="mt-3 flex gap-1.5">
          <Button size="sm" variant="outline" icon={<Play size={13} />} onClick={() => void api.youtube.playInApp(v.id, v.title)}>
            Ver aquí
          </Button>
          <Button size="sm" variant="ghost" icon={<ExternalLink size={13} />} onClick={() => void api.youtube.openInBrowser(v.id)}>
            Navegador
          </Button>
          <Button size="sm" variant="ghost" onClick={onDetails}>
            Info
          </Button>
        </div>
      </div>
    </motion.div>
  )
}

export default function YouTubePage() {
  const [status, setStatus] = useState<YouTubeStatus | null>(null)
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<YouTubeSearchResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [player, setPlayer] = useState<YouTubePlayerState>({ open: false })
  const [details, setDetails] = useState<YouTubeVideo | null>(null)
  const navigate = useUi((s) => s.navigate)

  useEffect(() => {
    void api.youtube.status().then(setStatus)
    void api.youtube.playerState().then(setPlayer)
    return api.on('evt:youtube-player', setPlayer)
  }, [])

  const search = async () => {
    if (!query.trim()) return
    setLoading(true)
    setError(null)
    try {
      const r = await api.youtube.search(query.trim())
      setResult(r)
      if (r.mode === 'browser') notify('info', 'Búsqueda abierta en el navegador', 'Añade una clave de YouTube Data API para ver los resultados dentro de EDWARD.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 pt-6 pb-6">
      <PageHeader
        eyebrow="Vídeo"
        title="YouTube"
        subtitle="Busca vídeos y reprodúcelos en EDWARD o en tu navegador."
        actions={
          <Button icon={<ExternalLink size={15} />} onClick={() => void api.system.openUrl('youtube')}>
            Abrir YouTube
          </Button>
        }
      />
      <PlayerBar state={player} />
      <form
        className="mb-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <div className="flex-1">
          <Input icon={<Search size={15} />} placeholder="Buscar vídeos… (p. ej. tutoriales de Blender)" value={query} onChange={(e) => setQuery(e.target.value)} className="h-11" data-testid="youtube-search" />
        </div>
        <Button type="submit" variant="primary" size="lg" loading={loading}>
          Buscar
        </Button>
      </form>

      {status && !status.apiKeyConfigured && (
        <Panel className="mb-5 flex items-center gap-4 p-4">
          <KeyRound size={20} className="shrink-0 text-warning" />
          <div className="flex-1 text-sm text-muted">
            Sin clave de <strong className="text-fg">YouTube Data API</strong>, las búsquedas se abren en tu navegador. Con una clave gratuita verás los resultados aquí y podrás reproducirlos dentro de EDWARD.
          </div>
          <Button size="sm" variant="outline" onClick={() => navigate('settings')}>
            Configurar
          </Button>
        </Panel>
      )}

      {error && <ErrorState message={error} onRetry={() => void search()} />}
      {loading && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/3.4]" />
          ))}
        </div>
      )}
      {!loading && result?.mode === 'api' && !result.videos.length && <EmptyState title="Sin resultados" />}
      {!loading && !result && !error && (
        <EmptyState icon={<MonitorPlay size={24} />} title="¿Qué te apetece ver?" description='También puedes decirle a Eduardo: "busca vídeos sobre Blender" o "pon este vídeo".' />
      )}
      {!loading && result?.mode === 'api' && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-4" data-testid="youtube-results">
          {result.videos.map((v) => (
            <VideoCard key={v.id} v={v} onDetails={() => setDetails(v)} />
          ))}
        </div>
      )}
      <Modal open={!!details} onClose={() => setDetails(null)} title={details?.title} className="max-w-2xl">
        {details && (
          <div>
            <img src={details.thumbnailUrl} alt="" className="mb-3 w-full rounded-2xl" />
            <div className="mb-2 text-sm text-muted">
              {details.channel} · {new Date(details.publishedAt).toLocaleDateString('es-ES')}
              {details.duration ? ` · ${details.duration}` : ''}
            </div>
            <p className="selectable max-h-52 overflow-y-auto text-sm whitespace-pre-wrap text-fg/85">{details.description || 'Sin descripción.'}</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
