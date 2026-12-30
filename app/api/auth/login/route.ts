import { authDoc, checkPasscode, json, passcodeReady, sameOrigin, signedIn, startSession } from '@/lib/server/auth'

export async function GET() {
  try {
    const { doc } = await authDoc()
    return json({ signedIn: await signedIn(), ready: passcodeReady(), passkey: doc.passkeys.length > 0 })
  } catch {
    return json({ signedIn: false, ready: false, storage: false })
  }
}
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({}, 403)
  const { passcode } = await req.json().catch(() => ({}))
  if (!passcodeReady()) return json({ error: 'not-ready' }, 409)
  if (typeof passcode !== 'string' || passcode.length > 200) return json({ error: 'wrong' }, 401)
  const r = await checkPasscode(passcode)
  if (r === 'ok') {
    await startSession()
    return json({ ok: true })
  }
  if (r === 'wrong') return json({ error: 'wrong' }, 401)
  return json({ error: 'locked', until: r.lockedUntil }, 429)
}
