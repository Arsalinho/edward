import { describe, expect, it } from 'vitest'
import { toAnthropicMessages } from '../../src/main/ai/anthropicProvider'
import { toOpenAiMessages } from '../../src/main/ai/openaiProvider'
import { autoTitle, historyToAiMessages } from '../../src/main/core/assistant'
import { runTool, toolDefinitionsForAi, TOOLS } from '../../src/main/tools/registry'
import type { AiMessage } from '../../src/main/ai/types'
import type { ChatMessage } from '../../src/shared/types'
import type { ToolContext } from '../../src/main/tools/types'

const conversation: AiMessage[] = [
  { role: 'user', content: [{ type: 'text', text: 'Abre Spotify' }, { type: 'image', mimeType: 'image/png', data: 'AAAA' }] },
  { role: 'assistant', text: 'Voy', toolCalls: [{ id: 'call_1', name: 'open_app', input: { name: 'Spotify' } }] },
  { role: 'tool', results: [{ toolCallId: 'call_1', content: '{"message":"ok"}', isError: false }] }
]

describe('conversión de mensajes', () => {
  it('Anthropic: bloques de imagen, tool_use y tool_result', () => {
    const out = toAnthropicMessages(conversation)
    expect(out).toHaveLength(3)
    expect(out[0].content).toEqual([
      { type: 'text', text: 'Abre Spotify' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }
    ])
    expect(out[1].content).toContainEqual({ type: 'tool_use', id: 'call_1', name: 'open_app', input: { name: 'Spotify' } })
    expect(out[2]).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_1', content: '{"message":"ok"}', is_error: false }] })
  })

  it('Anthropic: reenvía sin cambios los bloques nativos (incluido el razonamiento)', () => {
    const raw = [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: 'Hola' }]
    const out = toAnthropicMessages([{ role: 'assistant', text: 'Hola', toolCalls: [], raw }])
    expect(out[0].content).toBe(raw)
  })

  it('OpenAI: mensaje de sistema, image_url, tool_calls y mensajes de herramienta', () => {
    const out = toOpenAiMessages('sistema', conversation, false)
    expect(out[0]).toEqual({ role: 'system', content: 'sistema' })
    expect(JSON.stringify(out[1])).toContain('data:image/png;base64,AAAA')
    expect(out[2]).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_1', function: { name: 'open_app', arguments: '{"name":"Spotify"}' } }] })
    expect(out[3]).toEqual({ role: 'tool', tool_call_id: 'call_1', content: '{"message":"ok"}' })
  })
})

describe('historial', () => {
  it('resume acciones de turnos anteriores y omite mensajes en curso', () => {
    const msg = (m: Partial<ChatMessage>): ChatMessage => ({
      id: crypto.randomUUID(),
      conversationId: 'c',
      role: 'user',
      content: '',
      attachments: [],
      tools: [],
      createdAt: 0,
      status: 'complete',
      ...m
    })
    const out = historyToAiMessages([
      msg({ content: 'abre discord' }),
      msg({ role: 'assistant', content: 'Listo', tools: [{ id: '1', name: 'open_app', label: 'Abriendo Discord', status: 'success' }] }),
      msg({ role: 'assistant', content: 'parcial', status: 'streaming' })
    ])
    expect(out).toHaveLength(2)
    expect(out[1]).toMatchObject({ role: 'assistant' })
    expect((out[1] as { text: string }).text).toContain('Abriendo Discord → success')
  })

  it('genera títulos automáticos cortos', () => {
    expect(autoTitle('busca vídeos sobre blender y luego abre spotify por favor gracias')).toBe('Busca vídeos sobre blender y luego abre')
  })
})

describe('herramientas', () => {
  it('exporta un JSON Schema de tipo objeto para cada herramienta', () => {
    const defs = toolDefinitionsForAi()
    expect(defs).toHaveLength(TOOLS.length)
    for (const d of defs) {
      expect(d.inputSchema.type).toBe('object')
      expect(d.name).toMatch(/^[a-z_]+$/)
      expect(d.description.length).toBeGreaterThan(20)
    }
    expect(new Set(defs.map((d) => d.name)).size).toBe(defs.length)
  })

  it('no existe ninguna herramienta de ejecución arbitraria', () => {
    const names = TOOLS.map((t) => t.name).join(' ')
    expect(names).not.toMatch(/exec|shell|command|powershell|run_/)
  })

  const ctx = { signal: new AbortController().signal } as unknown as ToolContext

  it('rechaza entradas inválidas sin ejecutar nada', async () => {
    const r = await runTool('open_app', { name: '' }, ctx)
    expect(r.outcome.ok).toBe(false)
    expect(r.outcome.message).toMatch(/Parámetros inválidos/)
    const extra = await runTool('youtube_play', { videoId: '"; rm -rf' }, ctx)
    expect(extra.outcome.ok).toBe(false)
  })

  it('informa de herramientas desconocidas', async () => {
    const r = await runTool('format_disk', {}, ctx)
    expect(r.outcome).toEqual({ ok: false, message: 'La herramienta "format_disk" no existe.' })
  })

  it('get_datetime devuelve la hora local', async () => {
    const r = await runTool('get_datetime', {}, ctx)
    expect(r.outcome.ok).toBe(true)
    expect(r.outcome.message).toMatch(/^Son las \d{2}:\d{2}/)
  })
})
