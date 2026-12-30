'use client'
import { Bell, Check, Mail, Star, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '@/lib/client/app'
import { addToCalendar } from '@/lib/client/calendar'
import { clashes, longDate, minutesOf, rank, shortDate, timeOf } from '@/lib/shared/dates'
import { RUN_STATES, type Approval, type Task } from '@/lib/shared/types'
import { TaskEditor } from '../pages/TaskEditor'

export function TaskRow({ task, clash, showDate, onEdit }: { task: Task; clash?: boolean; showDate?: boolean; onEdit(): void }) {
  const { act } = useApp()
  return (
    <li className={'task' + (task.done ? ' task-done' : '') + (clash ? ' task-clash' : '')}>
      <button
        className="tick" role="checkbox" aria-checked={task.done} aria-label={task.title}
        onClick={() => act({ op: 'task.put', task: { ...task, done: !task.done, doneAt: task.done ? undefined : Date.now() } })}
      ><Check /></button>
      <button className="task-main" onClick={onEdit}>
        <span>{task.title}</span>
        {(task.time || (showDate && task.date) || clash) && (
          <small>
            {[showDate && task.date ? shortDate(task.date) : '', task.time ? `${task.time} đến ${timeOf(minutesOf(task.time) + task.minutes)}` : ''].filter(Boolean).join(', ')}
            {clash && <em>{task.time ? ' trùng giờ' : ''}</em>}
          </small>
        )}
      </button>
      {task.high && <Star className="star" aria-label="Quan trọng" />}
    </li>
  )
}

/** Tasks inside a reply. Always drawn from the live list, so ticking here or there is the same thing. */
export function TaskCard({ ids, day }: { ids: string[]; day?: string }) {
  const { ws, go } = useApp()
  const [edit, setEdit] = useState<Task | null>(null)
  const list = rank(ws.tasks.filter((t) => ids.includes(t.id)))
  if (!list.length) return null
  if (day) list.sort((a, b) => (a.time || 'z').localeCompare(b.time || 'z'))
  const bad = new Set(clashes(ws.tasks).flatMap((p) => p.map((t) => t.id)))
  const dated = list.filter((t) => t.date && !t.done)
  return (
    <section className="card">
      {day && <h3>{longDate(day)}</h3>}
      <ul className="tasks">{list.map((t) => <TaskRow key={t.id} task={t} clash={bad.has(t.id)} showDate={!day} onEdit={() => setEdit(t)} />)}</ul>
      <footer>
        {dated.length > 0 && <button className="link" onClick={() => addToCalendar(dated)}><Bell />Nhắc trong Lịch</button>}
        <button className="link" onClick={() => go('/today')}>Mở lịch của bạn</button>
      </footer>
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </section>
  )
}

const mailto = (a: { to: string; subject: string; body: string }) =>
  `mailto:${encodeURIComponent(a.to).replace(/%40/g, '@').replace(/%2C/gi, ',')}?subject=${encodeURIComponent(a.subject)}&body=${encodeURIComponent(a.body.replace(/\r?\n/g, '\r\n'))}`

export function ApprovalCard({ approval: a }: { approval: Approval }) {
  const { act, toast } = useApp()
  const resolve = (approve: boolean) => act({ op: 'approval.resolve', id: a.id, approve, at: Date.now() })
  if (a.state !== 'waiting') {
    const said =
      a.kind === 'email' ? (a.state === 'completed' ? 'Đã chuyển sang ứng dụng thư' : 'Đã bỏ bản nháp')
      : a.kind === 'remove-tasks' ? (a.state === 'completed' ? `Đã xoá ${a.titles.length} việc` : 'Đã giữ lại các việc')
      : a.state === 'completed' ? 'Kim đã quên' : 'Kim vẫn nhớ'
    return (
      <details className="card card-past">
        <summary>{a.kind === 'email' ? <Mail /> : <Check />}{said}</summary>
        {a.kind === 'email' ? <><p><b>{a.subject}</b></p><p className="pre">{a.body}</p><button className="link" onClick={() => location.assign(mailto(a))}>Mở lại trong ứng dụng thư</button></>
          : <ul>{(a.kind === 'forget' ? a.texts : a.titles).map((t, i) => <li key={i}>{t}</li>)}</ul>}
      </details>
    )
  }
  if (a.kind === 'email') {
    const save = (patch: Partial<typeof a>) => act({ op: 'approval.put', approval: { ...a, ...patch } })
    return (
      <section className="card mail" aria-label="Email chờ duyệt">
        <label><span>Tới</span><input type="email" multiple defaultValue={a.to} placeholder="Địa chỉ email" onBlur={(e) => e.target.value !== a.to && save({ to: e.target.value.trim() })} /></label>
        <label><span>Tiêu đề</span><input defaultValue={a.subject} maxLength={250} onBlur={(e) => e.target.value !== a.subject && save({ subject: e.target.value })} /></label>
        <textarea defaultValue={a.body} aria-label="Nội dung email" maxLength={10_000} onBlur={(e) => e.target.value !== a.body && save({ body: e.target.value })} />
        <footer>
          <button className="btn" onClick={(e) => {
            const f = e.currentTarget.closest('section')!
            const [to, subject] = [...f.querySelectorAll('input')].map((i) => i.value.trim())
            const body = f.querySelector('textarea')!.value
            const next = { ...a, to, subject, body }
            act({ op: 'approval.put', approval: next }, { op: 'approval.resolve', id: a.id, approve: true, at: Date.now() })
            if (mailto(next).length > 1900) {
              void navigator.clipboard.writeText(body).then(() => toast('Thư dài nên Kim đã chép nội dung, bạn dán vào nhé'))
              location.assign(mailto({ ...next, body: '' }))
            } else location.assign(mailto(next))
          }}>Mở để gửi</button>
          <button className="btn btn-quiet" onClick={() => resolve(false)}>Bỏ</button>
        </footer>
      </section>
    )
  }
  const items = a.kind === 'forget' ? a.texts : a.titles
  return (
    <section className="card ask" aria-label={RUN_STATES.waiting}>
      <h3>{a.kind === 'forget' ? (items.length > 1 ? `Quên ${items.length} điều này?` : 'Quên điều này?') : items.length > 1 ? `Xoá ${items.length} việc này?` : 'Xoá việc này?'}</h3>
      <ul>{items.slice(0, 8).map((t, i) => <li key={i}>{t}</li>)}{items.length > 8 && <li>và {items.length - 8} mục nữa</li>}</ul>
      <footer>
        <button className="btn btn-bad" onClick={() => resolve(true)}>{a.kind === 'forget' ? 'Quên' : 'Xoá'}</button>
        <button className="btn btn-quiet" onClick={() => resolve(false)}>Giữ lại</button>
      </footer>
    </section>
  )
}

export function MemoryLine({ id, text }: { id: string; text: string }) {
  const { ws, act, go } = useApp()
  const kept = ws.memories.some((m) => m.id === id)
  return (
    <p className="aside">
      {kept ? <>Kim đã nhớ: {text} <button className="link" onClick={() => act({ op: 'memory.remove', id })}><Undo2 />Đừng nhớ</button></>
        : <>Kim không nhớ điều này nữa. <button className="link" onClick={() => go('/memory')}>Mở trí nhớ</button></>}
    </p>
  )
}
