import { create } from 'zustand'
import type { AssistantActivity, AssistantState, Emotion } from '@shared/types'

interface AssistantStore {
  /** Estado que informa el proceso principal (pensar, responder…). */
  remote: AssistantState
  /** Estado de voz local (escuchando con el micro, hablando con TTS); tiene prioridad. */
  voiceActivity: AssistantActivity | null
  /** Nivel de audio 0-1 (micrófono al escuchar, voz al hablar) para animar al avatar. */
  audioLevel: number
  /** Reacción puntual (p. ej. al hacer clic en el avatar). */
  reaction: { emotion: Emotion; at: number } | null
  setRemote(s: AssistantState): void
  setVoiceActivity(a: AssistantActivity | null): void
  setAudioLevel(v: number): void
  react(emotion: Emotion): void
}

export const useAssistant = create<AssistantStore>((set) => ({
  remote: { activity: 'idle', emotion: 'neutral' },
  voiceActivity: null,
  audioLevel: 0,
  reaction: null,
  setRemote: (remote) => set({ remote }),
  setVoiceActivity: (voiceActivity) => set({ voiceActivity }),
  setAudioLevel: (audioLevel) => set({ audioLevel }),
  react: (emotion) => set({ reaction: { emotion, at: performance.now() } })
}))

/** Actividad efectiva mostrada por el avatar. */
export function effectiveActivity(s: Pick<AssistantStore, 'remote' | 'voiceActivity'>): AssistantActivity {
  return s.voiceActivity ?? s.remote.activity
}
