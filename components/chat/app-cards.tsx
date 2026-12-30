'use client'
import { ArrowUpRight, MapPin } from 'lucide-react'
import { APPS, MEALS, MEAL_STATE, money, type CalEvent, type EventsOut, type LogOut, type MealsOut, type NotesOut, type SpendOut } from '@/lib/shared/apps'
import { day, longDate, shortDate } from '@/lib/shared/dates'

const Open = ({ app }: { app: keyof typeof APPS }) => <a className="link" href={APPS[app].url} target="_blank" rel="noreferrer">Mở {APPS[app].name}<ArrowUpRight /></a>
const when = (d: string) => (d === day() ? 'Hôm nay' : shortDate(d))

export function SpendCard({ out: o }: { out: SpendOut }) {
  const top = Math.max(...o.categories.map((c) => c.amount), 1)
  const many = o.categories.length > 1
  return (
    <section className="card spend" aria-label="Chi tiêu">
      <h3>{money(o.spent)}</h3>
      <p className="note">{o.search ? `Các khoản “${o.search}”, ` : 'Đã chi '}{o.from === o.to ? when(o.from).toLowerCase() : `từ ${when(o.from).toLowerCase()} tới ${when(o.to).toLowerCase()}`}{o.earned > 0 && `, thu ${money(o.earned)}`}{o.balance !== undefined && `. Đang có ${money(o.balance)}`}</p>
      {many && (
        <ul className="bars">
          {o.categories.slice(0, 5).map((c) => <li key={c.name}><span>{c.name}</span><b>{money(c.amount)}</b><i style={{ width: `${Math.max(1, (c.amount / top) * 100)}%` }} /></li>)}
        </ul>
      )}
      {!many && o.entries.length > 0 && <ul className="lines">{o.entries.slice(0, 5).map((e, i) => <li key={i}><span>{e.name}<small>{when(e.date)}</small></span><b>{e.kind === 'income' ? '+' : ''}{money(e.amount)}</b></li>)}</ul>}
      {o.budgets.length > 0 && <ul className="lines">{o.budgets.slice(0, 3).map((b) => <li key={b.name}><span>{b.name}<small>Ngân sách {money(b.limit)}</small></span><b className={b.left < 0 ? 'late' : undefined}>{b.left < 0 ? `vượt ${money(-b.left)}` : `còn ${money(b.left)}`}</b></li>)}</ul>}
      {o.bills.length > 0 && o.from !== o.to && <ul className="lines">{o.bills.slice(0, 3).map((b, i) => <li key={i}><span>{b.name}<small>{b.date < day() ? 'Quá hạn ' : 'Đến hạn '}{shortDate(b.date)}</small></span><b>{money(b.amount)}</b></li>)}</ul>}
      <footer><Open app="kimpay" /></footer>
    </section>
  )
}
export function LogCard({ out }: { out: LogOut }) {
  return (
    <section className="card" aria-label="Khoản chi chờ bạn lưu">
      <h3>{out.line}</h3>
      <p className="note">Kim đã điền sẵn. Bạn mở KimPay, xem lại rồi bấm Lưu là xong.</p>
      <footer><a className="btn" href={out.url} target="_blank" rel="noreferrer">Mở KimPay để lưu</a></footer>
    </section>
  )
}
export function MealCard({ out }: { out: MealsOut }) {
  if (!out.meals.length && !out.pantry?.length) return null
  return (
    <section className="card" aria-label="Bữa ăn">
      <h3>{out.date === day() ? 'Bữa ăn hôm nay' : longDate(out.date)}</h3>
      <ul className="lines">{out.meals.map((m) => <li key={m.meal}><span>{m.name}<small>{MEALS[m.meal]}, {MEAL_STATE[m.state]}</small></span>{m.minutes && <b>{m.minutes} phút</b>}</li>)}</ul>
      {out.pantry && out.pantry.length > 0 && <p className="note">Trong bếp có {out.pantry.slice(0, 12).join(', ')}{out.pantry.length > 12 && ` và ${out.pantry.length - 12} thứ nữa`}.</p>}
      <footer><Open app="bistro" /></footer>
    </section>
  )
}
export function NotesCard({ out }: { out: NotesOut }) {
  if (!out.found.length) return <p className="aside">Không có ghi chú nào khớp với “{out.query}”{out.partial && ', nhưng mình chưa đọc hết sổ'}.</p>
  return (
    <section className="card" aria-label="Ghi chú tìm thấy">
      {out.found.slice(0, 4).map((n, i) => <details key={i} className="found"><summary><span>{n.title}<small>{n.notebook !== n.title && n.notebook}{n.at > 0 && `${n.notebook !== n.title ? ', ' : ''}${shortDate(day(0, n.at))}`}</small></span></summary><p className="pre">{n.text}</p></details>)}
      <footer><Open app="notes" /></footer>
    </section>
  )
}
export const EventRow = ({ event: e, showDate }: { event: CalEvent; showDate?: boolean }) => (
  <li className="event">
    <time>{e.allDay ? 'Cả ngày' : e.time}</time>
    <span>{e.title}<small>{[showDate && when(e.date), !e.allDay && e.end && `đến ${e.end}`, e.calendar].filter(Boolean).join(', ')}{e.place && <> <MapPin />{e.place.replace(/^https?:\/\/([^/]+).*/, '$1')}</>}</small></span>
  </li>
)
export function EventsCard({ out }: { out: EventsOut }) {
  if (!out.events.length) return null
  const days = [...new Set(out.events.map((e) => e.date))]
  return (
    <section className="card" aria-label="Lịch">
      {days.slice(0, 7).map((d) => <div key={d}><h3>{d === day() ? 'Hôm nay' : longDate(d)}</h3><ul>{out.events.filter((e) => e.date === d).slice(0, 10).map((e) => <EventRow key={e.id} event={e} />)}</ul></div>)}
      {days.length > 7 && <p className="note">Còn {days.length - 7} ngày nữa có lịch.</p>}
    </section>
  )
}
