import { afterAll, beforeAll, expect, it } from 'vitest'
import { PASS, start, type App, type Page } from './harness'

let app: App
let p: Page
beforeAll(async () => { app = await start(4160); p = await app.page() })
afterAll(() => app.stop())
const be = (who: string, mode = '') => fetch(`${app.google}/test/be?who=${who}&mode=${mode}`)
const linked = async () => (await (await app.call('/api/auth/google')).json()).email

it('lets nobody in with Google until the owner says so, and keeps the passcode a step away', async () => {
  const g = await app.page({ guest: true })
  await g.waitForSelector('.btn-google')
  expect(await g.locator('input[type=password]').count()).toBe(0)
  const link = await fetch(app.base + '/api/auth/google?link', { method: 'POST', headers: { origin: app.base }, redirect: 'manual' })
  expect(link.status).toBe(401)
  expect((await fetch(app.base + '/api/auth/google', { method: 'POST', headers: { origin: 'https://evil.example' }, redirect: 'manual' })).status).toBe(403)
  // Even a real account cannot walk in while none is linked.
  await be('nguoila')
  await g.click('.btn-google')
  await g.waitForSelector('text=chưa được mời')
  await g.click('text=Chủ nhà vào bằng mật mã')
  await g.fill('input[type=password]', PASS)
  await g.keyboard.press('Enter')
  await g.waitForSelector('.composer')
  await g.context().close()
})
it('links in Settings, then opens with that account and no passcode', async () => {
  await be('sansan')
  await p.goto(app.base + '/settings')
  await p.click('.btn-google')
  await p.waitForSelector('text=sansan@gmail.com')
  expect(new URL(p.url()).search).toBe('')
  await p.click('b:text-is("Đăng xuất")')
  await p.click('.btn-google')
  await p.waitForSelector('.composer')
  expect(new URL(p.url()).search).toBe('')
  expect(p.errors).toEqual([])
})
it('shows the whole of Kim\'s face at the door on every screen, and greets anyone', async () => {
  const g = await app.page({ guest: true })
  await g.waitForSelector('text=Chào bạn, mình là Kim')
  expect(await g.innerText('body')).not.toContain('San')
  for (const [width, height] of [[1920, 1080], [1280, 800], [1024, 768], [820, 1180], [428, 926], [375, 667], [360, 740], [926, 428], [667, 375]]) {
    await g.setViewportSize({ width, height })
    await g.waitForTimeout(900)
    const r = await g.evaluate(() => {
      const kim = document.querySelector('.stage-kim svg')!.getBoundingClientRect(), dock = document.querySelector('.dock-in')!.getBoundingClientRect(), text = document.querySelector('.hello p')!.getBoundingClientRect()
      return { left: kim.left, right: kim.right, top: kim.top, chin: kim.top + kim.height * 0.69, dock, text: text.bottom, beside: dock.right <= kim.left + 8 }
    })
    const at = `${width}x${height}`
    expect(r.top, at).toBeGreaterThan(r.beside ? 0 : r.text - 4)
    expect(r.left, at).toBeGreaterThanOrEqual(-8)
    expect(r.right, at).toBeLessThanOrEqual(width + 20)
    if (!r.beside) expect(r.chin, at).toBeLessThanOrEqual(r.dock.top + 2)
    expect(r.dock.bottom, at).toBeLessThanOrEqual(height)
  }
  await g.context().close()
})
it('turns away every other account and every answer that does not belong to this visit', async () => {
  for (const [who, mode, said] of [['nguoila', '', 'chưa được mời'], ['sansan', 'state', 'chưa xong'], ['sansan', 'provider', 'chưa xong'], ['sansan', 'cancel', 'đã dừng']]) {
    const g = await app.page({ guest: true })
    await be(who, mode)
    await g.click('.btn-google')
    await g.waitForSelector(`text=${said}`)
    expect(await g.locator('.composer').count(), mode).toBe(0)
    expect((await g.context().cookies()).some((c) => c.name === '__Host-kim'), mode).toBe(false)
    await g.context().close()
  }
  const forged = await fetch(app.base + '/api/auth/google?code=abc&state=forged', { redirect: 'manual' })
  expect(forged.headers.get('location')).toContain('google=retry')
  expect(forged.headers.getSetCookie().join()).not.toContain('__Host-kim=')
  expect(await linked()).toBe('sansan@gmail.com')
})
it('stops opening with Google once unlinked', async () => {
  await be('sansan')
  await p.goto(app.base + '/settings')
  await p.click('.row:has-text("sansan@gmail.com") >> text=Gỡ')
  await p.waitForSelector('.btn-google')
  expect(await linked()).toBeNull()
  const g = await app.page({ guest: true })
  await g.click('.btn-google')
  await g.waitForSelector('text=chưa được mời')
})
