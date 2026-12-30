'use client'
import { Menu, SquarePen, EyeOff } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AppProvider, useApp } from '@/lib/client/app'
import { uid } from '@/lib/shared/types'
import { ChatPage } from '../chat/ChatPage'
import { Kim } from '../kim/Kim'
import { Activity } from '../pages/Activity'
import { Memory } from '../pages/Memory'
import { Settings } from '../pages/Settings'
import { SignIn } from '../pages/SignIn'
import { Today } from '../pages/Today'
import { Toasts } from '../ui/bits'
import { Palette } from './Palette'
import { Sidebar } from './Sidebar'

export function Root() {
  return <AppProvider><Shell /></AppProvider>
}
const VIEWS = ['/today', '/memory', '/activity', '/settings']

function Shell() {
  const app = useApp()
  const { session, path, go, ws, space, stale, setDrawer, drawer, setPalette, palette, toast, refreshAi } = app
  const [fresh, setFresh] = useState('')
  const start = useCallback(() => { setFresh(uid()); go('/') }, [go])
  useEffect(() => setFresh(uid()), [space])

  // iOS keeps the page tall behind its keyboard; follow the part you can really see.
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const fit = () => {
      const s = document.documentElement.style
      const keyboard = window.innerHeight - v.height > 120
      // Opened from the home screen, iOS reports a height without the status bar although the page is drawn under it.
      const missing = window.screen.height - v.height
      const full = !keyboard && (navigator as { standalone?: boolean }).standalone && innerHeight > innerWidth && missing > 0 && missing < 70
      s.setProperty('--app-h', (full ? window.screen.height : v.height) + 'px')
      s.setProperty('--app-y', v.offsetTop + 'px')
      document.documentElement.toggleAttribute('data-keyboard', keyboard)
    }
    fit()
    v.addEventListener('resize', fit)
    v.addEventListener('scroll', fit)
    return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit) }
  }, [])
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js').then(async () => {
        // The first visit loads its code before the worker exists; keep that too, so offline works from day one.
        const used = performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith('/_next/static/'))
        const shelf = await caches.open('kim-shell-6')
        for (const u of new Set(used.map((x) => x.pathname + x.search))) if (!(await shelf.match(u))) await shelf.add(u).catch(() => {})
      }).catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (session !== 'in') return
    const q = new URLSearchParams(location.search).get('ai')
    if (!q) return
    history.replaceState(null, '', '/')
    if (q === 'ok') toast('Xong rồi, Kim sẵn sàng')
    else toast(q === 'cancel' ? 'Bạn đã dừng kết nối' : 'Chưa kết nối được, thử lại nhé', { tone: 'bad' })
    void refreshAi(true)
  }, [session, toast, refreshAi])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || session !== 'in') return
      if (e.key === 'k') { e.preventDefault(); setPalette((p) => !p) }
      if (e.key === 'j') { e.preventDefault(); start() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [session, setPalette, start])

  if (session === 'checking') return <main className="splash studio" data-part="morning"><Kim crop="face" label="KimKim đang mở" /></main>
  if (session === 'out') return <SignIn />

  const chatId = path.match(/^\/c\/([\w-]+)$/)?.[1]
  const temporary = path === '/tam'
  const isChat = !VIEWS.includes(path)
  const home = isChat && (!chatId || chatId === fresh)
  const title = !isChat ? '' : (temporary ? 'Trò chuyện tạm' : ws.chats.find((c) => c.id === chatId)?.title ?? '')
  return (
    <div className="app" data-view={isChat ? (chatId || temporary ? 'chat' : 'home') : 'page'}>
      <Sidebar onNew={start} current={chatId} />
      {drawer && <button className="scrim" aria-label="Đóng danh sách" onClick={() => setDrawer(false)} />}
      <main className="main" inert={drawer}>
        <header className="top">
          <button className="icon only-small" onClick={() => setDrawer(true)} aria-label="Mở danh sách"><Menu /></button>
          <p className="top-title">{title}</p>
          {stale && <span className="offline" role="status">Ngoại tuyến</span>}
          {isChat && !chatId && <button className="icon" aria-pressed={temporary} aria-label={temporary ? 'Tắt trò chuyện tạm' : 'Trò chuyện tạm, không lưu'} onClick={() => { setFresh(uid()); go(temporary ? '/' : '/tam') }}><EyeOff /></button>}
          {(chatId || !isChat) && <button className="icon" onClick={start} aria-label="Cuộc trò chuyện mới"><SquarePen /></button>}
        </header>
        {!isChat ? (
          <div className="page">{path === '/today' ? <Today /> : path === '/memory' ? <Memory /> : path === '/activity' ? <Activity /> : <Settings />}</div>
        ) : (
          fresh && <ChatPage key={space + (home ? fresh + temporary : chatId)} id={home ? fresh : chatId!} home={home} temporary={temporary} />
        )}
      </main>
      {palette && <Palette onNew={start} />}
      <Toasts />
    </div>
  )
}
