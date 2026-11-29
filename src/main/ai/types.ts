/**
 * Formato de conversación neutral respecto al proveedor. Cada proveedor
 * convierte este formato al de su API.
 */

export type AiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType: string; data: string }
  | { type: 'document'; mimeType: 'application/pdf'; data: string; name: string }

export interface AiToolCall {
  id: string
  name: string
  input: unknown
}

export interface AiToolResult {
  toolCallId: string
  content: string
  isError: boolean
}

export type AiMessage =
  | { role: 'user'; content: AiContentPart[] }
  /** `raw` guarda los bloques nativos del proveedor para reenviarlos sin modificar dentro del bucle de herramientas. */
  | { role: 'assistant'; text: string; toolCalls: AiToolCall[]; raw?: unknown }
  | { role: 'tool'; results: AiToolResult[] }

export interface AiToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface AiTurnRequest {
  system: string
  messages: AiMessage[]
  tools: AiToolDefinition[]
  maxTokens: number
  signal: AbortSignal
}

export type AiStopReason = 'end' | 'tool_use' | 'max_tokens' | 'refusal' | 'other'

export interface AiTurnResult {
  text: string
  toolCalls: AiToolCall[]
  stopReason: AiStopReason
  raw?: unknown
  model: string
}

export interface AiProvider {
  readonly id: 'anthropic' | 'openai' | 'groq' | 'compatible'
  readonly label: string
  readonly model: string
  /** Ejecuta un turno con streaming de texto. */
  streamTurn(req: AiTurnRequest, onText: (delta: string) => void): Promise<AiTurnResult>
}

export class AiConfigError extends Error {}
