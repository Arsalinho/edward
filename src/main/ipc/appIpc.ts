import { shell } from 'electron'
import { z } from 'zod'
import { IPC } from '../../shared/api'
import { SECRET_KEYS, type DeepPartial, type SecretKey, type Settings } from '../../shared/settings'
import { handle, noArgs, UserFacingError } from '../infra/ipc'
import type { IpcDeps } from './deps'

const secretKey = z.enum(SECRET_KEYS)

const KEY_FORMATS: { key: SecretKey; test: RegExp; name: string }[] = [
  { key: 'anthropic_api_key', test: /^sk-ant-/, name: 'Anthropic' },
  { key: 'groq_api_key', test: /^gsk_/, name: 'Groq' },
  { key: 'elevenlabs_api_key', test: /^sk_[0-9a-f]{20,}$/i, name: 'ElevenLabs' },
  { key: 'youtube_api_key', test: /^AIza/, name: 'YouTube (Google)' }
]

/**
 * Reparación al arrancar: mueve a su sitio las claves guardadas en el apartado equivocado
 * por versiones anteriores (p. ej. una clave de ElevenLabs guardada como clave de OpenAI).
 */
export function repairMisplacedKeys(services: Pick<IpcDeps['services'], 'secrets' | 'settings'>): string[] {
  const moved: string[] = []
  for (const target of SECRET_KEYS) {
    if (target === 'compatible_api_key') continue
    const value = services.secrets.get(target)
    if (!value) continue
    const owner = KEY_FORMATS.find((f) => f.test.test(value))
    if (!owner || owner.key === target) continue
    if (!services.secrets.has(owner.key)) services.secrets.set(owner.key, value)
    services.secrets.delete(target)
    moved.push(owner.name)
    if (owner.key === 'elevenlabs_api_key') {
      const v = services.settings.get().voice
      if (v.ttsEngine !== 'elevenlabs') services.settings.update({ voice: { ttsEngine: 'elevenlabs' } })
    }
  }
  return moved
}

/** Detecta una clave pegada en el apartado de otro servicio (p. ej. una de ElevenLabs en OpenAI). */
export function detectMisplacedKey(target: SecretKey, value: string): string | null {
  if (target === 'compatible_api_key') return null
  const owner = KEY_FORMATS.find((f) => f.test.test(value))
  if (owner && owner.key !== target) {
    return `Esa clave parece de ${owner.name}. Pégala en su propio apartado (Ajustes → ${owner.key === 'elevenlabs_api_key' ? 'Voz y micrófono → ElevenLabs' : 'Integraciones / Inteligencia artificial'}).`
  }
  if (target === 'openai_api_key' && !value.startsWith('sk-')) return 'Las claves de OpenAI empiezan por "sk-".'
  return null
}

/**
 * Al guardar una clave, activa automáticamente lo que esa clave permite usar
 * si el usuario aún no había elegido nada (no sobrescribe elecciones previas).
 * Devuelve la lista de cambios aplicados para mostrársela al usuario.
 */
export function autoConfigure(d: Pick<IpcDeps, 'services'>, key: SecretKey): string[] {
  const s = d.services.settings.get()
  const changes: string[] = []
  const patch: DeepPartial<Settings> = {}
  const setProvider = (provider: Settings['ai']['provider'], label: string) => {
    if (s.ai.provider !== 'none') return
    patch.ai = { provider }
    changes.push(`Chat con IA activado (${label})`)
  }
  const setStt = (provider: Settings['voice']['sttProvider'], label: string) => {
    if (s.voice.sttProvider !== 'none') return
    patch.voice = { ...(patch.voice ?? {}), sttProvider: provider }
    changes.push(`Reconocimiento de voz activado (${label})`)
  }
  switch (key) {
    case 'groq_api_key':
      setProvider('groq', 'Groq')
      setStt('groq', 'Groq Whisper')
      break
    case 'anthropic_api_key':
      setProvider('anthropic', 'Claude')
      break
    case 'openai_api_key':
      setProvider('openai', 'OpenAI')
      setStt('openai', 'OpenAI')
      break
    case 'elevenlabs_api_key':
      if (s.voice.ttsEngine === 'system' || s.voice.ttsEngine === 'off') {
        patch.voice = { ...(patch.voice ?? {}), ttsEngine: 'elevenlabs' }
        changes.push('Voz natural de ElevenLabs activada')
      }
      break
  }
  if (changes.length) d.services.settings.update(patch)
  return changes
}

export function registerAppIpc(d: IpcDeps): void {
  // ── Ventana
  handle(IPC.windowMinimize, noArgs, () => {
    d.getWindow()?.minimize()
  })
  handle(IPC.windowToggleMaximize, noArgs, () => {
    const w = d.getWindow()
    if (!w) return false
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
    return w.isMaximized()
  })
  handle(IPC.windowClose, noArgs, () => {
    d.getWindow()?.close()
  })
  handle(IPC.windowIsMaximized, noArgs, () => d.getWindow()?.isMaximized() ?? false)
  handle(IPC.windowSetAlwaysOnTop, z.tuple([z.boolean()]), ([v]) => {
    d.getWindow()?.setAlwaysOnTop(v, 'floating')
  })
  handle(IPC.windowShow, noArgs, () => {
    const w = d.getWindow()
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  })

  // ── App
  handle(IPC.appInfo, noArgs, () => d.appInfo())
  handle(IPC.appNotify, z.tuple([z.string().max(120), z.string().max(400)]), ([title, body]) => {
    d.systemNotify(title, body)
  })
  handle(IPC.appOpenUserData, noArgs, async () => {
    await shell.openPath(d.appInfo().userDataPath)
  })

  // ── Ajustes (el contenido se valida con Zod dentro del servicio)
  handle(IPC.settingsGet, noArgs, () => d.services.settings.get())
  handle(IPC.settingsUpdate, z.tuple([z.record(z.string(), z.unknown())]), ([patch]) =>
    d.services.settings.update(patch as Partial<Settings>)
  )
  handle(IPC.settingsReset, noArgs, () => d.services.settings.reset())

  // ── Secretos (sólo escritura desde el renderer: nunca se devuelven al frontend)
  handle(IPC.secretsStatus, noArgs, () => {
    const s = d.services.secrets
    const keys = Object.fromEntries(SECRET_KEYS.map((k) => [k, s.has(k)])) as Record<SecretKey, boolean>
    return { available: s.available(), keys }
  })
  handle(IPC.secretsSet, z.tuple([secretKey, z.string().max(4096)]), ([key, value]) => {
    if (/\s/.test(value.trim())) throw new UserFacingError('La clave no debe contener espacios')
    const misplaced = detectMisplacedKey(key, value.trim())
    if (misplaced) throw new UserFacingError(misplaced)
    d.services.secrets.set(key, value)
    return autoConfigure(d, key)
  })
  handle(IPC.secretsClear, z.tuple([secretKey]), ([key]) => {
    d.services.secrets.delete(key)
  })
}
