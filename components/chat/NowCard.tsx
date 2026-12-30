'use client'
import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '@/lib/client/app'
import { todayOf } from '@/lib/client/moment'
import { clashes, day, rank } from '@/lib/shared/dates'
import type { Task } from '@/lib/shared/types'
import { TaskEditor } from '../pages/TaskEditor'
import { TaskRow } from './cards'

/** Today at a glance, to tick off without leaving home. A ticked row stays a moment, so a slip can be undone. */
export function NowCard({ onDone }: { onDone(all: boolean): void }) {
  const { ws, go } = useApp()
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
  if (!shown.length) return null
  const bad = new Set(clashes(open).flatMap((p) => p.map((t) => t.id)))
  const live = (id: string) => ws.tasks.find((t) => t.id === id)!
  // Kim should still be seen on a short screen; the heading opens the rest.
  const short = innerHeight < (innerWidth < 700 ? 740 : 860)
  const rows = shown.slice(0, short ? 2 : 3)
  const more = shown.length - rows.length
  return (
    <section className="now" aria-label="Việc hôm nay">
      <button className="now-head" onClick={() => go('/today')}>
        <b>Hôm nay</b><span>{open.length ? `${open.length} việc` : 'xong hết rồi'}</span><ChevronRight />
      </button>
      <ul className="tasks">{rows.map((t) => <TaskRow key={t.id} task={live(t.id)} clash={bad.has(t.id)} showDate={t.date < today} onEdit={() => setEdit(live(t.id))} />)}</ul>
      {more > 0 && !short && <button className="link" onClick={() => go('/today')}>Xem thêm {more} việc</button>}
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </section>
  )
}
