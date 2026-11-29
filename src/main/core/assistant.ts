import { randomUUID } from 'node:crypto'
import type {
  ChatEvent,
  ChatMessage,
  SendMessageInput,
  ToolActivity
} from '../../shared/types'
import { truncate } from '../../shared/text'
import type { Services } from '../app/services'
import type { AiContentPart, AiMessage, AiProvider } from '../ai/types'
import { createProvider, describeAiError } from '../ai/providerFactory'
import { createLogger } from '../infra/logger'
import { UserFacingError } from '../infra/ipc'
import { runTool, toolDefinitionsForAi } from '../tools/registry'
import type { ToolContext, ToolOutcome } from '../tools/types'
import { parseCommand, type ParsedCommand } from './commandRouter'
import { buildContextBlock, buildSystemPrompt } from './prompt'
import { inferEmotion, type AssistantStateManager } from './assistantState'

const log = createLogger('assistant')

export interface AssistantHooks {
  emit(event: ChatEvent): void
  speak(text: string, conversationId: string): void
  /** Notificación de Windows si la ventana no tiene el foco. */
  notifyIfHidden(title: string, body: string): void
  markEphemeral(conversationId: string): void
}

const HISTORY_LIMIT = 30
const DEFAULT_TITLE = 'Nueva conversación'

/** Construye el título automático de una conversación a partir del primer mensaje. */
export function autoTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return DEFAULT_TITLE
  const words = clean.split(' ').slice(0, 7).join(' ')
  return truncate(words.charAt(0).toUpperCase() + words.slice(1), 48)
}

/** Convierte el historial persistido en mensajes neutrales (sólo texto). */
export function historyToAiMessages(history: ChatMessage[]): AiMessage[] {
  const out: AiMessage[] = []
  for (const m of history) {
    if (m.status === 'streaming') continue
    if (m.role === 'user') {
      let text = m.content
      const textFiles = m.attachments.filter((a) => a.kind === 'text' && a.text)
      for (const a of textFiles) text += `\n\n<archivo nombre="${a.name}">\n${a.text}\n</archivo>`
      const others = m.attachments.filter((a) => a.kind !== 'text')
      if (others.length) text += `\n[Adjuntó: ${others.map((a) => a.name).join(', ')}]`
      if (text.trim()) out.push({ role: 'user', content: [{ type: 'text', text }] })
    } else {
      let text = m.content
      const done = m.tools.filter((t) => t.status !== 'running')
      if (done.length) {
        text += `\n\n[Acciones en ese turno: ${done.map((t) => `${t.label} → ${t.status}${t.summary ? ` (${truncate(t.summary, 120)})` : ''}`).join('; ')}]`
      }
      if (m.status === 'error' && m.error) text += `\n[La respuesta falló: ${m.error}]`
      if (text.trim()) out.push({ role: 'assistant', text, toolCalls: [] })
    }
  }
  return out
}

function currentUserContent(context: string, input: SendMessageInput): AiContentPart[] {
  const parts: AiContentPart[] = [{ type: 'text', text: context }]
  let text = input.text
  for (const a of input.attachments) {
    if (a.kind === 'text' && a.text) text += `\n\n<archivo nombre="${a.name}">\n${a.text}\n</archivo>`
  }
  for (const a of input.attachments) {
    if (a.kind === 'image' && a.data) parts.push({ type: 'image', mimeType: a.mimeType, data: a.data })
    if (a.kind === 'pdf' && a.data) parts.push({ type: 'document', mimeType: 'application/pdf', data: a.data, name: a.name })
  }
  parts.push({ type: 'text', text: text.trim() || '(El usuario envió sólo archivos adjuntos)' })
  return parts
}

/** Convierte los datos de una herramienta en un texto legible para respuestas directas (sin IA). */
function describeDirectOutcome(cmd: ParsedCommand, outcome: ToolOutcome): string {
  if (!outcome.ok) return outcome.message
  if (cmd.tool === 'search_files' && Array.isArray(outcome.data) && outcome.data.length) {
    const rows = (outcome.data as { name: string; path: string }[])
      .slice(0, 10)
      .map((h) => `- **${h.name}** — \`${h.path}\``)
      .join('\n')
    return `${outcome.message}\n\n${rows}\n\nDime cuál quieres abrir.`
  }
  if (cmd.tool === 'youtube_search' && Array.isArray(outcome.data)) {
    const rows = (outcome.data as { title: string; channel: string; duration?: string }[])
      .slice(0, 6)
      .map((v) => `- ${v.title} · *${v.channel}*${v.duration ? ` (${v.duration})` : ''}`)
      .join('\n')
    return `${outcome.message}\n\n${rows}`
  }
  return outcome.message
}

/**
 * Orquestador del asistente: decide entre orden directa o IA, ejecuta el bucle
 * de herramientas con permisos, transmite la respuesta y la persiste.
 */
export class Assistant {
  private running = new Map<string, AbortController>()

  constructor(
    private readonly services: Services,
    private readonly state: AssistantStateManager,
    private readonly hooks: AssistantHooks
  ) {}

  isBusy(conversationId: string): boolean {
    return this.running.has(conversationId)
  }

