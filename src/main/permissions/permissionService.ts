import { randomUUID } from 'node:crypto'
import type {
  ActionLogEntry,
  ActionStatus,
  PermissionCategory,
  PermissionDecision,
  PermissionRequest
} from '../../shared/types'
import type { ActionLogRepository } from '../database/repositories'
import type { SettingsService } from '../settings/settingsService'

export interface AuthorizeOptions {
  category: PermissionCategory
  /** Identificador corto de la acción (p. ej. "launch_app"). */
  action: string
  /** Objetivo legible (nombre de app, ruta, URL...). */
  target: string
  title: string
  description: string
  origin: ActionLogEntry['origin']
  /** Fuerza la confirmación aunque la política sea 'allow' (p. ej. app no autorizada). */
  forceConfirm?: boolean
  allowRemember?: boolean
  /** Se invoca si el usuario elige "Permitir siempre". Si no se define, la categoría pasa a 'allow'. */
  onRemember?: () => void
  /** Se invoca justo antes de mostrar la solicitud de confirmación al usuario. */
  onAsk?: () => void
  signal?: AbortSignal
}

export interface AuthorizeResult {
  allowed: boolean
  logId: string
  reason?: 'policy_denied' | 'user_denied' | 'timeout' | 'cancelled'
}

export interface PermissionNotifier {
  request(req: PermissionRequest): void
  resolved(id: string): void
  log(entry: ActionLogEntry): void
}

interface Pending {
  request: PermissionRequest
  resolve: (d: PermissionDecision | 'timeout' | 'cancelled') => void
  timer: NodeJS.Timeout
}

const TIMEOUT_MS = 90_000

/**
 * Sistema de permisos: aplica las políticas por categoría, pide confirmación
 * al usuario cuando corresponde y registra cada acción en el historial.
 */
export class PermissionService {
  private pendingById = new Map<string, Pending>()
  private pendingByLog = new Map<string, string>()
  private running = new Map<string, AbortController>()

  constructor(
    private readonly settings: SettingsService,
    private readonly log: ActionLogRepository,
    private readonly notifier: PermissionNotifier
  ) {}

  async authorize(opts: AuthorizeOptions): Promise<AuthorizeResult> {
    const policy = this.settings.get().permissions[opts.category]
    const entry = this.log.create({
      category: opts.category,
      action: opts.action,
      target: opts.target,
      status: 'pending',
      origin: opts.origin
    })
    this.notifier.log(entry)

    if (policy === 'deny') {
      this.setStatus(entry.id, 'denied', 'Bloqueado por la política de permisos')
      return { allowed: false, logId: entry.id, reason: 'policy_denied' }
    }

    if (policy === 'allow' && !opts.forceConfirm) {
      this.setStatus(entry.id, 'approved')
      return { allowed: true, logId: entry.id }
    }

    opts.onAsk?.()
    const decision = await this.ask(entry.id, opts)
    if (decision === 'allow_once' || decision === 'allow_always') {
      if (decision === 'allow_always') {
        if (opts.onRemember) opts.onRemember()
        else this.settings.update({ permissions: { [opts.category]: 'allow' } })
      }
      this.setStatus(entry.id, 'approved', decision === 'allow_always' ? 'Permitido siempre' : 'Permitido una vez')
      return { allowed: true, logId: entry.id }
    }
    if (decision === 'cancelled') {
      this.setStatus(entry.id, 'cancelled', 'Operación cancelada')
      return { allowed: false, logId: entry.id, reason: 'cancelled' }
    }
    if (decision === 'timeout') {
      this.setStatus(entry.id, 'denied', 'Sin respuesta del usuario')
      return { allowed: false, logId: entry.id, reason: 'timeout' }
    }
    this.setStatus(entry.id, 'denied', 'Rechazado por el usuario')
    return { allowed: false, logId: entry.id, reason: 'user_denied' }
  }

  private ask(logId: string, opts: AuthorizeOptions): Promise<PermissionDecision | 'timeout' | 'cancelled'> {
    return new Promise((resolve) => {
      const now = Date.now()
      const request: PermissionRequest = {
        id: randomUUID(),
        category: opts.category,
        title: opts.title,
        description: opts.description,
        target: opts.target,
        allowRemember: opts.allowRemember ?? true,
        createdAt: now,
        expiresAt: now + TIMEOUT_MS
      }
      const finish = (d: PermissionDecision | 'timeout' | 'cancelled') => {
        const p = this.pendingById.get(request.id)
        if (!p) return
        clearTimeout(p.timer)
        this.pendingById.delete(request.id)
        this.pendingByLog.delete(logId)
        this.notifier.resolved(request.id)
        resolve(d)
      }
      const timer = setTimeout(() => finish('timeout'), TIMEOUT_MS)
      this.pendingById.set(request.id, { request, resolve: finish, timer })
      this.pendingByLog.set(logId, request.id)
      opts.signal?.addEventListener('abort', () => finish('cancelled'), { once: true })
      this.notifier.request(request)
    })
  }

  respond(requestId: string, decision: PermissionDecision): void {
    this.pendingById.get(requestId)?.resolve(decision)
  }

  pending(): PermissionRequest[] {
    return [...this.pendingById.values()].map((p) => p.request)
  }

  /** Registra un AbortController para una acción en curso, para poder cancelarla. */
  trackRunning(logId: string, controller: AbortController): void {
    this.running.set(logId, controller)
  }

  /** Cancela una acción pendiente de confirmación o en ejecución. */
  cancel(logId: string): void {
    const requestId = this.pendingByLog.get(logId)
    if (requestId) this.pendingById.get(requestId)?.resolve('cancelled')
    const ctrl = this.running.get(logId)
    if (ctrl) {
      ctrl.abort()
      this.running.delete(logId)
      this.setStatus(logId, 'cancelled', 'Cancelado por el usuario')
    }
  }

  complete(logId: string, ok: boolean, detail?: string): void {
    this.running.delete(logId)
    const current = this.log.get(logId)
    if (current?.status === 'cancelled') return
    this.setStatus(logId, ok ? 'executed' : 'failed', detail)
  }

  /** Registra una acción que no necesita autorización (p. ej. iniciada por el usuario desde la UI). */
  record(opts: Omit<AuthorizeOptions, 'title' | 'description'>, ok: boolean, detail?: string): void {
    const entry = this.log.create({
      category: opts.category,
      action: opts.action,
      target: opts.target,
      status: ok ? 'executed' : 'failed',
      origin: opts.origin,
      detail
    })
    this.notifier.log(entry)
  }

  private setStatus(id: string, status: ActionStatus, detail?: string): void {
    const updated = this.log.update(id, status, detail)
    if (updated) this.notifier.log(updated)
  }

  list(): ActionLogEntry[] {
    return this.log.list()
  }

  clearLog(): void {
    this.log.clear()
  }
}
