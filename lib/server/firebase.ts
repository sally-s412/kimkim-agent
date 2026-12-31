import 'server-only'

/** Tests on this machine use a stand-in; a deployment always talks to Firebase itself. */
const base = () => (!process.env.VERCEL && process.env.KIM_TEST_FIREBASE_URL) || 'https://identitytoolkit.googleapis.com'
const key = () => process.env.FIREBASE_API_KEY?.trim() ?? ''
export const googleReady = () => !!key()

async function firebase(what: 'createAuthUri' | 'signInWithIdp', body: object) {
  const r = await fetch(`${base()}/v1/accounts:${what}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key() }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000), cache: 'no-store', redirect: 'error',
  })
  const b = (await r.json().catch(() => null)) as Record<string, unknown> | null
  if (!r.ok || !b) throw new Error(`firebase ${what} ${r.status} ${String((b?.error as { message?: string } | undefined)?.message ?? '').slice(0, 80)}`)
  return b
}

/** Where to send the person, and what Firebase needs to recognise the same visit when they come back. */
export async function askGoogle(home: string) {
  const b = await firebase('createAuthUri', { providerId: 'google.com', continueUri: home, authFlowType: 'CODE_FLOW', oauthScope: 'openid email profile', customParameter: { prompt: 'select_account' } })
  const url = new URL(String(b.authUri)), state = url.searchParams.get('state')
  if ((url.origin !== 'https://accounts.google.com' && url.origin !== base()) || !state || typeof b.sessionId !== 'string') throw new Error('firebase createAuthUri answer')
  return { url, state, session: b.sessionId }
}
/** Google's answer, checked by Firebase. Only the account's number, address and name are used; no token is kept. */
export async function whoIs(home: string, answer: string, session: string) {
  const b = await firebase('signInWithIdp', { requestUri: home + answer, sessionId: session, returnSecureToken: true })
  const sub = /^https:\/\/accounts\.google\.com\/(\d{5,40})$/.exec(String(b.federatedId))?.[1]
  if (b.providerId !== 'google.com' || !sub) throw new Error('firebase signInWithIdp answer')
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '')
  return { sub, email: text(b.email), verified: b.emailVerified === true, name: text(b.firstName) || text(b.displayName) }
}
