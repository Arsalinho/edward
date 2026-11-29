import { normalizeText } from './text'

/** Gramática cerrada del reconocedor local: sólo estas frases (o "desconocido"). */
export const WAKE_GRAMMAR = ['oye edward', 'oye eduardo', 'hey edward', 'hey eduardo', 'ey edward', 'ey eduardo', '[unk]']

/** ¿Contiene el texto reconocido la frase de activación ("Oye Edward" y variantes)? */
export function isWakePhrase(text: string): boolean {
  return /\b(oye|hey|ey|oiga)\s+(edward|eduardo|eduard)\b/.test(normalizeText(text))
}
