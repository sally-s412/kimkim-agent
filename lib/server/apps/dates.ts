import { addDays } from '../../shared/dates'

/** Months and weeks on plain YYYY-MM-DD strings, counted the way KimPay counts them. */
const utc = (s: string) => new Date(s + 'T00:00:00Z')
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)
const last = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
export type Range = { from: string; to: string }
export type Unit = 'week' | 'month' | 'quarter' | 'year'
export function addMonths(s: string, n: number) {
  const d = utc(s), first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))
  return iso(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), last(first.getUTCFullYear(), first.getUTCMonth())))
}
export function rangeOf(unit: Unit, s: string, monthStart = 1): Range {
  const d = utc(s)
  if (unit === 'week') { const from = addDays(s, -((d.getUTCDay() + 6) % 7)); return { from, to: addDays(from, 6) } }
  const len = unit === 'month' ? 1 : unit === 'quarter' ? 3 : 12
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (d.getUTCDate() < monthStart ? 1 : 0), 1))
  const from = iso(first.getUTCFullYear(), Math.floor(first.getUTCMonth() / len) * len, monthStart)
  return { from, to: addDays(addMonths(from, len), -1) }
}
export const nextRange = (unit: Unit, r: Range, monthStart: number) => rangeOf(unit, addDays(r.to, 1), monthStart)
export const inside = (s: string, r: Range) => s >= r.from && s <= r.to
