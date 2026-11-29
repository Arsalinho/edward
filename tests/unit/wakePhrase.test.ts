import { describe, expect, it } from 'vitest'
import { isWakePhrase, WAKE_GRAMMAR } from '../../src/shared/wakePhrase'

describe('frase de activación', () => {
  it.each(['oye edward', 'Oye, Eduardo', 'hey edward', 'ey eduardo abre spotify', '[unk] oye edward'])('detecta "%s"', (t) => {
    expect(isWakePhrase(t)).toBe(true)
  })
  it.each(['edward', 'hola', '[unk]', 'eduardo es mi amigo', 'oye', 'oye que tal', ''])('ignora "%s"', (t) => {
    expect(isWakePhrase(t)).toBe(false)
  })
  it('la gramática incluye una salida para el ruido desconocido', () => {
    expect(WAKE_GRAMMAR).toContain('[unk]')
    expect(WAKE_GRAMMAR.filter((g) => g !== '[unk]').every(isWakePhrase)).toBe(true)
  })
})
