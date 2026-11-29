import { EventEmitter } from 'node:events'
import {
  deepMerge,
  defaultSettings,
  normalizeSettings,
  settingsSchema,
  type DeepPartial,
  type Settings
} from '../../shared/settings'
import type { KvRepository } from '../database/repositories'
import { UserFacingError } from '../infra/ipc'

const KEY = 'settings'

/** Ajustes persistentes con validación Zod. Emite 'change' con los nuevos valores. */
export class SettingsService extends EventEmitter {
  private current: Settings

  constructor(private readonly kv: KvRepository) {
    super()
    this.current = normalizeSettings(kv.get(KEY))
    kv.set(KEY, this.current)
  }

  get(): Settings {
    return this.current
  }

  update(patch: DeepPartial<Settings>): Settings {
    const merged = deepMerge(this.current, patch)
    const parsed = settingsSchema.safeParse(merged)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new UserFacingError(`Ajuste inválido: ${issue.path.join('.')} — ${issue.message}`)
    }
    const previous = this.current
    this.current = parsed.data
    this.kv.set(KEY, this.current)
    this.emit('change', this.current, previous)
    return this.current
  }

  reset(): Settings {
    const previous = this.current
    this.current = defaultSettings()
    this.kv.set(KEY, this.current)
    this.emit('change', this.current, previous)
    return this.current
  }
}
