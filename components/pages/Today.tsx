'use client'
import { Bell, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/client/app'
import { loadEvents } from '@/lib/client/apps'
import { addToCalendar } from '@/lib/client/calendar'
import { addDays, clashes, day, longDate, parseTask, rank, weekday } from '@/lib/shared/dates'
import type { CalEvent } from '@/lib/shared/apps'
import type { Task } from '@/lib/shared/types'
import { EventRow } from '../chat/app-cards'
import { TaskRow } from '../chat/cards'
import { Empty } from '../ui/bits'
import { TaskEditor } from './TaskEditor'

export function Today() {
  const { ws, act, loaded } = useApp()
  const today = day()
  const [at, setAt] = useState(today)
  const [line, setLine] = useState('')
  const [edit, setEdit] = useState<Task | null>(null)
  const [done, setDone] = useState(false)
  const [events, setEvents] = useState<CalEvent[]>([])
  useEffect(() => { let on = true; loadEvents(today, addDays(today, 13)).then((e) => on && setEvents(e), () => {}); return () => { on = false } }, [today])
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => { strip.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [])
  const meet = events.filter((e) => e.date === at)
  const open = ws.tasks.filter((t) => !t.done)
  const bad = new Set(clashes(ws.tasks).flatMap((p) => p.map((t) => t.id)))
  const on = open.filter((t) => t.date === at).sort((a, b) => (a.time || 'z').localeCompare(b.time || 'z') || +b.high - +a.high)
  const late = at === today ? rank(open.filter((t) => t.date && t.date < today)) : []
  const loose = rank(open.filter((t) => !t.date))
  const later = rank(open.filter((t) => t.date > addDays(today, 13)))
  const finished = ws.tasks.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i))
  const list = (items: Task[], showDate = false) => <ul className="tasks">{items.map((t) => <TaskRow key={t.id} task={t} clash={bad.has(t.id)} showDate={showDate} onEdit={() => setEdit(t)} />)}</ul>
  const add = () => {
    if (!line.trim()) return
    const t = parseTask(line)
    if (!t.date) t.date = at
    act({ op: 'task.put', task: t })
    if (t.date && days.includes(t.date)) setAt(t.date)
    setLine('')
  }
  return (
    <>
      <div className="days" ref={strip} role="radiogroup" aria-label="Chọn ngày">
        {days.map((d) => {
          const n = open.filter((t) => t.date === d).length
          return <button key={d} role="radio" aria-checked={d === at} aria-label={`${longDate(d)}, ${n} việc`} onClick={() => setAt(d)}><small>{weekday(d)}</small><b>{Number(d.slice(8))}</b><i data-n={Math.min(n, 3)} /></button>
        })}
      </div>
      <header className="page-head">
        <h1>{at === today ? 'Hôm nay' : longDate(at)}</h1>
        {on.length > 0 && <button className="icon" onClick={() => addToCalendar(on)} aria-label="Nhắc cả ngày trong Lịch"><Bell /></button>}
      </header>
      <form className="quick" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input value={line} onChange={(e) => setLine(e.target.value)} maxLength={350} aria-label="Thêm việc" placeholder="Thêm việc, ví dụ: gọi mẹ 19h" enterKeyHint="done" />
        <button className="icon" aria-label="Thêm" disabled={!line.trim()}><Plus /></button>
      </form>
      {meet.length > 0 && <section><h2>Lịch</h2><ul>{meet.map((e) => <EventRow key={e.id} event={e} />)}</ul></section>}
      {late.length > 0 && <section><h2 className="late">Quá hạn</h2>{list(late, true)}</section>}
      {on.length > 0 ? list(on) : loaded && late.length === 0 && meet.length === 0 && (
        finished.some((t) => t.date === at) ? (
          <Empty pose="crown" title={at === today ? 'Xong hết việc hôm nay' : 'Ngày này xong hết rồi'}>Bạn làm tốt lắm.</Empty>
        ) : (
          <Empty pose={at !== today ? 'blanket' : [0, 6].includes(new Date(today).getUTCDay()) ? 'shades' : 'belly'} title={at === today ? 'Hôm nay trống trơn' : 'Ngày này chưa có gì'}>{at === today ? 'Bạn nghỉ ngơi nhé. Có việc gì thì ghi ở trên.' : 'Bạn ghi ở trên, hoặc nhờ Kim xếp lịch nhé.'}</Empty>
        )
      )}
      {loose.length > 0 && <section><h2>Chưa có ngày</h2>{list(loose)}</section>}
      {later.length > 0 && <section><h2>Sau này</h2>{list(later, true)}</section>}
      {finished.length > 0 && (
        <section>
          <button className="link" aria-expanded={done} onClick={() => setDone(!done)}>{done ? 'Ẩn việc đã xong' : `Xem ${finished.length} việc đã xong`}</button>
          {done && list(finished.slice(0, 100), true)}
        </section>
      )}
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </>
  )
}
