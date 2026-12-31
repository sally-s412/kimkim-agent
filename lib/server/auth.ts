import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import type { Me } from '../shared/people'
import { readJson, store, writeJson } from './store'
import { open, seal } from './vault'
import { home, OWNER, whoFrom, type Who } from './who'

export type Passkey = {
  id: string
  publicKey: string
  counter: number
  transports?: string[]
  name: string
  at: number
}
export type AuthDoc = { epoch: number; passkeys: Passkey[]; /** What Kim calls them. */ name?: string; /** The one Google account that opens this person's door. */ google?: { sub: string; email: string; at: number }; lock?: { until: number; level: number } }

const SESSION = '__Host-kim'
const DAYS = 180
export const cookie = { secure: true, httpOnly: true, path: '/', sameSite: 'lax' as const }

const file = (who: Who) => home(who) + 'auth.json'
type Kept = { at: number; doc: AuthDoc; etag: string | null; exists: boolean }
const cached = new Map<string, Kept>()
const keep = (who: Who, k: Omit<Kept, 'at'>) => {
  if (cached.size > 60) cached.clear()
  const all = { ...k, at: Date.now() }
  cached.set(who.id, all)
  return all
}
/** The owner always exists. Anyone else only does while their file does, so a removed account closes within a minute everywhere. */
export async function authDoc(who: Who, fresh = false): Promise<Kept> {
  const hit = cached.get(who.id)
  if (!fresh && hit && Date.now() - hit.at < (who.owner ? 5 * 60_000 : 60_000)) return hit
  const r = await readJson<AuthDoc>(file(who))
  return keep(who, { doc: r?.value ?? { epoch: who.owner ? 1 : 0, passkeys: [] }, etag: r?.etag ?? null, exists: who.owner || !!r })
}
export async function saveAuth(who: Who, change: (d: AuthDoc) => AuthDoc) {
  const { doc, etag, exists } = await authDoc(who, true)
  if (!exists) throw new Error('No such account')
  const next = change(doc)
  keep(who, { doc: next, etag: await writeJson(file(who), next, etag), exists: true })
}
export async function createAuth(who: Who, doc: AuthDoc) {
  keep(who, { doc, etag: await writeJson(file(who), doc, null), exists: true })
}
export async function forgetAuth(who: Who) {
  if (who.owner) throw new Error('The owner stays')
  await store().remove(file(who))
  cached.delete(who.id)
}
export const nameOf = (who: Who, doc: AuthDoc) => doc.name || (who.owner ? 'San San' : 'Bạn')
export async function meOf(who: Who): Promise<Me> {
  const { doc } = await authDoc(who)
  return { id: who.id, name: nameOf(who, doc), owner: who.owner, email: doc.google?.email }
}

const MIN = 8
export const passcodeReady = () => (process.env.KIM_PASSCODE ?? '').length >= MIN
const digest = (s: string) => createHash('sha256').update(s.normalize('NFC').trim()).digest()

/** The passcode is the owner's own key; everyone else comes in with Google. Wrong guesses are counted in memory; a lock is stored so it survives restarts. */
const tries: number[] = []
export async function checkPasscode(guess: string): Promise<'ok' | 'wrong' | { lockedUntil: number }> {
  const { doc } = await authDoc(OWNER)
  if (doc.lock && doc.lock.until > Date.now()) return { lockedUntil: doc.lock.until }
  if (passcodeReady() && timingSafeEqual(digest(guess), digest(process.env.KIM_PASSCODE!))) {
    tries.length = 0
    if (doc.lock) await saveAuth(OWNER, (d) => ({ ...d, lock: undefined }))
    return 'ok'
  }
  tries.push(Date.now())
  while (tries.length && tries[0] < Date.now() - 15 * 60_000) tries.shift()
  if (tries.length >= 5) {
    tries.length = 0
    const level = Math.min((doc.lock?.level ?? 0) + 1, 5)
    const until = Date.now() + 15 * 60_000 * 4 ** (level - 1)
    await saveAuth(OWNER, (d) => ({ ...d, lock: { until, level } }))
    return { lockedUntil: until }
  }
  return 'wrong'
}

export async function startSession(who: Who) {
  const { doc } = await authDoc(who)
  ;(await cookies()).set(SESSION, await (who.owner ? seal('session', { epoch: doc.epoch }, DAYS + 'd') : seal('member-session', { epoch: doc.epoch, who: who.id }, DAYS + 'd')), {
    ...cookie,
    maxAge: DAYS * 86_400,
  })
}
export async function endSession() {
  ;(await cookies()).set(SESSION, '', { ...cookie, maxAge: 0 })
}
export async function signedIn(): Promise<Who | null> {
  // A member's session is sealed with another key: older releases know only the owner, and must not mistake one for the other.
  const token = (await cookies()).get(SESSION)?.value
  const mine = await open<{ epoch: number }>('session', token)
  const s = mine ?? (await open<{ epoch: number; who: string }>('member-session', token))
  const who = mine ? OWNER : s && 'who' in s ? whoFrom(String(s.who)) : null
  if (!s || !who || (!mine && who.owner)) return null
  const { doc, exists } = await authDoc(who)
  if (!exists || s.epoch !== doc.epoch) return null
  // Renew quietly once a week so a phone in daily use never signs out.
  if (Date.now() / 1000 - s.iat > 7 * 86_400) await startSession(who).catch(() => {})
  return who
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

/** Every private route starts here: same-origin writes only, and a live session. The answer is who it is for. */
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
export async function guard(req: Request): Promise<Response | Who> {
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403)
  const who = await signedIn()
  // A page left open by one person must never act for the next one who signs in on the same browser.
  const page = req.headers.get('x-kim-who')
  if (!who || (page && page !== who.id)) return json({ error: 'signed-out' }, 401)
  return who
}
