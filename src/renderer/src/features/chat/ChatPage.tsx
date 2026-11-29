import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, MessageCircle, Search, Sparkles } from 'lucide-react'
import type { MessageSearchHit } from '@shared/types'
import { api } from '../../lib/api'
import { relativeTime } from '../../lib/utils'
import { useChat } from '../../stores/chatStore'
import { useSettings } from '../../stores/settingsStore'
import { useAssistant, effectiveActivity } from '../../stores/assistantStore'
import { ResizableGroup, ResizablePanel, ResizeHandle } from '../../components/ui/Resizable'
import { EmptyState, Spinner } from '../../components/ui/Feedback'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { AvatarCanvas } from '../avatar/AvatarCanvas'
import { ConversationList } from './ConversationList'
import { MessageBubble } from './MessageBubble'
import { Composer } from './Composer'

const SUGGESTIONS = ['Abre Spotify', '¿Qué canción está sonando?', 'Busca vídeos sobre Blender', 'Crea una nota con mis tareas de hoy', 'Abre mis descargas', '¿Cómo va mi PC?']

const ACTIVITY_TEXT = { idle: 'A tu disposición', listening: 'Te escucho…', thinking: 'Pensando…', speaking: 'Respondiendo…' }

function SearchDialog({ open, onClose, onPick }: { open: boolean; onClose(): void; onPick(hit: MessageSearchHit): void }) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<MessageSearchHit[]>([])
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!open) return
    if (query.trim().length < 2) {
      setHits([])
      return
    }
    setLoading(true)
    const id = window.setTimeout(() => {
      void api.chat
        .search(query)
        .then(setHits)
        .finally(() => setLoading(false))
    }, 250)
    return () => window.clearTimeout(id)
  }, [query, open])
  return (
    <Modal open={open} onClose={onClose} title="Buscar en los mensajes" className="max-w-2xl">
      <Input autoFocus icon={<Search size={15} />} placeholder="Texto a buscar en todas las conversaciones…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="mt-3 max-h-[50vh] overflow-y-auto">
        {loading && (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        )}
        {!loading && query.trim().length >= 2 && !hits.length && <div className="py-6 text-center text-sm text-muted">Sin resultados</div>}
        {hits.map((h) => (
          <button key={h.messageId} onClick={() => onPick(h)} className="mb-1 w-full rounded-xl px-3 py-2.5 text-left hover:bg-white/5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-accent">{h.conversationTitle}</span>
              <span className="text-faint">· {h.role === 'user' ? 'Tú' : 'Eduardo'} · {relativeTime(h.createdAt)}</span>
            </div>
            <div className="mt-0.5 line-clamp-2 text-sm text-muted">{h.snippet}</div>
          </button>
        ))}
      </div>
    </Modal>
  )
}

export function ChatPage() {
  const { activeId, messages, streaming, loadingMessages, conversations } = useChat()
  const name = useSettings((s) => s.settings.assistant.name)
  const activity = useAssistant((s) => effectiveActivity(s))
  const list = activeId ? (messages[activeId] ?? []) : []
  const isStreaming = !!(activeId && streaming[activeId])
  const scrollRef = useRef<HTMLDivElement>(null)
  const [stick, setStick] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)
  const [highlight, setHighlight] = useState<string | null>(null)

  // Abre la conversación más reciente si no hay ninguna seleccionada.
  useEffect(() => {
    if (!activeId && conversations[0]) void useChat.getState().select(conversations[0].id)
  }, [activeId, conversations])

  const lastContent = list[list.length - 1]?.content.length ?? 0
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && stick && !highlight) el.scrollTop = el.scrollHeight
  }, [list.length, lastContent, stick, highlight])

  useEffect(() => {
    if (!highlight) return
    const t = window.setTimeout(() => {
      document.getElementById(`msg-${highlight}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 120)
    const clear = window.setTimeout(() => setHighlight(null), 3500)
    return () => {
      window.clearTimeout(t)
      window.clearTimeout(clear)
    }
  }, [highlight, list.length])

  const retry = (index: number) => {
    const previousUser = [...list.slice(0, index)].reverse().find((m) => m.role === 'user')
    if (previousUser) void useChat.getState().send(previousUser.content, previousUser.attachments)
  }

  return (
    <>
      <ResizableGroup id="chat">
        <ResizablePanel defaultSize="22" minSize="14" maxSize="35">
          <ConversationList onOpenSearch={() => setSearchOpen(true)} />
        </ResizablePanel>
        <ResizeHandle />
        <ResizablePanel defaultSize="54" minSize="35">
          <div className="relative flex h-full flex-col py-4">
            <div
              ref={scrollRef}
              className="relative flex-1 overflow-y-auto px-6"
              onScroll={(e) => {
                const el = e.currentTarget
                setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 80)
              }}
              data-testid="message-list"
            >
              {loadingMessages && (
                <div className="flex justify-center py-10">
                  <Spinner />
                </div>
              )}
              {!loadingMessages && !list.length && (
                <div className="flex h-full flex-col items-center justify-center">
                  <EmptyState
                    icon={<MessageCircle size={24} />}
                    title={`Habla con ${name}`}
                    description="Pregunta lo que quieras o pídele que haga algo en tu PC. También puedes adjuntar archivos o hablarle por voz."
                  />
                  <div className="flex max-w-xl flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => void useChat.getState().send(s, [])}
                        className="flex items-center gap-1.5 rounded-full border border-line bg-[rgb(var(--surface-rgb)/0.5)] px-3 py-1.5 text-xs text-muted transition hover:border-[rgb(var(--accent-rgb)/0.4)] hover:text-fg"
                      >
                        <Sparkles size={12} className="text-accent" /> {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mx-auto flex max-w-3xl flex-col gap-5 pb-4">
                {list.map((m, i) => (
                  <MessageBubble key={m.id} message={m} highlighted={highlight === m.id} onRetry={m.status === 'error' ? () => retry(i) : undefined} />
                ))}
              </div>
            </div>
            {!stick && (
              <button
                onClick={() => setStick(true)}
                className="glass-strong absolute bottom-28 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full px-3 py-1.5 text-xs text-muted hover:text-fg"
              >
                <ArrowDown size={13} /> Ir al final
              </button>
            )}
            <div className="mx-auto w-full max-w-3xl px-6 pt-2">
              <Composer streaming={isStreaming} />
            </div>
          </div>
        </ResizablePanel>
        <ResizeHandle />
        <ResizablePanel defaultSize="24" minSize="0" collapsible collapsedSize="0">
          <div className="flex h-full flex-col items-center pt-4 pb-6">
            <AvatarCanvas className="min-h-0 w-full flex-1" framing="portrait" />
            <div className="text-center">
              <div className="font-display text-lg font-semibold">{name}</div>
              <div className="text-xs text-muted">{ACTIVITY_TEXT[activity]}</div>
            </div>
          </div>
        </ResizablePanel>
      </ResizableGroup>
      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onPick={(hit) => {
          setSearchOpen(false)
          void useChat.getState().select(hit.conversationId)
          setHighlight(hit.messageId)
        }}
      />
    </>
  )
}
