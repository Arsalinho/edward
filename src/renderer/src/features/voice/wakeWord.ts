import { create } from 'zustand'
import { EVENTS } from '@shared/api'
import type { WakeStatus } from '@shared/wake'
import { api, errorMessage } from '../../lib/api'
import { useAssistant } from '../../stores/assistantStore'
import { useChat } from '../../stores/chatStore'
import { notify } from '../../stores/notificationStore'
import { useSettings } from '../../stores/settingsStore'
import { useUi } from '../../stores/uiStore'
import { voice } from './voiceController'
import { useVoice } from './voiceStore'

export type { WakeStatus }

interface WakeState {
  status: WakeStatus
  error: string | null
}

export const useWakeWord = create<WakeState>(() => ({ status: 'off', error: null }))

/** Dos notas cortas para indicar que Eduardo te ha oído. */
function chime(): void {
  const ctx = new AudioContext()
  const now = ctx.currentTime
  for (const [i, freq] of [880, 1320].entries()) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0, now + i * 0.11)
    gain.gain.linearRampToValueAtTime(0.18, now + i * 0.11 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.18)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now + i * 0.11)
    osc.stop(now + i * 0.11 + 0.2)
  }
  window.setTimeout(() => void ctx.close(), 800)
}

/**
 * Cliente de "Oye Edward". El reconocimiento corre en una ventana oculta y aislada
 * (ver src/renderer/src/wake/main.ts); aquí sólo se controla y se reacciona a la detección.
 */
class WakeWordController {
  private wired = false
  private resumeTimer = 0

  private wire(): void {
    if (this.wired) return
    this.wired = true
    api.on(EVENTS.wake, (e) => {
      if (e.type === 'status') {
        useWakeWord.setState({ status: e.status, error: e.error ?? null })
        if (e.status === 'error' && e.error) notify('error', 'No se pudo activar "Oye Edward"', e.error)
        if (e.status === 'listening' && useVoice.getState().phase !== 'idle') void api.wake.send({ type: 'pause' })
      } else if (e.type === 'detected') {
        this.onDetected()
      } else if (e.type === 'command-result') {
        this.onLocalCommand(e.text)
      }
    })
    // Mientras Eduardo graba o habla, se pausa la escucha para que no se oiga a sí mismo.
    useVoice.subscribe((s, prev) => {
      if (s.phase === prev.phase) return
      const status = useWakeWord.getState().status
      window.clearTimeout(this.resumeTimer)
      if (s.phase !== 'idle' && status === 'listening') void api.wake.send({ type: 'pause' })
      if (s.phase === 'idle' && status === 'paused') {
        this.resumeTimer = window.setTimeout(() => void api.wake.send({ type: 'resume' }), 900)
      }
    })
  }

  async start(): Promise<void> {
    this.wire()
    try {
      await api.wake.send({ type: 'start', deviceId: useSettings.getState().settings.voice.inputDeviceId })
    } catch (err) {
      useWakeWord.setState({ status: 'error', error: errorMessage(err) })
    }
  }

  stop(): void {
    window.clearTimeout(this.resumeTimer)
    if (useWakeWord.getState().status !== 'off') void api.wake.send({ type: 'stop' }).catch(() => undefined)
  }

  private onDetected(): void {
    void api.window.show()
    chime()
    useAssistant.getState().react('curious')
    if (useSettings.getState().settings.voice.sttProvider !== 'none') {
      // La orden se transcribe con el proveedor de voz configurado (más preciso).
      window.setTimeout(() => void voice.startListening(), 250)
      // Si la grabación no llegó a empezar (micrófono ocupado, error…), se reanuda la escucha.
      window.setTimeout(() => {
        if (useVoice.getState().phase === 'idle' && useWakeWord.getState().status === 'paused') void api.wake.send({ type: 'resume' })
      }, 2000)
    } else {
      // Sin proveedor: la orden también se reconoce en local.
      useAssistant.getState().setVoiceActivity('listening')
      void api.assistant.setActivity('listening').catch(() => undefined)
      void api.wake.send({ type: 'command' })
    }
  }

  private onLocalCommand(text: string): void {
    useAssistant.getState().setVoiceActivity(null)
    void api.assistant.setActivity('idle').catch(() => undefined)
    if (!text) {
      notify('info', 'No he entendido la orden', 'Di "Oye Edward" y, tras el aviso, lo que necesites.')
      return
    }
    useUi.getState().navigate('chat')
    void useChat.getState().send(text, [], 'voice')
  }
}

export const wakeWord = new WakeWordController()
