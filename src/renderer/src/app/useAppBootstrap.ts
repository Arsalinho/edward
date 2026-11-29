import { useEffect } from 'react'
import { EVENTS } from '@shared/api'
import { api } from '../lib/api'
import { hexToRgbTriplet } from '../lib/utils'
import { useAssistant } from '../stores/assistantStore'
import { useChat } from '../stores/chatStore'
import { useNotifications } from '../stores/notificationStore'
import { usePermissions } from '../stores/permissionStore'
import { useSettings } from '../stores/settingsStore'
import { useUi } from '../stores/uiStore'
import { voice } from '../features/voice/voiceController'
import { wakeWord } from '../features/voice/wakeWord'
import { NAV_ITEMS } from '../components/layout/navigation'

/** Carga inicial, suscripción a eventos del proceso principal y atajos de teclado. */
export function useAppBootstrap(): void {
  const appearance = useSettings((s) => s.settings.appearance)

  // "Oye Edward": sólo escucha si el usuario lo activó explícitamente en Ajustes → Voz.
  const wakeEnabled = useSettings((s) => s.loaded && s.settings.voice.wakeWordEnabled)
  useEffect(() => {
    if (wakeEnabled) void wakeWord.start()
    else wakeWord.stop()
  }, [wakeEnabled])
  useEffect(() => () => wakeWord.stop(), [])

  // Tema, color de acento, transparencia, escala y animaciones.
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = appearance.theme
    root.dataset.motion = appearance.animation
    root.style.setProperty('--accent', appearance.accent)
    root.style.setProperty('--accent-rgb', hexToRgbTriplet(appearance.accent))
    root.style.setProperty('--glass-alpha', String(0.25 + (1 - appearance.transparency / 100) * 0.7))
    root.style.setProperty('--ui-scale', String(appearance.uiScale))
    root.classList.toggle('transparent-window', appearance.windowMaterial !== 'none')
  }, [appearance])

  useEffect(() => {
    void useSettings.getState().load()
    void useChat.getState().loadConversations()
    void api.assistant.getState().then((s) => useAssistant.getState().setRemote(s))
    void api.permissions.pending().then((list) => list.forEach((r) => usePermissions.getState().add(r)))

    const offs = [
      api.on(EVENTS.settingsChanged, (s) => useSettings.getState().replace(s)),
      api.on(EVENTS.chat, (e) => useChat.getState().handleEvent(e)),
      api.on(EVENTS.assistantState, (s) => useAssistant.getState().setRemote(s)),
      api.on(EVENTS.permissionRequest, (r) => usePermissions.getState().add(r)),
      api.on(EVENTS.permissionResolved, ({ id }) => usePermissions.getState().resolve(id)),
      api.on(EVENTS.actionLog, (e) => usePermissions.getState().upsertLog(e)),
      api.on(EVENTS.navigate, (route) => useUi.getState().navigate(route)),
      api.on(EVENTS.notification, (n) => useNotifications.getState().push(n)),
      api.on(EVENTS.speak, ({ text }) => void voice.speak(text))
    ]

    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        e.stopPropagation()
        useUi.getState().setPalette(!useUi.getState().paletteOpen)
      } else if (ctrl && e.key === ',') {
        e.preventDefault()
        useUi.getState().navigate('settings')
      } else if (ctrl && /^[1-8]$/.test(e.key)) {
        e.preventDefault()
        useUi.getState().navigate(NAV_ITEMS[Number(e.key) - 1].id)
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        void voice.toggleListening()
      } else if (e.key === 'Escape') {
        if (useUi.getState().paletteOpen) {
          e.preventDefault()
          e.stopPropagation()
          useUi.getState().setPalette(false)
        }
        voice.stopSpeaking()
        if (voice.phase === 'recording') voice.cancel()
      }
    }
    // Fase de captura: los atajos globales funcionan aunque el foco esté en Monaco (que usa Ctrl+K como acorde).
    window.addEventListener('keydown', onKey, true)
    // Las voces del sistema se cargan de forma asíncrona.
    speechSynthesis.getVoices()

    return () => {
      offs.forEach((off) => off())
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
}
