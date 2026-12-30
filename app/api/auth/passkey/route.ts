import { cookies } from 'next/headers'
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { authDoc, cookie, json, sameOrigin, saveAuth, signedIn, startSession } from '@/lib/server/auth'
import { open, seal } from '@/lib/server/vault'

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
const deviceName = (ua: string) =>
  /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Mac/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'Máy tính'

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({}, 403)
  const step = new URL(req.url).searchParams.get('step')
  const { origin, id: rpID } = site(req)
  const { doc } = await authDoc(true)

  if (step === 'login-options') {
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials: doc.passkeys.map((p) => ({ id: p.id, transports: p.transports as never })),
    })
    await setChallenge(options.challenge, 'login')
    return json(options)
  }
  if (step === 'login') {
    const response = await req.json().catch(() => null)
    const expected = await takeChallenge('login')
    const key = doc.passkeys.find((p) => p.id === response?.id)
    if (!expected || !key) return json({ error: 'retry' }, 400)
    try {
      const v = await verifyAuthenticationResponse({
        response, expectedChallenge: expected, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')), counter: key.counter, transports: key.transports as never },
      })
      if (!v.verified) return json({ error: 'retry' }, 401)
      const counter = v.authenticationInfo.newCounter
      if (counter > key.counter) await saveAuth((d) => ({ ...d, passkeys: d.passkeys.map((p) => (p.id === key.id ? { ...p, counter } : p)) }))
      await startSession()
      return json({ ok: true })
    } catch {
      return json({ error: 'retry' }, 401)
    }
  }

  if (!(await signedIn())) return json({ error: 'signed-out' }, 401)
  if (step === 'add-options') {
    const options = await generateRegistrationOptions({
      rpName: 'KimKim', rpID, userName: 'San San', userID: new TextEncoder().encode('kimkim-owner'), attestationType: 'none',
      excludeCredentials: doc.passkeys.map((p) => ({ id: p.id, transports: p.transports as never })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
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
      await saveAuth((d) => ({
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
export async function GET() {
  if (!(await signedIn())) return json({}, 401)
  const { doc } = await authDoc(true)
  return json(doc.passkeys.map(({ id, name, at }) => ({ id, name, at })))
}
export async function DELETE(req: Request) {
  if (!sameOrigin(req) || !(await signedIn())) return json({}, 401)
  const id = new URL(req.url).searchParams.get('id')
  await saveAuth((d) => ({ ...d, passkeys: d.passkeys.filter((p) => p.id !== id) }))
  return json({ ok: true })
}
