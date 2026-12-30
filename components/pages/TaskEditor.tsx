'use client'
import { Bell, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '@/lib/client/app'
import { addToCalendar } from '@/lib/client/calendar'
import { addDays, day } from '@/lib/shared/dates'
import type { Task } from '@/lib/shared/types'
import { Sheet } from '../ui/bits'

export function TaskEditor({ task, onClose, isNew }: { task: Task; onClose(): void; isNew?: boolean }) {
  const { act, toast, ws } = useApp()
  const [t, set] = useState(ws.tasks.find((x) => x.id === task.id) ?? task)
  const put = (p: Partial<Task>) => set((x) => ({ ...x, ...p }))
  const save = () => {
    const title = t.title.trim()
    if (!title) return
    act({ op: 'task.put', task: { ...t, title, time: t.date ? t.time : '' } })
    onClose()
  }
  const quick = [['Hôm nay', day()], ['Ngày mai', day(1)], ['Tuần sau', addDays(day(), 7)], ['Không ngày', '']] as const
  return (
    <Sheet title={isNew ? 'Việc mới' : 'Sửa việc'} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save() }}>
        <textarea className="field field-title" rows={2} value={t.title} autoFocus={isNew} maxLength={350} aria-label="Tên việc" placeholder="Bạn cần làm gì?"
          onChange={(e) => put({ title: e.target.value.replace(/\n/g, ' ') })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save() } }} />
        <div className="chips" role="group" aria-label="Chọn ngày">
          {quick.map(([label, d]) => <button type="button" key={label} className="chip" aria-pressed={t.date === d} onClick={() => put({ date: d })}>{label}</button>)}
        </div>
        <div className="pair">
          <label>Ngày<input className="field" type="date" value={t.date} onChange={(e) => put({ date: e.target.value })} /></label>
          <label>Giờ<input className="field" type="time" value={t.time} disabled={!t.date} onChange={(e) => put({ time: e.target.value })} /></label>
          <label>Phút<input className="field" type="number" inputMode="numeric" min={5} max={1440} step={5} defaultValue={t.minutes} onChange={(e) => put({ minutes: Math.min(1440, Math.max(5, Math.round(+e.target.value) || 5)) })} onBlur={(e) => { e.target.value = String(t.minutes) }} /></label>
        </div>
        <textarea className="field" rows={3} value={t.note ?? ''} maxLength={2000} aria-label="Ghi chú" placeholder="Ghi chú" onChange={(e) => put({ note: e.target.value || undefined })} />
        <div className="tools">
          <button type="button" className="link" aria-pressed={t.high} onClick={() => put({ high: !t.high })}><Star className={t.high ? 'star' : ''} />Quan trọng</button>
          {!isNew && t.date && <button type="button" className="link" onClick={() => addToCalendar([t])}><Bell />Nhắc trong Lịch</button>}
          {!isNew && <button type="button" className="link link-bad" onClick={() => {
            const old = t
            act({ op: 'task.remove', id: t.id })
            onClose()
            toast('Đã xoá việc', { action: { label: 'Hoàn tác', run: () => act({ op: 'task.put', task: old }) } })
          }}><Trash2 />Xoá</button>}
        </div>
        <button className="btn btn-wide" disabled={!t.title.trim()}>{isNew ? 'Thêm việc' : 'Lưu'}</button>
      </form>
    </Sheet>
  )
}
