import { GROQ_BASE_URL, type Settings } from '../../shared/settings'
import type { SecretStore } from '../settings/secretStore'
import { AnthropicProvider, describeAnthropicError } from './anthropicProvider'
import { OpenAiProvider, describeOpenAiError } from './openaiProvider'
import { AiConfigError, type AiProvider } from './types'

/** Crea el proveedor de IA según los ajustes. Devuelve null si no hay ninguno configurado. */
export function createProvider(settings: Settings, secrets: SecretStore): AiProvider | null {
  const ai = settings.ai
  switch (ai.provider) {
    case 'anthropic': {
      const key = secrets.get('anthropic_api_key')
      if (!key) throw new AiConfigError('Falta la clave de API de Anthropic (Ajustes → Inteligencia artificial).')
      return new AnthropicProvider(key, ai.anthropicModel, ai.effort)
    }
    case 'openai': {
      const key = secrets.get('openai_api_key')
      if (!key) throw new AiConfigError('Falta la clave de API de OpenAI (Ajustes → Inteligencia artificial).')
      return new OpenAiProvider('openai', key, ai.openaiModel)
    }
    case 'groq': {
      const key = secrets.get('groq_api_key')
      if (!key) throw new AiConfigError('Falta la clave de API de Groq (Ajustes → Inteligencia artificial).')
      return new OpenAiProvider('groq', key, ai.groqModel, GROQ_BASE_URL, 8192)
    }
    case 'compatible': {
      if (!/^https?:\/\//.test(ai.compatibleBaseUrl)) throw new AiConfigError('La URL del proveedor compatible no es válida.')
      return new OpenAiProvider('compatible', secrets.get('compatible_api_key') ?? '', ai.compatibleModel, ai.compatibleBaseUrl)
    }
    default:
      return null
  }
}

export function describeAiError(err: unknown): string {
  if (err instanceof AiConfigError) return err.message
  return (
    describeAnthropicError(err) ??
    describeOpenAiError(err) ??
    (err instanceof Error ? err.message : 'Error desconocido del proveedor de IA')
  )
}
