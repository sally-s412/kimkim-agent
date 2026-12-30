'use client'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useApp } from '@/lib/client/app'
import { KimPose, type Pose } from '../kim/Kim'

/** Rises from the bottom on a phone, sits in the middle on a computer. Native dialog: focus and Escape just work. */
export function Sheet({ title, onClose, children, tall, at }: { title: string; onClose(): void; children: ReactNode; tall?: boolean; at?: DOMRect }) {
  const ref = useRef<HTMLDialogElement>(null)
  const start = useRef<number | null>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    if (at) {
      // On a computer a menu opens beside its button, on whichever side has more room.
      const up = at.top > innerHeight - at.bottom
      const s = d.style
      s.setProperty('--x', Math.max(12, at.left > innerWidth / 2 ? at.right - 380 : at.left) + 'px')
      s.setProperty('--y', up ? 'auto' : at.bottom + 8 + 'px')
      s.setProperty('--y2', up ? innerHeight - at.top + 8 + 'px' : 'auto')
      s.setProperty('--room', (up ? at.top : innerHeight - at.bottom) - 24 + 'px')
    }
    return () => d.close()
    // eslint-disable-next-line
  }, [])
  const drag = (y: number) => {
    if (start.current === null) return
    ref.current!.style.translate = `0 ${Math.max(0, y - start.current)}px`
  }
  const drop = (y: number) => {
    if (start.current === null) return
    const far = y - start.current > 90
    start.current = null
    ref.current!.style.translate = ''
    if (far) onClose()
  }
  return (
    <dialog
      ref={ref} className={'sheet' + (tall ? ' sheet-tall' : '') + (at ? ' sheet-menu' : '')} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-in">
        <header
          onPointerDown={(e) => { if ((e.target as Element).closest('button')) return; start.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={(e) => drag(e.clientY)} onPointerUp={(e) => drop(e.clientY)} onPointerCancel={(e) => drop(e.clientY)}
        >
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Đóng"><X /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
  )
}

export function Toasts() {
  const { toasts, dismiss } = useApp()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={'toast' + (t.tone ? ' toast-bad' : '')}>
          <span>{t.text}</span>
          {t.action && <button onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  )
}

export function Empty({ pose, title, children }: { pose: Pose; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <KimPose pose={pose} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  )
}
export function Switch({ on, set, label, hint }: { on: boolean; set(v: boolean): void; label: string; hint?: ReactNode }) {
  return (
    <label className="row row-switch">
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
    </label>
  )
}
export const Loading = ({ label = 'Đang mở' }: { label?: string }) => <div className="loading" role="status" aria-label={label}><i /><i /><i /></div>
