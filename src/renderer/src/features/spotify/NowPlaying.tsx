import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Disc3, Music2, Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react'
import { api } from '../../lib/api'
import { cn, formatTime } from '../../lib/utils'
import { useUi } from '../../stores/uiStore'
import { Slider } from '../../components/ui/Field'
import { Button } from '../../components/ui/Button'
import { useSpotify, useSpotifyPolling } from './spotifyStore'

/** Progreso interpolado localmente entre sondeos para que la barra avance con fluidez. */
export function useLiveProgress(): number {
  const playback = useSpotify((s) => s.playback)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!playback?.isPlaying) return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [playback?.isPlaying])
  if (!playback) return 0
  const elapsed = playback.isPlaying ? now - playback.fetchedAt : 0
  return Math.min(playback.durationMs, playback.progressMs + Math.max(0, elapsed))
}

/** Tarjeta compacta de "Ahora suena" para el inicio. */
export function NowPlayingMini() {
  useSpotifyPolling()
  const { status, playback, command } = useSpotify()
  const progress = useLiveProgress()
  const navigate = useUi((s) => s.navigate)

  if (!status?.connected) {
    return (
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-xl bg-[rgb(var(--accent-rgb)/0.1)] text-accent">
          <Music2 size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Spotify sin conectar</div>
          <div className="text-xs text-muted">Puedo usar las teclas multimedia mientras tanto.</div>
        </div>
        <Button size="sm" variant="outline" onClick={() => navigate('spotify')}>
          Conectar
        </Button>
      </div>
    )
  }

  const track = playback?.track
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-black/30">
        {track?.imageUrl ? <img src={track.imageUrl} alt="" className="h-full w-full object-cover" /> : <Disc3 className="m-3 text-faint" size={24} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{track?.name ?? 'Nada sonando'}</div>
        <div className="truncate text-xs text-muted">{track?.artists.join(', ') ?? 'Abre Spotify para empezar'}</div>
        {track && (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/8">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(progress / Math.max(1, playback!.durationMs)) * 100}%` }} />
          </div>
        )}
      </div>
      <div className="flex items-center">
        <Button size="icon-sm" variant="ghost" onClick={() => void command(api.spotify.previous)} aria-label="Anterior">
          <SkipBack size={15} />
        </Button>
        <Button
          size="icon-sm"
          variant="primary"
          aria-label={playback?.isPlaying ? 'Pausar' : 'Reproducir'}
          onClick={() =>
            void command(playback?.isPlaying ? api.spotify.pause : api.spotify.play, { isPlaying: !playback?.isPlaying, fetchedAt: Date.now(), progressMs: progress })
          }
        >
          {playback?.isPlaying ? <Pause size={15} /> : <Play size={15} />}
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => void command(api.spotify.next)} aria-label="Siguiente">
          <SkipForward size={15} />
        </Button>
      </div>
    </div>
  )
}

/** Reproductor grande de la sección Música. */
export function NowPlayingLarge() {
  const { playback, command } = useSpotify()
  const progress = useLiveProgress()
  const [volume, setVolume] = useState<number | null>(null)
  const [seekValue, setSeekValue] = useState<number | null>(null)
  const track = playback?.track
  const device = playback?.device

  return (
    <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-center lg:gap-10">
      <motion.div
        key={track?.id ?? 'none'}
        initial={{ opacity: 0, scale: 0.94, rotate: -2 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        className="relative aspect-square w-64 shrink-0 overflow-hidden rounded-[28px] bg-black/30 shadow-[0_30px_80px_-20px_rgb(var(--accent-rgb)/0.45)]"
      >
        {track?.imageUrl ? (
          <img src={track.imageUrl} alt={`Portada de ${track.album}`} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-faint">
            <Disc3 size={72} className={cn(playback?.isPlaying && 'animate-spin [animation-duration:4s]')} />
          </div>
        )}
      </motion.div>

      <div className="flex w-full min-w-0 flex-1 flex-col gap-5">
        <div>
          <div className="text-[0.7rem] font-semibold tracking-[0.22em] text-accent uppercase">
            {playback?.isPlaying ? 'Reproduciendo' : track ? 'En pausa' : 'Sin reproducción'}
          </div>
          <div className="mt-1 truncate font-display text-3xl font-semibold" data-testid="spotify-track">
            {track?.name ?? 'Nada sonando ahora mismo'}
          </div>
          <div className="mt-1 truncate text-muted">{track ? `${track.artists.join(', ')} · ${track.album}` : 'Reproduce algo en cualquier dispositivo con Spotify.'}</div>
        </div>

        <div>
          <Slider
            label="Progreso"
            min={0}
            max={Math.max(1, playback?.durationMs ?? 1)}
            value={seekValue ?? progress}
            onChange={setSeekValue}
            onCommit={(v) => {
              setSeekValue(null)
              void command(() => api.spotify.seek(v), { progressMs: v, fetchedAt: Date.now() })
            }}
          />
          <div className="mt-1.5 flex justify-between text-xs text-faint">
            <span>{formatTime(seekValue ?? progress)}</span>
            <span>{formatTime(playback?.durationMs ?? 0)}</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button size="icon" variant="secondary" onClick={() => void command(api.spotify.previous)} aria-label="Anterior">
            <SkipBack size={18} />
          </Button>
          <Button
            size="lg"
            variant="primary"
            className="w-36"
            data-testid="spotify-toggle"
            onClick={() =>
              void command(playback?.isPlaying ? api.spotify.pause : api.spotify.play, { isPlaying: !playback?.isPlaying, fetchedAt: Date.now(), progressMs: progress })
            }
            icon={playback?.isPlaying ? <Pause size={18} /> : <Play size={18} />}
          >
            {playback?.isPlaying ? 'Pausar' : 'Reproducir'}
          </Button>
          <Button size="icon" variant="secondary" onClick={() => void command(api.spotify.next)} aria-label="Siguiente">
            <SkipForward size={18} />
          </Button>

          <div className="ml-auto flex w-52 items-center gap-2">
            <Volume2 size={16} className="text-muted" />
            {device?.supportsVolume ? (
              <Slider
                label="Volumen"
                min={0}
                max={100}
                value={volume ?? device.volumePercent ?? 50}
                onChange={setVolume}
                onCommit={(v) => {
                  void command(() => api.spotify.setVolume(v)).then(() => setVolume(null))
                }}
              />
            ) : (
              <span className="text-xs text-faint">Volumen no disponible en este dispositivo</span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
