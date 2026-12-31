import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

type Pw = typeof import('playwright')
const { chromium } = createRequire(import.meta.url)('playwright') as Pw
export type Page = import('playwright').Page
export const PASS = 'mat-ma-thu-nghiem'

/** A real production build, its own empty data folder, and a stand-in for the AI provider. */
export async function start(port: number, seed: Record<string, unknown> = {}, { google: withGoogle = true } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'kim-'))
  for (const [name, value] of Object.entries(seed)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    writeFileSync(path.join(dir, name), JSON.stringify(value))
  }
  const ai = `http://127.0.0.1:${port + 1}`
  const base = `http://localhost:${port}`
  // KIM_APPS_URL points at the other apps' real server code, when that is running, instead of the stand-in.
  const apps = process.env.KIM_APPS_URL ?? `http://127.0.0.1:${port + 2}`
  const google = `http://127.0.0.1:${port + 3}`
  const kids: ChildProcess[] = [
    spawn('node', ['tests/e2e/fake-ai.mjs'], { env: { ...process.env, PORT: String(port + 1) }, stdio: 'ignore' }),
    spawn('node', ['tests/e2e/fake-apps.mjs'], { env: { ...process.env, PORT: String(port + 2) }, stdio: 'ignore' }),
    spawn('node', ['tests/e2e/fake-firebase.mjs'], { env: { ...process.env, PORT: String(port + 3) }, stdio: 'ignore' }),
    spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], { env: { ...process.env, KIM_TEST_AI_URL: ai, KIM_TEST_APPS_URL: apps, KIM_TEST_FIREBASE_URL: google, FIREBASE_API_KEY: withGoogle ? 'khoa-thu' : '', KIM_DATA_DIR: dir, KIM_PASSCODE: PASS, KIM_SECRET: 'x'.repeat(40) }, stdio: 'ignore' }),
  ]
  for (let i = 0; i < 100; i++) {
    if (await fetch(base + '/api/auth/login').then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 150))
  }
  const browser = await chromium.launch()
  const login = async () => {
    const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ passcode: PASS }) })
    return r.headers.get('set-cookie')?.split(';')[0] ?? ''
  }
  const page = async (o: { guest?: boolean; speech?: boolean; offlineReady?: boolean } & NonNullable<Parameters<typeof browser.newContext>[0]> = {}) => {
    const { guest, speech, offlineReady, ...rest } = o
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: offlineReady ? 'allow' : 'block', ...rest })
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
    if (!guest) {
      const [name, ...value] = (await login()).split('=')
      await ctx.addCookies([{ name, value: value.join('='), domain: 'localhost', path: '/', secure: true, httpOnly: true }])
    }
    const p = await ctx.newPage()
    p.setDefaultTimeout(8000)
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    if (speech) await p.addInitScript(fakeSpeech)
    await p.goto(base + '/')
    if (!guest) await p.waitForSelector('.composer')
    return Object.assign(p, { errors })
  }
  const call = async (url: string, init: RequestInit = {}) => fetch(base + url, { ...init, headers: { origin: base, 'content-type': 'application/json', cookie: await login(), ...init.headers } })
  const connect = async () => {
    const r = await call('/api/connect', { method: 'POST', redirect: 'manual' })
    const state = new URL(r.headers.get('location')!).searchParams.get('state')
    const cookie = (await login()) + '; ' + r.headers.get('set-cookie')!.split(';')[0]
    return fetch(`${base}/api/connect?code=abc&state=${state}`, { headers: { cookie }, redirect: 'manual' })
  }
  const seen = async () => (await fetch(ai + '/test/seen')).json() as Promise<{ auth: string; body: Record<string, any> }[]>
  return { base, ai, apps, google, dir, page, call, connect, seen, login, stop: async () => { await browser.close(); kids.forEach((k) => k.kill()); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } }
}
export type App = Awaited<ReturnType<typeof start>>
export async function say(p: Page, text: string) {
  await p.fill('.composer textarea', text)
  await p.click('[aria-label="Gửi"]')
}
export async function answered(p: Page, n: number) {
  await p.waitForFunction((k) => document.querySelectorAll('.msg-kim').length >= k && !!document.querySelector('[aria-label="Trả lời lại"]'), n)
}

/** Stands in for the phone's speech engines. Tests decide what is heard. */
function fakeSpeech() {
  const w = window as any
  w.SR = []
  w.SpeechRecognition = w.webkitSpeechRecognition = class {
    start() { w.SR.push(this); setTimeout(() => (this as any).onstart?.(), 30) }
    stop() { (this as any).onend?.() }
    abort() {}
  }
  w.hearWords = (t: string, final: boolean) => {
    const r = w.SR.at(-1)
    r.onspeechstart?.()
    const x: any = [{ transcript: t }]
    x.isFinal = final
    r.onresult({ results: [x] })
    if (final) r.onend()
  }
  w.said = []
  const q: any[] = []
  let on = false
  const run = () => { const u = q.shift(); if (!u) { on = false; return } on = true; w.said.push(u.text); u.onstart?.(); setTimeout(() => { u.onend?.(); run() }, Math.min(900, u.text.length * 20)) }
  Object.defineProperty(w, 'speechSynthesis', { value: { getVoices: () => (w.noVoice ? [{ lang: 'en-US', name: 'Sam' }] : [{ lang: 'vi-VN', name: 'Linh' }]), addEventListener() {}, cancel() { q.length = 0 }, speak(u: any) { q.push(u); if (!on) run() } } })
  w.SpeechSynthesisUtterance = class { constructor(public text: string) {} }
}
