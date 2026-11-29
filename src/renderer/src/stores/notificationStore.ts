import { create } from 'zustand'
import type { AppNotification } from '@shared/types'

interface NotificationState {
  items: AppNotification[]
  push(n: Omit<AppNotification, 'id'> & { id?: string }): void
  dismiss(id: string): void
}

export const useNotifications = create<NotificationState>((set) => ({
  items: [],
  push: (n) => {
    const id = n.id ?? crypto.randomUUID()
    set((s) => ({ items: [...s.items.filter((i) => i.id !== id), { ...n, id }].slice(-5) }))
    const ttl = n.kind === 'error' ? 7000 : 4200
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), ttl)
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) }))
}))

export function notify(kind: AppNotification['kind'], title: string, body?: string): void {
  useNotifications.getState().push({ kind, title, body })
}
