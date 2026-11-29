import { useEffect, useState } from 'react'
import { ExternalLink, Laptop, Link2, LogOut, Music2, Pause, Play, Search, SkipBack, SkipForward, Smartphone, Speaker } from 'lucide-react'
import type { SpotifyDevice } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { cn } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useUi } from '../../stores/uiStore'
import { Panel, PageHeader, PanelHeader } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Badge, EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback'
import { NowPlayingLarge } from './NowPlaying'
import { useSpotify, useSpotifyPolling } from './spotifyStore'

function deviceIcon(type: string) {
  const t = type.toLowerCase()
  if (t.includes('smartphone')) return <Smartphone size={16} />
  if (t.includes('speaker')) return <Speaker size={16} />
  return <Laptop size={16} />
}

function Devices() {
  const [devices, setDevices] = useState<SpotifyDevice[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () =>
    api.spotify
      .devices()
      .then((d) => (setDevices(d), setError(null)))
      .catch((err) => setError(errorMessage(err)))
  useEffect(() => {
    void load()
    const id = window.setInterval(load, 10_000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <Panel>
      <PanelHeader icon={<Speaker size={17} />} title="Dispositivos" subtitle="Dónde suena Spotify" actions={<Button size="sm" variant="ghost" onClick={() => void load()}>Actualizar</Button>} />
      <div className="flex flex-col gap-1.5 px-4 pb-4">
        {error && <ErrorState message={error} />}
        {!devices && !error && <Spinner />}
        {devices && !devices.length && (
          <div className="text-xs leading-relaxed text-muted">No hay dispositivos disponibles. Abre Spotify en tu PC, móvil o altavoz para que aparezca aquí.</div>
        )}
        {devices?.map((d) => (
          <button
            key={d.id}
            onClick={() =>
              void api.spotify
                .transfer(d.id)
                .then(() => (notify('success', `Reproduciendo en ${d.name}`), load()))
                .catch((err) => notify('error', 'Spotify', errorMessage(err)))
            }
            className={cn(
              'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition',
              d.isActive ? 'border-[rgb(var(--accent-rgb)/0.45)] bg-[rgb(var(--accent-rgb)/0.1)] text-fg' : 'border-line text-muted hover:text-fg'
            )}
          >
            <span className={d.isActive ? 'text-accent' : ''}>{deviceIcon(d.type)}</span>
            <span className="min-w-0 flex-1 truncate">{d.name}</span>
            {d.isActive ? <Badge tone="accent">Activo</Badge> : <span className="text-xs text-faint">Transferir</span>}
          </button>
        ))}
      </div>
    </Panel>
  )
}

function QuickPlay() {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Panel>
      <PanelHeader icon={<Search size={17} />} title="Poner algo" subtitle="Canción, artista o playlist" />
      <form
        className="flex gap-2 px-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!q.trim()) return
          setBusy(true)
          try {
            notify('success', await api.spotify.playSearch(q.trim()))
            setQ('')
            window.setTimeout(() => void useSpotify.getState().refreshPlayback(), 800)
          } catch (err) {
            notify('error', 'Spotify', errorMessage(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <div className="flex-1">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="p. ej. Daft Punk" />
        </div>
        <Button type="submit" variant="primary" loading={busy} icon={<Play size={15} />}>
          Reproducir
        </Button>
      </form>
    </Panel>
  )
}

/** Teclas multimedia: funcionan con la app de Spotify de escritorio sin necesidad de conectar la cuenta. */
function MediaKeysFallback() {
  const send = (k: 'previous' | 'play_pause' | 'next') => void api.system.mediaKey(k).catch((err) => notify('error', 'Tecla multimedia', errorMessage(err)))
  return (
    <div className="flex items-center gap-2">
      <Button size="icon" onClick={() => send('previous')} aria-label="Anterior">
        <SkipBack size={17} />
      </Button>
      <Button size="icon" variant="primary" onClick={() => send('play_pause')} aria-label="Reproducir o pausar">
        <Pause size={17} />
      </Button>
      <Button size="icon" onClick={() => send('next')} aria-label="Siguiente">
        <SkipForward size={17} />
      </Button>
    </div>
  )
}

export default function SpotifyPage() {
  useSpotifyPolling(2500)
  const { status, error } = useSpotify()
  const navigate = useUi((s) => s.navigate)
  const [connecting, setConnecting] = useState(false)

  const connect = async () => {
    setConnecting(true)
    try {
      const s = await api.spotify.connect()
      useSpotify.setState({ status: s })
      notify('success', `Spotify conectado${s.user ? ` como ${s.user.displayName}` : ''}`)
      void useSpotify.getState().refreshPlayback()
    } catch (err) {
      notify('error', 'No se pudo conectar Spotify', errorMessage(err))
    } finally {
      setConnecting(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 pt-6 pb-6">
      <PageHeader
        eyebrow="Música"
        title="Spotify"
        subtitle="Control real mediante la Web API oficial de Spotify (OAuth seguro)."
        actions={
          status?.connected ? (
            <div className="flex items-center gap-2">
              {status.user && (
                <Badge tone={status.user.product === 'premium' ? 'accent' : 'warning'}>
                  {status.user.displayName} · {status.user.product === 'premium' ? 'Premium' : 'Sin Premium'}
                </Badge>
              )}
              <Button
                variant="ghost"
                icon={<LogOut size={15} />}
                onClick={() => void api.spotify.disconnect().then((s) => useSpotify.setState({ status: s, playback: null }))}
              >
                Desconectar
              </Button>
            </div>
          ) : null
        }
      />

      {!status && (
        <div className="grid flex-1 place-items-center">
          <Spinner />
        </div>
      )}

      {status && !status.configured && (
        <Panel className="mx-auto mt-6 max-w-2xl p-8">
          <EmptyState
            icon={<Music2 size={26} />}
            title="Conecta tu cuenta de Spotify"
            description={
              <span>
                Crea una app gratuita en el panel de desarrolladores de Spotify, añade como Redirect URI <code className="selectable rounded bg-black/30 px-1.5 py-0.5 text-accent">{status.redirectUri}</code> y
                pega su <strong>Client ID</strong> en Ajustes → Integraciones. No hace falta ningún secreto: EDWARD usa OAuth con PKCE.
              </span>
            }
            action={
              <div className="mt-2 flex gap-2">
                <Button variant="primary" onClick={() => navigate('settings')}>
                  Ir a Integraciones
                </Button>
                <Button icon={<ExternalLink size={15} />} onClick={() => void api.system.openUrl('https://developer.spotify.com/dashboard')}>
                  Panel de Spotify
                </Button>
              </div>
            }
          />
          <div className="mt-6 flex flex-col items-center gap-2 border-t border-line pt-6">
            <div className="text-xs text-muted">Mientras tanto, controla la app de escritorio con las teclas multimedia:</div>
            <MediaKeysFallback />
          </div>
        </Panel>
      )}

      {status?.configured && !status.connected && (
        <Panel className="mx-auto mt-6 max-w-xl p-8 text-center">
          <EmptyState
            icon={<Link2 size={26} />}
            title="Autoriza a EDWARD en Spotify"
            description="Se abrirá tu navegador para que inicies sesión en Spotify y aceptes los permisos de reproducción. Volverás aquí automáticamente."
            action={
              <Button variant="primary" size="lg" loading={connecting} onClick={() => void connect()} className="mt-2" data-testid="spotify-connect">
                {connecting ? 'Esperando autorización…' : 'Conectar con Spotify'}
              </Button>
            }
          />
          <div className="mt-4 flex flex-col items-center gap-2 border-t border-line pt-5">
            <div className="text-xs text-muted">Teclas multimedia (sin conectar):</div>
            <MediaKeysFallback />
          </div>
        </Panel>
      )}

      {status?.connected && (
        <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
          <Panel className="p-8">
            {error && (
              <div className="mb-4">
                <ErrorState message={error} onRetry={() => void useSpotify.getState().refreshPlayback()} />
              </div>
            )}
            <NowPlayingLarge />
            {status.user && status.user.product !== 'premium' && (
              <div className="mt-6 rounded-2xl border border-[rgb(255_193_77/0.3)] bg-[rgb(255_193_77/0.07)] px-4 py-3 text-xs leading-relaxed text-warning">
                Tu cuenta no es Premium: Spotify sólo permite leer qué suena. Para pausar o cambiar de canción, EDWARD usará las teclas multimedia del sistema con la app de escritorio.
                <div className="mt-2">
                  <MediaKeysFallback />
                </div>
              </div>
            )}
          </Panel>
          <div className="flex flex-col gap-5">
            <QuickPlay />
            <Devices />
          </div>
        </div>
      )}
    </div>
  )
}
