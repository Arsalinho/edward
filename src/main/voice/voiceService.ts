import OpenAI, { toFile } from 'openai'
import type { SecretStore } from '../settings/secretStore'
import type { SettingsService } from '../settings/settingsService'
import { UserFacingError } from '../infra/ipc'
import type { ElevenVoice } from '../../shared/api'

const MAX_AUDIO_BYTES = 24 * 1024 * 1024

/**
 * Motor de voz del proceso principal: transcripción (OpenAI o Groq, APIs reales)
 * y síntesis con OpenAI TTS. La síntesis "system" se hace en el renderer con
 * las voces instaladas en Windows (SAPI) y no necesita conexión.
 */
export class VoiceService {
  constructor(
    private readonly settings: SettingsService,
    private readonly secrets: SecretStore
  ) {}

  async transcribe(audio: Uint8Array, mimeType: string): Promise<string> {
    const voice = this.settings.get().voice
    if (audio.byteLength < 1200) throw new UserFacingError('No se captó audio. Comprueba el micrófono.')
    if (audio.byteLength > MAX_AUDIO_BYTES) throw new UserFacingError('La grabación es demasiado larga.')
    let client: OpenAI
    let model: string
    if (voice.sttProvider === 'openai') {
      const key = this.secrets.get('openai_api_key')
      if (!key) throw new UserFacingError('Falta la clave de OpenAI para el reconocimiento de voz (Ajustes → Voz).')
      client = new OpenAI({ apiKey: key })
      model = 'gpt-4o-mini-transcribe'
    } else if (voice.sttProvider === 'groq') {
      const key = this.secrets.get('groq_api_key')
      if (!key) throw new UserFacingError('Falta la clave de Groq para el reconocimiento de voz (Ajustes → Voz).')
      client = new OpenAI({ apiKey: key, baseURL: 'https://api.groq.com/openai/v1' })
      model = 'whisper-large-v3-turbo'
    } else {
      throw new UserFacingError(
        'El reconocimiento de voz no está configurado. Elige un proveedor en Ajustes → Voz.',
        'STT_NOT_CONFIGURED'
      )
    }
    const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'mp4' : mimeType.includes('wav') ? 'wav' : 'webm'
    const file = await toFile(Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength), `voz.${ext}`, { type: mimeType.split(';')[0] || 'audio/webm' })
    const result = await client.audio.transcriptions.create({
      file,
      model,
      language: voice.sttLanguage || undefined
    })
    return (result.text ?? '').trim()
  }

  async synthesize(text: string): Promise<ArrayBuffer> {
    const voice = this.settings.get().voice
    const clean = text
      .replace(/```[\s\S]*?```/g, ' (bloque de código) ')
      .replace(/[#*_`>|]/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .slice(0, 4000)
    if (voice.ttsEngine === 'elevenlabs') return this.synthesizeEleven(clean)
    const key = this.secrets.get('openai_api_key')
    if (!key) throw new UserFacingError('La voz de OpenAI necesita una clave de OpenAI (Ajustes → Voz).')
    const client = new OpenAI({ apiKey: key })
    const response = await client.audio.speech.create({
      model: 'gpt-4o-mini-tts',
      voice: voice.openaiVoice as 'alloy',
      input: clean,
      response_format: 'mp3',
      speed: voice.rate
    })
    return await response.arrayBuffer()
  }

  // ───────────────────────────── ElevenLabs ─────────────────────────────

  private elevenKey(): string {
    const key = this.secrets.get('elevenlabs_api_key')
    if (!key) throw new UserFacingError('La voz de ElevenLabs necesita tu clave de ElevenLabs (Ajustes → Voz).')
    return key
  }

  private async elevenError(res: Response): Promise<UserFacingError> {
    const body = (await res.json().catch(() => ({}))) as { detail?: { message?: string; status?: string } | string }
    const detail = typeof body.detail === 'string' ? body.detail : body.detail?.message
    if (res.status === 401) return new UserFacingError('La clave de ElevenLabs no es válida.')
    if (res.status === 429) return new UserFacingError('ElevenLabs: límite de uso alcanzado. Inténtalo en un momento.')
    if (/quota/i.test(detail ?? '')) return new UserFacingError('Se agotaron los créditos de voz de ElevenLabs de este mes.')
    return new UserFacingError(`ElevenLabs: ${detail ?? `error ${res.status}`}`)
  }

  /** Voces disponibles en la cuenta de ElevenLabs del usuario (prediseñadas y propias). */
  async listElevenVoices(): Promise<ElevenVoice[]> {
    const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': this.elevenKey() } })
    if (!res.ok) throw await this.elevenError(res)
    const body = (await res.json()) as {
      voices: { voice_id: string; name: string; description?: string | null; preview_url?: string | null; labels?: Record<string, string> }[]
    }
    const voices = body.voices.map((v) => ({
      id: v.voice_id,
      name: v.name,
      description: [v.labels?.gender, v.labels?.age, v.labels?.accent, v.labels?.description ?? v.description].filter(Boolean).join(' · '),
      previewUrl: v.preview_url ?? undefined
    }))
    this.cachedVoiceId = voices[0]?.id
    return voices
  }

  private cachedVoiceId: string | undefined

  private async synthesizeEleven(text: string): Promise<ArrayBuffer> {
    const settings = this.settings.get()
    const v = settings.voice
    let voiceId = v.elevenVoiceId || this.cachedVoiceId
    if (!voiceId) {
      voiceId = (await this.listElevenVoices())[0]?.id
      if (!voiceId) throw new UserFacingError('Tu cuenta de ElevenLabs no tiene voces disponibles.')
    }
    if (!/^[A-Za-z0-9]{10,40}$/.test(voiceId)) throw new UserFacingError('Voz de ElevenLabs inválida')
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': this.elevenKey(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: text.slice(0, 2500),
        model_id: v.elevenModel,
        ...(v.elevenModel === 'eleven_flash_v2_5' ? { language_code: settings.assistant.language } : {}),
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.8,
          style: 0.25,
          use_speaker_boost: true,
          speed: Math.max(0.7, Math.min(1.2, v.rate))
        }
      })
    })
    if (!res.ok) throw await this.elevenError(res)
    return await res.arrayBuffer()
  }
}
