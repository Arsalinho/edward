import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AppWindow, CornerDownLeft, FolderOpen, Search, Sparkles, Terminal } from 'lucide-react'
import type { AppEntry } from '@shared/types'
import { matchScore } from '@shared/text'
import { api, errorMessage } from '../../lib/api'
import { cn } from '../../lib/utils'
import { useUi } from '../../stores/uiStore'
import { useChat } from '../../stores/chatStore'
import { notify } from '../../stores/notificationStore'
import { NAV_ITEMS } from '../layout/navigation'

interface PaletteItem {
  id: string
  label: string
  hint: string
  icon: React.ReactNode
  score: number
  run(): void | Promise<void>
}

/** Paleta de comandos (Ctrl+K): navegar, abrir apps, carpetas o enviar una orden a Eduardo. */
export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen)
  const setOpen = useUi((s) => s.setPalette)
  const navigate = useUi((s) => s.navigate)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [apps, setApps] = useState<AppEntry[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
    // Quita el foco de cualquier editor (Monaco) y lo lleva al buscador, aunque la animación aún no haya terminado.
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    const focus = () => inputRef.current?.focus()
    const timers = [0, 40, 120].map((ms) => window.setTimeout(focus, ms))
    void api.system.apps.list().then(setApps).catch(() => undefined)
    // Mientras está abierta, ninguna pulsación puede acabar en el editor que tenía el foco.
    const redirect = (e: KeyboardEvent) => {
      const input = inputRef.current
      if (!input || e.target === input) return
      if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter' || e.key.startsWith('Arrow')) input.focus()
    }
    window.addEventListener('keydown', redirect, true)
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
      window.removeEventListener('keydown', redirect, true)
    }
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim()
    const list: PaletteItem[] = []
    for (const n of NAV_ITEMS) {
      const s = q ? Math.max(matchScore(q, n.label), matchScore(q, n.description) * 0.8) : 0.5
      if (!q || s > 0.5) {
        list.push({ id: `nav-${n.id}`, label: `Ir a ${n.label}`, hint: n.description, icon: <n.icon size={16} />, score: s, run: () => navigate(n.id) })
      }
    }
    const folders = [
      ['downloads', 'Descargas'],
      ['documents', 'Documentos'],
      ['desktop', 'Escritorio']
    ] as const
    for (const [id, label] of folders) {
      const s = q ? matchScore(q, label) : 0.3
      if (!q || s > 0.6) {
        list.push({
          id: `folder-${id}`,
          label: `Abrir ${label}`,
          hint: 'Carpeta',
          icon: <FolderOpen size={16} />,
          score: s * 0.9,
          run: () => api.system.files.openKnown(id)
        })
      }
    }
    if (q) {
      for (const a of apps) {
        if (a.status === 'blocked') continue
        const s = Math.max(matchScore(q, a.name), ...a.aliases.map((x) => matchScore(q, x)))
        if (s > 0.6) {
          list.push({
            id: `app-${a.id}`,
            label: `Abrir ${a.name}`,
            hint: a.status === 'authorized' ? 'Aplicación' : 'Aplicación · sin autorizar',
            icon: <AppWindow size={16} />,
            score: s,
            run: () => api.system.apps.launch(a.id)
          })
        }
      }
      list.push({
        id: 'ask',
        label: `Pedir a Eduardo: "${q}"`,
        hint: 'Enviar como mensaje',
        icon: <Sparkles size={16} />,
        score: 0.55,
        run: async () => {
          navigate('chat')
          await useChat.getState().send(q, [])
        }
      })
      list.push({
        id: 'search-files',
        label: `Buscar archivos: "${q}"`,
        hint: 'Sistema',
        icon: <Search size={16} />,
        score: 0.4,
        run: () => {
          navigate('system')
          window.dispatchEvent(new CustomEvent('edward:file-search', { detail: q }))
        }
      })
    }
    return list.sort((a, b) => b.score - a.score).slice(0, 12)
  }, [query, apps, navigate])

  useEffect(() => setIndex(0), [query])

  const run = async (item: PaletteItem | undefined) => {
    if (!item) return
    setOpen(false)
    try {
      await item.run()
    } catch (err) {
      notify('error', 'No se pudo completar', errorMessage(err))
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="no-drag fixed inset-0 z-50 flex justify-center bg-black/45 pt-[14vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            className="glass-strong h-fit w-[640px] overflow-hidden rounded-3xl"
            data-testid="command-palette"
          >
            <div className="flex items-center gap-3 border-b border-line px-5">
              <Terminal size={18} className="text-accent" />
              <input
                ref={inputRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false)
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setIndex((i) => Math.min(items.length - 1, i + 1))
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setIndex((i) => Math.max(0, i - 1))
                  }
                  if (e.key === 'Enter') void run(items[index])
                }}
                placeholder="Escribe un comando, una app o pide algo a Eduardo…"
                className="h-14 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-faint"
              />
              <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[0.65rem] text-faint">ESC</kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {items.map((item, i) => (
                <li key={item.id}>
                  <button
                    onMouseEnter={() => setIndex(i)}
                    onClick={() => void run(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
                      i === index ? 'bg-[rgb(var(--accent-rgb)/0.13)] text-fg' : 'text-muted'
                    )}
                  >
                    <span className={cn(i === index ? 'text-accent' : 'text-faint')}>{item.icon}</span>
                    <span className="flex-1 truncate">{item.label}</span>
                    <span className="text-xs text-faint">{item.hint}</span>
                    {i === index && <CornerDownLeft size={14} className="text-accent" />}
                  </button>
                </li>
              ))}
              {!items.length && <li className="px-3 py-6 text-center text-sm text-muted">Sin resultados</li>}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
