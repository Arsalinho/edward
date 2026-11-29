import { z } from 'zod'
import { PERMISSION_CATEGORIES, type PermissionCategory, type PermissionPolicy } from './types'

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const policy = z.enum(['allow', 'ask', 'deny'])

export const DEFAULT_PERMISSION_POLICIES: Record<PermissionCategory, PermissionPolicy> = {
  launch_app: 'allow', // las apps no autorizadas siempre piden confirmación
  close_app: 'ask',
  open_folder: 'allow',
  open_file: 'ask',
  open_url: 'allow',
  search_files: 'allow',
  system_info: 'allow',
  window_control: 'ask',
  media_control: 'allow',
  spotify: 'allow',
  youtube: 'allow',
  editor: 'allow',
  memory_write: 'allow'
}

const permissionsShape = Object.fromEntries(
  PERMISSION_CATEGORIES.map((c) => [c, policy.default(DEFAULT_PERMISSION_POLICIES[c])])
) as Record<PermissionCategory, z.ZodDefault<typeof policy>>

export const ANTHROPIC_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (recomendado)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2' }
] as const

export const OPENAI_MODELS = [
  { id: 'gpt-5.1', label: 'GPT-5.1' },
  { id: 'gpt-5.1-mini', label: 'GPT-5.1 mini' },
  { id: 'gpt-4.1', label: 'GPT-4.1' },
  { id: 'gpt-4o-mini', label: 'GPT-4o mini' }
] as const

export const settingsSchema = z.object({
  appearance: z
    .object({
      theme: z.enum(['emerald', 'graphite', 'aurora']).default('emerald'),
      accent: hexColor.default('#10d98a'),
      transparency: z.number().min(0).max(100).default(55),
      windowMaterial: z.enum(['none', 'mica', 'acrylic']).default('none'),
      uiScale: z.number().min(0.8).max(1.3).default(1),
      animation: z.enum(['off', 'reduced', 'full']).default('full'),
      avatarQuality: z.enum(['low', 'high']).default('high')
    })
    .prefault({}),
  assistant: z
    .object({
      name: z.string().min(1).max(40).default('Eduardo'),
      userName: z.string().max(60).default(''),
      language: z.enum(['es', 'en']).default('es'),
      personality: z.string().max(4000).default(''),
      directCommands: z.boolean().default(true),
      maxToolSteps: z.number().int().min(1).max(16).default(8)
    })
    .prefault({}),
  ai: z
    .object({
      provider: z.enum(['anthropic', 'openai', 'groq', 'compatible', 'none']).default('none'),
      anthropicModel: z.string().default('claude-opus-5-5'),
      openaiModel: z.string().default('gpt-5.1'),
      groqModel: z.string().default('llama-3.3-70b-versatile'),
      compatibleBaseUrl: z.string().default('http://127.0.0.1:11434/v1'),
      compatibleModel: z.string().default('llama3.1'),
      effort: z.enum(['low', 'medium', 'high']).default('low'),
      maxTokens: z.number().int().min(256).max(64000).default(16000)
    })
    .prefault({}),
  voice: z
    .object({
      sttProvider: z.enum(['openai', 'groq', 'none']).default('none'),
      sttLanguage: z.string().default('es'),
      ttsEngine: z.enum(['system', 'elevenlabs', 'openai', 'off']).default('system'),
      systemVoice: z.string().default(''),
      openaiVoice: z.string().default('alloy'),
      elevenVoiceId: z.string().max(64).default(''),
      elevenModel: z.enum(['eleven_flash_v2_5', 'eleven_multilingual_v2']).default('eleven_flash_v2_5'),
      rate: z.number().min(0.5).max(2).default(1),
      pitch: z.number().min(0).max(2).default(1),
      volume: z.number().min(0).max(1).default(1),
      autoSpeak: z.boolean().default(true),
      autoSendTranscript: z.boolean().default(true),
      silenceAutoStop: z.boolean().default(true),
      inputDeviceId: z.string().default(''),
      /**
       * Escucha de "Oye Edward". Sólo se activa con el consentimiento explícito del usuario;
       * el reconocimiento de la palabra clave es 100 % local (Vosk) y siempre hay un indicador visible.
       */
      wakeWordEnabled: z.boolean().default(false)
    })
    .prefault({}),
  camera: z.object({ deviceId: z.string().default('') }).prefault({}),
  integrations: z
    .object({
      spotifyClientId: z.string().max(64).default('')
    })
    .prefault({}),
  permissions: z.object(permissionsShape).prefault({}),
  privacy: z
    .object({
      saveHistory: z.boolean().default(true),
      memoryEnabled: z.boolean().default(true),
      aiCanWriteMemory: z.boolean().default(true)
    })
    .prefault({}),
  system: z
    .object({
      launchAtStartup: z.boolean().default(false),
      startMinimized: z.boolean().default(false),
      trayEnabled: z.boolean().default(true),
      closeToTray: z.boolean().default(false),
      notifications: z.boolean().default(true)
    })
    .prefault({}),
  editor: z
    .object({
      autoSave: z.boolean().default(true),
      autoSaveDelayMs: z.number().int().min(300).max(60000).default(1500),
      fontSize: z.number().int().min(10).max(28).default(14),
      wordWrap: z.boolean().default(true),
      minimap: z.boolean().default(true),
      workspaces: z.array(z.string()).default([])
    })
    .prefault({}),
  files: z
    .object({
      projectFolders: z
        .array(z.object({ name: z.string().min(1).max(60), path: z.string().min(1) }))
        .default([]),
      extraSearchRoots: z.array(z.string()).default([])
    })
    .prefault({})
})

export type Settings = z.infer<typeof settingsSchema>

export type DeepPartial<T> = T extends (infer U)[]
  ? U[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T

export function defaultSettings(): Settings {
  return settingsSchema.parse({})
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Fusiona en profundidad (los arrays se reemplazan). */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : patch) as T
  const out: Record<string, unknown> = { ...base }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v) : v
  }
  return out as T
}

/** Valida y completa una configuración guardada, descartando valores corruptos. */
export function normalizeSettings(raw: unknown): Settings {
  const parsed = settingsSchema.safeParse(raw ?? {})
  if (parsed.success) return parsed.data
  // Recupera sección por sección para no perder toda la configuración por un campo inválido.
  const base = defaultSettings() as Record<string, unknown>
  if (isPlainObject(raw)) {
    for (const key of Object.keys(base)) {
      const section = settingsSchema.shape[key as keyof Settings]
      const r = section.safeParse(raw[key])
      if (r.success) base[key] = r.data
    }
  }
  return base as Settings
}

export const SECRET_KEYS = [
  'anthropic_api_key',
  'openai_api_key',
  'compatible_api_key',
  'groq_api_key',
  'elevenlabs_api_key',
  'youtube_api_key'
] as const

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1'

/** Modelos de producción de Groq con llamadas a herramientas (sugerencias; la lista real se carga de la API). */
export const GROQ_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (recomendado)' },
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' },
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (rápido)' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B (muy rápido)' }
] as const
export type SecretKey = (typeof SECRET_KEYS)[number]
