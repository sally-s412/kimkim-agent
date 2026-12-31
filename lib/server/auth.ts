import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { readJson, root, writeJson } from './store'
import { open, seal } from './vault'

export type Passkey = {
  id: string
  publicKey: string
  counter: number
  transports?: string[]
  name: string
  at: number
}
export type AuthDoc = { epoch: number; passkeys: Passkey[]; /** The one Google account that may open the door. */ google?: { sub: string; email: string; at: number }; lock?: { until: number; level: number } }

const SESSION = '__Host-kim'
const DAYS = 180
export const cookie = { secure: true, httpOnly: true, path: '/', sameSite: 'lax' as const }

const file = () => root() + 'auth.json'
let cached: { at: number; doc: AuthDoc; etag: string | null } | null = null
export async function authDoc(fresh = false) {
  if (!fresh && cached && Date.now() - cached.at < 5 * 60_000) return cached
  const r = await readJson<AuthDoc>(file())
  cached = { at: Date.now(), doc: r?.value ?? { epoch: 1, passkeys: [] }, etag: r?.etag ?? null }
  return cached
}
export async function saveAuth(change: (d: AuthDoc) => AuthDoc) {
  const { doc, etag } = await authDoc(true)
  const next = change(doc)
  const tag = await writeJson(file(), next, etag)
  cached = { at: Date.now(), doc: next, etag: tag }
}

const MIN = 8
export const passcodeReady = () => (process.env.KIM_PASSCODE ?? '').length >= MIN
const digest = (s: string) => createHash('sha256').update(s.normalize('NFC').trim()).digest()

/** Wrong guesses are counted in memory; a lock is stored so it survives restarts. */
const tries: number[] = []
export async function checkPasscode(guess: string): Promise<'ok' | 'wrong' | { lockedUntil: number }> {
  const { doc } = await authDoc()
  if (doc.lock && doc.lock.until > Date.now()) return { lockedUntil: doc.lock.until }
  if (passcodeReady() && timingSafeEqual(digest(guess), digest(process.env.KIM_PASSCODE!))) {
    tries.length = 0
    if (doc.lock) await saveAuth((d) => ({ ...d, lock: undefined }))
    return 'ok'
  }
  tries.push(Date.now())
  while (tries.length && tries[0] < Date.now() - 15 * 60_000) tries.shift()
  if (tries.length >= 5) {
    tries.length = 0
    const level = Math.min((doc.lock?.level ?? 0) + 1, 5)
    const until = Date.now() + 15 * 60_000 * 4 ** (level - 1)
    await saveAuth((d) => ({ ...d, lock: { until, level } }))
    return { lockedUntil: until }
  }
  return 'wrong'
}

export async function startSession() {
  const { doc } = await authDoc()
  ;(await cookies()).set(SESSION, await seal('session', { epoch: doc.epoch }, DAYS + 'd'), {
    ...cookie,
    maxAge: DAYS * 86_400,
  })
}
export async function endSession() {
  ;(await cookies()).set(SESSION, '', { ...cookie, maxAge: 0 })
}
export async function signedIn() {
  const s = await open<{ epoch: number }>('session', (await cookies()).get(SESSION)?.value)
  if (!s) return false
  const { doc } = await authDoc()
  if (s.epoch !== doc.epoch) return false
  // Renew quietly once a week so a phone in daily use never signs out.
  if (Date.now() / 1000 - s.iat > 7 * 86_400) await startSession().catch(() => {})
  return true
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

/** Every private route starts here: same-origin writes only, and a live session. */
export function sameOrigin(req: Request) {
  if (req.method === 'GET') return true
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  try {
    return !!origin && new URL(origin).host === host
  } catch {
    return false
  }
}
export async function guard(req: Request): Promise<Response | null> {
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403)
  if (!(await signedIn())) return json({ error: 'signed-out' }, 401)
  return null
}
