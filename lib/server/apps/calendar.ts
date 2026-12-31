import 'server-only'
import { createHash } from 'node:crypto'
import ICAL from 'ical.js'
import type { CalEvent, EventsOut } from '../../shared/apps'
import { addDays, clock, day } from '../../shared/dates'
import { AppError, call, connect, secretsOf } from './links'
import type { Who } from '../who'

/** Only the calendar services themselves, so a pasted address can never point at anything else. */
export function calendarUrl(typed: string): URL | null {
  let u: URL
  try { u = new URL(typed.trim().replace(/^webcals?:/i, 'https:')) } catch { return null }
  if (!process.env.VERCEL && process.env.KIM_TEST_APPS_URL && u.origin === process.env.KIM_TEST_APPS_URL) return u
  const h = u.hostname
  const known = h === 'calendar.google.com' ? u.pathname.startsWith('/calendar/ical/') : ['outlook.office365.com', 'outlook.office.com', 'outlook.live.com'].includes(h) || h.endsWith('.icloud.com')
  return u.protocol === 'https:' && !u.port && !u.username && known ? u : null
}

const MAX = 6_000_000
const cache = new Map<string, { at: number; text: string }>()
async function read(url: string): Promise<string> {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.text
  const r = await call(url, { headers: { accept: 'text/calendar' } })
  if (!r.ok || !r.body) throw new AppError(r.status === 404 || r.status === 403 || (r.status >= 300 && r.status < 400) ? 'gone' : 'offline')
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length
    if (size > MAX) throw new AppError('big')
    chunks.push(c)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trimStart().startsWith('BEGIN:VCALENDAR')) throw new AppError('bad')
  if (cache.size > 40) cache.clear()
  cache.set(url, { at: Date.now(), text })
  return text
}

const HOME = 'Asia/Ho_Chi_Minh'
/** The moment a wall clock shows in a zone. Files often name a zone without describing it; those are read as that place's time. */
function moment(t: ICAL.Time, zone: string) {
  if (t.zone && t.zone !== ICAL.Timezone.localTimezone) return t.toJSDate().getTime()
  const wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second)
  const shown = (at: number, timeZone: string) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map((x) => [x.type, +x.value]))
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  }
  const read = (z: string) => { const first = wall - (shown(wall, z) - wall); return first - (shown(first, z) - wall) }
  try { return read(zone) } catch { return read(HOME) }
}
const zoneOf = (e: ICAL.Event, name: 'dtstart' | 'dtend') => String(e.component.getFirstProperty(name)?.getParameter('tzid') ?? '')

/** Every event between two days in Vietnam, repeats worked out, moved and cancelled ones respected. */
export function eventsIn(text: string, from: string, to: string, calendar?: string): CalEvent[] {
  const root = new ICAL.Component(ICAL.parse(text))
  // Zones are shared by the whole library: one file's own idea of a zone must not move anyone else's events.
  ICAL.TimezoneService.reset()
  for (const z of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(new ICAL.Timezone(z))
  const usual = String(root.getFirstPropertyValue('x-wr-timezone') ?? '') || HOME
  const start = Date.parse(from + 'T00:00:00+07:00'), stop = Date.parse(to + 'T23:59:59+07:00')
  const out: CalEvent[] = []
  const put = (e: ICAL.Event, a: ICAL.Time, z: ICAL.Time) => {
    if (String(e.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    const base = { id: `${e.uid}/${a.toString()}`, title: e.summary?.trim() || 'Bận', ...(e.location?.trim() && { place: e.location.trim().slice(0, 200) }), ...(calendar && { calendar }) }
    if (a.isDate) {
      const first = a.toString(), last = z.compare(a) > 0 ? addDays(z.toString(), -1) : first
      if (last < from || first > to) return
      out.push({ ...base, date: first < from ? from : first, time: '', end: '', allDay: true })
    } else {
      const zone = zoneOf(e, 'dtstart') || usual
      // A repeat's end is counted from its start; only a single event can end in another zone.
      const s = moment(a, zone), f = moment(z, (!e.isRecurring() && zoneOf(e, 'dtend')) || zone)
      if (f < start || s > stop || (f === start && f > s)) return
      const early = s < start
      out.push({ ...base, date: early ? from : day(0, s), time: early ? '00:00' : clock(s), end: clock(f), allDay: false })
    }
  }
  const all = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c))
  const moved = new Map<string, ICAL.Event[]>()
  for (const e of all) if (e.isRecurrenceException()) moved.set(e.uid, [...(moved.get(e.uid) ?? []), e])
  for (const e of all) {
    try {
      if (e.isRecurrenceException()) { if (!all.some((x) => x.uid === e.uid && !x.isRecurrenceException())) put(e, e.startDate, e.endDate); continue }
      if (!e.isRecurring()) { put(e, e.startDate, e.endDate); continue }
      for (const x of moved.get(e.uid) ?? []) e.relateException(x)
      const it = e.iterator()
      for (let n = 0, next = it.next(); next && n < 20_000; n++, next = it.next()) {
        const o = e.getOccurrenceDetails(next)
        put(o.item, o.startDate, o.endDate)
        if (next.toJSDate().getTime() > stop + 864e5) break
      }
      // One moved here from beyond the end of the search would otherwise be missed.
      for (const x of moved.get(e.uid) ?? []) if (x.recurrenceId.toJSDate().getTime() > stop + 864e5) put(x, x.startDate, x.endDate)
    } catch { /* one odd event must not hide the rest */ }
  }
  const once = new Map(out.map((e) => [e.id + e.date, e]))
  return [...once.values()].sort((a, b) => (a.date + (a.time || '00')).localeCompare(b.date + (b.time || '00')))
}

export async function connectCalendar(who: Who, typed: string) {
  const u = calendarUrl(typed)
  if (!u) throw new AppError('bad')
  const text = await read(u.href)
  const name = text.match(/^X-WR-CALNAME:(.+)$/m)?.[1].trim().replace(/\\([,;\\])/g, '$1').slice(0, 60)
  if ((await secretsOf(who, 'calendar')).length >= 6) throw new AppError('big')
  await connect(who, 'calendar', createHash('sha256').update(u.href).digest('hex').slice(0, 16), name || 'Lịch của bạn', { url: u.href })
}
export async function events(who: Who, from: string, to: string): Promise<EventsOut | null> {
  const all = await secretsOf(who, 'calendar')
  if (!all.length) return null
  const unread: string[] = []
  const got = await Promise.all(all.map(async (c) => { try { return eventsIn(await read(c.url), from, to, all.length > 1 ? c.name : undefined) } catch { unread.push(c.name); return [] } }))
  if (unread.length === all.length) throw new AppError('offline')
  const list = got.flat().sort((a, b) => (a.date + (a.time || '00')).localeCompare(b.date + (b.time || '00')))
  return { from, to, events: list.slice(0, 80), ...(unread.length && { unread }) }
}
