import { create } from 'zustand'

export type VoicePhase = 'idle' | 'recording' | 'transcribing' | 'speaking'

interface VoiceState {
  phase: VoicePhase
  error: string | null
  /** Transcripción pendiente de enviar (cuando el envío automático está desactivado). */
  pendingTranscript: string | null
  setPhase(p: VoicePhase): void
  setError(e: string | null): void
  setPendingTranscript(t: string | null): void
}

export const useVoice = create<VoiceState>((set) => ({
  phase: 'idle',
  error: null,
  pendingTranscript: null,
  setPhase: (phase) => set({ phase }),
  setError: (error) => set({ error }),
  setPendingTranscript: (pendingTranscript) => set({ pendingTranscript })
}))
