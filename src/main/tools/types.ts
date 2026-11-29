import type { z } from 'zod'
import type { Services } from '../app/services'
import type { AuthorizeOptions, AuthorizeResult } from '../permissions/permissionService'

export interface ToolContext {
  services: Services
  origin: 'assistant' | 'command'
  signal: AbortSignal
  /** Pide autorización con el origen y la señal de cancelación del contexto. */
  authorize(opts: Omit<AuthorizeOptions, 'origin' | 'signal'>): Promise<AuthorizeResult>
}

export interface ToolOutcome {
  ok: boolean
  /** Resumen para el usuario y para el modelo. */
  message: string
  /** Datos estructurados adicionales para el modelo. */
  data?: unknown
}

export interface ToolDefinition<S extends z.ZodType = z.ZodType> {
  name: string
  description: string
  schema: S
  /** Texto corto que se muestra mientras se ejecuta ("Abriendo Spotify"). */
  label(input: z.infer<S>): string
  execute(input: z.infer<S>, ctx: ToolContext): Promise<ToolOutcome>
}

export function defineTool<S extends z.ZodType>(def: ToolDefinition<S>): ToolDefinition<S> {
  return def
}

export const ok = (message: string, data?: unknown): ToolOutcome => ({ ok: true, message, data })
export const fail = (message: string, data?: unknown): ToolOutcome => ({ ok: false, message, data })

/** Mensaje estándar cuando el usuario o la política deniegan una acción. */
export function deniedMessage(reason?: AuthorizeResult['reason']): ToolOutcome {
  switch (reason) {
    case 'policy_denied':
      return fail('Esta acción está desactivada en Ajustes → Permisos.')
    case 'timeout':
      return fail('El usuario no respondió a la solicitud de confirmación.')
    case 'cancelled':
      return fail('La operación se canceló.')
    default:
      return fail('El usuario rechazó la acción.')
  }
}
