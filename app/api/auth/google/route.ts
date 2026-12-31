import { NextResponse, type NextRequest } from 'next/server'
import { authDoc, cookie, guard, json, sameOrigin, saveAuth, signedIn, startSession } from '@/lib/server/auth'
import { askGoogle, googleReady, whoIs } from '@/lib/server/firebase'
import { admit } from '@/lib/server/people'
import { open, seal } from '@/lib/server/vault'
import { memberOf, OWNER } from '@/lib/server/who'

/**
 * Google by way of Firebase, as in KimPay.
 * It opens the door for the owner (once linked in Settings) and for people the owner invited.
 * Any other account, however real, is turned away.
 */
const STATE = '__Host-kim-google'
type Saved = { state: string; session: string; link: boolean }
const origin = (req: NextRequest) => {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  return `${req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')}://${host}`
}
const home = (req: NextRequest) => origin(req) + '/api/auth/google'
const back = (req: NextRequest, link: boolean, result: string) => {
  const r = NextResponse.redirect(`${origin(req)}${link ? '/settings' : '/'}?google=${result}`, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } })
  r.cookies.set(STATE, '', { ...cookie, maxAge: 0 })
  return r
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403)
  const link = req.nextUrl.searchParams.has('link')
  // Only the owner links an account; everyone else is their Google account.
  if (link && !(await signedIn())?.owner) return json({ error: 'signed-out' }, 401)
  if (!googleReady()) return json({ error: 'not-ready' }, 409)
  try {
    const { url, state, session } = await askGoogle(home(req))
    const r = NextResponse.redirect(url, { status: 303, headers: { 'cache-control': 'no-store' } })
    r.cookies.set(STATE, await seal('google', { state, session, link }, '10m'), { ...cookie, maxAge: 600 })
    return r
  } catch (e) {
    console.error('google', (e as Error).message)
    return back(req, link, 'retry')
  }
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (!q.has('code') && !q.has('error')) {
    const me = await guard(req)
    if (me instanceof Response) return me
    return json({ ready: googleReady(), email: (await authDoc(me, true)).doc.google?.email ?? null })
  }
  const saved = await open<Saved>('google', req.cookies.get(STATE)?.value)
  const link = !!saved?.link
  if (!saved || q.get('state') !== saved.state) return back(req, link, 'retry')
  if (q.has('error')) return back(req, link, 'cancel')
  try {
    const who = await whoIs(home(req), req.nextUrl.search, saved.session)
    if (link) {
      if (!(await signedIn())?.owner) return back(req, false, 'retry')
      if ((await authDoc(memberOf(who.sub), true)).exists) return back(req, true, 'taken')
      await saveAuth(OWNER, (d) => ({ ...d, google: { sub: who.sub, email: who.email || 'Google', at: Date.now() } }))
      return back(req, true, 'linked')
    }
    const person = await admit(who)
    if (!person) return back(req, false, 'other')
    await startSession(person)
    return back(req, false, 'ok')
  } catch (e) {
    console.error('google', (e as Error).message)
    return back(req, link, 'retry')
  }
}

export async function DELETE(req: NextRequest) {
  const me = await guard(req)
  if (me instanceof Response) return me
  if (!me.owner) return json({ error: 'forbidden' }, 403)
  await saveAuth(OWNER, ({ google: _, ...d }) => d)
  return json({ ok: true })
}
