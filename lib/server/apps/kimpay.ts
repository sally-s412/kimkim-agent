import 'server-only'
import { createDecipheriv, hkdfSync } from 'node:crypto'
import { APPS, type SpendOut } from '../../shared/apps'
import { addDays, day } from '../../shared/dates'
import { fold } from '../../shared/recall'
import { inside, nextRange, rangeOf, type Range, type Unit } from './dates'
import { AppError, at, call, dropPay, keepPay, payOf, type Pay } from './links'
import type { Who } from '../who'

const url = () => at('kimpay', APPS.kimpay.url) + '/api/cloud'
async function ask(body: Record<string, unknown>, token?: string) {
  const r = await call(url(), { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { cookie: `__Host-kk=${token}` }) }, body: JSON.stringify(body) })
  const b = (await r.json().catch(() => null)) as Record<string, unknown> | null
  if (r.ok && b) return { b, token: r.headers.get('set-cookie')?.match(/__Host-kk=([\w-]{43})/)?.[1] }
  const e = String(b?.error ?? '')
  throw new AppError(r.status === 401 ? 'expired' : r.status === 429 ? 'slow' : e === 'second' || e === 'figures' ? e : r.status === 403 || r.status === 400 ? 'wrong' : 'offline')
}

/** Proves who the owner is. The password stays in the browser; only a value stretched from it arrives here. */
export async function signIn(who: Who, login: string, auth: string, code?: string) {
  const { b, token } = await ask({ do: 'signin', login, auth, device: 'KimKim Agent', ...(code && { code }) })
  if (!token || typeof b.key !== 'string') throw new AppError('offline')
  await keepPay(who, { login: String(b.login), token })
  return { key: b.key }
}
/** The browser opened the book's key and hands it over, to be sealed into this device's cookie. */
export async function finish(who: Who, book: string) {
  const p = await payOf(who)
  if (!p) throw new AppError('expired')
  try { await pull(p.token, book, 1) } catch (e) { await signOut(who); throw e instanceof AppError ? e : new AppError('wrong') }
  await keepPay(who, { ...p, book })
}
export async function signOut(who: Who) {
  const p = await payOf(who)
  await dropPay()
  if (p) await ask({ do: 'signout' }, p.token).catch(() => {})
}

/* ---------- reading the book ---------- */
type Part = { amount: number; categoryId?: string }
export type Tx = {
  id: string; type: string; amount: number; date: string; time?: string; accountId?: string; toAccountId?: string; fee?: number; createdAt?: number
  categoryId?: string; note?: string; place?: string; person?: string; excluded?: boolean; parts?: Part[]; refundOf?: string; refundCat?: string
}
type Category = { id: string; name: string; parent?: string }
type Budget = { id: string; name: string; amount: number; categoryIds: string[]; period: Unit | 'once'; start: string; end?: string; rollover?: boolean }
type Recurring = { id: string; next: string; end?: string; paused?: boolean; canceled?: string; draft: Partial<Tx> }
type Account = { id: string; type: string; initial: number; excluded?: boolean; archived?: boolean }
export type Book = {
  tx: Record<string, Tx>; categories: Record<string, Category>; budgets: Record<string, Budget>; recurring: Record<string, Recurring>
  accounts: Record<string, Account>; settings: Record<string, { hide?: boolean; monthStart?: number }>
}
const from64 = (s: string) => Buffer.from(s, 'base64url')
async function pull(token: string, book: string, pages = 60): Promise<Book> {
  const key = Buffer.from(hkdfSync('sha256', from64(book), '', 'kimkim-thu-chi/rows', 32))
  const out: Book = { tx: {}, categories: {}, budgets: {}, recurring: {}, accounts: {}, settings: {} }
  let seq = 0, k = ''
  for (let i = 0; i < pages; i++) {
    const { b } = await ask({ do: 'pull', seq, k }, token)
    const rows = b.rows as [string, number, string][]
    for (const [name, , d] of rows) {
      const raw = from64(d)
      const open = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12)).setAAD(Buffer.from(name)).setAuthTag(raw.subarray(-16))
      const x = JSON.parse(Buffer.concat([open.update(raw.subarray(12, -16)), open.final()]).toString()) as { t: string; id: string; v: never }
      const table = out[x.t as keyof Book]
      if (!table) continue
      if (x.v === null) delete table[x.id]
      else table[x.id] = x.v
    }
    if (!b.more || !rows.length) return out
    ;[k, seq] = rows.at(-1)!
  }
  return out
}
/** The whole book, opened for this one request and then let go. */
export const openBook = async (p: Pay | null): Promise<Book | null> => (p?.book ? pull(p.token, p.book) : null)

/* ---------- the same sums KimPay shows ---------- */
type Flow = { kind: 'expense' | 'income'; amount: number; cat?: string; tx: Tx }
function flowsOf(t: Tx, tx: Book['tx']): Flow[] {
  if (t.excluded) return []
  if (t.type === 'transfer') return t.fee ? [{ kind: 'expense', amount: t.fee, cat: 'phi-chuyen', tx: t }] : []
  if (t.type !== 'expense' && t.type !== 'income') return []
  const from = t.type === 'income' && t.refundOf ? tx[t.refundOf] : undefined
  if (from) return from.excluded ? [] : [{ kind: 'expense', amount: -t.amount, cat: from.parts?.length ? (t.refundCat ?? from.categoryId) : from.categoryId, tx: t }]
  const rest = t.amount - (t.parts ?? []).reduce((s, p) => s + p.amount, 0)
  const split = t.parts?.length && rest >= 0 && t.parts.every((p) => p.amount > 0) ? [...t.parts, ...(rest ? [{ amount: rest, categoryId: t.categoryId }] : [])] : null
  return (split ?? [{ amount: t.amount, categoryId: t.categoryId }]).map((p) => ({ kind: t.type as Flow['kind'], amount: p.amount, cat: p.categoryId, tx: t }))
}
const top = (b: Book, id?: string) => { const c = id ? b.categories[id] : undefined; return c?.parent ? (b.categories[c.parent] ?? c) : c }
const sum = (f: Flow[]) => f.reduce((s, x) => s + x.amount, 0)

