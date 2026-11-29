import { api, errorMessage } from '../../lib/api'
import { useAssistant } from '../../stores/assistantStore'
import { useChat } from '../../stores/chatStore'
import { notify } from '../../stores/notificationStore'
import { useSettings } from '../../stores/settingsStore'
import { useUi } from '../../stores/uiStore'
import { useVoice } from './voiceStore'

const SPEECH_THRESHOLD = 0.045
const SILENCE_THRESHOLD = 0.022
const SILENCE_MS = 1400
const MAX_RECORDING_MS = 45_000

/** Limpia Markdown para leerlo en voz alta. */
export function speakableText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Te dejo el código en pantalla. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_>|~]/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
}

const voices = () => speechSynthesis.getVoices()

/**
 * Elige la voz instalada que mejor suena: primero las neuronales/naturales,
 * después las de España para español, y por último cualquiera del idioma.
 */
export function bestSystemVoice(language: string): SpeechSynthesisVoice | undefined {
  const lang = language.toLowerCase()
  const candidates = voices().filter((v) => v.lang.toLowerCase().startsWith(lang))
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online/i.test(v.name) ? 10 : 0) + (lang === 'es' && /es-es/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0)
  return candidates.sort((a, b) => score(b) - score(a))[0]
}

/**
 * Controlador de voz del renderer: grabación con el micrófono elegido,
 * detección de silencio, envío a transcripción y lectura de respuestas.
 * El micrófono sólo se abre cuando el usuario pulsa el botón de hablar.
 */
class VoiceController {
  private stream: MediaStream | null = null
  private recorder: MediaRecorder | null = null
  private chunks: Blob[] = []
  private audioCtx: AudioContext | null = null
  private levelRaf = 0
  private maxTimer = 0
  private discard = false
  private currentAudio: HTMLAudioElement | null = null
  private utterance: SpeechSynthesisUtterance | null = null

  get phase() {
    return useVoice.getState().phase
  }

  private setActivity(activity: 'idle' | 'listening' | 'speaking' | null) {
    useAssistant.getState().setVoiceActivity(activity === 'idle' ? null : activity)
    void api.assistant.setActivity(activity ?? 'idle').catch(() => undefined)
  }

  async toggleListening(): Promise<void> {
    if (this.phase === 'recording') return this.stopListening(true)
    if (this.phase === 'transcribing') return
    return this.startListening()
  }

