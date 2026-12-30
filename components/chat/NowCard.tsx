'use client'
import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/client/app'
import { useGlance } from '@/lib/client/apps'
import { todayOf } from '@/lib/client/moment'
import { APPS, MEALS, money } from '@/lib/shared/apps'
import { clashes, day, rank } from '@/lib/shared/dates'
import type { Task } from '@/lib/shared/types'
import { TaskEditor } from '../pages/TaskEditor'
import { EventRow } from './app-cards'
import { TaskRow } from './cards'

/** Today at a glance, to tick off without leaving home. A ticked row stays a moment, so a slip can be undone. */
export function NowCard({ onDone }: { onDone(all: boolean): void }) {
  const { ws, go, space } = useApp()
  const glance = useGlance()
  const [edit, setEdit] = useState<Task | null>(null)
  const [leaving, setLeaving] = useState<string[]>([])
  const { open } = todayOf(ws)
  const today = day()
  const ids = open.map((t) => t.id).join()
  const before = useRef(ids)
  useEffect(() => {
    const gone = before.current.split(',').filter((id) => id && !ids.split(',').includes(id) && ws.tasks.some((t) => t.id === id && t.done))
    before.current = ids
    if (!gone.length) return
    onDone(!ids)
    setLeaving((l) => [...l, ...gone])
    setTimeout(() => setLeaving((l) => l.filter((id) => !gone.includes(id))), 2600)
    // eslint-disable-next-line
  }, [ids])
  const shown = rank(ws.tasks.map((t) => (leaving.includes(t.id) && t.done ? { ...t, done: false } : t)).filter((t) => !t.done && t.date && t.date <= today), today)
  // Meals and money belong to the personal side; the calendar belongs to the day.
  const own = space === 'personal' ? glance : null
  const events = glance?.events ?? []
  if (!shown.length && !events.length && !own?.meal && own?.spent === undefined) return null
  const bad = new Set(clashes(open).flatMap((p) => p.map((t) => t.id)))
  const live = (id: string) => ws.tasks.find((t) => t.id === id)!
  // Kim should still be seen on a short screen; the heading opens the rest.
  const short = innerHeight < (innerWidth < 700 ? 740 : 860)
  const room = short ? 2 : 3
  const meet = events.slice(0, shown.length ? 1 : 2)
  const rows = shown.slice(0, room - meet.length)
  const more = shown.length - rows.length
  return (
    <section className="now" aria-label="Hôm nay">
      <button className="now-head" onClick={() => go('/today')}>
        <b>Hôm nay</b><span>{[open.length ? `${open.length} việc` : shown.length ? 'xong hết rồi' : '', events.length ? `${events.length} lịch` : ''].filter(Boolean).join(', ')}</span><ChevronRight />
      </button>
      {meet.length > 0 && <ul>{meet.map((e) => <EventRow key={e.id} event={e} />)}</ul>}
      {rows.length > 0 && <ul className="tasks">{rows.map((t) => <TaskRow key={t.id} task={live(t.id)} clash={bad.has(t.id)} showDate={t.date < today} onEdit={() => setEdit(live(t.id))} />)}</ul>}
      {more > 0 && !short && <button className="link" onClick={() => go('/today')}>Xem thêm {more} việc</button>}
      {(own?.meal || own?.spent !== undefined) && (
        <p className="now-foot">
          {own.meal && <a href={APPS.bistro.url} target="_blank" rel="noreferrer"><small>{MEALS[own.meal.meal]}</small><span>{own.meal.name}</span></a>}
          {own.spent !== undefined && <a href={APPS.kimpay.url} target="_blank" rel="noreferrer"><small>Đã tiêu</small><span>{money(own.spent)}</span></a>}
        </p>
      )}
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </section>
  )
}
