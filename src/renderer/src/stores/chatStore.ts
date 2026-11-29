import { create } from 'zustand'
import type { Attachment, ChatEvent, ChatMessage, Conversation } from '@shared/types'
import { api, errorMessage } from '../lib/api'
import { notify } from './notificationStore'

interface ChatState {
  conversations: Conversation[]
  activeId: string | null
  messages: Record<string, ChatMessage[]>
  streaming: Record<string, string | null>
  loadingList: boolean
  loadingMessages: boolean
  loadConversations(query?: string): Promise<void>
  select(id: string | null): Promise<void>
  create(): Promise<Conversation | null>
  remove(id: string): Promise<void>
  rename(id: string, title: string): Promise<void>
  pin(id: string, pinned: boolean): Promise<void>
  send(text: string, attachments: Attachment[], source?: 'text' | 'voice'): Promise<boolean>
  cancel(): Promise<void>
  handleEvent(e: ChatEvent): void
}

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
}

export const useChat = create<ChatState>((set, get) => ({
  conversations: [],
  activeId: null,
  messages: {},
  streaming: {},
  loadingList: false,
  loadingMessages: false,

  async loadConversations(query) {
    set({ loadingList: true })
    try {
      set({ conversations: await api.chat.list(query) })
    } catch (err) {
      notify('error', 'No se pudieron cargar las conversaciones', errorMessage(err))
    } finally {
      set({ loadingList: false })
    }
  },

  async select(id) {
    set({ activeId: id })
    if (!id || get().messages[id]) return
    set({ loadingMessages: true })
    try {
      const msgs = await api.chat.messages(id)
      set((s) => ({ messages: { ...s.messages, [id]: msgs } }))
    } catch (err) {
      notify('error', 'No se pudo abrir la conversación', errorMessage(err))
    } finally {
      set({ loadingMessages: false })
    }
  },

  async create() {
    try {
      const c = await api.chat.create()
      set((s) => ({ conversations: sortConversations([c, ...s.conversations]), messages: { ...s.messages, [c.id]: [] }, activeId: c.id }))
      return c
    } catch (err) {
      notify('error', 'No se pudo crear la conversación', errorMessage(err))
      return null
    }
  },

  async remove(id) {
    try {
      await api.chat.remove(id)
      set((s) => {
        const messages = { ...s.messages }
        delete messages[id]
        return {
          conversations: s.conversations.filter((c) => c.id !== id),
          messages,
          activeId: s.activeId === id ? null : s.activeId
        }
      })
    } catch (err) {
      notify('error', 'No se pudo eliminar', errorMessage(err))
    }
  },

  async rename(id, title) {
    try {
      const c = await api.chat.rename(id, title)
      set((s) => ({ conversations: s.conversations.map((x) => (x.id === id ? c : x)) }))
    } catch (err) {
      notify('error', 'No se pudo renombrar', errorMessage(err))
    }
  },

  async pin(id, pinned) {
    try {
      const c = await api.chat.pin(id, pinned)
      set((s) => ({ conversations: sortConversations(s.conversations.map((x) => (x.id === id ? c : x))) }))
    } catch (err) {
      notify('error', 'No se pudo fijar', errorMessage(err))
    }
  },

  async send(text, attachments, source = 'text') {
    let id = get().activeId
    if (!id) {
      const c = await get().create()
      if (!c) return false
      id = c.id
    }
    if (get().streaming[id]) {
      notify('warning', 'Eduardo todavía está respondiendo')
      return false
    }
    try {
      await api.chat.send({ conversationId: id, text, attachments, source })
      return true
    } catch (err) {
      notify('error', 'No se pudo enviar el mensaje', errorMessage(err))
      return false
    }
  },

  async cancel() {
    const id = get().activeId
    if (id) await api.chat.cancel(id).catch(() => undefined)
  },

  handleEvent(e) {
    if (e.type === 'conversation-updated') {
      set((s) => {
        const exists = s.conversations.some((c) => c.id === e.conversation.id)
        const list = exists
          ? s.conversations.map((c) => (c.id === e.conversation.id ? e.conversation : c))
          : [e.conversation, ...s.conversations]
        return { conversations: sortConversations(list) }
      })
      return
    }
    const cid = e.conversationId
    set((s) => {
      const list = s.messages[cid]
      // Si la conversación no está cargada, sólo se registra el estado de streaming.
      if (!list) {
        if (e.type === 'message-start') return { streaming: { ...s.streaming, [cid]: e.message.id } }
        if (e.type === 'message-complete') return { streaming: { ...s.streaming, [cid]: null } }
        return {}
      }
      let next = list
      let streaming = s.streaming
      switch (e.type) {
        case 'user-message':
          next = [...list, e.message]
          break
        case 'message-start':
          next = [...list, e.message]
          streaming = { ...s.streaming, [cid]: e.message.id }
          break
        case 'delta':
          next = list.map((m) => (m.id === e.messageId ? { ...m, content: m.content + e.text } : m))
          break
        case 'tool':
          next = list.map((m) => {
            if (m.id !== e.messageId) return m
            const idx = m.tools.findIndex((t) => t.id === e.tool.id)
            const tools = idx >= 0 ? m.tools.map((t, i) => (i === idx ? e.tool : t)) : [...m.tools, e.tool]
            return { ...m, tools }
          })
          break
        case 'message-complete':
          next = list.some((m) => m.id === e.message.id)
            ? list.map((m) => (m.id === e.message.id ? e.message : m))
            : [...list, e.message]
          streaming = { ...s.streaming, [cid]: null }
          break
      }
      return { messages: { ...s.messages, [cid]: next }, streaming }
    })
  }
}))
