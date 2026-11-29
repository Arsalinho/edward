import { memo } from 'react'
import { motion } from 'framer-motion'
import { AlertCircle, FileText, Image as ImageIcon, RotateCcw, Volume2 } from 'lucide-react'
import type { ChatMessage } from '@shared/types'
import { cn } from '../../lib/utils'
import { Logo } from '../../components/brand/Logo'
import { Markdown, CopyButton } from './Markdown'
import { ToolChips } from './ToolChips'
import { voice } from '../voice/voiceController'

function TypingDots() {
  return (
    <div className="flex items-center gap-1.5 py-1.5" aria-label="Eduardo está escribiendo" data-testid="typing-indicator">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-2 w-2 rounded-full bg-accent"
          animate={{ y: [0, -5, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </div>
  )
}

export const MessageBubble = memo(function MessageBubble({
  message,
  highlighted,
  onRetry
}: {
  message: ChatMessage
  highlighted?: boolean
  onRetry?(): void
}) {
  const isUser = message.role === 'user'
  const streaming = message.status === 'streaming'

  return (
    <motion.div
      id={`msg-${message.id}`}
      data-testid={isUser ? 'message-user' : 'message-assistant'}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn('group flex gap-3', isUser && 'flex-row-reverse')}
    >
      {!isUser && (
        <div className="mt-1 shrink-0">
          <Logo size={30} glow={streaming} />
        </div>
      )}
      <div className={cn('flex max-w-[78%] min-w-0 flex-col', isUser && 'items-end')}>
        <div
          className={cn(
            'rounded-3xl px-4.5 py-3 transition-shadow',
            isUser
              ? 'rounded-tr-lg border border-[rgb(var(--accent-rgb)/0.28)] bg-gradient-to-br from-[rgb(var(--accent-rgb)/0.22)] to-[rgb(var(--accent-rgb)/0.08)]'
              : 'glass rounded-tl-lg',
            highlighted && 'glow-ring'
          )}
        >
          {!isUser && <ToolChips tools={message.tools} />}
          {message.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {message.attachments.map((a) =>
                a.kind === 'image' && a.data ? (
                  <img key={a.id} src={`data:${a.mimeType};base64,${a.data}`} alt={a.name} className="max-h-48 rounded-xl border border-line" />
                ) : (
                  <span key={a.id} className="flex items-center gap-1.5 rounded-lg border border-line bg-black/20 px-2 py-1 text-xs text-muted">
                    {a.kind === 'image' ? <ImageIcon size={12} /> : <FileText size={12} />} {a.name}
                  </span>
                )
              )}
            </div>
          )}
          {isUser ? (
            <div className="selectable text-[0.94rem] leading-relaxed whitespace-pre-wrap">{message.content}</div>
          ) : message.content ? (
            <Markdown content={message.content} />
          ) : streaming ? (
            <TypingDots />
          ) : null}
          {streaming && message.content && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-accent align-middle" />}
          {message.status === 'error' && (
            <div className="mt-2 flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] px-3 py-2 text-xs text-danger">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span className="selectable flex-1">{message.error ?? 'Error desconocido'}</span>
              {onRetry && (
                <button onClick={onRetry} className="flex items-center gap-1 font-semibold hover:underline">
                  <RotateCcw size={12} /> Reintentar
                </button>
              )}
            </div>
          )}
          {message.status === 'cancelled' && <div className="mt-1.5 text-xs text-faint">Respuesta detenida.</div>}
        </div>
        {!streaming && message.content && (
          <div className={cn('mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100', isUser && 'flex-row-reverse')}>
            <CopyButton text={message.content} />
            {!isUser && (
              <button
                onClick={() => void voice.speak(message.content)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[0.7rem] text-muted hover:bg-white/6 hover:text-fg"
                title="Leer en voz alta"
              >
                <Volume2 size={13} /> Escuchar
              </button>
            )}
            <span className="px-1 text-[0.68rem] text-faint">
              {new Date(message.createdAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
              {message.model ? ` · ${message.model}` : message.provider === 'command' ? ' · orden directa' : ''}
            </span>
          </div>
        )}
      </div>
    </motion.div>
  )
})
