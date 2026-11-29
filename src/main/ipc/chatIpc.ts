import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { dialog } from 'electron'
import { z } from 'zod'
import { IPC } from '../../shared/api'
import { ATTACHMENT_LIMITS, classifyAttachment } from '../../shared/attachments'
import type { Attachment } from '../../shared/types'
import { GROQ_BASE_URL } from '../../shared/settings'
import { createProvider, describeAiError } from '../ai/providerFactory'
import { OpenAiProvider } from '../ai/openaiProvider'
import { handle, noArgs, UserFacingError } from '../infra/ipc'
import type { IpcDeps } from './deps'

const id = z.string().uuid()

const attachmentSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(260),
  mimeType: z.string().max(120),
  size: z.number().nonnegative(),
  kind: z.enum(['image', 'text', 'pdf']),
  data: z.string().max(ATTACHMENT_LIMITS.binaryBytes * 1.4).optional(),
  text: z.string().max(ATTACHMENT_LIMITS.textBytes).optional()
})

const sendSchema = z.object({
  conversationId: id,
  text: z.string().max(100_000),
  attachments: z.array(attachmentSchema).max(ATTACHMENT_LIMITS.maxFiles),
  source: z.enum(['text', 'voice'])
})

async function readAttachment(file: string): Promise<Attachment> {
  const stat = await fs.stat(file)
  const name = path.basename(file)
  const info = classifyAttachment(name)
  if (!info) throw new UserFacingError(`Tipo de archivo no admitido: ${name}`)
  if (info.kind === 'text') {
    if (stat.size > ATTACHMENT_LIMITS.textBytes) throw new UserFacingError(`${name} es demasiado grande (máx. 300 KB de texto)`)
    const buf = await fs.readFile(file)
    if (buf.subarray(0, 8000).includes(0)) throw new UserFacingError(`${name} parece un archivo binario`)
    return { id: randomUUID(), name, mimeType: info.mimeType, size: stat.size, kind: 'text', text: buf.toString('utf8') }
  }
  if (stat.size > ATTACHMENT_LIMITS.binaryBytes) throw new UserFacingError(`${name} es demasiado grande (máx. 5 MB)`)
  const buf = await fs.readFile(file)
  return { id: randomUUID(), name, mimeType: info.mimeType, size: stat.size, kind: info.kind, data: buf.toString('base64') }
}

