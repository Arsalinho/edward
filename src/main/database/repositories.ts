import { randomUUID } from 'node:crypto'
import type { AppDatabase } from './database'
import type {
  ActionLogEntry,
  ActionStatus,
  AppEntry,
  AppStatus,
  Attachment,
  ChatMessage,
  Conversation,
  MemoryCategory,
  MemoryItem,
  MessageSearchHit,
  ToolActivity
} from '../../shared/types'
import { normalizeText } from '../../shared/text'

// ─────────────────────────────── KV ───────────────────────────────

export class KvRepository {
  constructor(private readonly db: AppDatabase) {}

  get<T>(key: string): T | undefined {
    const row = this.db.get<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key])
    if (!row) return undefined
    try {
      return JSON.parse(row.value) as T
    } catch {
      return undefined
    }
  }

  set(key: string, value: unknown): void {
    this.db.run(
      'INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)]
    )
  }

  delete(key: string): void {
    this.db.run('DELETE FROM kv WHERE key = ?', [key])
  }
}

// ──────────────────────────── Secretos ────────────────────────────

/** Almacena exclusivamente texto ya cifrado (ver SecretStore). */
export class SecretRepository {
  constructor(private readonly db: AppDatabase) {}

  get(key: string): string | undefined {
    return this.db.get<{ value: string }>('SELECT value FROM secrets WHERE key = ?', [key])?.value
  }

