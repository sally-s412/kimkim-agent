import { createHash, randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { cookie, guard, json, signedIn } from '@/lib/server/auth'
import { aiBase, aiKey, forgetKey, modelList, quota, saveKey, setAllowTraining } from '@/lib/server/free-models'
import { open, seal } from '@/lib/server/vault'

/** Connects Kim to the owner's free OpenRouter account, once, for every device. */
const STATE = '__Host-kim-connect'
const origin = (req: NextRequest) => {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  return `${req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')}://${host}`
}
const back = (req: NextRequest, result: string) => {
  const r = NextResponse.redirect(`${origin(req)}/?ai=${result}`, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } })
  r.cookies.set(STATE, '', { ...cookie, maxAge: 0 })
  return r
}

export async function POST(req: NextRequest) {
  const no = await guard(req)
  if (no) return no
  const verifier = randomBytes(32).toString('base64url')
  const state = randomBytes(24).toString('base64url')
  const url = new URL((!process.env.VERCEL && process.env.KIM_TEST_AI_URL ? aiBase() : 'https://openrouter.ai') + '/auth')
  url.search = new URLSearchParams({
    callback_url: origin(req) + '/api/connect',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state,
    key_label: 'KimKim Agent',
    // The smallest cap OpenRouter accepts: one US cent, on top of the free-only rules.
    limit: '0.01',
    expiration: '1-year',
  }).toString()
  const r = NextResponse.redirect(url, { status: 303, headers: { 'cache-control': 'no-store' } })
  r.cookies.set(STATE, await seal('connect', { state, verifier }, '15m'), { ...cookie, maxAge: 900 })
  return r
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (!q.has('code') && !q.has('error')) {
    const no = await guard(req)
    if (no) return no
    if (q.has('models')) return modelList().then((m) => json(m), () => json({ error: 'unverified' }, 503))
    const k = await aiKey().catch(() => null)
    if (!q.has('check')) return json({ connected: !!k, source: k?.source, allowTraining: !!k?.allowTraining })
    return json({ connected: !!k, source: k?.source, allowTraining: !!k?.allowTraining, quota: k ? await quota() : null })
  }
  if (!(await signedIn())) return back(req, 'retry')
  if (q.has('error')) return back(req, 'cancel')
  const saved = await open<{ state: string; verifier: string }>('connect', req.cookies.get(STATE)?.value)
  if (!saved || q.get('state') !== saved.state) return back(req, 'retry')
  try {
    const r = await fetch(aiBase() + '/auth/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: q.get('code'), code_verifier: saved.verifier, code_challenge_method: 'S256' }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
      redirect: 'error',
    })
    const key = r.ok ? (await r.json()).key : null
    if (typeof key !== 'string' || !key.startsWith('sk-or-')) return back(req, 'retry')
    await saveKey(key)
    return back(req, 'ok')
  } catch {
    return back(req, 'retry')
  }
}

export async function PATCH(req: NextRequest) {
  const no = await guard(req)
  if (no) return no
  await setAllowTraining((await req.json().catch(() => ({}))).allowTraining === true)
  return json({ ok: true })
}
export async function DELETE(req: NextRequest) {
  const no = await guard(req)
  if (no) return no
  await forgetKey()
  return json({ ok: true })
}
