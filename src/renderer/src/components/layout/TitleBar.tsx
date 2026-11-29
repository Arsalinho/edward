import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, Copy, Ear, Mic, Minus, Pin, PinOff, Square, X } from 'lucide-react'
import { useWakeWord, type WakeStatus } from '../../features/voice/wakeWord'
import { useSettings } from '../../stores/settingsStore'

const WAKE_LABEL: Record<WakeStatus, string> = {
  off: '',
  loading: 'Preparando "Oye Edward"…',
  listening: 'Esperando "Oye Edward"',
  paused: '"Oye Edward" en pausa',
  command: 'Te escucho…',
  error: '"Oye Edward" no disponible'
}
import { api, isMac } from '../../lib/api'
import { cn } from '../../lib/utils'
import { useAssistant, effectiveActivity } from '../../stores/assistantStore'
import { useUi } from '../../stores/uiStore'
import { useVoice } from '../../features/voice/voiceStore'
import { NAV_BY_ID } from './navigation'

const STATUS: Record<string, { label: string; tone: string }> = {
  idle: { label: 'Listo', tone: 'bg-accent' },
  listening: { label: 'Escuchando', tone: 'bg-info' },
  thinking: { label: 'Pensando', tone: 'bg-warning' },
  speaking: { label: 'Hablando', tone: 'bg-accent' }
}

function WindowButton({ onClick, label, children, danger }: { onClick(): void; label: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'no-drag grid h-full w-12 place-items-center text-muted transition-colors',
        danger ? 'hover:bg-[#e81123] hover:text-white' : 'hover:bg-white/6 hover:text-fg'
      )}
    >
      {children}
    </button>
  )
}

/** Barra superior personalizada: arrastrable, estado del asistente, indicadores de privacidad y controles de ventana. */
export function TitleBar() {
  const route = useUi((s) => s.route)
  const cameraActive = useUi((s) => s.cameraActive)
  const micActive = useVoice((s) => s.phase === 'recording')
  const wake = useWakeWord((s) => s.status)
  const activity = useAssistant((s) => effectiveActivity(s))
  const detail = useAssistant((s) => s.remote.detail)
  const [maximized, setMaximized] = useState(false)
  const [pinned, setPinned] = useState(false)

  useEffect(() => {
    void api.window.isMaximized().then(setMaximized)
    return api.on('evt:window-maximized', setMaximized)
  }, [])

  const status = STATUS[activity]
  return (
    // En macOS se deja hueco a la izquierda para los botones de semáforo nativos.
    <header className={cn('drag relative z-30 flex h-11 shrink-0 items-center gap-3 border-b border-line', isMac ? 'pr-3 pl-24' : 'pl-4')}>
      <div className="flex min-w-0 items-center gap-2 text-[0.8rem]">
        <span className="font-display font-semibold tracking-[0.18em] text-fg/90">EDWARD</span>
        <span className="text-faint">/</span>
        <span className="truncate text-muted">{NAV_BY_ID[route]?.label}</span>
      </div>

      <div className="flex flex-1 justify-center">
        <motion.div
          layout
          className="flex items-center gap-2 rounded-full border border-line bg-[rgb(var(--surface-rgb)/0.6)] px-3 py-1 text-[0.72rem]"
          data-testid="assistant-status"
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', status.tone, activity !== 'idle' && 'animate-pulse-soft')} />
          <span className="font-medium text-fg/90">{status.label}</span>
          <AnimatePresence>
            {activity !== 'idle' && detail && (
              <motion.span initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: 'auto' }} exit={{ opacity: 0, width: 0 }} className="truncate text-muted">
                · {detail}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      <div className="flex items-center gap-2">
        <AnimatePresence>
          {wake !== 'off' && (
            <motion.button
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              onClick={() => void useSettings.getState().update({ voice: { wakeWordEnabled: false } })}
              data-testid="wake-indicator"
              className={cn(
                'no-drag flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.7rem] font-semibold transition hover:brightness-125',
                wake === 'error'
                  ? 'border-[color-mix(in_srgb,var(--danger)_45%,transparent)] text-danger'
                  : 'border-[rgb(var(--accent-rgb)/0.4)] bg-[rgb(var(--accent-rgb)/0.1)] text-accent'
              )}
              title={`${WAKE_LABEL[wake]} · el audio se procesa sólo en tu PC. Clic para desactivar.`}
            >
              <Ear size={12} className={cn(wake === 'listening' && 'animate-pulse-soft')} /> {WAKE_LABEL[wake]}
            </motion.button>
          )}
          {micActive && (
            <motion.span
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="flex items-center gap-1.5 rounded-full border border-[rgb(92_200_255/0.4)] bg-[rgb(92_200_255/0.12)] px-2.5 py-1 text-[0.7rem] font-semibold text-info"
              title="El micrófono está activo"
            >
              <Mic size={12} /> MICRÓFONO ACTIVO
            </motion.span>
          )}
          {cameraActive && (
            <motion.span
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--danger)_45%,transparent)] bg-[color-mix(in_srgb,var(--danger)_15%,transparent)] px-2.5 py-1 text-[0.7rem] font-semibold text-danger"
              title="La cámara está activa"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />
              <Camera size={12} /> CÁMARA ACTIVA
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="flex h-full items-stretch">
        <WindowButton
          label={pinned ? 'Dejar de fijar encima' : 'Fijar siempre encima'}
          onClick={() => {
            const v = !pinned
            setPinned(v)
            void api.window.setAlwaysOnTop(v)
          }}
        >
          {pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </WindowButton>
        {!isMac && (
          <>
            <WindowButton label="Minimizar" onClick={() => void api.window.minimize()}>
              <Minus size={16} />
            </WindowButton>
            <WindowButton label={maximized ? 'Restaurar' : 'Maximizar'} onClick={() => void api.window.toggleMaximize().then(setMaximized)}>
              {maximized ? <Copy size={13} className="-scale-x-100" /> : <Square size={13} />}
            </WindowButton>
            <WindowButton label="Cerrar" danger onClick={() => void api.window.close()}>
              <X size={17} />
            </WindowButton>
          </>
        )}
      </div>
    </header>
  )
}
