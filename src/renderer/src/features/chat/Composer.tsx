import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FileText, Image as ImageIcon, Loader2, Mic, Paperclip, Send, Square, X } from 'lucide-react'
import type { Attachment } from '@shared/types'
import { ATTACHMENT_LIMITS, classifyAttachment } from '@shared/attachments'
import { formatBytes } from '@shared/text'
import { api, errorMessage } from '../../lib/api'
import { cn, fileToBase64 } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useChat } from '../../stores/chatStore'
import { useSettings } from '../../stores/settingsStore'
import { Button } from '../../components/ui/Button'
import { useVoice } from '../voice/voiceStore'
import { voice } from '../voice/voiceController'

async function fileToAttachment(file: File): Promise<Attachment | null> {
  const info = classifyAttachment(file.name || 'imagen.png')
  if (!info) {
    notify('warning', `Tipo no admitido: ${file.name}`)
    return null
  }
  const limit = info.kind === 'text' ? ATTACHMENT_LIMITS.textBytes : ATTACHMENT_LIMITS.binaryBytes
  if (file.size > limit) {
    notify('warning', `${file.name} es demasiado grande`, `Máximo ${formatBytes(limit)}`)
    return null
  }
  const base = { id: crypto.randomUUID(), name: file.name || 'imagen.png', mimeType: file.type || info.mimeType, size: file.size, kind: info.kind }
  if (info.kind === 'text') return { ...base, mimeType: 'text/plain', text: await file.text() }
  return { ...base, mimeType: info.mimeType, data: await fileToBase64(file) }
}

/** Cuadro de texto del chat: adjuntos (botón, arrastrar o pegar), voz y envío/detención. */
export function Composer({ streaming }: { streaming: boolean }) {
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [dragging, setDragging] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const phase = useVoice((s) => s.phase)
  const pending = useVoice((s) => s.pendingTranscript)
  const name = useSettings((s) => s.settings.assistant.name)

  useEffect(() => {
    if (pending) {
      setText((t) => (t ? `${t} ${pending}` : pending))
      useVoice.getState().setPendingTranscript(null)
      ref.current?.focus()
    }
  }, [pending])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text])

  useEffect(() => ref.current?.focus(), [])

  const addFiles = async (files: File[]) => {
    const room = ATTACHMENT_LIMITS.maxFiles - attachments.length
    const converted = (await Promise.all(files.slice(0, room).map(fileToAttachment))).filter(Boolean) as Attachment[]
    setAttachments((a) => [...a, ...converted])
  }

  const send = async () => {
    if (streaming || (!text.trim() && !attachments.length)) return
    const ok = await useChat.getState().send(text.trim(), attachments)
    if (ok) {
      setText('')
      setAttachments([])
    }
  }

  return (
    <div
      className={cn('glass relative rounded-3xl p-2 transition-shadow', dragging && 'glow-ring')}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void addFiles([...e.dataTransfer.files])
      }}
    >
      <AnimatePresence>
        {attachments.length > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex flex-wrap gap-2 px-2 pt-1 pb-2">
            {attachments.map((a) => (
              <span key={a.id} className="flex items-center gap-2 rounded-xl border border-line bg-black/25 py-1 pr-1 pl-2 text-xs">
                {a.kind === 'image' && a.data ? (
                  <img src={`data:${a.mimeType};base64,${a.data}`} alt="" className="h-7 w-7 rounded-md object-cover" />
                ) : a.kind === 'image' ? (
                  <ImageIcon size={13} />
                ) : (
                  <FileText size={13} className="text-accent" />
                )}
                <span className="max-w-40 truncate">{a.name}</span>
                <span className="text-faint">{formatBytes(a.size)}</span>
                <button onClick={() => setAttachments((l) => l.filter((x) => x.id !== a.id))} className="rounded-md p-1 text-faint hover:bg-white/8 hover:text-fg" aria-label={`Quitar ${a.name}`}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex items-end gap-1.5">
        <Button
          size="icon"
          variant="ghost"
          aria-label="Adjuntar archivos"
          title="Adjuntar archivos (también puedes arrastrarlos o pegar imágenes)"
          onClick={async () => {
            try {
              const picked = await api.chat.pickAttachments()
              setAttachments((a) => [...a, ...picked].slice(0, ATTACHMENT_LIMITS.maxFiles))
            } catch (err) {
              notify('error', 'No se pudo adjuntar', errorMessage(err))
            }
          }}
        >
          <Paperclip size={18} />
        </Button>
        <textarea
          ref={ref}
          value={text}
          rows={1}
          data-testid="chat-input"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            }
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (files.length) {
              e.preventDefault()
              void addFiles(files)
            }
          }}
          placeholder={phase === 'recording' ? 'Escuchando… habla con naturalidad' : `Escribe a ${name}… (Shift+Enter para salto de línea)`}
          className="max-h-[220px] min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-[0.95rem] leading-relaxed outline-none placeholder:text-faint"
        />
        <Button
          size="icon"
          variant={phase === 'recording' ? 'primary' : 'ghost'}
          aria-label={phase === 'recording' ? 'Dejar de escuchar' : 'Hablar'}
          title="Hablar (Ctrl+Shift+M)"
          onClick={() => void voice.toggleListening()}
          className={cn(phase === 'recording' && 'animate-pulse-soft')}
        >
          {phase === 'transcribing' ? <Loader2 size={18} className="animate-spin" /> : <Mic size={18} />}
        </Button>
        {streaming ? (
          <Button size="icon" variant="danger" aria-label="Detener respuesta" title="Detener" onClick={() => void useChat.getState().cancel()} data-testid="chat-stop">
            <Square size={16} />
          </Button>
        ) : (
          <Button size="icon" variant="primary" aria-label="Enviar" onClick={() => void send()} disabled={!text.trim() && !attachments.length} data-testid="chat-send">
            <Send size={17} />
          </Button>
        )}
      </div>
    </div>
  )
}