  async startListening(): Promise<void> {
    this.stopSpeaking()
    const voice = useSettings.getState().settings.voice
    if (voice.sttProvider === 'none') {
      notify('warning', 'Reconocimiento de voz no configurado', 'Elige un proveedor en Ajustes → Voz para hablar con Eduardo.')
      useUi.getState().navigate('settings')
      return
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: voice.inputDeviceId ? { exact: voice.inputDeviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      })
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Windows bloqueó el micrófono. Revisa Configuración → Privacidad → Micrófono.'
          : err instanceof DOMException && err.name === 'OverconstrainedError'
            ? 'El micrófono seleccionado no está disponible.'
            : errorMessage(err)
      useVoice.getState().setError(msg)
      notify('error', 'No se pudo abrir el micrófono', msg)
      return
    }
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
    this.recorder = new MediaRecorder(this.stream, { mimeType })
    this.chunks = []
    this.discard = false
    this.recorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data)
    this.recorder.onstop = () => void this.finishRecording(mimeType)
    this.recorder.start(250)
    useVoice.getState().setPhase('recording')
    useVoice.getState().setError(null)
    this.setActivity('listening')
    this.monitorLevel(this.stream, voice.silenceAutoStop)
    this.maxTimer = window.setTimeout(() => this.stopListening(true), MAX_RECORDING_MS)
  }

  private monitorLevel(stream: MediaStream, autoStop: boolean): void {
    this.audioCtx = new AudioContext()
    const source = this.audioCtx.createMediaStreamSource(stream)
    const analyser = this.audioCtx.createAnalyser()
    analyser.fftSize = 1024
    source.connect(analyser)
    const data = new Float32Array(analyser.fftSize)
    let heardSpeech = false
    let silenceSince = 0
    const tick = () => {
      analyser.getFloatTimeDomainData(data)
      let sum = 0
      for (const v of data) sum += v * v
      const rms = Math.sqrt(sum / data.length)
      useAssistant.getState().setAudioLevel(Math.min(1, rms * 8))
      const now = performance.now()
      if (rms > SPEECH_THRESHOLD) {
        heardSpeech = true
        silenceSince = 0
      } else if (heardSpeech && rms < SILENCE_THRESHOLD) {
        if (!silenceSince) silenceSince = now
        else if (autoStop && now - silenceSince > SILENCE_MS) {
          void this.stopListening(true)
          return
        }
      }
      this.levelRaf = requestAnimationFrame(tick)
    }
    this.levelRaf = requestAnimationFrame(tick)
  }

  private releaseMic(): void {
    cancelAnimationFrame(this.levelRaf)
    window.clearTimeout(this.maxTimer)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    void this.audioCtx?.close().catch(() => undefined)
    this.audioCtx = null
    useAssistant.getState().setAudioLevel(0)
  }

  async stopListening(send: boolean): Promise<void> {
    if (!this.recorder || this.recorder.state === 'inactive') return
    this.discard = !send
    this.recorder.stop()
    this.releaseMic()
  }

  /** Cancela la grabación sin transcribir. */
  cancel(): void {
    void this.stopListening(false)
  }

  private async finishRecording(mimeType: string): Promise<void> {
    this.recorder = null
    if (this.discard) {
      useVoice.getState().setPhase('idle')
      this.setActivity('idle')
      return
    }
    useVoice.getState().setPhase('transcribing')
    useAssistant.getState().setVoiceActivity('thinking')
    try {
      const blob = new Blob(this.chunks, { type: mimeType })
      const text = await api.voice.transcribe(await blob.arrayBuffer(), mimeType)
      useVoice.getState().setPhase('idle')
      this.setActivity('idle')
      if (!text) {
        notify('info', 'No he entendido nada', 'Prueba a hablar un poco más cerca del micrófono.')
        return
      }
      const voice = useSettings.getState().settings.voice
      if (voice.autoSendTranscript) {
        useUi.getState().navigate('chat')
        await useChat.getState().send(text, [], 'voice')
      } else {
        useVoice.getState().setPendingTranscript(text)
        useUi.getState().navigate('chat')
      }
    } catch (err) {
      useVoice.getState().setPhase('idle')
      this.setActivity('idle')
      useVoice.getState().setError(errorMessage(err))
      notify('error', 'Error de reconocimiento de voz', errorMessage(err))
    }
  }

  // ───────────────────────────── Síntesis ─────────────────────────────

  async speak(markdown: string): Promise<void> {
    const voice = useSettings.getState().settings.voice
    if (voice.ttsEngine === 'off') return
    const text = speakableText(markdown)
    if (!text) return
    this.stopSpeaking()
    if (voice.ttsEngine === 'openai' || voice.ttsEngine === 'elevenlabs') {
      const label = voice.ttsEngine === 'openai' ? 'OpenAI' : 'ElevenLabs'
      try {
        // Mientras se genera el audio, Eduardo "piensa" en vez de quedarse quieto.
        useAssistant.getState().setVoiceActivity('thinking')
        const audio = await api.voice.synthesize(text)
        this.playAudio(audio, voice.volume)
      } catch (err) {
        useAssistant.getState().setVoiceActivity(null)
        notify('warning', `Voz de ${label} no disponible; uso la voz de Windows`, errorMessage(err))
        this.speakSystem(text)
      }
      return
    }
    this.speakSystem(text)
  }

  private speakSystem(text: string): void {
    const voice = useSettings.getState().settings.voice
    const u = new SpeechSynthesisUtterance(text)
    const chosen = voices().find((v) => v.name === voice.systemVoice) ?? bestSystemVoice(useSettings.getState().settings.assistant.language)
    if (chosen) u.voice = chosen
    u.lang = chosen?.lang ?? 'es-ES'
    u.rate = voice.rate
    u.pitch = voice.pitch
    u.volume = voice.volume
    u.onstart = () => {
      useVoice.getState().setPhase('speaking')
      this.setActivity('speaking')
    }
    u.onboundary = () => {
      useAssistant.getState().setAudioLevel(0.75)
      window.setTimeout(() => useAssistant.getState().setAudioLevel(0.25), 90)
    }
    const end = () => {
      if (this.utterance !== u) return
      this.utterance = null
      useAssistant.getState().setAudioLevel(0)
      useVoice.getState().setPhase('idle')
      this.setActivity('idle')
    }
    u.onend = end
    u.onerror = end
    this.utterance = u
    speechSynthesis.speak(u)
  }

  private playAudio(buffer: ArrayBuffer, volume: number): void {
    const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/mpeg' }))
    const audio = new Audio(url)
    audio.volume = volume
    this.currentAudio = audio
    const ctx = new AudioContext()
    const src = ctx.createMediaElementSource(audio)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    src.connect(analyser)
    analyser.connect(ctx.destination)
    const data = new Uint8Array(analyser.frequencyBinCount)
    let raf = 0
    const tick = () => {
      analyser.getByteFrequencyData(data)
      let sum = 0
      for (let i = 2; i < 40; i++) sum += data[i]
      useAssistant.getState().setAudioLevel(Math.min(1, sum / 38 / 160))
      raf = requestAnimationFrame(tick)
    }
    audio.onplay = () => {
      useVoice.getState().setPhase('speaking')
      this.setActivity('speaking')
      tick()
    }
    const end = () => {
      cancelAnimationFrame(raf)
      URL.revokeObjectURL(url)
      void ctx.close().catch(() => undefined)
      if (this.currentAudio === audio) {
        this.currentAudio = null
        useAssistant.getState().setAudioLevel(0)
        useVoice.getState().setPhase('idle')
        this.setActivity('idle')
      }
    }
    audio.onended = end
    audio.onerror = end
    void audio.play()
  }

  /** Interrumpe la respuesta hablada en curso. */
  stopSpeaking(): void {
    if (this.utterance) {
      this.utterance = null
      speechSynthesis.cancel()
    }
    if (this.currentAudio) {
      const a = this.currentAudio
      this.currentAudio = null
      a.pause()
      a.dispatchEvent(new Event('ended'))
    }
    if (this.phase === 'speaking') {
      useVoice.getState().setPhase('idle')
      useAssistant.getState().setAudioLevel(0)
      this.setActivity('idle')
    }
  }
}

export const voice = new VoiceController()
