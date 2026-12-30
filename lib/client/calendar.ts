'use client'
import { addDays, minutesOf } from '../shared/dates'
import type { Task } from '../shared/types'

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
/** Lines longer than 75 bytes must be folded, counting bytes and never splitting a letter. */
const fold = (line: string) => {
  const enc = new TextEncoder()
  let out = ''
  let n = 0
  for (const ch of line) {
    const size = enc.encode(ch).length
    if (n + size > 73) {
      out += '\r\n '
      n = 1
    }
    out += ch
    n += size
  }
  return out
}
/** One calendar file with an alert for each task: the phone's own Calendar does the reminding. */
export function calendarFile(tasks: Task[], now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '')
  const events = tasks.filter((t) => t.date).flatMap((t) => {
    const d = t.date.replace(/-/g, '')
    const at = t.time && new Date(Date.parse(t.date + 'T00:00:00+07:00') + minutesOf(t.time) * 60_000)
    const utc = (x: Date) => x.toISOString().replace(/[-:]|\.\d+/g, '')
    return [
      'BEGIN:VEVENT', `UID:${t.id}@kimkim`, `DTSTAMP:${stamp}`, `SUMMARY:${esc(t.title)}`,
      ...(at
        ? [`DTSTART:${utc(at)}`, `DTEND:${utc(new Date(at.getTime() + t.minutes * 60_000))}`]
        : [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(t.date, 1).replace(/-/g, '')}`]),
      ...(t.note ? [`DESCRIPTION:${esc(t.note)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t.title)}`, at ? 'TRIGGER:-PT10M' : 'TRIGGER;RELATED=START:PT8H', 'END:VALARM', 'END:VEVENT',
    ]
  })
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KimKim//VI', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
export async function saveFile(name: string, type: string, body: string) {
  const file = new File([body], name, { type })
  // An installed iPhone app cannot download, but it can share to Calendar or Files.
  if (matchMedia('(display-mode: standalone)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}
export const addToCalendar = (tasks: Task[]) =>
  saveFile(tasks.length === 1 ? 'viec-kimkim.ics' : 'lich-kimkim.ics', 'text/calendar', calendarFile(tasks))
