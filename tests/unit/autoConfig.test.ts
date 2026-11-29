import { describe, expect, it } from 'vitest'
import { AppDatabase } from '../../src/main/database/database'
import { KvRepository, SecretRepository } from '../../src/main/database/repositories'
import { SettingsService } from '../../src/main/settings/settingsService'
import { SecretStore } from '../../src/main/settings/secretStore'
import { autoConfigure, detectMisplacedKey, repairMisplacedKeys } from '../../src/main/ipc/appIpc'
import { createProvider } from '../../src/main/ai/providerFactory'
import type { Services } from '../../src/main/app/services'

const cipher = { isAvailable: () => true, encrypt: (s: string) => Buffer.from(s), decrypt: (b: Buffer) => b.toString() }

async function setup() {
  const db = await AppDatabase.open(null)
  const settings = new SettingsService(new KvRepository(db))
  const secrets = new SecretStore(new SecretRepository(db), cipher)
  return { settings, secrets, deps: { services: { settings, secrets } as unknown as Services } }
}

describe('claves en el apartado equivocado', () => {
  const eleven = 'sk_' + 'b7813'.padEnd(48, 'a1')
  it('rechaza una clave de ElevenLabs pegada como clave de OpenAI', () => {
    expect(detectMisplacedKey('openai_api_key', eleven)).toMatch(/ElevenLabs/)
    expect(detectMisplacedKey('openai_api_key', 'gsk_x')).toMatch(/Groq/)
    expect(detectMisplacedKey('openai_api_key', 'sk-proj-abc')).toBeNull()
    expect(detectMisplacedKey('elevenlabs_api_key', eleven)).toBeNull()
    expect(detectMisplacedKey('compatible_api_key', 'gsk_x')).toBeNull()
  })

  it('recoloca al arrancar una clave guardada en el sitio equivocado y activa su voz', async () => {
    const { settings, secrets } = await setup()
    settings.update({ voice: { ttsEngine: 'openai' } })
    secrets.set('openai_api_key', eleven)
    expect(repairMisplacedKeys({ settings, secrets })).toEqual(['ElevenLabs'])
    expect(secrets.get('elevenlabs_api_key')).toBe(eleven)
    expect(secrets.has('openai_api_key')).toBe(false)
    expect(settings.get().voice.ttsEngine).toBe('elevenlabs')
  })
})

describe('autoconfiguración al guardar claves', () => {
  it('una clave de Groq activa el chat y el reconocimiento de voz', async () => {
    const { settings, secrets, deps } = await setup()
    secrets.set('groq_api_key', 'gsk_prueba')
    const changes = autoConfigure(deps, 'groq_api_key')
    expect(changes).toHaveLength(2)
    expect(settings.get().ai.provider).toBe('groq')
    expect(settings.get().voice.sttProvider).toBe('groq')
    const provider = createProvider(settings.get(), secrets)
    expect(provider?.id).toBe('groq')
    expect(provider?.model).toBe('llama-3.3-70b-versatile')
  })

  it('no sobrescribe un proveedor elegido antes por el usuario', async () => {
    const { settings, deps } = await setup()
    settings.update({ ai: { provider: 'anthropic' } })
    autoConfigure(deps, 'groq_api_key')
    expect(settings.get().ai.provider).toBe('anthropic')
    expect(settings.get().voice.sttProvider).toBe('groq')
  })

  it('una clave de ElevenLabs activa la voz natural', async () => {
    const { settings, deps } = await setup()
    expect(autoConfigure(deps, 'elevenlabs_api_key')).toEqual(['Voz natural de ElevenLabs activada'])
    expect(settings.get().voice.ttsEngine).toBe('elevenlabs')
  })

  it('pide la clave de Groq si falta', async () => {
    const { settings, secrets } = await setup()
    settings.update({ ai: { provider: 'groq' } })
    expect(() => createProvider(settings.get(), secrets)).toThrow(/Groq/)
  })
})
