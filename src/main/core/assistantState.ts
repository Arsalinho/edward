import type { AssistantActivity, AssistantState, Emotion } from '../../shared/types'

/** Estado observable del asistente (lo consume el avatar 3D). */
export class AssistantStateManager {
  private state: AssistantState = { activity: 'idle', emotion: 'neutral' }
  private emotionTimer: NodeJS.Timeout | null = null

  constructor(private readonly onChange: (s: AssistantState) => void) {}

  get(): AssistantState {
    return this.state
  }

  set(activity: AssistantActivity, detail?: string): void {
    if (this.state.activity === activity && this.state.detail === detail) return
    this.state = { ...this.state, activity, detail }
    this.onChange(this.state)
  }

  /** Muestra una emoción durante un tiempo y vuelve a neutral. */
  feel(emotion: Emotion, durationMs = 4000): void {
    if (this.emotionTimer) clearTimeout(this.emotionTimer)
    this.state = { ...this.state, emotion }
    this.onChange(this.state)
    if (emotion !== 'neutral') {
      this.emotionTimer = setTimeout(() => {
        this.state = { ...this.state, emotion: 'neutral' }
        this.onChange(this.state)
      }, durationMs)
    }
  }
}

/** Deduce una emoción simple a partir del texto de la respuesta. */
export function inferEmotion(text: string, success: boolean): Emotion {
  if (!success) return 'confused'
  const t = text.toLowerCase()
  if (/(lo siento|lamento|no puedo|no he podido|no pude|desafortunadamente|sorry)/.test(t)) return 'sad'
  if (/(¡genial|¡perfecto|¡listo|¡hecho|¡claro|¡qué bien|fantástico|increíble|enhorabuena|felicidades)/.test(t)) return 'excited'
  if (/(¡|jaja|😄|😊|🎉|listo|hecho|perfecto)/.test(t)) return 'happy'
  if (/(sorpresa|vaya|wow|¿en serio|no me digas)/.test(t)) return 'surprised'
  if (t.trim().endsWith('?')) return 'curious'
  return 'happy'
}
