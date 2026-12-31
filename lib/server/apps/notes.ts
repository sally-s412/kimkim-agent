import 'server-only'
import { APPS, type NotesOut } from '../../shared/apps'
import { fold } from '../../shared/recall'
import { AppError, at, call, connect, disconnect, secretsOf } from './links'
import type { Who } from '../who'

const url = () => at('notes', APPS.notes.url) + '/api/sync'
const own = (token: string) => ({ cookie: `kim_session=${token}`, 'x-kim-sync': '1' })

export async function connectNotes(who: Who, email: string, password: string) {
  const r = await call(url() + '?op=login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-kim-sync': '1' }, body: JSON.stringify({ email, password }) })
  const token = r.headers.get('set-cookie')?.match(/kim_session=([^;]+)/)?.[1]
  if (!r.ok || !token) throw new AppError(r.status === 429 ? 'slow' : r.status === 401 || r.status === 400 ? 'wrong' : 'offline')
  await disconnectNotes(who)
  await connect(who, 'notes', 'notes', email.trim().toLowerCase(), { token })
}
export async function disconnectNotes(who: Who) {
  const [k] = await secretsOf(who, 'notes')
  if (!k) return
  await disconnect(who, 'notes')
  shelves.delete(k.token)
  await call(url() + '?op=logout', { method: 'POST', headers: { ...own(k.token), 'content-type': 'application/json' }, body: '{}' }).catch(() => {})
}

/* ---------- words of each page, kept in this server's memory and topped up with what changed ---------- */
type Row = { kind: string; id: string; notebookId: string; data: Record<string, unknown> | null; deleted: boolean }
type Book = { title: string; shut: boolean; locked?: boolean }
export type Page = { book: string; title: string; text: string; seek: string; at: number; gone: boolean }
type Shelf = { token: string; cursor: number; books: Map<string, Book>; pages: Map<string, Page> }
/** One shelf per connected account, a few at a time. */
const shelves = new Map<string, Shelf>()

const plain = (html = '') => html.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
type Block = { type: string; html?: string; rows?: string[][]; caption?: string }
type Obj = { type: string; text?: string; blocks?: { runs: { text: string }[] }[] }
export function wordsOf(p: Record<string, unknown>): string {
  const objects = ((p.objects as Obj[] | undefined) ?? []).map((o) => (o.type === 'text' ? (o.blocks ?? []).map((b) => b.runs.map((r) => r.text).join('')).join('\n') : o.type === 'sticky' ? (o.text ?? '') : ''))
  const doc = ((p.doc as Block[] | undefined) ?? []).map((b) => (b.type === 'table' ? (b.rows ?? []).map((r) => r.map(plain).join(' | ')).join('\n') : b.type === 'image' ? (b.caption ?? '') : plain(b.html)))
  return [(p.background as { text?: string } | null)?.text ?? '', ...objects, ...doc, (p.md as { text?: string } | undefined)?.text ?? ''].filter(Boolean).join('\n').normalize('NFC')
}
/** Where a place in the folded text is in the page itself: folding can lengthen a letter, as in Korean. */
function placeIn(text: string, folded: number) {
  let seen = 0, i = 0
  for (const c of text) { if (seen >= folded) break; seen += fold(c).length; i += c.length }
  return i
}
async function fresh(token: string): Promise<{ s: Shelf; partial: boolean }> {
  const s: Shelf = shelves.get(token) ?? { token, cursor: 0, books: new Map(), pages: new Map() }
  const stop = Date.now() + 25_000
  let again = false
  for (;;) {
    const r = await call(`${url()}?op=changes&since=${s.cursor}`, { headers: own(token) }, 20_000)
    if (r.status === 401) throw new AppError('expired')
    const b = r.ok ? ((await r.json().catch(() => null)) as { items: Row[]; cursor: number; more: boolean } | null) : null
    if (!b) throw new AppError('offline')
    for (const { kind, id, notebookId, data, deleted } of b.items) {
      if (kind === 'notebook') {
        if (deleted || !data) s.books.delete(id)
        else {
          // Its pages were passed over while it was locked, so read everything again once it is open.
          if (s.books.get(id)?.locked && !data.locked) again = true
          s.books.set(id, { title: String(data.title ?? ''), shut: !!data.locked || !!data.trashedAt, locked: !!data.locked })
          // A notebook behind a PIN is private even from Kim: keep none of its words.
          if (data.locked) for (const [k, p] of s.pages) if (p.book === id) s.pages.set(k, { ...p, title: '', text: '', seek: '' })
        }
      } else if (kind === 'page') {
        if (deleted || !data) s.pages.delete(id)
        else {
          const text = s.books.get(notebookId)?.locked ? '' : wordsOf(data).slice(0, 60_000)
          s.pages.set(id, { book: notebookId, title: text ? String(data.title ?? '') : '', text, seek: fold(text), at: Number(data.updatedAt ?? 0), gone: !!data.trashedAt })
        }
      }
    }
    s.cursor = b.cursor
    if (shelves.size > 5 && !shelves.has(token)) shelves.clear()
    shelves.set(token, s)
    if (again) { shelves.delete(token); return fresh(token) }
    if (!b.more) return { s, partial: false }
    if (Date.now() > stop) return { s, partial: true }
  }
}

export function find(s: Pick<Shelf, 'books' | 'pages'>, query: string): NotesOut['found'] {
  const words = [...new Set(fold(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))]
  if (!words.length) return []
  const hits = [...s.pages.values()].flatMap((p) => {
    const book = s.books.get(p.book)
    if (!book || book.shut || p.gone) return []
    const name = fold(`${book.title} ${p.title}`), body = p.seek
    const got = words.filter((w) => name.includes(w) || body.includes(w))
    if (got.length < Math.max(1, Math.ceil(words.length * 0.6))) return []
    const whole = body.includes(fold(query).trim()) ? 3 : 0
    const score = got.length * 2 + whole + words.filter((w) => name.includes(w)).length
    const first = Math.min(...got.map((w) => body.indexOf(w)).filter((i) => i >= 0), body.length)
    const from = Math.max(0, placeIn(p.text, first) - 160)
    return [{ score, title: p.title || p.text.split('\n').find((l) => l.trim())?.trim().slice(0, 80) || book.title, notebook: book.title, text: p.text.slice(from, from + 700).trim(), at: p.at }]
  })
  return hits.sort((a, b) => b.score - a.score || b.at - a.at).slice(0, 6).map(({ score: _, ...x }) => x)
}
export async function searchNotes(who: Who, query: string): Promise<NotesOut | null> {
  const [k] = await secretsOf(who, 'notes')
  if (!k) return null
  const { s, partial } = await fresh(k.token)
  return { query, found: find(s, query), ...(partial && { partial }) }
}
