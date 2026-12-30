import type { Memory } from './types'

const STOP = new Set(
  'la va cua co cho toi minh ban kim nay kia do thi ma de duoc khong nhu voi trong cac nhung mot hai gi nao sao roi hay lam giup nhe oi voi den di ra vao len xuong hom ngay mai nay luc khi'.split(' '),
)
export const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd')
const words = (s: string) => fold(s).match(/[a-z0-9]{2,}/g)?.filter((w) => !STOP.has(w)) ?? []

/**
 * Picks the memories worth sending with one request: a few core facts about the
 * person, plus whatever shares words with the question. Everything else stays home.
 */
export function recall(memories: Memory[], question: string, max = 12): Memory[] {
  const q = new Set(words(question))
  const core = memories.filter((m) => m.kind === 'profile' || m.kind === 'preference').slice(0, 6)
  const related = memories
    .filter((m) => !core.includes(m))
    .map((m) => ({ m, hits: new Set(words(m.text).filter((w) => q.has(w))).size }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.m.at - a.m.at)
    .map((x) => x.m)
  return [...core, ...related].slice(0, max)
}
