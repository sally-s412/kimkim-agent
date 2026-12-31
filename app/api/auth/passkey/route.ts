import { cookies } from 'next/headers'
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { authDoc, cookie, guard, json, meOf, sameOrigin, saveAuth, startSession } from '@/lib/server/auth'
import { open, seal } from '@/lib/server/vault'
import { OWNER, whoFrom, type Who } from '@/lib/server/who'

const CHALLENGE = '__Host-kim-challenge'
const site = (req: Request) => {
  const origin = req.headers.get('origin')!
  return { origin, id: new URL(origin).hostname }
}
const setChallenge = async (challenge: string, use: string) =>
  (await cookies()).set(CHALLENGE, await seal('challenge', { challenge, use }, '5m'), { ...cookie, maxAge: 300 })
const takeChallenge = async (use: string) => {
  const jar = await cookies()
  const c = await open<{ challenge: string; use: string }>('challenge', jar.get(CHALLENGE)?.value)
  jar.set(CHALLENGE, '', { ...cookie, maxAge: 0 })
  return c?.use === use ? c.challenge : null
}
/** The name each passkey carries, so the device itself says who is at the door. */
const handle = (who: Who) => (who.owner ? 'kimkim-owner' : who.id)
const holder = (h: unknown) => {
  const id = typeof h === 'string' && h.length < 100 ? Buffer.from(h, 'base64url').toString() : 'kimkim-owner'
  return id === 'kimkim-owner' ? OWNER : whoFrom(id)
}
const deviceName = (ua: string) =>
  /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Mac/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'Máy tính'

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({}, 403)
  const step = new URL(req.url).searchParams.get('step')
  const { origin, id: rpID } = site(req)

  if (step === 'login-options') {
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
    })
    await setChallenge(options.challenge, 'login')
    return json(options)
  }
  if (step === 'login') {
    const response = await req.json().catch(() => null)
    const expected = await takeChallenge('login')
    const who = holder(response?.response?.userHandle)
    const key = who && (await authDoc(who, true)).doc.passkeys.find((p) => p.id === response?.id)
    if (!expected || !who || !key) return json({ error: 'retry' }, 400)
    try {
      const v = await verifyAuthenticationResponse({
        response, expectedChallenge: expected, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')), counter: key.counter, transports: key.transports as never },
      })
      if (!v.verified) return json({ error: 'retry' }, 401)
      const counter = v.authenticationInfo.newCounter
      if (counter > key.counter) await saveAuth(who, (d) => ({ ...d, passkeys: d.passkeys.map((p) => (p.id === key.id ? { ...p, counter } : p)) }))
      await startSession(who)
      return json({ ok: true })
    } catch {
      return json({ error: 'retry' }, 401)
    }
  }

  const me = await guard(req)
  if (me instanceof Response) return me
  const { doc } = await authDoc(me, true)
  if (step === 'add-options') {
    const options = await generateRegistrationOptions({
      rpName: 'KimKim', rpID, userName: (await meOf(me)).name, userID: new TextEncoder().encode(handle(me)), attestationType: 'none',
      excludeCredentials: doc.passkeys.map((p) => ({ id: p.id, transports: p.transports as never })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    })
    await setChallenge(options.challenge, 'add')
    return json(options)
  }
  if (step === 'add') {
    const response = await req.json().catch(() => null)
    const expected = await takeChallenge('add')
    if (!expected) return json({ error: 'retry' }, 400)
    try {
      const v = await verifyRegistrationResponse({ response, expectedChallenge: expected, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true })
      if (!v.verified || !v.registrationInfo) return json({ error: 'retry' }, 401)
      const { credential } = v.registrationInfo
      const name = deviceName(req.headers.get('user-agent') ?? '')
      await saveAuth(me, (d) => ({
        ...d,
        passkeys: [
          ...d.passkeys.filter((p) => p.id !== credential.id),
          { id: credential.id, publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter, transports: credential.transports, name, at: Date.now() },
        ].slice(-20),
      }))
      return json({ ok: true, name })
    } catch {
      return json({ error: 'retry' }, 401)
    }
  }
  return json({}, 400)
}
export async function GET(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const { doc } = await authDoc(me, true)
  return json(doc.passkeys.map(({ id, name, at }) => ({ id, name, at })))
}
export async function DELETE(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const id = new URL(req.url).searchParams.get('id')
  await saveAuth(me, (d) => ({ ...d, passkeys: d.passkeys.filter((p) => p.id !== id) }))
  return json({ ok: true })
}
