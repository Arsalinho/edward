/**
 * Protocolo entre el proceso principal y la ventana oculta que reconoce "Oye Edward".
 * Esa ventana sólo recibe órdenes de control y sólo emite estos eventos: no tiene acceso a nada más.
 */

export type WakeStatus = 'off' | 'loading' | 'listening' | 'paused' | 'command' | 'error'

export type WakeControl =
  | { type: 'start'; deviceId: string }
  | { type: 'stop' }
  | { type: 'pause' }
  | { type: 'resume' }
  /** Escuchar la orden que sigue a la palabra clave y transcribirla en local. */
  | { type: 'command' }
  /** Pruebas: reconoce una grabación en memoria con la gramática de la palabra clave. */
  | { type: 'recognize'; id: string; samples: number[]; rate: number }

export type WakeEvent =
  | { type: 'status'; status: WakeStatus; error?: string }
  | { type: 'detected' }
  | { type: 'command-result'; text: string }
  | { type: 'recognized'; id: string; text: string; error?: string }

export const WAKE_CHANNELS = { control: 'wake:control', event: 'wake:event' } as const