export function registerChatIpc(d: IpcDeps): void {
  const repo = d.services.conversations

  handle(IPC.chatList, z.tuple([z.string().max(200).optional()]), ([q]) => repo.list(q))
  handle(IPC.chatCreate, noArgs, () => repo.create())
  handle(IPC.chatRename, z.tuple([id, z.string().min(1).max(120)]), ([cid, title]) => repo.rename(cid, title.trim()))
  handle(IPC.chatDelete, z.tuple([id]), ([cid]) => {
    d.assistant.cancel(cid)
    repo.delete(cid)
  })
  handle(IPC.chatPin, z.tuple([id, z.boolean()]), ([cid, pinned]) => repo.setPinned(cid, pinned))
  handle(IPC.chatMessages, z.tuple([id]), ([cid]) => repo.messages(cid))
  handle(IPC.chatSend, z.tuple([sendSchema]), ([input]) => {
    // No se espera a la respuesta: llega por eventos de streaming.
    void d.assistant.send(input).catch((err) => {
      d.services.ui.notify({ kind: 'error', title: 'No se pudo enviar', body: err instanceof Error ? err.message : String(err) })
    })
  })
  handle(IPC.chatCancel, z.tuple([id]), ([cid]) => d.assistant.cancel(cid))
  handle(IPC.chatSearch, z.tuple([z.string().max(200)]), ([q]) => repo.search(q))
  handle(IPC.chatClearAll, noArgs, () => repo.deleteAll())
  handle(IPC.chatPickAttachments, noArgs, async () => {
    const win = d.getWindow()
    const opts = {
      title: 'Adjuntar archivos',
      properties: ['openFile', 'multiSelections'] as ('openFile' | 'multiSelections')[],
      filters: [
        { name: 'Compatibles', extensions: ATTACHMENT_LIMITS.dialogExtensions },
        { name: 'Todos los archivos', extensions: ['*'] }
      ]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled) return []
    const files = r.filePaths.slice(0, ATTACHMENT_LIMITS.maxFiles)
    return Promise.all(files.map(readAttachment))
  })

  // ── IA
  handle(IPC.aiTest, noArgs, async () => {
    const provider = createProvider(d.services.settings.get(), d.services.secrets)
    if (!provider) throw new UserFacingError('Elige primero un proveedor de IA')
    try {
      const r = await provider.streamTurn(
        {
          system: 'Eres una prueba de conexión.',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'Responde únicamente con: Conexión correcta' }] }],
          tools: [],
          maxTokens: 2048,
          signal: AbortSignal.timeout(60_000)
        },
        () => undefined
      )
      return { provider: provider.label, model: r.model, reply: r.text.trim() || '(respuesta vacía)' }
    } catch (err) {
      throw new UserFacingError(describeAiError(err))
    }
  })
  handle(IPC.aiListModels, z.tuple([z.enum(['openai', 'groq', 'compatible'])]), async ([which]) => {
    const s = d.services.settings.get().ai
    const keys = d.services.secrets
    const provider =
      which === 'openai'
        ? new OpenAiProvider('openai', keys.get('openai_api_key') ?? '', s.openaiModel)
        : which === 'groq'
          ? new OpenAiProvider('groq', keys.get('groq_api_key') ?? '', s.groqModel, GROQ_BASE_URL)
          : new OpenAiProvider('compatible', keys.get('compatible_api_key') ?? '', s.compatibleModel, s.compatibleBaseUrl)
    try {
      return await provider.listModels()
    } catch (err) {
      throw new UserFacingError(describeAiError(err))
    }
  })

  // ── Estado del asistente (el renderer informa de escucha/habla por voz)
  handle(IPC.assistantSetActivity, z.tuple([z.enum(['idle', 'listening', 'thinking', 'speaking'])]), ([a]) => {
    d.state.set(a)
  })
  handle(IPC.assistantGetState, noArgs, () => d.state.get())

  // ── Voz
  handle(
    IPC.voiceTranscribe,
    z.tuple([z.union([z.instanceof(ArrayBuffer), z.instanceof(Uint8Array)]), z.string().max(80)]),
    ([audio, mime]) => d.voice.transcribe(audio instanceof Uint8Array ? audio : new Uint8Array(audio), mime)
  )
  handle(IPC.voiceSynthesize, z.tuple([z.string().min(1).max(8000)]), ([text]) => d.voice.synthesize(text))
  handle(IPC.voiceListVoices, noArgs, () => d.voice.listElevenVoices())

  // ── "Oye Edward" (sólo si el usuario lo activó; el ajuste es su consentimiento)
  handle(
    IPC.wakeSend,
    z.tuple([
      z.discriminatedUnion('type', [
        z.object({ type: z.literal('start'), deviceId: z.string().max(300) }),
        z.object({ type: z.literal('stop') }),
        z.object({ type: z.literal('pause') }),
        z.object({ type: z.literal('resume') }),
        z.object({ type: z.literal('command') })
      ])
    ]),
    ([ctrl]) => {
      if (ctrl.type === 'start' && !d.services.settings.get().voice.wakeWordEnabled) {
        throw new UserFacingError('"Oye Edward" está desactivado en Ajustes → Voz')
      }
      return d.wake.send(ctrl)
    }
  )
  handle(IPC.wakeRecognize, z.tuple([z.array(z.number().min(-1).max(1)).max(16000 * 20), z.number().int().min(8000).max(48000)]), ([samples, rate]) =>
    d.wake.recognize(samples, rate)
  )

  // ── Memoria
  const memory = d.services.memory
  const category = z.enum(['preference', 'fact', 'person', 'project', 'other'])
  handle(IPC.memoryList, z.tuple([z.string().max(200).optional()]), ([q]) => memory.list(q))
  handle(
    IPC.memoryCreate,
    z.tuple([z.object({ content: z.string().min(1).max(1000), category, pinned: z.boolean().optional() })]),
    ([m]) => memory.create(m.content, m.category, 'user', m.pinned)
  )
  handle(
    IPC.memoryUpdate,
    z.tuple([id, z.object({ content: z.string().min(1).max(1000).optional(), category: category.optional(), pinned: z.boolean().optional() })]),
    ([mid, patch]) => memory.update(mid, patch)
  )
  handle(IPC.memoryDelete, z.tuple([id]), ([mid]) => memory.remove(mid))
  handle(IPC.memoryClear, noArgs, () => memory.clear())
}
