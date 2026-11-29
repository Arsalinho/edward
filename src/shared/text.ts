/** Normaliza texto para comparaciones: minúsculas, sin acentos y con espacios simples. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.+#-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Distancia de edición (Damerau-Levenshtein restringida): las letras
 * intercambiadas ("discrod") cuentan como una sola errata.
 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev2: number[] = []
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1)
      }
    }
    prev2 = prev
    prev = cur
  }
  return prev[b.length]
}

/**
 * Puntuación de similitud entre una consulta y un nombre (0-1).
 * Favorece coincidencias exactas, por prefijo y por palabra completa.
 */
export function matchScore(query: string, candidate: string): number {
  const q = normalizeText(query)
  const c = normalizeText(candidate)
  if (!q || !c) return 0
  if (q === c) return 1
  const words = c.split(' ')
  if (words.includes(q)) return 0.92
  if (c.startsWith(q)) return 0.88
  if (words.some((w) => w.startsWith(q)) && q.length >= 3) return 0.8
  if (c.includes(q) && q.length >= 3) return 0.72
  const qWords = q.split(' ')
  if (qWords.length > 1 && qWords.every((w) => c.includes(w))) return 0.75
  const dist = levenshtein(q, c)
  const ratio = 1 - dist / Math.max(q.length, c.length)
  if (ratio >= 0.75) return ratio * 0.85
  const bestWord = Math.max(...words.map((w) => 1 - levenshtein(q, w) / Math.max(q.length, w.length)))
  return bestWord >= 0.8 ? bestWord * 0.7 : 0
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}
