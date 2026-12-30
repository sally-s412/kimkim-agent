import type { Task } from './types'
import { uid } from './types'

const ZONE = 'Asia/Ho_Chi_Minh'
const DAY = 86_400_000

/** Calendar date in Vietnam, offset by whole days. */
export function day(offset = 0, now = Date.now()) {
  return new Date(now + 7 * 3_600_000 + offset * DAY).toISOString().slice(0, 10)
}
export function clock(now = Date.now()) {
  return new Date(now + 7 * 3_600_000).toISOString().slice(11, 16)
}
export function addDays(iso: string, n: number) {
  return new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10)
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export function longDate(iso: string) {
  return cap(
    new Date(iso + 'T12:00:00Z').toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: ZONE,
    }),
  )
}
export function weekday(iso: string) {
  return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(iso + 'T12:00:00Z').getUTCDay()]
}
export function shortDate(iso: string, today = day()) {
  if (iso === today) return 'Hôm nay'
  if (iso === addDays(today, 1)) return 'Ngày mai'
  if (iso === addDays(today, -1)) return 'Hôm qua'
  const [y, m, d] = iso.split('-').map(Number)
  return y === Number(today.slice(0, 4)) ? `${d}/${m}` : `${d}/${m}/${y}`
}
export function ago(at: number, now = Date.now()) {
  const min = Math.round((now - at) / 60_000)
  if (min < 1) return 'vừa xong'
  if (min < 60) return `${min} phút trước`
  const iso = day(0, at)
  return iso === day(0, now) ? clock(at) : `${shortDate(iso, day(0, now))} ${clock(at)}`
}
export function partOfDay(now = Date.now()) {
  const h = Number(clock(now).slice(0, 2))
  return h < 5 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'noon' : h < 21 ? 'evening' : 'night'
}

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
export const timeOf = (min: number) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

export function rank(tasks: Task[], today = day()) {
  const due = (t: Task) => +(t.date !== '' && t.date <= today)
  return tasks
    .slice()
    .sort(
      (a, b) =>
        +a.done - +b.done ||
        due(b) - due(a) ||
        +b.high - +a.high ||
        (a.date || 'z').localeCompare(b.date || 'z') ||
        (a.time || 'z').localeCompare(b.time || 'z'),
    )
}

/** Pairs of timed tasks on the same day that overlap. */
export function clashes(tasks: Task[]): [Task, Task][] {
  const timed = tasks
    .filter((t) => !t.done && t.date && t.time)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const out: [Task, Task][] = []
  timed.forEach((a, i) => {
    for (const b of timed.slice(i + 1)) {
      if (a.date !== b.date || minutesOf(b.time) >= minutesOf(a.time) + a.minutes) break
      out.push([a, b])
    }
  })
  return out
}

/** Reads a quick one-line task such as "gọi mẹ 19h mai gấp". */
export function parseTask(line: string, now = Date.now()): Task {
  const original = line.trim().replace(/^[-*•]\s*/, '')
  let title = original
  let date = ''
  let time = ''
  let part = ''
  const cut = (m: RegExpMatchArray) => {
    title = (title.slice(0, m.index) + ' ' + title.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim()
  }

  const exact = title.match(/(?:^|\s)(?:ngày\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?=\s|$|[,.;!])/i)
  if (exact) {
    const make = (y: string) => [y, exact[2].padStart(2, '0'), exact[1].padStart(2, '0')].join('-')
    let iso = make(exact[3] || day(0, now).slice(0, 4))
    const valid = !isNaN(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso
    if (valid) {
      if (!exact[3] && iso < day(-60, now)) iso = make(String(Number(iso.slice(0, 4)) + 1))
      date = iso
      cut(exact)
    }
  }
  if (!date) {
    const rel = title.match(/(?:^|\s)(hôm nay|tối nay|chiều nay|sáng nay|ngày mai|sáng mai|chiều mai|tối mai|ngày kia|ngày mốt|mai)(?=\s|$|[,.;!])/i)
    if (rel) {
      const word = rel[1].toLowerCase()
      date = day(/kia|mốt/.test(word) ? 2 : /mai/.test(word) ? 1 : 0, now)
      cut(rel)
      part = word.match(/^(sáng|chiều|tối)/)?.[1] ?? ''
    }
  }
  const at = title.match(/(?:^|\s)(?:lúc\s+|vào\s+)?(\d{1,2})\s?(?:h|giờ|:)\s?(\d{2}|rưỡi)?(?:\s+(sáng|trưa|chiều|tối))?(?=\s|$|[,.;!])/i)
  if (at) {
    let h = Number(at[1])
    const m = at[2] === 'rưỡi' ? 30 : Number(at[2] || 0)
    const half = (at[3] || part).toLowerCase()
    if ((half === 'chiều' || half === 'tối') && h < 12) h += 12
    if (h < 24 && m < 60) {
      time = timeOf(h * 60 + m)
      cut(at)
      if (!date) date = day(0, now)
    }
  }
  if (part && !time) title += ' ' + part
  const high = /^!|!$|(?:^|\s)gấp(?=\s|$|[,.;!])/i.test(original)
  title = title.replace(/^!|!$/g, '').replace(/[\s,;]+$/, '').trim()
  return { id: uid(), title: cap(title || original).slice(0, 350), date, time, minutes: 60, high, done: false }
}
