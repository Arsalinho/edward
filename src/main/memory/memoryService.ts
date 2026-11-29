import type { MemoryCategory, MemoryItem } from '../../shared/types'
import { normalizeText } from '../../shared/text'
import type { MemoryRepository } from '../database/repositories'
import { UserFacingError } from '../infra/ipc'

const STOPWORDS = new Set(
  'el la los las un una unos unas de del al a en y o u que es por para con sin mi mis tu tus su sus me te se lo le les yo the a an of to and or in on is my your'.split(' ')
)

export function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length > 2 && !STOPWORDS.has(t))
}

/** Puntúa la relevancia de un recuerdo para una consulta (solapamiento de términos con coincidencia por prefijo). */
export function relevance(query: string, memory: string): number {
  const q = tokenize(query)
  if (!q.length) return 0
  const m = tokenize(memory)
  let score = 0
  for (const t of q) {
    if (m.includes(t)) score += 1
    else if (m.some((w) => (w.startsWith(t) || t.startsWith(w)) && Math.min(w.length, t.length) >= 4)) score += 0.6
  }
  return score / q.length
}

export class MemoryService {
  constructor(private readonly repo: MemoryRepository) {}

  list(query?: string): MemoryItem[] {
    const all = this.repo.list()
    if (!query?.trim()) return all
    const q = normalizeText(query)
    return all
      .map((m) => ({ m, s: normalizeText(m.content).includes(q) ? 2 : relevance(query, m.content) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.m)
  }

  create(content: string, category: MemoryCategory, source: 'user' | 'assistant', pinned = false): MemoryItem {
    const clean = content.trim().slice(0, 1000)
    if (!clean) throw new UserFacingError('El recuerdo está vacío')
    const existing = this.repo.findByContent(clean)
    if (existing) return existing
    return this.repo.create({ content: clean, category, source, pinned })
  }

  update(id: string, patch: { content?: string; category?: MemoryCategory; pinned?: boolean }): MemoryItem {
    return this.repo.update(id, { ...patch, content: patch.content?.trim().slice(0, 1000) })
  }

  remove(id: string): void {
    this.repo.delete(id)
  }

  clear(): void {
    this.repo.clear()
  }

  /** Recuerdos que se incluyen en el contexto: fijados + preferencias + los más relevantes para el mensaje. */
  relevantFor(message: string, limit = 12): MemoryItem[] {
    const all = this.repo.list()
    const chosen = new Map<string, MemoryItem>()
    for (const m of all) if (m.pinned || m.category === 'preference') chosen.set(m.id, m)
    const ranked = all
      .filter((m) => !chosen.has(m.id))
      .map((m) => ({ m, s: relevance(message, m.content) }))
      .filter((x) => x.s >= 0.3)
      .sort((a, b) => b.s - a.s)
    for (const { m } of ranked) {
      if (chosen.size >= limit) break
      chosen.set(m.id, m)
    }
    return [...chosen.values()].slice(0, limit)
  }
}
