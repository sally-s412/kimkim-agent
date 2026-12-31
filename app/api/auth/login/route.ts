import { googleReady } from '@/lib/server/firebase'
import { hasBlob } from '@/lib/server/store'
import { hasSecret } from '@/lib/server/vault'
import { authDoc, checkPasscode, json, passcodeReady, sameOrigin, signedIn, startSession } from '@/lib/server/auth'

/** What is still unset, so the first screen can name it. Says which setting, never its value. */
const missing = () =>
  !process.env.KIM_PASSCODE ? 'passcode' : !passcodeReady() ? 'short' : process.env.VERCEL && !hasBlob() ? 'storage' : !hasSecret() ? 'secret' : null

export async function GET() {
  const place = process.env.VERCEL_ENV === 'preview' ? 'Preview' : 'Production'
  const need = missing()
  if (need) return json({ signedIn: false, ready: false, passkey: false, need, place })
  try {
    const { doc } = await authDoc()
    return json({ signedIn: await signedIn(), ready: true, passkey: doc.passkeys.length > 0, google: googleReady() && !!doc.google })
  } catch (e) {
    console.error('Storage is connected but cannot be read', e)
    return json({ signedIn: false, ready: false, passkey: false, need: 'storage-error', place })
  }
}
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({}, 403)
  const { passcode } = await req.json().catch(() => ({}))
  if (missing()) return json({ error: 'not-ready' }, 409)
  if (typeof passcode !== 'string' || passcode.length > 200) return json({ error: 'wrong' }, 401)
  const r = await checkPasscode(passcode)
  if (r === 'ok') {
    await startSession()
    return json({ ok: true })
  }
  if (r === 'wrong') return json({ error: 'wrong' }, 401)
  return json({ error: 'locked', until: r.lockedUntil }, 429)
}
