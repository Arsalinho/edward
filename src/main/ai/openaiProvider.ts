import OpenAI from 'openai'
import type { AiMessage, AiProvider, AiStopReason, AiToolCall, AiTurnRequest, AiTurnResult } from './types'

type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam
type ContentPart = OpenAI.Chat.Completions.ChatCompletionContentPart

export function toOpenAiMessages(system: string, messages: AiMessage[], supportsFiles: boolean): ChatMessage[] {
  const out: ChatMessage[] = [{ role: 'system', content: system }]
  for (const m of messages) {
    if (m.role === 'user') {
      const parts: ContentPart[] = []
      for (const p of m.content) {
        if (p.type === 'text') parts.push({ type: 'text', text: p.text })
        else if (p.type === 'image') parts.push({ type: 'image_url', image_url: { url: `data:${p.mimeType};base64,${p.data}` } })
        else if (supportsFiles) {
          parts.push({ type: 'file', file: { filename: p.name, file_data: `data:application/pdf;base64,${p.data}` } })
        } else {
          parts.push({ type: 'text', text: `[El usuario adjuntó el PDF "${p.name}", pero este proveedor no admite PDFs]` })
        }
      }
      if (parts.length) out.push({ role: 'user', content: parts })
    } else if (m.role === 'assistant') {
      out.push({
        role: 'assistant',
        content: m.text || null,
        ...(m.toolCalls.length
          ? {
              tool_calls: m.toolCalls.map((t) => ({
                id: t.id,
                type: 'function' as const,
                function: { name: t.name, arguments: JSON.stringify(t.input ?? {}) }
              }))
            }
          : {})
      })
    } else {
      for (const r of m.results) {
        out.push({ role: 'tool', tool_call_id: r.toolCallId, content: r.isError ? `ERROR: ${r.content}` : r.content })
      }
    }
  }
  return out
}

function mapFinish(reason: string | null | undefined): AiStopReason {
  switch (reason) {
    case 'stop':
      return 'end'
    case 'tool_calls':
    case 'function_call':
      return 'tool_use'
    case 'length':
      return 'max_tokens'
    case 'content_filter':
      return 'refusal'
    default:
      return 'other'
  }
}

/**
 * Proveedor para OpenAI y para cualquier servidor compatible con su API de
 * chat (Ollama, LM Studio, OpenRouter, Groq…), configurable por URL.
 */
export class OpenAiProvider implements AiProvider {
  readonly label: string
  private readonly client: OpenAI

  constructor(
    readonly id: 'openai' | 'groq' | 'compatible',
    apiKey: string,
    readonly model: string,
    baseURL?: string,
    /** Límite de tokens de salida que admite el servidor (p. ej. Groq). */
    private readonly maxOutputTokens?: number
  ) {
    this.client = new OpenAI({ apiKey: apiKey || 'not-needed', baseURL, maxRetries: 2 })
    this.label = id === 'openai' ? 'OpenAI' : id === 'groq' ? 'Groq' : `Compatible (${baseURL ?? ''})`
  }

  async streamTurn(req: AiTurnRequest, onText: (delta: string) => void): Promise<AiTurnResult> {
    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        messages: toOpenAiMessages(req.system, req.messages, this.id === 'openai'),
        tools: req.tools.length
          ? req.tools.map((t) => ({
              type: 'function' as const,
              function: { name: t.name, description: t.description, parameters: t.inputSchema }
            }))
          : undefined,
        stream: true,
        ...(this.id === 'openai'
          ? { max_completion_tokens: req.maxTokens }
          : { max_tokens: Math.min(req.maxTokens, this.maxOutputTokens ?? req.maxTokens) })
      },
      { signal: req.signal }
    )

    let text = ''
    let finish: string | null | undefined
    let model = this.model
    const calls = new Map<number, { id: string; name: string; args: string }>()
    for await (const chunk of stream) {
      model = chunk.model || model
      const choice = chunk.choices[0]
      if (!choice) continue
      const delta = choice.delta
      if (delta?.content) {
        text += delta.content
        onText(delta.content)
      }
      for (const tc of delta?.tool_calls ?? []) {
        const cur = calls.get(tc.index) ?? { id: '', name: '', args: '' }
        if (tc.id) cur.id = tc.id
        if (tc.function?.name) cur.name += tc.function.name
        if (tc.function?.arguments) cur.args += tc.function.arguments
        calls.set(tc.index, cur)
      }
      if (choice.finish_reason) finish = choice.finish_reason
    }

    const toolCalls: AiToolCall[] = [...calls.values()]
      .filter((c) => c.name)
      .map((c, i) => {
        let input: unknown = {}
        try {
          input = c.args ? JSON.parse(c.args) : {}
        } catch {
          input = { __invalid_json: c.args }
        }
        return { id: c.id || `call_${i}`, name: c.name, input }
      })
    const stopReason = toolCalls.length && finish !== 'length' ? 'tool_use' : mapFinish(finish)
    return { text, toolCalls, stopReason, model }
  }

  async listModels(): Promise<string[]> {
    const ids: string[] = []
    for await (const m of this.client.models.list()) ids.push(m.id)
    return ids.sort()
  }
}

export function describeOpenAiError(err: unknown): string | undefined {
  if (err instanceof OpenAI.AuthenticationError) return 'La clave de API no es válida.'
  if (err instanceof OpenAI.NotFoundError) return 'El modelo configurado no existe en este proveedor.'
  if (err instanceof OpenAI.RateLimitError) return 'Límite de uso alcanzado. Inténtalo en unos segundos.'
  if (err instanceof OpenAI.APIConnectionError) return 'No se pudo conectar con el proveedor de IA. Revisa la URL o tu conexión.'
  if (err instanceof OpenAI.APIError) return `Error del proveedor (${err.status}): ${err.message}`
  return undefined
}
