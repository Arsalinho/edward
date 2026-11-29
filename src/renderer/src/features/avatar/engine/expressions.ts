import type { AssistantActivity, Emotion } from '@shared/types'

/** Parámetros faciales y corporales que se interpolan suavemente. */
export interface ExpressionParams {
  eyeScale: number
  eyeSquint: number // 0 normal, 1 ojos entrecerrados (felices)
  browLift: number
  browAngle: number // positivo: interior arriba (tristeza)
  browAsym: number // una ceja más alta que otra
  smile: number // -1 tristeza … 1 sonrisa amplia
  mouthOpen: number
  blush: number
  headTilt: number
  headPitch: number
  armRaise: number
  bounce: number
  earPerk: number
}

export const NEUTRAL: ExpressionParams = {
  eyeScale: 1,
  eyeSquint: 0,
  browLift: 0,
  browAngle: 0,
  browAsym: 0,
  smile: 0.55,
  mouthOpen: 0,
  blush: 0.2,
  headTilt: 0,
  headPitch: 0,
  armRaise: 0,
  bounce: 0,
  earPerk: 0
}

const EMOTIONS: Record<Emotion, Partial<ExpressionParams>> = {
  neutral: {},
  happy: { eyeSquint: 0.55, smile: 1, blush: 0.5, browLift: 0.02, armRaise: 0.25, bounce: 0.03 },
  excited: { eyeScale: 1.12, smile: 1, mouthOpen: 0.45, blush: 0.55, browLift: 0.05, armRaise: 1, bounce: 0.1, earPerk: 0.3 },
  sad: { eyeScale: 0.92, browAngle: 0.38, smile: -0.75, blush: 0.05, headPitch: 0.16, earPerk: -0.35 },
  surprised: { eyeScale: 1.32, browLift: 0.07, smile: 0, mouthOpen: 0.75, blush: 0.25, headPitch: -0.06, armRaise: 0.45, earPerk: 0.4 },
  curious: { eyeScale: 1.08, browAsym: 0.06, smile: 0.3, headTilt: 0.22, earPerk: 0.15 },
  confused: { eyeScale: 0.98, browAsym: -0.07, browAngle: 0.12, smile: -0.05, headTilt: -0.2 }
}

const ACTIVITIES: Record<AssistantActivity, Partial<ExpressionParams>> = {
  idle: {},
  listening: { eyeScale: 1.08, headPitch: -0.08, earPerk: 0.5, headTilt: 0.08 },
  thinking: { headTilt: 0.14, browAsym: 0.05, headPitch: -0.1 },
  speaking: { bounce: 0.015 }
}

/** Combina emoción y actividad (la actividad tiene prioridad en cabeza y boca). */
export function resolveExpression(activity: AssistantActivity, emotion: Emotion): ExpressionParams {
  return { ...NEUTRAL, ...EMOTIONS[emotion], ...ACTIVITIES[activity] }
}