  set(key: string, cipherBase64: string): void {
    this.db.run(
      `INSERT INTO secrets(key, value, updated_at) VALUES(?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, cipherBase64, Date.now()]
    )
  }

  delete(key: string): void {
    this.db.run('DELETE FROM secrets WHERE key = ?', [key])
  }

  keys(): string[] {
    return this.db.all<{ key: string }>('SELECT key FROM secrets').map((r) => r.key)
  }
}

// ─────────────────────────── Conversaciones ───────────────────────

interface ConversationRow {
  id: string
  title: string
  created_at: number
  updated_at: number
  pinned: number
  message_count: number
  last_message: string | null
}

interface MessageRow {
  id: string
  conversation_id: string
  role: 'user' | 'assistant'
  content: string
  attachments_json: string
  tools_json: string
  created_at: number
  status: ChatMessage['status']
  error: string | null
  provider: string | null
  model: string | null
}

function toConversation(r: ConversationRow): Conversation {
  return {
    id: r.id,
    title: r.title,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    pinned: !!r.pinned,
    messageCount: r.message_count ?? 0,
    lastMessage: r.last_message ?? undefined
  }
}

function safeJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

function toMessage(r: MessageRow): ChatMessage {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role,
    content: r.content,
    attachments: safeJson<Attachment[]>(r.attachments_json, []),
    tools: safeJson<ToolActivity[]>(r.tools_json, []),
    createdAt: r.created_at,
    status: r.status,
    error: r.error ?? undefined,
    provider: r.provider ?? undefined,
    model: r.model ?? undefined
  }
}

const CONVERSATION_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
    (SELECT substr(m.content, 1, 160) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message
  FROM conversations c`

/** Quita los binarios de los adjuntos antes de guardarlos (sólo se guardan metadatos y texto). */
function persistableAttachments(list: Attachment[]): Attachment[] {
  return list.map((a) => ({
    ...a,
    data: undefined,
    text: a.text ? a.text.slice(0, 20000) : undefined
  }))
}

export class ConversationRepository {
  constructor(private readonly db: AppDatabase) {}

  list(query?: string): Conversation[] {
    if (query && query.trim()) {
      const like = `%${query.trim()}%`
      return this.db
        .all<ConversationRow>(
          `${CONVERSATION_SELECT}
           WHERE c.title LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.content LIKE ?)
           ORDER BY c.pinned DESC, c.updated_at DESC`,
          [like, like]
        )
        .map(toConversation)
    }
    return this.db
      .all<ConversationRow>(`${CONVERSATION_SELECT} ORDER BY c.pinned DESC, c.updated_at DESC`)
      .map(toConversation)
  }

  get(id: string): Conversation | undefined {
    const row = this.db.get<ConversationRow>(`${CONVERSATION_SELECT} WHERE c.id = ?`, [id])
    return row ? toConversation(row) : undefined
  }

  create(title = 'Nueva conversación'): Conversation {
    const now = Date.now()
    const id = randomUUID()
    this.db.run('INSERT INTO conversations(id, title, created_at, updated_at, pinned) VALUES(?,?,?,?,0)', [
      id,
      title,
      now,
      now
    ])
    return this.get(id)!
  }

  rename(id: string, title: string): Conversation {
    this.db.run('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?', [title, Date.now(), id])
    const c = this.get(id)
    if (!c) throw new Error('Conversación no encontrada')
    return c
  }

  setPinned(id: string, pinned: boolean): Conversation {
    this.db.run('UPDATE conversations SET pinned = ? WHERE id = ?', [pinned ? 1 : 0, id])
    const c = this.get(id)
    if (!c) throw new Error('Conversación no encontrada')
    return c
  }

  touch(id: string): void {
    this.db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', [Date.now(), id])
  }

  delete(id: string): void {
    this.db.transaction(() => {
      this.db.run('DELETE FROM messages WHERE conversation_id = ?', [id])
      this.db.run('DELETE FROM conversations WHERE id = ?', [id])
    })
  }

  deleteAll(): void {
    this.db.transaction(() => {
      this.db.run('DELETE FROM messages')
      this.db.run('DELETE FROM conversations')
    })
  }

  messages(conversationId: string, limit = 500): ChatMessage[] {
    return this.db
      .all<MessageRow>(
        `SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?) ORDER BY created_at ASC`,
        [conversationId, limit]
      )
      .map(toMessage)
  }

  saveMessage(m: ChatMessage): void {
    this.db.run(
      `INSERT INTO messages(id, conversation_id, role, content, attachments_json, tools_json, created_at, status, error, provider, model)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET content = excluded.content, tools_json = excluded.tools_json,
         status = excluded.status, error = excluded.error, provider = excluded.provider, model = excluded.model`,
      [
        m.id,
        m.conversationId,
        m.role,
        m.content,
        JSON.stringify(persistableAttachments(m.attachments)),
        JSON.stringify(m.tools),
        m.createdAt,
        m.status,
        m.error ?? null,
        m.provider ?? null,
        m.model ?? null
      ]
    )
    this.touch(m.conversationId)
  }

  search(query: string, limit = 50): MessageSearchHit[] {
    const q = query.trim()
    if (!q) return []
    const rows = this.db.all<{
      id: string
      conversation_id: string
      role: 'user' | 'assistant'
      content: string
      created_at: number
      title: string
    }>(
      `SELECT m.id, m.conversation_id, m.role, m.content, m.created_at, c.title
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.content LIKE ? ORDER BY m.created_at DESC LIMIT ?`,
      [`%${q}%`, limit]
    )
    return rows.map((r) => {
      const idx = r.content.toLowerCase().indexOf(q.toLowerCase())
      const start = Math.max(0, idx - 60)
      const snippet = (start > 0 ? '…' : '') + r.content.slice(start, start + 180).replace(/\s+/g, ' ')
      return {
        messageId: r.id,
        conversationId: r.conversation_id,
        conversationTitle: r.title,
        role: r.role,
        snippet,
        createdAt: r.created_at
      }
    })
  }
}

// ───────────────────────────── Memoria ─────────────────────────────

interface MemoryRow {
  id: string
  content: string
  category: MemoryCategory
  source: 'user' | 'assistant'
  pinned: number
  created_at: number
  updated_at: number
}

const toMemory = (r: MemoryRow): MemoryItem => ({
  id: r.id,
  content: r.content,
  category: r.category,
  source: r.source,
  pinned: !!r.pinned,
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

export class MemoryRepository {
  constructor(private readonly db: AppDatabase) {}

  list(): MemoryItem[] {
    return this.db.all<MemoryRow>('SELECT * FROM memories ORDER BY pinned DESC, updated_at DESC').map(toMemory)
  }

  get(id: string): MemoryItem | undefined {
    const r = this.db.get<MemoryRow>('SELECT * FROM memories WHERE id = ?', [id])
    return r ? toMemory(r) : undefined
  }

  findByContent(content: string): MemoryItem | undefined {
    const target = normalizeText(content)
    return this.list().find((m) => normalizeText(m.content) === target)
  }

  create(input: { content: string; category: MemoryCategory; source: 'user' | 'assistant'; pinned?: boolean }): MemoryItem {
    const now = Date.now()
    const id = randomUUID()
    this.db.run(
      'INSERT INTO memories(id, content, category, source, pinned, created_at, updated_at) VALUES(?,?,?,?,?,?,?)',
      [id, input.content, input.category, input.source, input.pinned ? 1 : 0, now, now]
    )
    return this.get(id)!
  }

  update(id: string, patch: { content?: string; category?: MemoryCategory; pinned?: boolean }): MemoryItem {
    const current = this.get(id)
    if (!current) throw new Error('Recuerdo no encontrado')
    this.db.run('UPDATE memories SET content = ?, category = ?, pinned = ?, updated_at = ? WHERE id = ?', [
      patch.content ?? current.content,
      patch.category ?? current.category,
      (patch.pinned ?? current.pinned) ? 1 : 0,
      Date.now(),
      id
    ])
    return this.get(id)!
  }

  delete(id: string): void {
    this.db.run('DELETE FROM memories WHERE id = ?', [id])
  }

  clear(): void {
    this.db.run('DELETE FROM memories')
  }
}

// ────────────────────────────── Apps ──────────────────────────────

interface AppRow {
  id: string
  name: string
  launch_target: string
  source: AppEntry['source']
  status: AppStatus
  aliases_json: string
  last_launched_at: number | null
  launch_count: number
}

const toApp = (r: AppRow): AppEntry => ({
  id: r.id,
  name: r.name,
  launchTarget: r.launch_target,
  source: r.source,
  status: r.status,
  aliases: safeJson<string[]>(r.aliases_json, []),
  lastLaunchedAt: r.last_launched_at ?? undefined,
  launchCount: r.launch_count
})

export class AppRepository {
  constructor(private readonly db: AppDatabase) {}

  list(): AppEntry[] {
    return this.db.all<AppRow>('SELECT * FROM apps ORDER BY launch_count DESC, name COLLATE NOCASE ASC').map(toApp)
  }

  get(id: string): AppEntry | undefined {
    const r = this.db.get<AppRow>('SELECT * FROM apps WHERE id = ?', [id])
    return r ? toApp(r) : undefined
  }

  getByTarget(target: string): AppEntry | undefined {
    const r = this.db.get<AppRow>('SELECT * FROM apps WHERE launch_target = ?', [target])
    return r ? toApp(r) : undefined
  }

  /**
   * Sincroniza las apps detectadas del menú Inicio. Conserva estado y alias de las
   * existentes, añade las nuevas como 'pending' y elimina las que ya no existen
   * (salvo las añadidas manualmente).
   */
  syncDetected(detected: { name: string; launchTarget: string }[]): void {
    this.db.transaction(() => {
      const seen = new Set<string>()
      for (const d of detected) {
        if (seen.has(d.launchTarget)) continue
        seen.add(d.launchTarget)
        const existing = this.getByTarget(d.launchTarget)
        if (existing) {
          if (existing.name !== d.name) this.db.run('UPDATE apps SET name = ? WHERE id = ?', [d.name, existing.id])
        } else {
          this.db.run(
            `INSERT INTO apps(id, name, launch_target, source, status, aliases_json, launch_count) VALUES(?,?,?,?,?,?,0)`,
            [randomUUID(), d.name, d.launchTarget, 'start_menu', 'pending', '[]']
          )
        }
      }
      for (const app of this.list()) {
        if (app.source === 'start_menu' && !seen.has(app.launchTarget)) {
          this.db.run('DELETE FROM apps WHERE id = ?', [app.id])
        }
      }
    })
  }

  addManual(name: string, exePath: string): AppEntry {
    const existing = this.getByTarget(exePath)
    if (existing) return existing
    const id = randomUUID()
    this.db.run(
      `INSERT INTO apps(id, name, launch_target, source, status, aliases_json, launch_count) VALUES(?,?,?,?,?,?,0)`,
      [id, name, exePath, 'manual', 'authorized', '[]']
    )
    return this.get(id)!
  }

  setStatus(id: string, status: AppStatus): AppEntry {
    this.db.run('UPDATE apps SET status = ? WHERE id = ?', [status, id])
    const app = this.get(id)
    if (!app) throw new Error('Aplicación no encontrada')
    return app
  }

  setAliases(id: string, aliases: string[]): AppEntry {
    this.db.run('UPDATE apps SET aliases_json = ? WHERE id = ?', [JSON.stringify(aliases), id])
    const app = this.get(id)
    if (!app) throw new Error('Aplicación no encontrada')
    return app
  }

  recordLaunch(id: string): void {
    this.db.run('UPDATE apps SET launch_count = launch_count + 1, last_launched_at = ? WHERE id = ?', [Date.now(), id])
  }

  delete(id: string): void {
    this.db.run('DELETE FROM apps WHERE id = ?', [id])
  }
}

// ─────────────────────────── Registro de acciones ───────────────────────────

interface ActionRow {
  id: string
  category: ActionLogEntry['category']
  action: string
  target: string
  status: ActionStatus
  origin: ActionLogEntry['origin']
  detail: string | null
  created_at: number
  updated_at: number
}

const toAction = (r: ActionRow): ActionLogEntry => ({
  id: r.id,
  category: r.category,
  action: r.action,
  target: r.target,
  status: r.status,
  origin: r.origin,
  detail: r.detail ?? undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

export class ActionLogRepository {
  constructor(private readonly db: AppDatabase) {}

  create(e: Omit<ActionLogEntry, 'id' | 'createdAt' | 'updatedAt'>): ActionLogEntry {
    const now = Date.now()
    const id = randomUUID()
    this.db.run(
      `INSERT INTO action_log(id, category, action, target, status, origin, detail, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?)`,
      [id, e.category, e.action, e.target, e.status, e.origin, e.detail ?? null, now, now]
    )
    this.prune()
    return this.get(id)!
  }

  update(id: string, status: ActionStatus, detail?: string): ActionLogEntry | undefined {
    this.db.run('UPDATE action_log SET status = ?, detail = COALESCE(?, detail), updated_at = ? WHERE id = ?', [
      status,
      detail ?? null,
      Date.now(),
      id
    ])
    return this.get(id)
  }

  get(id: string): ActionLogEntry | undefined {
    const r = this.db.get<ActionRow>('SELECT * FROM action_log WHERE id = ?', [id])
    return r ? toAction(r) : undefined
  }

  list(limit = 300): ActionLogEntry[] {
    return this.db.all<ActionRow>('SELECT * FROM action_log ORDER BY created_at DESC LIMIT ?', [limit]).map(toAction)
  }

  clear(): void {
    this.db.run('DELETE FROM action_log')
  }

  private prune(): void {
    this.db.run(
      'DELETE FROM action_log WHERE id NOT IN (SELECT id FROM action_log ORDER BY created_at DESC LIMIT 2000)'
    )
  }
}
