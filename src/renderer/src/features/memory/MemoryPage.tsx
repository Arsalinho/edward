import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bot, Brain, Check, Pencil, Pin, PinOff, Plus, Search, Trash2, User, X } from 'lucide-react'
import type { MemoryCategory, MemoryItem } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { cn, relativeTime } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useSettings } from '../../stores/settingsStore'
import { Panel, PageHeader } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { Input, Select, Switch, Textarea } from '../../components/ui/Field'
import { Badge, EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { Modal } from '../../components/ui/Modal'

const CATEGORIES: { id: MemoryCategory; label: string }[] = [
  { id: 'preference', label: 'Preferencia' },
  { id: 'fact', label: 'Dato' },
  { id: 'person', label: 'Persona' },
  { id: 'project', label: 'Proyecto' },
  { id: 'other', label: 'Otro' }
]
const LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<MemoryCategory, string>

export default function MemoryPage() {
  const privacy = useSettings((s) => s.settings.privacy)
  const update = useSettings((s) => s.update)
  const [items, setItems] = useState<MemoryItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<MemoryCategory | 'all'>('all')
  const [draft, setDraft] = useState('')
  const [draftCat, setDraftCat] = useState<MemoryCategory>('preference')
  const [editing, setEditing] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)

  const load = (q = query) =>
    api.memory
      .list(q || undefined)
      .then((m) => (setItems(m), setError(null)))
      .catch((err) => setError(errorMessage(err)))

  // Carga inmediata al abrir; las búsquedas se agrupan con un pequeño retardo.
  useEffect(() => {
    const id = window.setTimeout(() => void load(query), query ? 200 : 0)
    return () => window.clearTimeout(id)
  }, [query])

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) notify('success', ok)
      await load()
    } catch (err) {
      notify('error', 'No se pudo completar', errorMessage(err))
    }
  }

  const visible = (items ?? []).filter((m) => filter === 'all' || m.category === filter)

  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 pt-6 pb-6">
      <PageHeader
        eyebrow="Memoria"
        title="Lo que Eduardo recuerda"
        subtitle="Revisa, edita o elimina cualquier recuerdo. Se guardan sólo en tu PC (SQLite local)."
        actions={
          <Button variant="danger" icon={<Trash2 size={15} />} disabled={!items?.length} onClick={() => setConfirmClear(true)}>
            Borrar todo
          </Button>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <div className="mb-4 flex gap-2">
            <div className="flex-1">
              <Input icon={<Search size={15} />} placeholder="Buscar en la memoria…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <Select value={filter} onChange={(e) => setFilter(e.target.value as MemoryCategory | 'all')} className="w-44">
              <option value="all">Todas las categorías</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          {error && <ErrorState message={error} onRetry={() => void load()} />}
          {!items && !error && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="mb-2 h-16" />)}
          {items && !visible.length && (
            <EmptyState icon={<Brain size={24} />} title={query ? 'Nada coincide' : 'Aún no hay recuerdos'} description='Dile a Eduardo "recuerda que…" o añade uno a mano.' />
          )}
          <AnimatePresence initial={false}>
            {visible.map((m) => (
              <motion.div
                key={m.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                className="group mb-2 flex items-start gap-3 rounded-2xl border border-line bg-[rgb(var(--surface-rgb)/0.5)] px-4 py-3"
                data-testid="memory-item"
              >
                <div className={cn('mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl', m.source === 'assistant' ? 'bg-[rgb(var(--accent-rgb)/0.12)] text-accent' : 'bg-white/5 text-muted')}>
                  {m.source === 'assistant' ? <Bot size={15} /> : <User size={15} />}
                </div>
                <div className="min-w-0 flex-1">
                  {editing === m.id ? (
                    <div className="flex flex-col gap-2">
                      <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} autoFocus className="min-h-16" />
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="primary" icon={<Check size={13} />} onClick={() => void run(() => api.memory.update(m.id, { content: editText }), 'Recuerdo actualizado').then(() => setEditing(null))}>
                          Guardar
                        </Button>
                        <Button size="sm" variant="ghost" icon={<X size={13} />} onClick={() => setEditing(null)}>
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="selectable text-sm leading-relaxed">{m.content}</div>
                  )}
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-faint">
                    <Badge tone={m.category === 'preference' ? 'accent' : 'muted'}>{LABEL[m.category]}</Badge>
                    {m.pinned && <Badge tone="info">Fijado</Badge>}
                    <span>{m.source === 'assistant' ? 'Guardado por Eduardo' : 'Añadido por ti'}</span>
                    <span>· {relativeTime(m.updatedAt)}</span>
                  </div>
                </div>
                {editing !== m.id && (
                  <div className="flex gap-0.5 opacity-50 transition group-hover:opacity-100">
                    <Button size="icon-sm" variant="ghost" title={m.pinned ? 'Desfijar' : 'Fijar (siempre en contexto)'} onClick={() => void run(() => api.memory.update(m.id, { pinned: !m.pinned }))}>
                      {m.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      title="Editar"
                      onClick={() => {
                        setEditing(m.id)
                        setEditText(m.content)
                      }}
                    >
                      <Pencil size={14} />
                    </Button>
                    <Button size="icon-sm" variant="ghost" title="Eliminar" onClick={() => void run(() => api.memory.remove(m.id), 'Recuerdo eliminado')}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <div className="flex flex-col gap-5">
          <Panel className="p-5">
            <div className="mb-3 font-display text-sm font-semibold">Añadir recuerdo</div>
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ej.: Prefiero respuestas cortas por las mañanas." className="min-h-20" data-testid="memory-draft" />
            <div className="mt-2 flex gap-2">
              <Select value={draftCat} onChange={(e) => setDraftCat(e.target.value as MemoryCategory)}>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                disabled={!draft.trim()}
                data-testid="memory-add"
                onClick={() =>
                  void run(async () => {
                    await api.memory.create({ content: draft.trim(), category: draftCat })
                    setDraft('')
                  }, 'Recuerdo guardado')
                }
              >
                Añadir
              </Button>
            </div>
          </Panel>
          <Panel className="p-5">
            <div className="mb-1 font-display text-sm font-semibold">Privacidad de la memoria</div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span>Usar la memoria en las respuestas</span>
              <Switch checked={privacy.memoryEnabled} onChange={(v) => void update({ privacy: { memoryEnabled: v } })} label="Usar memoria" />
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span>Eduardo puede guardar recuerdos</span>
              <Switch checked={privacy.aiCanWriteMemory} onChange={(v) => void update({ privacy: { aiCanWriteMemory: v } })} label="Eduardo puede guardar" />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-faint">Nunca se guardan contraseñas, claves ni datos bancarios. Los recuerdos fijados y las preferencias se incluyen siempre en el contexto.</p>
          </Panel>
        </div>
      </div>
      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="¿Borrar toda la memoria?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmClear(false)
                void run(() => api.memory.clear(), 'Memoria borrada')
              }}
            >
              Borrar todo
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Se eliminarán los {items?.length ?? 0} recuerdos. No se puede deshacer.</p>
      </Modal>
    </div>
  )
}
