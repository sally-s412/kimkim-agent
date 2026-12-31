import { readFileSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { PASS, start, type App } from './harness'

let app: App
beforeAll(async () => { app = await start(4100, {}, { google: false }) })
afterAll(() => app.stop())

it('names the setting that is missing instead of blaming the passcode', async () => {
  const cases = [['passcode', { VERCEL: '1', VERCEL_ENV: 'preview' }], ['short', { KIM_PASSCODE: 'ngan' }], ['storage', { VERCEL: '1', VERCEL_ENV: 'preview', KIM_PASSCODE: PASS }]] as const
  await Promise.all(cases.map(async ([need, env], i) => {
    const port = 4150 + i
    const clean: Record<string, string | undefined> = { ...process.env, KIM_PASSCODE: '', KIM_SECRET: '', BLOB_READ_WRITE_TOKEN: '', BLOB_STORE_ID: '', ...env }
    const kid = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], { env: clean as NodeJS.ProcessEnv, stdio: 'ignore' })
    try {
      let r: Response | null = null
      for (let n = 0; n < 60 && !r; n++) { r = await fetch(`http://localhost:${port}/api/auth/login`).catch(() => null); if (!r) await new Promise((ok) => setTimeout(ok, 150)) }
      expect(await r!.json()).toMatchObject({ signedIn: false, ready: false, need })
    } finally { kid.kill() }
  }))
  const p = await app.page({ guest: true })
  await p.route('**/api/auth/login', (r) => r.request().method() === 'POST' ? r.fulfill({ status: 500, body: '' }) : r.continue())
  await p.fill('input[type=password]', PASS)
  await p.click('[aria-label="Mở cửa"]')
  await p.waitForSelector('text=không phải do mật mã')
  await p.route('**/api/auth/login', (r) => r.fulfill({ json: { signedIn: false, ready: false, need: 'passcode', place: 'Preview' } }))
  await p.reload()
  await p.waitForSelector('text=thêm biến đó cho Preview')
})
it('gives nothing to a visitor who is not signed in', async () => {
  const doors: [string, string][] = [['GET', '/api/workspace'], ['POST', '/api/workspace'], ['POST', '/api/chat'], ['GET', '/api/chats/x'], ['PUT', '/api/chats/x'], ['DELETE', '/api/chats/x'], ['GET', '/api/connect'], ['POST', '/api/connect'], ['PATCH', '/api/connect'], ['DELETE', '/api/connect'], ['POST', '/api/files'], ['GET', '/api/files/x'], ['GET', '/api/auth/passkey'], ['DELETE', '/api/auth/passkey?id=x'], ['POST', '/api/auth/logout'], ['GET', '/api/people'], ['POST', '/api/people'], ['DELETE', '/api/people?id=u000000000000000000000000'], ['PATCH', '/api/me'], ['DELETE', '/api/me'], ['GET', '/api/auth/google'], ['DELETE', '/api/auth/google'], ['POST', '/api/auth/google?link'], ['GET', '/api/apps'], ['GET', '/api/apps?glance'], ['POST', '/api/apps'], ['DELETE', '/api/apps?app=kimpay']]
  for (const [method, url] of doors) expect([url, method, (await fetch(app.base + url, { method, headers: { origin: app.base } })).status]).toEqual([url, method, 401])
})
it('refuses writes that come from another site', async () => {
  for (const origin of ['https://evil.example', 'null']) expect((await app.call('/api/workspace', { method: 'POST', body: '[]', headers: { origin } })).status).toBe(403)
})
/** The home-screen iPhone of the bug report: 428 by 926, and a page iOS forgot to slide back after the keyboard. */
it('stays still when the phone leaves the page shifted after typing', async () => {
  const p = await app.page({ viewport: { width: 428, height: 926 } })
  await p.addInitScript(() => {
    const v = Object.assign(new EventTarget(), { width: 428, height: 926, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: v })
    Object.defineProperty(navigator, 'standalone', { value: true })
  })
  await p.reload()
  await p.waitForSelector('.composer')
  const frame = () => p.evaluate(() => { const r = document.querySelector('.app')!.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), window.scrollY] })
  /** Makes the page tall enough to be pushed up, the way iOS does whatever our styles say. */
  const push = (px: number) => p.evaluate((y) => {
    document.querySelector('.app')!.parentElement!.insertAdjacentHTML('beforeend', '<i id="tall" style="position:absolute;top:0;height:1400px;width:1px"></i>')
    document.documentElement.style.minHeight = '1400px'
    window.scrollTo(0, y)
    document.body.scrollTop = y
  }, px)
  const keyboard = (open: boolean) => p.evaluate((o) => { const v = window.visualViewport as any; v.height = o ? 560 : 926; v.offsetTop = o ? 67 : 0; v.dispatchEvent(new Event('resize')); v.dispatchEvent(new Event('scroll')) }, open)
  expect(await frame()).toEqual([0, 926, 0])
  await p.focus('.composer textarea')
  await keyboard(true)
  await p.waitForFunction(() => document.documentElement.hasAttribute('data-keyboard'))
  expect((await frame())[1]).toBe(560)
  await keyboard(false)
  await push(67)
  await p.evaluate(() => (document.activeElement as HTMLElement).blur())
  await p.waitForTimeout(1100)
  expect(await frame()).toEqual([0, 926, 0])
  expect(await p.evaluate(() => document.body.scrollTop)).toBe(0)
  // A finger on a part that does not scroll must not drag the page; a list that scrolls must still move.
  await p.goto(app.base + '/settings')
  await p.waitForSelector('.page h1')
  const held = (sel: string) => p.evaluate((q) => {
    const el = document.querySelector(q)!
    const at = (y: number) => [new Touch({ identifier: 1, target: el, clientX: 50, clientY: y })]
    el.dispatchEvent(new TouchEvent('touchstart', { touches: at(300), bubbles: true }))
    return !el.dispatchEvent(new TouchEvent('touchmove', { touches: at(280), bubbles: true, cancelable: true }))
  }, sel)
  expect(await held('.top-title')).toBe(true)
  expect(await held('.page h1')).toBe(false)
  expect(p.errors).toEqual([])
  await p.context().close()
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
  await p.click('[aria-label="Xem mật mã"]')
  expect(await p.inputValue('input[type=text][aria-label="Mật mã"]')).toBe('sai roi')
  await p.click('[aria-label="Che mật mã"]')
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
