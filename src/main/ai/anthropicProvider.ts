import Anthropic from '@anthropic-ai/sdk'
import type { AiMessage, AiProvider, AiStopReason, AiTurnRequest, AiTurnResult } from './types'

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam
type BetaTool = Anthropic.Beta.Messages.BetaTool

/** Modelos que admiten el parámetro `fallbacks: "default"` ante un rechazo de seguridad. */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-opus-5', 'claude-fable-5-1'])

export function toAnthropicMessages(messages: AiMessage[]): BetaMessageParam[] {
  const out: BetaMessageParam[] = []
  for (const m of messages) {
    if (m.role === 'user') {
      const content: BetaContentBlockParam[] = m.content.map((p): BetaContentBlockParam => {
        if (p.type === 'image') {
          return {
            type: 'image',
            source: {
              type: 'base64',
              media_type: p.mimeType as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp',
              data: p.data
            }
          }
        }
        if (p.type === 'document') {
          return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data }, title: p.name }
        }
        return { type: 'text', text: p.text }
      })
      if (content.length) out.push({ role: 'user', content })
    } else if (m.role === 'assistant') {
      if (m.raw) {
        // Bloques nativos (incluido el razonamiento) reenviados sin cambios.
        out.push({ role: 'assistant', content: m.raw as BetaContentBlockParam[] })
        continue
      }
      const content: BetaContentBlockParam[] = []
      if (m.text.trim()) content.push({ type: 'text', text: m.text })
      for (const t of m.toolCalls) content.push({ type: 'tool_use', id: t.id, name: t.name, input: t.input as Record<string, unknown> })
      if (content.length) out.push({ role: 'assistant', content })
    } else {
      out.push({
        role: 'user',
        content: m.results.map((r) => ({
          type: 'tool_result' as const,
          tool_use_id: r.toolCallId,
          content: r.content,
          is_error: r.isError
        }))
      })
    }
  }
  return out
}

function mapStop(reason: string | null | undefined): AiStopReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'end'
    case 'tool_use':
      return 'tool_use'
    case 'max_tokens':
      return 'max_tokens'
    case 'refusal':
      return 'refusal'
    default:
      return 'other'
  }
}

export class AnthropicProvider implements AiProvider {
  readonly id = 'anthropic' as const
  readonly label = 'Anthropic Claude'
  private readonly client: Anthropic

  constructor(
    apiKey: string,
    readonly model: string,
    private readonly effort: 'low' | 'medium' | 'high'
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 2 })
  }

  async streamTurn(req: AiTurnRequest, onText: (delta: string) => void): Promise<AiTurnResult> {
    const tools: BetaTool[] = req.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema as BetaTool['input_schema'],
      // Las entradas se validan siempre con Zod antes de ejecutar la herramienta.
      eager_input_streaming: true
    }))
    const useFallback = FALLBACK_MODELS.has(this.model)

    let attempt = 0
    for (;;) {
      const stream = this.client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: req.maxTokens,
          system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
          messages: toAnthropicMessages(req.messages),
          tools: tools.length ? tools : undefined,
          output_config: { effort: this.effort },
          ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {})
        },
        { signal: req.signal }
      )
      stream.on('text', (delta) => onText(delta))
      let message: Anthropic.Beta.Messages.BetaMessage
      try {
        message = await stream.finalMessage()
      } catch (err) {
        // Reintenta sólo si la entrada de una herramienta llegó corrupta o se cortó la conexión.
        if (err instanceof Anthropic.APIError || req.signal.aborted || attempt++ >= 2) throw err
        continue
      }

      const text = message.content
        .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('')
      const toolCalls = message.content
        .filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use')
        .map((b) => ({ id: b.id, name: b.name, input: b.input }))
      return {
        text,
        toolCalls,
        stopReason: mapStop(message.stop_reason),
        raw: message.content,
        model: message.model
      }
    }
  }
}

/** Traduce errores de la API de Anthropic a mensajes comprensibles. */
export function describeAnthropicError(err: unknown): string | undefined {
  if (err instanceof Anthropic.AuthenticationError) return 'La clave de Anthropic no es válida.'
  if (err instanceof Anthropic.PermissionDeniedError) return 'Tu clave de Anthropic no tiene acceso a este modelo.'
  if (err instanceof Anthropic.NotFoundError) return 'El modelo configurado no existe o no está disponible.'
  if (err instanceof Anthropic.RateLimitError) return 'Se alcanzó el límite de uso de Anthropic. Inténtalo en unos segundos.'
  if (err instanceof Anthropic.BadRequestError) return `Anthropic rechazó la petición: ${err.message}`
  if (err instanceof Anthropic.APIConnectionError) return 'No se pudo conectar con Anthropic. Revisa tu conexión a internet.'
  if (err instanceof Anthropic.APIError) return `Error de Anthropic (${err.status}): ${err.message}`
  return undefined
}
