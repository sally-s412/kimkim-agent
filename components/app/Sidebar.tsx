'use client'
import { Archive, Blocks, Brain, CalendarDays, Ellipsis, History, Pin, Search, Settings2, SquarePen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, useApp } from '@/lib/client/app'
import { day } from '@/lib/shared/dates'
import { SPACES, type ChatInfo, type Space, type Workspace } from '@/lib/shared/types'
import { Sheet } from '../ui/bits'

export const PAGES = [
  ['/today', 'Lịch và việc', CalendarDays],
  ['/memory', 'Trí nhớ', Brain],
  ['/apps', 'Ứng dụng', Blocks],
  ['/activity', 'Hoạt động', History],
  ['/settings', 'Cài đặt', Settings2],
] as const

export function Sidebar({ onNew, current }: { onNew(): void; current?: string }) {
  const { ws, path, go, space, setSpace, drawer, setDrawer, setPalette, ai, me } = useApp()
  const [archive, setArchive] = useState(false)
  const [menu, setMenu] = useState<ChatInfo | null>(null)
  const ref = useRef<HTMLElement>(null)
  const drag = useRef<number | null>(null)
  useEffect(() => {
    if (!drawer) return
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [drawer, setDrawer])
  const waiting = ws.approvals.filter((a) => a.state === 'waiting').length
  const chats = ws.chats.filter((c) => !!c.archived === archive).sort((a, b) => b.at - a.at)
  const today = day()
  const week = day(-6)
  const groups: [string, ChatInfo[]][] = archive
    ? [['Đã lưu trữ', chats]]
    : [
        ['Đã ghim', chats.filter((c) => c.pinned)],
        ['Hôm nay', chats.filter((c) => !c.pinned && day(0, c.at) >= today)],
        ['7 ngày qua', chats.filter((c) => !c.pinned && day(0, c.at) < today && day(0, c.at) >= week)],
        ['Trước đó', chats.filter((c) => !c.pinned && day(0, c.at) < week)],
      ]
  const archived = ws.chats.filter((c) => c.archived).length
  return (
    <aside
      ref={ref} className="side" data-open={drawer || undefined} aria-label="Điều hướng"
      onTouchStart={(e) => { drag.current = e.touches[0].clientX }}
      onTouchEnd={(e) => { if (drag.current !== null && drag.current - e.changedTouches[0].clientX > 70) setDrawer(false); drag.current = null }}
    >
      <div className="side-top">
        <button className="brand" onClick={onNew}><img src="/icons/kimkim-192.png?v=2" alt="" width={30} height={30} />KimKim</button>
        <button className="icon" onClick={() => { setDrawer(false); setPalette(true) }} aria-label="Tìm kiếm"><Search /></button>
      </div>
      <div className="seg" role="radiogroup" aria-label="Không gian">
        {(Object.keys(SPACES) as Space[]).map((s) => <button key={s} role="radio" aria-checked={space === s} onClick={() => { if (s !== space) { setSpace(s); if (path.startsWith('/c/')) go('/') } }}>{SPACES[s]}</button>)}
      </div>
      <nav>
        <button onClick={() => { setDrawer(false); onNew() }}><SquarePen />Cuộc trò chuyện mới</button>
        {PAGES.filter(([to]) => to !== '/settings').map(([to, label, Icon]) => (
          <button key={to} aria-current={path === to ? 'page' : undefined} onClick={() => go(to)}><Icon />{label}{to === '/activity' && waiting > 0 && <b className="badge" aria-label={`${waiting} việc chờ duyệt`}>{waiting}</b>}</button>
        ))}
      </nav>
      <div className="side-chats">
        {groups.map(([name, list]) => list.length > 0 && (
          <section key={name}>
            <h2>{name}</h2>
            <ul>
              {list.map((c) => (
                <li key={c.id} data-on={current === c.id || undefined}>
                  <button className="side-chat" aria-current={current === c.id ? 'page' : undefined} onClick={() => go('/c/' + c.id)} onContextMenu={(e) => { e.preventDefault(); setMenu(c) }}>{c.title}</button>
                  <button className="icon" aria-label={'Tuỳ chọn cho ' + c.title} onClick={() => setMenu(c)}>{c.pinned ? <Pin /> : <Ellipsis />}</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {(archived > 0 || archive) && <button className="link" onClick={() => setArchive(!archive)}><Archive />{archive ? 'Quay lại' : `Đã lưu trữ (${archived})`}</button>}
      </div>
      <button className="me" aria-current={path === '/settings' ? 'page' : undefined} onClick={() => go('/settings')} aria-label="Cài đặt">
        <i>{me.name.charAt(0).toUpperCase()}</i><span><b>{me.name}</b><small>{!ai?.connected ? 'Chưa kết nối AI' : ai.quota?.ok && ai.quota.remaining !== null ? `Còn ${ai.quota.remaining} lượt hôm nay` : 'Miễn phí'}</small></span><Settings2 />
      </button>
      {menu && <ChatMenu chat={menu} onClose={() => setMenu(null)} />}
    </aside>
  )
}

function ChatMenu({ chat, onClose }: { chat: ChatInfo; onClose(): void }) {
  const { act, space, path, go, toast, refresh, forgetChat } = useApp()
  const [title, setTitle] = useState(chat.title)
  const [sure, setSure] = useState(false)
  const [gone, setGone] = useState(false)
  const done = () => { rename(); onClose() }
  const rename = () => { const t = title.trim(); if (t && t !== chat.title) act({ op: 'chat.patch', id: chat.id, title: t.slice(0, 100) }) }
  return (
    <Sheet title="Cuộc trò chuyện" onClose={done}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); done() }}>
        <label>Tên<input className="field" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="list">
          <button type="button" className="row" onClick={() => { act({ op: 'chat.patch', id: chat.id, pinned: !chat.pinned }); done() }}>{chat.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}</button>
          <button type="button" className="row" onClick={() => { act({ op: 'chat.patch', id: chat.id, archived: !chat.archived }); toast(chat.archived ? 'Đã đưa ra khỏi lưu trữ' : 'Đã lưu trữ'); done() }}>{chat.archived ? 'Bỏ lưu trữ' : 'Lưu trữ'}</button>
          <button type="button" className="row row-bad" disabled={gone} onClick={async () => {
            if (!sure) return setSure(true)
            setGone(true)
            try {
              await api<Workspace>(`/api/chats/${chat.id}?space=${space}`, { method: 'DELETE' })
              forgetChat(chat.id)
              if (path === '/c/' + chat.id) go('/')
              await refresh()
              toast('Đã xoá cuộc trò chuyện')
              onClose()
            } catch { setGone(false); toast('Chưa xoá được, thử lại sau', { tone: 'bad' }) }
          }}>{sure ? 'Xoá hẳn, không lấy lại được' : 'Xoá'}</button>
        </div>
        <button className="btn btn-wide">Xong</button>
      </form>
    </Sheet>
  )
}
