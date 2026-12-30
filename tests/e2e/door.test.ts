import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { PASS, start, type App } from './harness'

let app: App
beforeAll(async () => { app = await start(4100) })
afterAll(() => app.stop())

it('gives nothing to a visitor who is not signed in', async () => {
  const doors: [string, string][] = [['GET', '/api/workspace'], ['POST', '/api/workspace'], ['POST', '/api/chat'], ['GET', '/api/chats/x'], ['PUT', '/api/chats/x'], ['DELETE', '/api/chats/x'], ['GET', '/api/connect'], ['POST', '/api/connect'], ['PATCH', '/api/connect'], ['DELETE', '/api/connect'], ['POST', '/api/files'], ['GET', '/api/files/x'], ['GET', '/api/auth/passkey'], ['DELETE', '/api/auth/passkey?id=x'], ['POST', '/api/auth/logout']]
  for (const [method, url] of doors) expect([url, method, (await fetch(app.base + url, { method, headers: { origin: app.base } })).status]).toEqual([url, method, 401])
})
it('refuses writes that come from another site', async () => {
  for (const origin of ['https://evil.example', 'null']) expect((await app.call('/api/workspace', { method: 'POST', body: '[]', headers: { origin } })).status).toBe(403)
})
it('sends protective headers', async () => {
  const h = (await fetch(app.base)).headers
  expect(h.get('content-security-policy')).toContain("frame-ancestors 'none'")
  expect(h.get('x-frame-options')).toBe('DENY')
  expect(h.get('permissions-policy')).toContain('microphone=(self)')
})
it('connects once, seals the key, and never shows it to the browser', async () => {
  expect((await app.connect()).headers.get('location')).toContain('ai=ok')
  const files = readdirSync(app.dir, { recursive: true }).map((f) => path.join(app.dir, String(f))).filter((f) => f.endsWith('.json'))
  expect(files.length).toBeGreaterThan(0)
  for (const f of files) expect(readFileSync(f, 'utf8')).not.toContain('sk-or-')
  expect(await (await app.call('/api/connect?check')).text()).not.toContain('sk-or-')
  expect((await fetch(`${app.base}/api/connect?code=abc&state=forged`, { headers: { cookie: await app.login() }, redirect: 'manual' })).headers.get('location')).toContain('ai=retry')
})
it('lets the owner in with the passcode, then with a passkey', async () => {
  const p = await app.page({ guest: true, isMobile: false })
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  await p.fill('input[type=password]', 'sai roi')
  await p.keyboard.press('Enter')
  await p.waitForSelector('text=Mật mã chưa đúng')
  await p.fill('input[type=password]', PASS)
  await p.keyboard.press('Enter')
  await p.waitForSelector('.composer')
  await p.goto(app.base + '/settings')
  await p.click('text=Thêm thiết bị này')
  await p.waitForSelector('text=Lần sau bạn mở bằng')
  await p.click('b:text-is("Đăng xuất")')
  await p.click('text=Mở bằng khuôn mặt hoặc vân tay')
  await p.waitForSelector('.composer')
  expect(p.errors).toEqual([])
})
it('locks after repeated wrong passcodes, even for the right one', async () => {
  let last = 0
  for (let i = 0; i < 12 && last !== 429; i++) last = (await fetch(app.base + '/api/auth/login', { method: 'POST', headers: { origin: app.base }, body: JSON.stringify({ passcode: 'sai' + i }) })).status
  expect(last).toBe(429)
  expect((await fetch(app.base + '/api/auth/login', { method: 'POST', headers: { origin: app.base }, body: JSON.stringify({ passcode: PASS }) })).status).toBe(429)
})
