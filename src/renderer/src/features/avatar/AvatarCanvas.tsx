import { useEffect, useRef, useState } from 'react'
import { useAssistant, effectiveActivity } from '../../stores/assistantStore'
import { useSettings } from '../../stores/settingsStore'
import { cn } from '../../lib/utils'
import { EduardoAvatar } from './engine/EduardoAvatar'

/** Integra el avatar 3D en React y lo sincroniza con el estado real del asistente. */
export function AvatarCanvas({
  className,
  framing = 'full',
  interactive = true
}: {
  className?: string
  framing?: 'full' | 'portrait'
  interactive?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const avatarRef = useRef<EduardoAvatar | null>(null)
  const [failed, setFailed] = useState(false)
  const appearance = useSettings((s) => s.settings.appearance)

  // Se recrea sólo si cambia la calidad (los demás ajustes se aplican en caliente).
  useEffect(() => {
    if (!ref.current) return
    try {
      avatarRef.current = new EduardoAvatar(ref.current, {
        quality: appearance.avatarQuality,
        motion: appearance.animation,
        accent: appearance.accent,
        framing
      })
      const s = useAssistant.getState()
      avatarRef.current.setState(effectiveActivity(s), s.reaction ? 'happy' : s.remote.emotion)
    } catch (err) {
      console.error('No se pudo iniciar el avatar 3D', err)
      setFailed(true)
    }
    return () => {
      avatarRef.current?.dispose()
      avatarRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appearance.avatarQuality])

  useEffect(() => {
    avatarRef.current?.setOptions({ motion: appearance.animation, accent: appearance.accent, framing })
  }, [appearance.animation, appearance.accent, framing])

  useEffect(
    () =>
      useAssistant.subscribe((s) => {
        const a = avatarRef.current
        if (!a) return
        a.setState(effectiveActivity(s), s.remote.emotion)
        a.setAudioLevel(s.audioLevel)
      }),
    []
  )

  if (failed) {
    return (
      <div className={cn('grid place-items-center text-center text-xs text-muted', className)}>
        El avatar 3D no está disponible (WebGL desactivado).
      </div>
    )
  }

  return (
    <div
      ref={ref}
      data-testid="eduardo-avatar"
      className={cn('relative', interactive && 'cursor-pointer', className)}
      onClick={() => {
        if (!interactive) return
        avatarRef.current?.react()
        useAssistant.getState().react('happy')
      }}
      title={interactive ? 'Eduardo' : undefined}
    />
  )
}
