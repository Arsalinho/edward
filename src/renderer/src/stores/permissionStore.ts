import { create } from 'zustand'
import type { ActionLogEntry, PermissionRequest } from '@shared/types'

interface PermissionState {
  queue: PermissionRequest[]
  log: ActionLogEntry[]
  add(req: PermissionRequest): void
  resolve(id: string): void
  setLog(entries: ActionLogEntry[]): void
  upsertLog(entry: ActionLogEntry): void
}

export const usePermissions = create<PermissionState>((set) => ({
  queue: [],
  log: [],
  add: (req) => set((s) => ({ queue: s.queue.some((q) => q.id === req.id) ? s.queue : [...s.queue, req] })),
  resolve: (id) => set((s) => ({ queue: s.queue.filter((q) => q.id !== id) })),
  setLog: (log) => set({ log }),
  upsertLog: (entry) =>
    set((s) => {
      const exists = s.log.some((l) => l.id === entry.id)
      const log = exists ? s.log.map((l) => (l.id === entry.id ? entry : l)) : [entry, ...s.log]
      return { log: log.slice(0, 300) }
    })
}))
