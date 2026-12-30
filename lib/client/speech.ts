'use client'
/** Browser speech only: no audio ever reaches KimKim's server. */

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean
  start(): void; stop(): void; abort(): void
  onstart: (() => void) | null; onspeechstart: (() => void) | null
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null
}
const Engine = () =>
  typeof window === 'undefined'
    ? undefined
    : ((window as never as Record<string, new () => Recognition>).SpeechRecognition ?? (window as never as Record<string, new () => Recognition>).webkitSpeechRecognition)
export const canListen = () => !!Engine()
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export type HearError = 'denied' | 'silence' | 'unavailable'
export function hear(on: {
  start?(): void
  /** A real sound or word reached the recogniser. */
  sound?(): void
  words(text: string): void
  end(finalText: string, error?: HearError): void
}) {
  const E = Engine()
  if (!E) {
    on.end('', 'unavailable')
    return { stop() {}, cancel() {} }
  }
  const r = new E()
  let text = ''
  let error: HearError | undefined
  let over = false
  const finish = () => {
    if (over) return
    over = true
    clearTimeout(guard)
    on.end(text.trim(), text.trim() ? undefined : (error ?? 'silence'))
  }
  // Some installed web apps on iOS accept start() and then never answer.
  let guard = setTimeout(() => {
    error = 'unavailable'
    try { r.abort() } catch {}
    finish()
  }, 6000)
  r.lang = 'vi-VN'
  r.interimResults = true
  r.continuous = false
  r.onstart = () => {
    clearTimeout(guard)
    guard = setTimeout(() => r.stop(), 30_000)
    on.start?.()
  }
  r.onspeechstart = () => on.sound?.()
  r.onresult = (e) => {
    text = Array.from(e.results, (x) => x[0].transcript).join(' ').replace(/\s+/g, ' ')
    on.sound?.()
    on.words(text.trim())
  }
  r.onerror = (e) => {
    error = e.error === 'not-allowed' ? 'denied' : e.error === 'no-speech' || e.error === 'aborted' ? 'silence' : 'unavailable'
  }
  r.onend = finish
  try {
    r.start()
  } catch {
    error = 'unavailable'
    finish()
  }
  return {
    stop: () => r.stop(),
    cancel: () => {
      over = true
      clearTimeout(guard)
      try { r.abort() } catch {}
    },
  }
}

/** Text as it should sound: no Markdown, links or code. */
export function spoken(md: string) {
  return md
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ')
    .replace(/[*_`#>|~]/g, ' ')
    .replace(/^\s*(?:[-•]|\d+\.)\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

let voice: SpeechSynthesisVoice | null | undefined
export async function vietnameseVoice(): Promise<SpeechSynthesisVoice | null> {
  if (!canSpeak()) return null
  if (voice) return voice
  const find = () => {
    const all = speechSynthesis.getVoices().filter((v) => /^vi/i.test(v.lang))
    return all.find((v) => /enhanced|premium|natural|linh/i.test(v.name)) ?? all[0] ?? null
  }
  voice = find()
  if (!voice && !speechSynthesis.getVoices().length)
    await new Promise<void>((r) => {
      speechSynthesis.addEventListener('voiceschanged', () => r(), { once: true })
      setTimeout(r, 1200)
    })
  voice = find()
  return voice
}

/** Speaks a reply sentence by sentence, also while it is still being written. */
export class Speaker {
  private said = 0
  private queue = 0
  private closed = false
  private dead = false
  constructor(private on: { talking(v: boolean): void; done(): void }, private v: SpeechSynthesisVoice | null) {
    speechSynthesis.cancel()
  }
  /** Call with the whole text so far; `last` when nothing more will come. */
  feed(full: string, last: boolean) {
    if (this.dead) return
    const text = spoken(full)
    let end = text.length
    if (!last) {
      const stops = [...text.matchAll(/[.!?…:]\s|\n/g)].map((m) => m.index + 1)
      end = stops.at(-1) ?? 0
    }
    if (end > this.said) {
      const piece = text.slice(this.said, end).trim()
      this.said = end
      for (const s of piece.match(/[^.!?…\n]+[.!?…]*\n?/g) ?? []) this.say(s.trim())
    }
    if (last) {
      this.closed = true
      if (!this.queue) this.finish()
    }
  }
  private say(s: string) {
    if (!s || !/[\p{L}\d]/u.test(s)) return
    const u = new SpeechSynthesisUtterance(s)
    u.lang = 'vi-VN'
    if (this.v) u.voice = this.v
    u.rate = 1.04
    this.queue++
    u.onstart = () => !this.dead && this.on.talking(true)
    u.onend = u.onerror = () => {
      this.queue--
      if (this.dead) return
      if (!this.queue) this.on.talking(false)
      if (!this.queue && this.closed) this.finish()
    }
    speechSynthesis.speak(u)
  }
  private finish() {
    if (this.dead) return
    this.dead = true
    this.on.talking(false)
    this.on.done()
  }
  stop() {
    if (this.dead) return
    this.dead = true
    speechSynthesis.cancel()
    this.on.talking(false)
  }
}
/** iOS only allows speech that began with a tap; this silent phrase opens the door. */
export function unlockSpeech() {
  if (!canSpeak()) return
  const u = new SpeechSynthesisUtterance(' ')
  u.volume = 0
  speechSynthesis.speak(u)
}
