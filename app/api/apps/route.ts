import { z } from 'zod'
import { glance, span, status } from '@/lib/server/apps'
import { connectBistro } from '@/lib/server/apps/bistro'
import { connectCalendar } from '@/lib/server/apps/calendar'
import { finish, signIn, signOut } from '@/lib/server/apps/kimpay'
import { AppError, disconnect } from '@/lib/server/apps/links'
import { connectNotes, disconnectNotes } from '@/lib/server/apps/notes'
import { guard, json } from '@/lib/server/auth'

export const maxDuration = 60
const key = z.string().regex(/^[\w-]{43}$/)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const body = z.discriminatedUnion('app', [
  z.object({ app: z.literal('kimpay'), login: z.string().min(1).max(200), auth: key, code: z.string().regex(/^\d{6}$/).optional() }),
  z.object({ app: z.literal('kimpay-key'), book: key }),
  z.object({ app: z.literal('bistro'), code: z.string().max(100) }),
  z.object({ app: z.literal('notes'), email: z.string().email().max(200), password: z.string().min(1).max(200) }),
  z.object({ app: z.literal('calendar'), url: z.string().max(2000) }),
])

export async function GET(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const q = new URL(req.url).searchParams
  if (q.has('glance')) return json(await glance(me))
  if (q.has('events')) {
    const [from, to] = [date.safeParse(q.get('from')), date.safeParse(q.get('to'))]
    if (!from.success || !to.success) return json({ error: 'bad' }, 400)
    try { return json((await span(me, from.data, to.data)) ?? { from: from.data, to: to.data, events: [] }) } catch { return json({ error: 'offline' }, 503) }
  }
  return json(await status(me))
}

export async function POST(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const b = body.safeParse(await req.json().catch(() => null))
  if (!b.success) return json({ error: 'bad' }, 400)
  try {
    const d = b.data
    if (d.app === 'kimpay') return json(await signIn(me, d.login, d.auth, d.code))
    if (d.app === 'kimpay-key') await finish(me, d.book)
    else if (d.app === 'bistro') await connectBistro(me, d.code)
    else if (d.app === 'notes') await connectNotes(me, d.email, d.password)
    else await connectCalendar(me, d.url)
    return json({ ok: true })
  } catch (e) {
    if (!(e instanceof AppError)) console.error('connect', b.data.app, (e as Error).message)
    // 401 means "signed out of KimKim", so an app's own refusal never uses it.
    return json({ error: e instanceof AppError ? e.why : 'offline' }, 400)
  }
}

export async function DELETE(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const q = new URL(req.url).searchParams
  const app = q.get('app')
  if (app === 'kimpay') await signOut(me)
  else if (app === 'notes') await disconnectNotes(me)
  else if (app === 'bistro') await disconnect(me, 'bistro')
  else if (app === 'calendar' && q.get('id')) await disconnect(me, 'calendar', q.get('id')!)
  else return json({ error: 'bad' }, 400)
  return json({ ok: true })
}
