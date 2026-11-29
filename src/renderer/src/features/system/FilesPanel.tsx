import { useEffect, useState } from 'react'
import { Download, ExternalLink, FileSearch, Folder, FolderOpen, Home, Image, Monitor, Music, Search, Video, FileText } from 'lucide-react'
import type { FileSearchHit, KnownFolder } from '@shared/types'
import { formatBytes } from '@shared/text'
import { api, errorMessage } from '../../lib/api'
import { notify } from '../../stores/notificationStore'
import { useSettings } from '../../stores/settingsStore'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback'
import { Panel, PanelHeader } from '../../components/ui/Panel'

const FOLDERS: { id: KnownFolder; label: string; icon: React.ReactNode }[] = [
  { id: 'desktop', label: 'Escritorio', icon: <Monitor size={16} /> },
  { id: 'documents', label: 'Documentos', icon: <FileText size={16} /> },
  { id: 'downloads', label: 'Descargas', icon: <Download size={16} /> },
  { id: 'pictures', label: 'Imágenes', icon: <Image size={16} /> },
  { id: 'music', label: 'Música', icon: <Music size={16} /> },
  { id: 'videos', label: 'Vídeos', icon: <Video size={16} /> },
  { id: 'home', label: 'Carpeta personal', icon: <Home size={16} /> }
]

/** Búsqueda de archivos (índice de Windows + carpetas de proyectos) y accesos a carpetas. */
export function FilesPanel() {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<FileSearchHit[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const projects = useSettings((s) => s.settings.files.projectFolders)

  const search = async (q: string) => {
    if (q.trim().length < 2) return
    setLoading(true)
    setError(null)
    try {
      setHits(await api.system.files.search(q.trim()))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const onSearch = (e: Event) => {
      const q = (e as CustomEvent<string>).detail
      setQuery(q)
      void search(q)
    }
    window.addEventListener('edward:file-search', onSearch)
    return () => window.removeEventListener('edward:file-search', onSearch)
  }, [])

  const safe = (fn: () => Promise<unknown>) => fn().catch((err) => notify('error', 'No se pudo abrir', errorMessage(err)))

  return (
    <div className="grid h-full min-h-0 grid-cols-[1fr_300px] gap-4">
      <div className="flex min-h-0 flex-col">
        <form
          className="flex gap-2 pb-4"
          onSubmit={(e) => {
            e.preventDefault()
            void search(query)
          }}
        >
          <div className="flex-1">
            <Input icon={<Search size={15} />} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre del archivo o carpeta…" data-testid="file-search-input" />
          </div>
          <Button type="submit" variant="primary" loading={loading} icon={<FileSearch size={15} />}>
            Buscar
          </Button>
        </form>
        {error && <ErrorState message={error} />}
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
              <Spinner /> Buscando en el índice de Windows y tus proyectos…
            </div>
          )}
          {!loading && hits && !hits.length && <EmptyState icon={<FileSearch size={22} />} title="Sin resultados" description="Prueba con otra parte del nombre." />}
          {!loading && !hits && <EmptyState icon={<FileSearch size={22} />} title="Busca en tu PC" description="Usa el índice de Windows Search y tus carpetas de proyectos. También puedes pedírselo a Eduardo." />}
          {!loading &&
            hits?.map((h) => (
              <div key={h.path} className="group mb-1.5 flex items-center gap-3 rounded-xl border border-line bg-[rgb(var(--surface-rgb)/0.45)] px-3.5 py-2.5">
                {h.isDirectory ? <Folder size={17} className="shrink-0 text-warning" /> : <FileText size={17} className="shrink-0 text-accent" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{h.name}</div>
                  <div className="selectable truncate text-xs text-faint" title={h.path}>
                    {h.directory}
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs text-faint">
                  {!h.isDirectory && <div>{formatBytes(h.size)}</div>}
                  {h.modifiedAt > 0 && <div>{new Date(h.modifiedAt).toLocaleDateString('es-ES')}</div>}
                </div>
                <div className="flex gap-1 opacity-60 group-hover:opacity-100">
                  <Button size="icon-sm" variant="ghost" title="Abrir" onClick={() => void safe(() => api.system.files.open(h.path))}>
                    <FolderOpen size={15} />
                  </Button>
                  <Button size="icon-sm" variant="ghost" title="Mostrar en la carpeta" onClick={() => void safe(() => api.system.files.reveal(h.path))}>
                    <ExternalLink size={15} />
                  </Button>
                </div>
              </div>
            ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
        <Panel>
          <PanelHeader title="Carpetas" subtitle="Acceso directo" />
          <div className="grid grid-cols-2 gap-2 px-4 pb-4">
            {FOLDERS.map((f) => (
              <button
                key={f.id}
                onClick={() => void safe(() => api.system.files.openKnown(f.id))}
                className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left text-xs text-muted transition hover:border-[rgb(var(--accent-rgb)/0.4)] hover:text-fg"
              >
                <span className="text-accent">{f.icon}</span> {f.label}
              </button>
            ))}
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Proyectos" subtitle="Configurables en Ajustes → Windows" />
          <div className="flex flex-col gap-1.5 px-4 pb-4">
            {projects.map((p) => (
              <button
                key={p.path}
                onClick={() => void safe(() => api.system.files.open(p.path))}
                className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-xs hover:border-[rgb(var(--accent-rgb)/0.4)]"
                title={p.path}
              >
                <Folder size={15} className="text-warning" />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
              </button>
            ))}
            {!projects.length && <div className="text-xs text-muted">Añade tus carpetas de proyectos para que Eduardo pueda abrirlas y buscar en ellas.</div>}
          </div>
        </Panel>
      </div>
    </div>
  )
}