  cancel(conversationId: string): void {
    this.running.get(conversationId)?.abort()
  }

  async send(input: SendMessageInput): Promise<void> {
    const { conversations, settings } = this.services
    const conversation = conversations.get(input.conversationId)
    if (!conversation) throw new UserFacingError('La conversación no existe')
    if (this.running.has(input.conversationId)) throw new UserFacingError('Eduardo todavía está respondiendo en esta conversación')
    if (!input.text.trim() && !input.attachments.length) throw new UserFacingError('El mensaje está vacío')

    const persist = settings.get().privacy.saveHistory
    const history = conversations.messages(input.conversationId, HISTORY_LIMIT)

    const userMessage: ChatMessage = {
      id: randomUUID(),
      conversationId: input.conversationId,
      role: 'user',
      content: input.text,
      attachments: input.attachments,
      tools: [],
      createdAt: Date.now(),
      status: 'complete'
    }
    conversations.saveMessage(userMessage)
    this.hooks.emit({ type: 'user-message', conversationId: input.conversationId, message: userMessage })

    if (conversation.title === DEFAULT_TITLE && history.length === 0) {
      const renamed = conversations.rename(conversation.id, autoTitle(input.text || input.attachments[0]?.name || ''))
      this.hooks.emit({ type: 'conversation-updated', conversation: renamed })
    }

    const reply: ChatMessage = {
      id: randomUUID(),
      conversationId: input.conversationId,
      role: 'assistant',
      content: '',
      attachments: [],
      tools: [],
      createdAt: Date.now() + 1,
      status: 'streaming'
    }
    this.hooks.emit({ type: 'message-start', conversationId: input.conversationId, message: reply })

    const controller = new AbortController()
    this.running.set(input.conversationId, controller)
    this.state.set('thinking', 'Pensando…')

    let success = true
    try {
      const direct = settings.get().assistant.directCommands && !input.attachments.length ? parseCommand(input.text) : null
      let provider: AiProvider | null = null
      let providerError: string | null = null
      try {
        provider = createProvider(settings.get(), this.services.secrets)
      } catch (err) {
        providerError = describeAiError(err)
      }

      if (direct && (direct.confidence === 'high' || !provider)) {
        success = await this.runDirect(direct, reply, controller.signal)
      } else if (provider) {
        reply.provider = provider.id
        reply.model = provider.model
        success = await this.runAi(provider, input, history, reply, controller.signal)
      } else {
        reply.content = providerError
          ? `No puedo usar la IA ahora mismo: ${providerError}\n\nMientras tanto puedo ejecutar órdenes directas como **"abre Spotify"**, **"pausa la música"**, **"¿qué hora es?"** o **"busca vídeos sobre Blender"**.`
          : `Todavía no tengo configurado un proveedor de inteligencia artificial, así que no puedo conversar libremente. 🐻\n\nVe a **Ajustes → Inteligencia artificial** y añade tu clave de Anthropic, OpenAI o un servidor compatible (por ejemplo Ollama).\n\nMientras tanto sí entiendo órdenes directas como **"abre Discord"**, **"abre mis descargas"**, **"pon música"**, **"siguiente canción"** o **"¿qué hora es?"**.`
        this.emitDelta(reply, reply.content)
      }
      reply.status = controller.signal.aborted ? 'cancelled' : 'complete'
    } catch (err) {
      if (controller.signal.aborted) {
        reply.status = 'cancelled'
      } else {
        success = false
        reply.status = 'error'
        reply.error = describeAiError(err)
        log.error('Error al responder', err)
      }
    } finally {
      this.running.delete(input.conversationId)
    }

    // Marca como canceladas las herramientas que quedaron en curso.
    reply.tools = reply.tools.map((t) =>
      t.status === 'running' || t.status === 'awaiting_confirmation' ? { ...t, status: 'cancelled' } : t
    )
    conversations.saveMessage(reply)
    // Sin historial: la conversación se marca como efímera y se borra al cerrar/abrir EDWARD.
    if (!persist) this.hooks.markEphemeral(input.conversationId)
    this.hooks.emit({ type: 'message-complete', conversationId: input.conversationId, message: reply })
    const updated = conversations.get(input.conversationId)
    if (updated) this.hooks.emit({ type: 'conversation-updated', conversation: updated })

    this.state.set('idle')
    this.state.feel(reply.status === 'error' ? 'sad' : inferEmotion(reply.content, success))

    if (reply.status === 'complete' && reply.content.trim()) {
      const voice = settings.get().voice
      if (input.source === 'voice' && voice.autoSpeak && voice.ttsEngine !== 'off') {
        this.hooks.speak(reply.content, input.conversationId)
      }
      this.hooks.notifyIfHidden(settings.get().assistant.name, truncate(reply.content.replace(/[#*`>_]/g, ''), 140))
    }
  }

  private emitDelta(reply: ChatMessage, text: string): void {
    if (!text) return
    this.hooks.emit({ type: 'delta', conversationId: reply.conversationId, messageId: reply.id, text })
  }

  private upsertTool(reply: ChatMessage, tool: ToolActivity): void {
    const idx = reply.tools.findIndex((t) => t.id === tool.id)
    if (idx >= 0) reply.tools[idx] = tool
    else reply.tools.push(tool)
    this.hooks.emit({ type: 'tool', conversationId: reply.conversationId, messageId: reply.id, tool })
  }

  private makeContext(origin: ToolContext['origin'], signal: AbortSignal, onAsk: () => void): ToolContext {
    return {
      services: this.services,
      origin,
      signal,
      authorize: (opts) => this.services.permissions.authorize({ ...opts, origin, signal, onAsk })
    }
  }

  /** Ejecuta una herramienta mostrando su actividad en el mensaje. */
  private async executeTool(
    reply: ChatMessage,
    id: string,
    name: string,
    input: unknown,
    origin: ToolContext['origin'],
    signal: AbortSignal
  ): Promise<ToolOutcome> {
    const activity: ToolActivity = { id, name, label: name, status: 'running' }
    this.upsertTool(reply, activity)
    const ctx = this.makeContext(origin, signal, () => {
      this.upsertTool(reply, { ...activity, status: 'awaiting_confirmation' })
      this.state.set('thinking', 'Esperando tu confirmación')
      this.state.feel('curious', 8000)
    })
    const { outcome, label } = await runTool(name, input, ctx)
    activity.label = label
    this.state.set('thinking', label)
    const denied = !outcome.ok && /rechaz|desactivada|no respondió/.test(outcome.message)
    this.upsertTool(reply, {
      ...activity,
      label,
      status: signal.aborted ? 'cancelled' : outcome.ok ? 'success' : denied ? 'denied' : 'error',
      summary: truncate(outcome.message, 300)
    })
    return outcome
  }

  private async runDirect(cmd: ParsedCommand, reply: ChatMessage, signal: AbortSignal): Promise<boolean> {
    reply.provider = 'command'
    const outcome = await this.executeTool(reply, randomUUID(), cmd.tool, cmd.input, 'command', signal)
    reply.content = describeDirectOutcome(cmd, outcome)
    this.state.set('speaking')
    this.emitDelta(reply, reply.content)
    return outcome.ok
  }

  private async runAi(
    provider: AiProvider,
    input: SendMessageInput,
    history: ChatMessage[],
    reply: ChatMessage,
    signal: AbortSignal
  ): Promise<boolean> {
    const settings = this.services.settings.get()
    const memories = settings.privacy.memoryEnabled ? this.services.memory.relevantFor(input.text) : []
    const messages: AiMessage[] = [
      ...historyToAiMessages(history),
      { role: 'user', content: currentUserContent(buildContextBlock(settings, memories, input.source), input) }
    ]
    const system = buildSystemPrompt(settings)
    const tools = toolDefinitionsForAi()
    let allOk = true

    for (let step = 0; step < settings.assistant.maxToolSteps; step++) {
      if (signal.aborted) break
      if (reply.content && !reply.content.endsWith('\n\n')) {
        // Separa el texto de turnos sucesivos.
        reply.content += '\n\n'
        this.emitDelta(reply, '\n\n')
      }
      const turn = await provider.streamTurn(
        { system, messages, tools, maxTokens: settings.ai.maxTokens, signal },
        (delta) => {
          if (this.state.get().activity !== 'speaking') this.state.set('speaking')
          reply.content += delta
          this.emitDelta(reply, delta)
        }
      )
      reply.model = turn.model
      if (turn.stopReason === 'refusal') {
        const note = '\n\n*(El modelo rechazó continuar con esta petición.)*'
        reply.content += note
        this.emitDelta(reply, note)
        return false
      }
      if (!turn.toolCalls.length) {
        if (turn.stopReason === 'max_tokens') {
          const note = '\n\n*(Respuesta cortada por el límite de longitud.)*'
          reply.content += note
          this.emitDelta(reply, note)
        }
        break
      }
      if (turn.stopReason === 'max_tokens') {
        throw new Error('La respuesta se cortó antes de completar una acción. Aumenta el límite de tokens en Ajustes.')
      }

      messages.push({ role: 'assistant', text: turn.text, toolCalls: turn.toolCalls, raw: turn.raw })
      this.state.set('thinking', 'Trabajando…')
      const results = []
      for (const call of turn.toolCalls) {
        if (signal.aborted) {
          results.push({ toolCallId: call.id, content: 'Cancelado por el usuario.', isError: true })
          continue
        }
        const outcome = await this.executeTool(reply, call.id, call.name, call.input, 'assistant', signal)
        if (!outcome.ok) allOk = false
        results.push({
          toolCallId: call.id,
          isError: !outcome.ok,
          content: JSON.stringify(outcome.data !== undefined ? { message: outcome.message, data: outcome.data } : { message: outcome.message })
        })
      }
      messages.push({ role: 'tool', results })
      if (step === settings.assistant.maxToolSteps - 1) {
        const note = '\n\n*(Alcancé el número máximo de pasos para esta petición.)*'
        reply.content += note
        this.emitDelta(reply, note)
      }
    }
    reply.content = reply.content.trim()
    return allOk
  }
}
