import { create } from 'zustand'
import type { FileContent, Workspace } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { notify } from '../../stores/notificationStore'

export interface EditorTab {
  path: string
  name: string
  content: string
  savedContent: string
  modifiedAt: number
  saving: boolean
  error?: string
}

interface EditorState {
  workspaces: Workspace[]
  tabs: EditorTab[]
  activePath: string | null
  explorerVersion: number
  loadWorkspaces(): Promise<void>
  openFile(path: string): Promise<void>
  openLoaded(file: FileContent): void
  setContent(path: string, content: string): void
  save(path?: string): Promise<boolean>
  close(path: string): void
  activate(path: string): void
  refreshExplorer(): void
  renamed(oldPath: string, newPath: string, name: string): void
}

export const isDirty = (t: EditorTab) => t.content !== t.savedContent

export const useEditor = create<EditorState>((set, get) => ({
  workspaces: [],
  tabs: [],
  activePath: null,
  explorerVersion: 0,

  async loadWorkspaces() {
    try {
      set({ workspaces: await api.editor.workspaces() })
    } catch (err) {
      notify('error', 'No se pudieron cargar las carpetas de trabajo', errorMessage(err))
    }
  },

  async openFile(path) {
    const existing = get().tabs.find((t) => t.path.toLowerCase() === path.toLowerCase())
    if (existing) {
      set({ activePath: existing.path })
      return
    }
    try {
      get().openLoaded(await api.editor.readFile(path))
    } catch (err) {
      notify('error', 'No se pudo abrir el archivo', errorMessage(err))
    }
  },

  openLoaded(file) {
    set((s) => {
      if (s.tabs.some((t) => t.path === file.path)) return { activePath: file.path }
      const tab: EditorTab = { path: file.path, name: file.name, content: file.content, savedContent: file.content, modifiedAt: file.modifiedAt, saving: false }
      return { tabs: [...s.tabs, tab], activePath: file.path }
    })
  },

  setContent(path, content) {
    set((s) => ({ tabs: s.tabs.map((t) => (t.path === path ? { ...t, content } : t)) }))
  },

  async save(path) {
    const target = path ?? get().activePath
    const tab = get().tabs.find((t) => t.path === target)
    if (!tab) return false
    if (!isDirty(tab)) return true
    const content = tab.content
    set((s) => ({ tabs: s.tabs.map((t) => (t.path === tab.path ? { ...t, saving: true } : t)) }))
    try {
      const saved = await api.editor.writeFile(tab.path, content)
      set((s) => ({
        tabs: s.tabs.map((t) => (t.path === tab.path ? { ...t, savedContent: content, modifiedAt: saved.modifiedAt, saving: false, error: undefined } : t))
      }))
      return true
    } catch (err) {
      set((s) => ({ tabs: s.tabs.map((t) => (t.path === tab.path ? { ...t, saving: false, error: errorMessage(err) } : t)) }))
      notify('error', `No se pudo guardar ${tab.name}`, errorMessage(err))
      return false
    }
  },

  close(path) {
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.path === path)
      const tabs = s.tabs.filter((t) => t.path !== path)
      const activePath = s.activePath === path ? (tabs[Math.max(0, idx - 1)]?.path ?? null) : s.activePath
      return { tabs, activePath }
    })
  },

  activate: (path) => set({ activePath: path }),
  refreshExplorer: () => set((s) => ({ explorerVersion: s.explorerVersion + 1 })),
  renamed(oldPath, newPath, name) {
    set((s) => ({
      tabs: s.tabs.map((t) => (t.path === oldPath ? { ...t, path: newPath, name } : t)),
      activePath: s.activePath === oldPath ? newPath : s.activePath
    }))
  }
}))
