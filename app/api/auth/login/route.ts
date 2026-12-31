import { googleReady } from '@/lib/server/firebase'
import { hasBlob } from '@/lib/server/store'
import { hasSecret } from '@/lib/server/vault'
import { authDoc, checkPasscode, json, meOf, passcodeReady, sameOrigin, signedIn, startSession } from '@/lib/server/auth'
import { OWNER } from '@/lib/server/who'

/** What is still unset, so the first screen can name it. Says which setting, never its value. */
const missing = () =>
  !process.env.KIM_PASSCODE ? 'passcode' : !passcodeReady() ? 'short' : process.env.VERCEL && !hasBlob() ? 'storage' : !hasSecret() ? 'secret' : null

export async function GET() {
  const place = process.env.VERCEL_ENV === 'preview' ? 'Preview' : 'Production'
  const need = missing()
  if (need) return json({ signedIn: false, ready: false, need, place })
  try {
    await authDoc(OWNER)
    const who = await signedIn()
    const me = who && { ...(await meOf(who)), passkey: (await authDoc(who)).doc.passkeys.length > 0 }
    return json({ signedIn: !!who, ready: true, google: googleReady(), ...(me && { me }) })
  } catch (e) {
    console.error('Storage is connected but cannot be read', e)
    return json({ signedIn: false, ready: false, need: 'storage-error', place })
  }
}
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({}, 403)
  const { passcode } = await req.json().catch(() => ({}))
  if (missing()) return json({ error: 'not-ready' }, 409)
  if (typeof passcode !== 'string' || passcode.length > 200) return json({ error: 'wrong' }, 401)
  const r = await checkPasscode(passcode)
  if (r === 'ok') {
    await startSession(OWNER)
    return json({ ok: true })
  }
  if (r === 'wrong') return json({ error: 'wrong' }, 401)
  return json({ error: 'locked', until: r.lockedUntil }, 429)
}
