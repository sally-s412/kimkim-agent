import 'server-only'
import { cookies } from 'next/headers'
import { authDoc, cookie } from '../auth'
import { Conflict, readJson, writeJson } from '../store'
import { open, seal } from '../vault'
import { home, whoFrom, type Who } from '../who'

/** For tests on this machine only: a deployment always talks to the real apps. */
export const at = (app: string, real: string) => (!process.env.VERCEL && process.env.KIM_TEST_APPS_URL ? `${process.env.KIM_TEST_APPS_URL}/${app}` : real)

/** Reasons a person can act on. Anything else is "offline". */
export class AppError extends Error {
  constructor(readonly why: 'wrong' | 'second' | 'figures' | 'slow' | 'expired' | 'gone' | 'bad' | 'offline' | 'big') { super(why) }
}
export async function call(url: string, init: RequestInit = {}, ms = 15_000) {
  try {
    return await fetch(url, { ...init, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(ms) })
  } catch {
    throw new AppError('offline')
  }
}

/* ---------- connected once, for every device: kept sealed beside the AI key ---------- */
export type Link = { bistro: { auth: string; box: string }; notes: { token: string }; calendar: { url: string } }
type Entry = { app: keyof Link; id: string; name: string; at: number; sealed: string }
type Doc = { links: Entry[] }
const file = (who: Who) => home(who) + 'apps.json'
type Kept = { at: number; doc: Doc; etag: string | null }
const kept = new Map<string, Kept>()
const keep = (who: Who, doc: Doc, etag: string | null): Kept => {
  if (kept.size > 60) kept.clear()
  const k = { at: Date.now(), doc, etag }
  kept.set(who.id, k)
  return k
}
async function load(who: Who, fresh = false) {
  const hit = kept.get(who.id)
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit
  const r = await readJson<Doc>(file(who))
  return keep(who, r?.value ?? { links: [] }, r?.etag ?? null)
}
async function change(who: Who, f: (links: Entry[]) => Entry[]) {
  for (let i = 0; ; i++) {
    const { doc, etag } = await load(who, true)
    const next = { links: f(doc.links) }
    try {
      keep(who, next, await writeJson(file(who), next, etag))
      return
    } catch (e) {
      if (!(e instanceof Conflict) || i > 2) throw e
    }
  }
}
export const links = async (who: Who) => (await load(who)).doc.links
export async function secretsOf<A extends keyof Link>(who: Who, app: A): Promise<(Link[A] & { id: string; name: string })[]> {
  const all = (await links(who)).filter((l) => l.app === app)
  const out = await Promise.all(all.map(async (l) => { const s = await open<Link[A]>('app-' + app, l.sealed); return s && { ...s, id: l.id, name: l.name } }))
  return out.filter((x) => x !== null)
}
export async function connect<A extends keyof Link>(who: Who, app: A, id: string, name: string, secret: Link[A]) {
  const entry: Entry = { app, id, name, at: Date.now(), sealed: await seal('app-' + app, secret) }
  await change(who, (l) => [...l.filter((x) => !(x.app === app && (app !== 'calendar' || x.id === id))), entry])
}
export const disconnect = (who: Who, app: keyof Link, id?: string) => change(who, (l) => l.filter((x) => !(x.app === app && (!id || x.id === id))))

/* ---------- connected on this device only: KimPay's book is encrypted end to end, so its key never rests on the server ---------- */
const PAY = '__Host-kim-pay'
const PAY_DAYS = 60
export type Pay = { login: string; token: string; book?: string; epoch: number; who?: string }
export async function payOf(who: Who): Promise<(Pay & { iat: number }) | null> {
  const p = await open<Pay>('app-kimpay', (await cookies()).get(PAY)?.value)
  // The book of whoever used this browser before is not this person's to see.
  return p && whoFrom(p.who)?.id === who.id && p.epoch === (await authDoc(who)).doc.epoch ? p : null
}
export async function keepPay(who: Who, p: Omit<Pay, 'epoch' | 'who'>) {
  const { login, token, book } = p
  const sealed = await seal('app-kimpay', { login, token, book, who: who.id, epoch: (await authDoc(who)).doc.epoch }, PAY_DAYS + 'd')
  ;(await cookies()).set(PAY, sealed, { ...cookie, sameSite: 'strict', maxAge: PAY_DAYS * 86_400 })
}
export const dropPay = async () => { (await cookies()).set(PAY, '', { ...cookie, sameSite: 'strict', maxAge: 0 }) }