function budgetsOn(b: Book, flows: Flow[], on: string, monthStart: number): SpendOut['budgets'] {
  return Object.values(b.budgets).flatMap((x) => {
    const range: Range = x.period === 'once' ? { from: x.start, to: x.end ?? x.start } : rangeOf(x.period, on, monthStart)
    if (on > range.to || on < range.from) return []
    const mine = flows.filter((f) => f.kind === 'expense' && (!x.categoryIds.length || x.categoryIds.includes(f.cat ?? '') || x.categoryIds.includes(top(b, f.cat)?.id ?? '')))
    const spentIn = (r: Range) => sum(mine.filter((f) => inside(f.tx.date, r)))
    let carried = 0
    if (x.rollover && x.period !== 'once')
      for (let r = rangeOf(x.period, x.start, monthStart), i = 0; r.from < range.from && i < 240; r = nextRange(x.period, r, monthStart), i++) carried = Math.max(0, carried + x.amount - spentIn(r))
    const limit = x.amount + carried, spent = spentIn(range)
    return [{ name: x.name, limit, spent, left: limit - spent }]
  })
}
function balance(b: Book) {
  let total = 0
  const counted = new Set(Object.values(b.accounts).filter((a) => a.type !== 'savings' && a.type !== 'goal' && !a.excluded && !a.archived).map((a) => (total += a.initial, a.id)))
  const move = (id: string | undefined, n: number) => { if (id && counted.has(id)) total += n }
  for (const t of Object.values(b.tx)) {
    if (t.type === 'expense' || t.type === 'lend' || t.type === 'repay') move(t.accountId, -t.amount)
    else if (t.type === 'transfer') { move(t.accountId, -t.amount - (t.fee ?? 0)); move(t.toAccountId, t.amount) }
    else move(t.accountId, t.amount)
  }
  return total
}

export type SpendAsk = { from?: string; to?: string; search?: string; balance?: boolean }
export function spending(b: Book, q: SpendAsk, on = day()): SpendOut {
  const start = b.settings.main?.monthStart ?? 1
  const month = rangeOf('month', on, start)
  const range = { from: q.from ?? (q.to ? q.to : month.from), to: q.to ?? on }
  if (range.to < range.from) range.to = range.from
  const all = Object.values(b.tx).flatMap((t) => flowsOf(t, b.tx))
  const nameOf = (f: Flow) => f.tx.note?.trim() || f.tx.place?.trim() || (f.cat && b.categories[f.cat]?.name) || 'Chưa ghi chú'
  const want = q.search ? fold(q.search).split(/\s+/).filter(Boolean) : []
  const fits = (f: Flow) => { const t = fold([f.tx.note, f.tx.place, f.tx.person, f.cat && b.categories[f.cat]?.name, top(b, f.cat)?.name].filter(Boolean).join(' ')); return want.every((w) => t.includes(w)) }
  const seen = all.filter((f) => inside(f.tx.date, range) && fits(f))
  const out = seen.filter((f) => f.kind === 'expense')
  const by = new Map<string, number>()
  for (const f of out) { const n = top(b, f.cat)?.name ?? 'Chưa phân loại'; by.set(n, (by.get(n) ?? 0) + f.amount) }
  const when = (t: Tx) => t.date + (t.time ?? '') + String(t.createdAt ?? 0).padStart(14, '0')
  return {
    ...range, spent: sum(out), earned: sum(seen.filter((f) => f.kind === 'income')), ...(q.search && { search: q.search }),
    categories: [...by].map(([name, amount]) => ({ name, amount })).sort((x, y) => y.amount - x.amount).slice(0, 8),
    entries: seen.sort((x, y) => (when(x.tx) < when(y.tx) ? 1 : -1)).slice(0, 15).map((f) => ({ date: f.tx.date, name: nameOf(f), amount: f.amount, kind: f.kind })),
    budgets: q.search ? [] : budgetsOn(b, all, on, start).slice(0, 10),
    bills: q.search ? [] : Object.values(b.recurring)
      .filter((r) => !r.paused && !r.canceled && r.draft.type === 'expense' && r.draft.amount && r.next <= addDays(on, 14) && (!r.end || r.next <= r.end))
      .sort((x, y) => (x.next < y.next ? -1 : 1)).slice(0, 10)
      .map((r) => ({ name: r.draft.note?.trim() || (r.draft.categoryId && b.categories[r.draft.categoryId]?.name) || 'Khoản định kỳ', date: r.next, amount: r.draft.amount! })),
    ...(q.balance && { balance: balance(b) }),
  }
}
export const hidden = (b: Book) => !!b.settings.main?.hide

/** Opens KimPay with the sentence filled in. Nothing is written until the owner presses save there. */
export function expenseLink(what: string, amount: number, date = day()) {
  const name = what.replace(/\d[\d.,]*\s*(?:đồng|đ|₫|k|nghìn|ngàn|triệu|tr)(?!\p{L})/giu, '').replace(/\s+/g, ' ').trim()
  const line = `${name} ${Math.round(amount).toLocaleString('vi-VN')}đ ngày ${date.split('-').reverse().join('/')}`
  return { url: `${APPS.kimpay.url}/?bank=${encodeURIComponent(line)}`, line }
}
