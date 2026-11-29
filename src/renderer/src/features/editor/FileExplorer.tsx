import { useCallback, useEffect, useState } from 'react'
import {
  ChevronRight,
  File,
  FilePlus2,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
  X,
  ExternalLink
} from 'lucide-react'
import type { FsEntry, Workspace } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { cn } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useEditor } from './editorStore'

function fileIcon(name: string) {
  if (/\.(md|txt|log)$/i.test(name)) return <FileText size={14} className="text-info" />
  if (/\.(ts|tsx|js|jsx|py|cs|cpp|c|h|java|go|rs|rb|php|lua|gd|json|html|css|scss|sh|ps1)$/i.test(name)) return <FileCode2 size={14} className="text-accent" />
  return <File size={14} className="text-faint" />
}

type Pending = { dir: string; kind: 'file' | 'folder' } | { rename: FsEntry }

function NameInput({ initial, onSubmit, onCancel }: { initial: string; onSubmit(v: string): void; onCancel(): void }) {
  const [v, setV] = useState(initial)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) onSubmit(v.trim())
      }}
      className="flex items-center gap-1 py-0.5 pr-2"
    >
      <input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        onBlur={onCancel}
        className="h-6 min-w-0 flex-1 rounded border border-[rgb(var(--accent-rgb)/0.5)] bg-black/40 px-1.5 text-xs outline-none"
      />
    </form>
  )
}

function DirectoryNode({
  path,
  depth,
  version,
  pending,
  setPending
}: {
  path: string
  depth: number
  version: number
  pending: Pending | null
  setPending(p: Pending | null): void
}) {
  const [entries, setEntries] = useState<FsEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const activePath = useEditor((s) => s.activePath)

  const load = useCallback(() => {
    api.editor
      .readDir(path)
      .then((e) => {
        setEntries(e)
        setError(null)
      })
      .catch((err) => setError(errorMessage(err)))
  }, [path])

  useEffect(load, [load, version])

  const act = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try {
      await fn()
      if (okMsg) notify('success', okMsg)
      useEditor.getState().refreshExplorer()
    } catch (err) {
      notify('error', 'Operación de archivo fallida', errorMessage(err))
    }
  }

  if (error) return <div className="px-3 py-1 text-xs text-danger" style={{ paddingLeft: depth * 12 + 12 }}>{error}</div>
  if (!entries) return <div className="px-3 py-1 text-xs text-faint" style={{ paddingLeft: depth * 12 + 12 }}>Cargando…</div>

  const creatingHere = pending && 'dir' in pending && pending.dir === path
  return (
    <div>
      {creatingHere && (
        <div style={{ paddingLeft: depth * 12 + 26 }}>
          <NameInput
            initial={pending.kind === 'file' ? 'nuevo.md' : 'nueva carpeta'}
            onCancel={() => setPending(null)}
            onSubmit={(name) => {
              setPending(null)
              void act(async () => {
                if (pending.kind === 'file') {
                  const e = await api.editor.createFile(path, name)
                  await useEditor.getState().openFile(e.path)
                } else await api.editor.createFolder(path, name)
              })
            }}
          />
        </div>
      )}
      {entries.map((e) => {
        const isRenaming = pending && 'rename' in pending && pending.rename.path === e.path
        return (
          <div key={e.path}>
            {isRenaming ? (
              <div style={{ paddingLeft: depth * 12 + 26 }}>
                <NameInput
                  initial={e.name}
                  onCancel={() => setPending(null)}
                  onSubmit={(name) => {
                    setPending(null)
                    void act(async () => {
                      const r = await api.editor.rename(e.path, name)
                      useEditor.getState().renamed(e.path, r.path, r.name)
                    })
                  }}
                />
              </div>
            ) : (
              <div
                className={cn(
                  'group flex h-7 cursor-pointer items-center gap-1.5 rounded-md pr-1 text-[0.8rem] transition-colors',
                  activePath === e.path ? 'bg-[rgb(var(--accent-rgb)/0.13)] text-fg' : 'text-muted hover:bg-white/4 hover:text-fg'
                )}
                style={{ paddingLeft: depth * 12 + 8 }}
                onClick={() => (e.isDirectory ? setOpen((o) => ({ ...o, [e.path]: !o[e.path] })) : void useEditor.getState().openFile(e.path))}
                title={e.path}
              >
                {e.isDirectory ? (
                  <>
                    <ChevronRight size={13} className={cn('shrink-0 transition-transform', open[e.path] && 'rotate-90')} />
                    {open[e.path] ? <FolderOpen size={14} className="shrink-0 text-warning" /> : <Folder size={14} className="shrink-0 text-warning" />}
                  </>
                ) : (
                  <span className="ml-[17px] shrink-0">{fileIcon(e.name)}</span>
                )}
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <span className="hidden shrink-0 items-center group-hover:flex" onClick={(ev) => ev.stopPropagation()}>
                  {e.isDirectory && (
                    <>
                      <button className="p-1 hover:text-accent" title="Nuevo archivo" onClick={() => (setOpen((o) => ({ ...o, [e.path]: true })), setPending({ dir: e.path, kind: 'file' }))}>
                        <FilePlus2 size={12} />
                      </button>
                      <button className="p-1 hover:text-accent" title="Nueva carpeta" onClick={() => (setOpen((o) => ({ ...o, [e.path]: true })), setPending({ dir: e.path, kind: 'folder' }))}>
                        <FolderPlus size={12} />
                      </button>
                    </>
                  )}
                  <button className="p-1 hover:text-accent" title="Renombrar" onClick={() => setPending({ rename: e })}>
                    <Pencil size={12} />
                  </button>
                  <button className="p-1 hover:text-accent" title="Mostrar en el Explorador" onClick={() => void api.editor.reveal(e.path)}>
                    <ExternalLink size={12} />
                  </button>
                  <button
                    className="p-1 hover:text-danger"
                    title="Enviar a la papelera"
                    onClick={() =>
                      void act(async () => {
                        await api.editor.trash(e.path)
                        useEditor.getState().close(e.path)
                      }, `${e.name} enviado a la papelera`)
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              </div>
            )}
            {e.isDirectory && open[e.path] && <DirectoryNode path={e.path} depth={depth + 1} version={version} pending={pending} setPending={setPending} />}
          </div>
        )
      })}
      {!entries.length && !creatingHere && <div className="py-1 text-xs text-faint" style={{ paddingLeft: depth * 12 + 26 }}>Carpeta vacía</div>}
    </div>
  )
}

