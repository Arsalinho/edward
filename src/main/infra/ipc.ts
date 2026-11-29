import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import type { IpcChannel } from '../../shared/api'
import type { Result } from '../../shared/types'
import { createLogger } from './logger'

const log = createLogger('ipc')

/** Error con mensaje pensado para mostrarse al usuario. */
export class UserFacingError extends Error {
  constructor(
    message: string,
    public readonly code = 'USER_ERROR'
  ) {
    super(message)
  }
}

type Handler<A extends unknown[], R> = (args: A, event: IpcMainInvokeEvent) => Promise<R> | R

let trustedSender: ((event: IpcMainInvokeEvent) => boolean) | null = null

/** Define qué webContents pueden invocar al proceso principal. */
export function setTrustedSenderCheck(check: (event: IpcMainInvokeEvent) => boolean): void {
  trustedSender = check
}

/**
 * Registra un handler IPC validando los argumentos con Zod y envolviendo
 * el resultado en un Result<T> serializable.
 */
export function handle<S extends z.ZodTuple, R>(
  channel: IpcChannel,
  schema: S,
  fn: Handler<z.infer<S>, R>
): void {
  ipcMain.handle(channel, async (event, ...rawArgs): Promise<Result<R>> => {
    if (trustedSender && !trustedSender(event)) {
      log.warn('Llamada IPC rechazada desde un origen no confiable', channel)
      return { ok: false, error: 'Origen no autorizado', code: 'FORBIDDEN' }
    }
    const parsed = schema.safeParse(rawArgs)
    if (!parsed.success) {
      log.warn('Argumentos IPC inválidos', channel, parsed.error.issues)
      return { ok: false, error: 'Parámetros inválidos', code: 'INVALID_ARGS' }
    }
    try {
      const data = await fn(parsed.data as z.infer<S>, event)
      return { ok: true, data: data as R }
    } catch (err) {
      if (err instanceof UserFacingError) return { ok: false, error: err.message, code: err.code }
      log.error(`Error en ${channel}`, err)
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: message, code: 'INTERNAL' }
    }
  })
}

export const noArgs = z.tuple([])
