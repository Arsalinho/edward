import { useState } from 'react'
import { Search } from 'lucide-react'
import type { TextSearchHit } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { Input, Select } from '../../components/ui/Field'
import { Spinner } from '../../components/ui/Feedback'
import { useEditor } from './editorStore'

/** Búsqueda de texto en los archivos de un espacio de trabajo. */
export function SearchPanel({ onReveal }: { onReveal(path: string, line: number, column: number): void }) {
  const workspaces = useEditor((s) => s.workspaces)
  const [root, setRoot] = useState('')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<TextSearchHit[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const target = root || workspaces[0]?.path || ''

  const run = async () => {
    if (query.trim().length < 2 || !target) return
    setLoading(true)
    setError(null)
    try {
      setHits(await api.editor.search(query.trim(), target))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const grouped = (hits ?? []).reduce<Record<string, TextSearchHit[]>>((acc, h) => {
    ;(acc[h.path] ??= []).push(h)
    return acc
  }, {})

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-2 px-3 pt-3 pb-2">
        <span className="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Buscar</span>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <Input icon={<Search size={14} />} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Texto…" className="h-9" />
        </form>
        <Select value={target} onChange={(e) => setRoot(e.target.value)} className="h-9 text-xs">
          {workspaces.map((w) => (
            <option key={w.path} value={w.path}>
              {w.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3 text-xs">
        {loading && (
          <div className="flex justify-center py-4">
            <Spinner />
          </div>
        )}
        {error && <div className="px-2 text-danger">{error}</div>}
        {hits && !loading && <div className="px-2 pb-2 text-faint">{hits.length} coincidencias</div>}
        {Object.entries(grouped).map(([path, list]) => (
          <div key={path} className="mb-2">
            <div className="truncate px-2 py-1 font-semibold text-fg/85" title={path}>
              {list[0].name}
            </div>
            {list.slice(0, 50).map((h, i) => (
              <button
                key={i}
                onClick={() => onReveal(h.path, h.line, h.column)}
                className="flex w-full gap-2 rounded-md px-2 py-1 text-left text-muted hover:bg-white/5 hover:text-fg"
              >
                <span className="shrink-0 text-faint tabular-nums">{h.line || '—'}</span>
                <span className="truncate font-mono">{h.preview}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
