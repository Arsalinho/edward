import './monacoSetup'
import { useEffect, useRef, useState } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import { Circle, Code2, FileUp, FolderTree, Save, Search, StickyNote, X } from 'lucide-react'
import { api, errorMessage } from '../../lib/api'
import { cn } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useSettings } from '../../stores/settingsStore'
import { ResizableGroup, ResizablePanel, ResizeHandle } from '../../components/ui/Resizable'
import { Button } from '../../components/ui/Button'
import { EmptyState, Spinner } from '../../components/ui/Feedback'
import { FileExplorer } from './FileExplorer'
import { SearchPanel } from './SearchPanel'
import { isDirty, useEditor } from './editorStore'
import { LANGUAGE_LABELS, languageFor } from './monacoSetup'

function Tabs() {
  const { tabs, activePath } = useEditor()
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <div className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-line" data-testid="editor-tabs">
      {tabs.map((t) => (
        <div
          key={t.path}
          onClick={() => useEditor.getState().activate(t.path)}
          onAuxClick={(e) => e.button === 1 && useEditor.getState().close(t.path)}
          title={t.path}
          className={cn(
            'group relative flex shrink-0 cursor-pointer items-center gap-2 border-r border-line px-3.5 text-[0.8rem] transition-colors',
            t.path === activePath ? 'bg-[rgb(var(--accent-rgb)/0.07)] text-fg' : 'text-muted hover:text-fg'
          )}
        >
          {t.path === activePath && <span className="absolute inset-x-0 top-0 h-0.5 bg-accent" />}
          <span className="max-w-44 truncate">{t.name}</span>
          {t.saving ? (
            <Spinner size={11} />
          ) : (
            <button
              className="grid h-5 w-5 place-items-center rounded hover:bg-white/10"
              aria-label={`Cerrar ${t.name}`}
              onClick={(e) => {
                e.stopPropagation()
                if (isDirty(t) && confirm !== t.path) {
                  setConfirm(t.path)
                  notify('warning', `${t.name} tiene cambios sin guardar`, 'Pulsa otra vez la X para cerrar sin guardar, o Ctrl+S para guardar.')
                  return
                }
                setConfirm(null)
                useEditor.getState().close(t.path)
              }}
            >
              {isDirty(t) ? <Circle size={8} className="fill-accent text-accent group-hover:hidden" /> : null}
              <X size={13} className={cn(isDirty(t) && 'hidden group-hover:block')} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export default function EditorPage() {
  const { tabs, activePath } = useEditor()
  const editorSettings = useSettings((s) => s.settings.editor)
  const [sidePanel, setSidePanel] = useState<'files' | 'search'>('files')
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const pendingReveal = useRef<{ line: number; column: number } | null>(null)
  const active = tabs.find((t) => t.path === activePath)

  useEffect(() => {
    void useEditor.getState().loadWorkspaces()
    return api.on('evt:editor-open', ({ path }) => {
      void useEditor.getState().loadWorkspaces()
      void useEditor.getState().openFile(path)
    })
  }, [])

  // Guardado automático tras un periodo sin escribir.
  useEffect(() => {
    if (!editorSettings.autoSave || !active || !isDirty(active)) return
    const id = window.setTimeout(() => void useEditor.getState().save(active.path), editorSettings.autoSaveDelayMs)
    return () => window.clearTimeout(id)
  }, [active?.content, active, editorSettings.autoSave, editorSettings.autoSaveDelayMs])

  // Ctrl+S guarda, Ctrl+O abre.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        void useEditor.getState().save()
      } else if (e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void openDialog()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openDialog = async () => {
    try {
      const file = await api.editor.openDialog()
      if (file) useEditor.getState().openLoaded(file)
    } catch (err) {
      notify('error', 'No se pudo abrir', errorMessage(err))
    }
  }

  const newNote = async () => {
    const ws = useEditor.getState().workspaces.find((w) => w.isDefault)
    if (!ws) return
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', 'h')
    try {
      const entry = await api.editor.createFile(ws.path, `Nota ${stamp}.md`, `# Nota del ${new Date().toLocaleDateString('es-ES')}\n\n`)
      useEditor.getState().refreshExplorer()
      await useEditor.getState().openFile(entry.path)
    } catch (err) {
      notify('error', 'No se pudo crear la nota', errorMessage(err))
    }
  }

  const onMount: OnMount = (editor) => {
    editorRef.current = editor
    editor.onDidChangeCursorPosition((e) => setCursor({ line: e.position.lineNumber, column: e.position.column }))
    if (pendingReveal.current) {
      const p = pendingReveal.current
      pendingReveal.current = null
      editor.revealLineInCenter(p.line)
      editor.setPosition({ lineNumber: p.line, column: p.column })
    }
  }

  const reveal = async (path: string, line: number, column: number) => {
    await useEditor.getState().openFile(path)
    const ed = editorRef.current
    if (ed && line > 0) {
      window.setTimeout(() => {
        ed.revealLineInCenter(line)
        ed.setPosition({ lineNumber: line, column })
        ed.focus()
      }, 60)
    } else pendingReveal.current = { line, column }
  }

  const language = active ? languageFor(active.path) : 'plaintext'

  return (
    <ResizableGroup id="editor">
      <ResizablePanel defaultSize="22" minSize="14" maxSize="40">
        <div className="flex h-full">
          <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-line pt-3">
            {(
              [
                ['files', FolderTree, 'Explorador'],
                ['search', Search, 'Buscar en archivos']
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                title={label}
                onClick={() => setSidePanel(id)}
                className={cn('grid h-9 w-9 place-items-center rounded-lg transition', sidePanel === id ? 'bg-[rgb(var(--accent-rgb)/0.15)] text-accent' : 'text-muted hover:text-fg')}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
          <div className="min-w-0 flex-1">{sidePanel === 'files' ? <FileExplorer /> : <SearchPanel onReveal={(p, l, c) => void reveal(p, l, c)} />}</div>
        </div>
      </ResizablePanel>
      <ResizeHandle />
      <ResizablePanel defaultSize="78" minSize="40">
        <div className="flex h-full flex-col py-3 pr-4">
          <div className="glass flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <Button size="sm" variant="ghost" icon={<StickyNote size={14} />} onClick={() => void newNote()}>
                Nueva nota
              </Button>
              <Button size="sm" variant="ghost" icon={<FileUp size={14} />} onClick={() => void openDialog()}>
                Abrir…
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Save size={14} />}
                disabled={!active || !isDirty(active)}
                onClick={() => void useEditor.getState().save()}
              >
                Guardar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!active}
                onClick={async () => {
                  if (!active) return
                  const file = await api.editor.saveAsDialog(active.content, active.name).catch((err) => notify('error', 'No se pudo guardar', errorMessage(err)))
                  if (file) useEditor.getState().openLoaded(file)
                }}
              >
                Guardar como…
              </Button>
              <div className="ml-auto text-xs text-faint">{editorSettings.autoSave ? 'Guardado automático activado' : 'Guardado manual (Ctrl+S)'}</div>
            </div>
            <Tabs />
            <div className="relative min-h-0 flex-1">
              {active ? (
                <Editor
                  key={active.path}
                  path={active.path}
                  value={active.content}
                  language={language}
                  theme="edward-dark"
                  onMount={onMount}
                  onChange={(v) => useEditor.getState().setContent(active.path, v ?? '')}
                  loading={<Spinner />}
                  options={{
                    fontFamily: "'JetBrains Mono Variable', Consolas, monospace",
                    fontSize: editorSettings.fontSize,
                    fontLigatures: true,
                    wordWrap: editorSettings.wordWrap ? 'on' : 'off',
                    minimap: { enabled: editorSettings.minimap },
                    smoothScrolling: true,
                    cursorSmoothCaretAnimation: 'on',
                    cursorBlinking: 'smooth',
                    renderLineHighlight: 'all',
                    padding: { top: 14 },
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    bracketPairColorization: { enabled: true },
                    stickyScroll: { enabled: true }
                  }}
                />
              ) : (
                <div className="grid h-full place-items-center">
                  <EmptyState
                    icon={<Code2 size={24} />}
                    title="Tu espacio de trabajo"
                    description="Abre un archivo del explorador, crea una nota o añade tu carpeta de proyectos. Ctrl+F busca dentro del archivo, Ctrl+S guarda."
                    action={
                      <div className="mt-2 flex gap-2">
                        <Button variant="primary" icon={<StickyNote size={15} />} onClick={() => void newNote()}>
                          Nueva nota
                        </Button>
                        <Button icon={<FileUp size={15} />} onClick={() => void openDialog()}>
                          Abrir archivo
                        </Button>
                      </div>
                    }
                  />
                </div>
              )}
            </div>
            <div className="flex h-7 shrink-0 items-center gap-4 border-t border-line px-4 text-[0.7rem] text-faint" data-testid="editor-status">
              {active ? (
                <>
                  <span className="truncate" title={active.path}>
                    {active.path}
                  </span>
                  <span className="ml-auto">
                    Ln {cursor.line}, Col {cursor.column}
                  </span>
                  <span>{LANGUAGE_LABELS[language] ?? language}</span>
                  <span>UTF-8</span>
                  <span className={cn(isDirty(active) ? 'text-warning' : 'text-accent')}>{active.saving ? 'Guardando…' : isDirty(active) ? 'Sin guardar' : 'Guardado'}</span>
                </>
              ) : (
                <span>Sin archivo abierto</span>
              )}
            </div>
          </div>
        </div>
      </ResizablePanel>
    </ResizableGroup>
  )
}