function WorkspaceSection({ ws, version }: { ws: Workspace; version: number }) {
  const [open, setOpen] = useState(true)
  const [pending, setPending] = useState<Pending | null>(null)
  return (
    <div className="mb-2">
      <div className="group flex h-8 items-center gap-1 rounded-md px-2 text-[0.72rem] font-semibold tracking-wider text-fg/80 uppercase">
        <button className="flex min-w-0 flex-1 items-center gap-1" onClick={() => setOpen(!open)}>
          <ChevronRight size={13} className={cn('shrink-0 transition-transform', open && 'rotate-90')} />
          <span className="truncate" title={ws.path}>
            {ws.name}
          </span>
        </button>
        <span className="hidden items-center group-hover:flex">
          <button className="p-1 text-muted hover:text-accent" title="Nuevo archivo" onClick={() => (setOpen(true), setPending({ dir: ws.path, kind: 'file' }))}>
            <FilePlus2 size={13} />
          </button>
          <button className="p-1 text-muted hover:text-accent" title="Nueva carpeta" onClick={() => (setOpen(true), setPending({ dir: ws.path, kind: 'folder' }))}>
            <FolderPlus size={13} />
          </button>
          {!ws.isDefault && (
            <button
              className="p-1 text-muted hover:text-danger"
              title="Quitar del espacio de trabajo (no borra archivos)"
              onClick={async () => {
                await api.editor.removeWorkspace(ws.path)
                await useEditor.getState().loadWorkspaces()
              }}
            >
              <X size={13} />
            </button>
          )}
        </span>
      </div>
      {open && <DirectoryNode path={ws.path} depth={0} version={version} pending={pending} setPending={setPending} />}
    </div>
  )
}

export function FileExplorer() {
  const workspaces = useEditor((s) => s.workspaces)
  const version = useEditor((s) => s.explorerVersion)
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 px-3 pt-3 pb-2">
        <span className="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Explorador</span>
        <div className="ml-auto flex gap-0.5">
          <button className="rounded-md p-1.5 text-muted hover:bg-white/5 hover:text-fg" title="Actualizar" onClick={() => useEditor.getState().refreshExplorer()}>
            <RefreshCw size={13} />
          </button>
          <button
            className="rounded-md p-1.5 text-muted hover:bg-white/5 hover:text-fg"
            title="Añadir carpeta de trabajo"
            onClick={async () => {
              const ws = await api.editor.addWorkspace().catch((err) => notify('error', 'No se pudo añadir', errorMessage(err)))
              if (ws) await useEditor.getState().loadWorkspaces()
            }}
          >
            <FolderPlus size={14} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-1.5 pb-3">
        {workspaces.map((ws) => (
          <WorkspaceSection key={ws.path} ws={ws} version={version} />
        ))}
      </div>
    </div>
  )
}
