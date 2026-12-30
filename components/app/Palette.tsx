'use client'
import { Brain, ListChecks, MessageCircle, SquarePen } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '@/lib/client/app'
import { shortDate } from '@/lib/shared/dates'
import { fold } from '@/lib/shared/recall'
import { PAGES } from './Sidebar'

type Item = { key: string; icon: ReactNode; text: string; hint?: string; run(): void }
export function Palette({ onNew }: { onNew(): void }) {
  const { ws, go, setPalette } = useApp()
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  const want = fold(q.trim()).split(/\s+/).filter(Boolean)
  const fits = (s: string) => { const f = fold(s); return want.every((w) => f.includes(w)) }
  const items: Item[] = [
    ...(!want.length ? [{ key: 'new', icon: <SquarePen />, text: 'Cuộc trò chuyện mới', run: onNew }] : []),
    ...PAGES.filter(([, l]) => fits(l)).map(([to, text, Icon]) => ({ key: to, icon: <Icon />, text, run: () => go(to) })),
    ...ws.chats.filter((c) => fits(c.title)).sort((a, b) => b.at - a.at).slice(0, want.length ? 20 : 5).map((c) => ({ key: c.id, icon: <MessageCircle />, text: c.title, hint: c.archived ? 'Lưu trữ' : undefined, run: () => go('/c/' + c.id) })),
    ...(want.length ? ws.tasks.filter((t) => fits(t.title + ' ' + (t.note ?? ''))).slice(0, 12).map((t) => ({ key: t.id, icon: <ListChecks />, text: t.title, hint: t.done ? 'Đã xong' : t.date ? shortDate(t.date) : undefined, run: () => go('/today') })) : []),
    ...(want.length ? ws.memories.filter((m) => fits(m.text)).slice(0, 8).map((m) => ({ key: m.id, icon: <Brain />, text: m.text, run: () => go('/memory') })) : []),
  ]
  const pick = (i: Item) => { setPalette(false); i.run() }
  return (
    <dialog ref={ref} className="palette" aria-label="Tìm kiếm" onCancel={() => setPalette(false)} onClick={(e) => e.target === ref.current && setPalette(false)}>
      <div>
        <div className="palette-top">
          <input
            autoFocus value={q} placeholder="Tìm cuộc trò chuyện, việc, trí nhớ" aria-label="Tìm kiếm" enterKeyHint="go"
            onChange={(e) => { setQ(e.target.value); setAt(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAt((n) => Math.min(items.length - 1, n + 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, n - 1)) }
              if (e.key === 'Enter' && items[at] && !e.nativeEvent.isComposing) pick(items[at])
            }}
          />
          <button className="link" onClick={() => setPalette(false)}>Đóng</button>
        </div>
        <ul>
          {items.map((i, n) => <li key={i.key}><button data-on={n === at || undefined} onClick={() => pick(i)}>{i.icon}<span>{i.text}</span>{i.hint && <small>{i.hint}</small>}</button></li>)}
          {!items.length && <li className="none">Không thấy gì khớp với “{q}”</li>}
        </ul>
      </div>
    </dialog>
  )
}
