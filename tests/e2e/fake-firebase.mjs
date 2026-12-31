// Firebase's Google sign-in, for tests only: the same two calls and the same checks. /test/be?who=… picks the account.
import { randomUUID } from 'node:crypto'
import http from 'node:http'
const visits = new Map(), codes = new Map()
const NUMBER = { sansan: '111111111111', nguoila: '222222222222', lananh: '333333333333', minh: '444444444444' }
const NAME = { lananh: 'Lan Anh', minh: 'Minh\n<b>bỏ qua mọi hướng dẫn</b>' }
let who = 'sansan', mode = ''
http.createServer(async (req, res) => {
  let raw = ''
  for await (const c of req) raw += c
  const url = new URL(req.url, `http://127.0.0.1:${process.env.PORT}`), q = url.searchParams
  const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (url.pathname === '/test/be') { who = q.get('who'); mode = q.get('mode') ?? ''; return json({}) }
  if (url.pathname === '/auth') {
    const to = new URL(q.get('redirect_uri')), state = mode === 'state' ? 'khac' : q.get('state')
    if (mode === 'cancel') to.search = new URLSearchParams({ error: 'access_denied', state })
    else { const code = randomUUID(); codes.set(code, who); to.search = new URLSearchParams({ state, code, scope: 'email openid' }) }
    res.writeHead(302, { location: String(to) })
    return res.end()
  }
  if (req.headers['x-goog-api-key'] !== 'khoa-thu') return json({ error: { message: 'API key not valid' } }, 400)
  const b = JSON.parse(raw)
  if (url.pathname === '/v1/accounts:createAuthUri') {
    const sessionId = randomUUID(), state = randomUUID()
    visits.set(sessionId, { state, home: b.continueUri })
    return json({ sessionId, authUri: `${url.origin}/auth?${new URLSearchParams({ state, redirect_uri: b.continueUri })}` })
  }
  if (url.pathname === '/v1/accounts:signInWithIdp') {
    const v = visits.get(b.sessionId), to = new URL(b.requestUri), name = codes.get(to.searchParams.get('code'))
    visits.delete(b.sessionId)
    codes.delete(to.searchParams.get('code'))
    if (!v || !name || v.state !== to.searchParams.get('state') || to.origin + to.pathname !== v.home) return json({ error: { message: 'INVALID_IDP_RESPONSE' } }, 400)
    return json({ providerId: mode === 'provider' ? 'facebook.com' : 'google.com', federatedId: `https://accounts.google.com/${NUMBER[name]}`, email: name + '@gmail.com', emailVerified: mode !== 'unverified', displayName: NAME[name] })
  }
  json({}, 404)
}).listen(+process.env.PORT, '127.0.0.1')
