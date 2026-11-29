import type { SecretRepository } from '../database/repositories'
import { UserFacingError } from '../infra/ipc'

/** Abstracción del cifrado del sistema (Electron safeStorage → DPAPI en Windows). */
export interface Cipher {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(cipher: Buffer): string
}

/**
 * Almacén de secretos (claves API, tokens OAuth). Nunca guarda texto plano:
 * si el cifrado del sistema no está disponible, se rechaza el guardado.
 */
export class SecretStore {
  constructor(
    private readonly repo: SecretRepository,
    private readonly cipher: Cipher
  ) {}

  available(): boolean {
    return this.cipher.isAvailable()
  }

  set(key: string, value: string): void {
    const trimmed = value.trim()
    if (!trimmed) {
      this.repo.delete(key)
      return
    }
    if (!this.cipher.isAvailable()) {
      throw new UserFacingError(
        'El cifrado seguro de Windows no está disponible; no se guardará la clave en texto plano.'
      )
    }
    this.repo.set(key, this.cipher.encrypt(trimmed).toString('base64'))
  }

  get(key: string): string | undefined {
    const stored = this.repo.get(key)
    if (!stored || !this.cipher.isAvailable()) return undefined
    try {
      return this.cipher.decrypt(Buffer.from(stored, 'base64'))
    } catch {
      return undefined
    }
  }

  has(key: string): boolean {
    return this.repo.get(key) !== undefined
  }

  delete(key: string): void {
    this.repo.delete(key)
  }

  getJson<T>(key: string): T | undefined {
    const raw = this.get(key)
    if (!raw) return undefined
    try {
      return JSON.parse(raw) as T
    } catch {
      return undefined
    }
  }

  setJson(key: string, value: unknown): void {
    this.set(key, JSON.stringify(value))
  }
}
