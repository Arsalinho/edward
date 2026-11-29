import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, MessageSquarePlus, Pencil, Pin, PinOff, Search, TextSearch, Trash2, X } from 'lucide-react'
import { cn, relativeTime } from '../../lib/utils'
import { useChat } from '../../stores/chatStore'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { EmptyState, Skeleton } from '../../components/ui/Feedback'
import { Modal } from '../../components/ui/Modal'

export function ConversationList({ onOpenSearch }: { onOpenSearch(): void }) {
  const { conversations, activeId, streaming, loadingList } = useChat()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  useEffect(() => {
    const id = window.setTimeout(() => void useChat.getState().loadConversations(query || undefined), query ? 220 : 0)
    return () => window.clearTimeout(id)
  }, [query])

  const toDelete = conversations.find((c) => c.id === confirmDelete)

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 pt-5 pb-3">
        <div className="font-display text-base font-semibold">Conversaciones</div>
        <div className="ml-auto flex gap-1">
          <Button size="icon-sm" variant="ghost" onClick={onOpenSearch} title="Buscar en todos los mensajes" aria-label="Buscar mensajes">
            <TextSearch size={16} />
          </Button>
          <Button size="icon-sm" variant="primary" onClick={() => void useChat.getState().create()} title="Nueva conversación" aria-label="Nueva conversación" data-testid="chat-new">
            <MessageSquarePlus size={16} />
          </Button>
        </div>
      </div>
      <div className="px-4 pb-3">
        <Input icon={<Search size={15} />} placeholder="Filtrar…" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9" />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {loadingList && !conversations.length && (
          <div className="flex flex-col gap-2 px-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        )}
        {!loadingList && !conversations.length && (
          <EmptyState title={query ? 'Sin coincidencias' : 'Sin conversaciones'} description={query ? undefined : 'Empieza una nueva para hablar con Eduardo.'} />
        )}
        <AnimatePresence initial={false}>
          {conversations.map((c) => {
            const active = c.id === activeId
            return (
              <motion.div
                key={c.id}
                layout
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className={cn(
                  'group relative mb-1 flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 transition-colors',
                  active ? 'bg-[rgb(var(--accent-rgb)/0.12)]' : 'hover:bg-white/4'
                )}
                onClick={() => editing !== c.id && void useChat.getState().select(c.id)}
                data-testid="conversation-item"
              >
                {active && <span className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-accent" />}
                <div className="min-w-0 flex-1">
                  {editing === c.id ? (
                    <form
                      className="flex items-center gap-1"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (draft.trim()) void useChat.getState().rename(c.id, draft.trim())
                        setEditing(null)
                      }}
                    >
                      <input
                        autoFocus
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
                        className="h-7 min-w-0 flex-1 rounded-md border border-line bg-black/30 px-2 text-sm outline-none"
                      />
                      <button type="submit" className="text-accent" aria-label="Guardar nombre">
                        <Check size={15} />
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="text-faint" aria-label="Cancelar">
                        <X size={15} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        {c.pinned && <Pin size={11} className="shrink-0 text-accent" />}
                        <span className={cn('truncate text-sm', active ? 'font-semibold' : 'font-medium')}>{c.title}</span>
                        {streaming[c.id] && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" />}
                      </div>
                      <div className="truncate text-xs text-faint">{c.lastMessage ?? 'Vacía'}</div>
                    </>
                  )}
                </div>
                {editing !== c.id && (
                  <>
                    <span className="text-[0.65rem] text-faint group-hover:hidden">{relativeTime(c.updatedAt)}</span>
                    <div className="hidden items-center gap-0.5 group-hover:flex" onClick={(e) => e.stopPropagation()}>
                      <button className="rounded-md p-1 text-faint hover:text-fg" title={c.pinned ? 'Desfijar' : 'Fijar'} onClick={() => void useChat.getState().pin(c.id, !c.pinned)}>
                        {c.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                      </button>
                      <button
                        className="rounded-md p-1 text-faint hover:text-fg"
                        title="Renombrar"
                        onClick={() => {
                          setDraft(c.title)
                          setEditing(c.id)
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button className="rounded-md p-1 text-faint hover:text-danger" title="Eliminar" onClick={() => setConfirmDelete(c.id)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
      <Modal
        open={!!toDelete}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar conversación"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (toDelete) void useChat.getState().remove(toDelete.id)
                setConfirmDelete(null)
              }}
            >
              Eliminar
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Se eliminará <strong className="text-fg">{toDelete?.title}</strong> y todos sus mensajes. Esta acción no se puede deshacer.
        </p>
      </Modal>
    </div>
  )
}
