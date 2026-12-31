'use client'
import { useChat } from '@ai-sdk/react'
import { isToolUIPart } from 'ai'
import { ArrowDown, CalendarDays, FileText, Mail, MessageCircle } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, detailIn, textOf, troubleIn, useApp, type KimChat } from '@/lib/client/app'
import type { Attachment } from '@/lib/client/attach'
import { greeting, hints } from '@/lib/client/greeting'
import { followups } from '@/lib/client/followups'
import { draft } from '@/lib/client/local'
import { moment } from '@/lib/client/moment'
import { canSpeak, Speaker, unlockSpeech, vietnameseVoice } from '@/lib/client/speech'
import { partOfDay } from '@/lib/shared/dates'
import { uid, type KimMessage } from '@/lib/shared/types'
import { Kim, KimPose, type KimHandle, type Mood } from '../kim/Kim'
import { Empty, Loading } from '../ui/bits'
import { VoiceMode } from '../voice/VoiceMode'
import { Composer, type ComposerHandle } from './Composer'
import { Message } from './Message'
import { NowCard } from './NowCard'
import { trouble } from './trouble'

const ICONS = { plan: CalendarDays, mail: Mail, chat: MessageCircle, doc: FileText }

/** Opens a stored conversation, then hands over to the live one. */
export function ChatPage({ id, home, temporary }: { id: string; home: boolean; temporary: boolean }) {
  const { openChat, chatFor, loaded, go } = useApp()
  const [chat, setChat] = useState<KimChat | 'missing' | null>(() => (home ? chatFor(id, [], temporary) : null))
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (chat && chat !== 'missing') return
    let on = true
    openChat(id).then((c) => on && setChat(c), () => on && setChat('missing'))
    return () => { on = false }
    // eslint-disable-next-line
  }, [id, tries, openChat])
  if (chat === 'missing')
    return (
      <div className="page-center">
        <Empty pose="box" title="Chưa mở được cuộc trò chuyện này">Có thể bạn đang ngoại tuyến và máy này chưa từng mở nó.</Empty>
        <button className="btn" onClick={() => { setChat(null); setTries((n) => n + 1) }}>Thử lại</button>
        <button className="btn btn-quiet" onClick={() => go('/')}>Về trang chính</button>
      </div>
    )
  if (!chat || !loaded) return <Loading />
  return <Live key={id} chat={chat} home={home} temporary={temporary} />
}

function Live({ chat, home, temporary }: { chat: KimChat; home: boolean; temporary: boolean }) {
  const { ws, ai, go, toast, space, refreshAi, me } = useApp()
  const { messages, status, error } = useChat<KimMessage>({ chat, throttle: 50 })
  const id = chat.id
  const slot = home && !temporary ? 'home:' + space : id
  const busy = status === 'submitted' || status === 'streaming'
  const empty = messages.length === 0
  const [value, setValue] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [sending, setSending] = useState(false)
  const [editing, setEditing] = useState<KimMessage | null>(null)
  const [voice, setVoice] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hearing, setHearing] = useState(false)
  const [flash, setFlash] = useState<Mood | null>(null)
  const [reading, setReading] = useState<string | null>(null)
  const [away, setAway] = useState(false)
  const [drop, setDrop] = useState(false)
  const [tired, setTired] = useState(false)
  const [part, setPart] = useState<string>(() => partOfDay())
  const [dressed, setDressed] = useState(true)
  const [slow, setSlow] = useState(false)
  const composer = useRef<ComposerHandle>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const kim = useRef<KimHandle>(null)
  const speaker = useRef<Speaker | null>(null)
  const taps = useRef<number[]>([])
  const stick = useRef(true)

  /* ---------- nothing typed is ever lost ---------- */
  useEffect(() => {
    // A message whose reply never came back is offered again after a reload.
    const unsent = draft.get('sent:' + id)
    const known = unsent && chat.messages.some((m) => m.role === 'user' && textOf(m) === unsent)
    setValue(draft.get(slot) || (unsent && !known ? unsent : ''))
    if (known && chat.status === 'ready') draft.set('sent:' + id, '')
  }, [slot, id, chat])
  const type = useCallback((v: string) => { setValue(v); if (!temporary) draft.set(slot, v) }, [slot, temporary])
  useEffect(() => {
    if (status === 'ready' && messages.at(-1)?.role === 'assistant') draft.set('sent:' + id, '')
  }, [status, messages, id])

  /* ---------- sending ---------- */
  const post = useCallback(
    async (text: string, attached: Attachment[] = [], replace?: KimMessage) => {
      const parts: KimMessage['parts'] = []
      for (const f of attached) {
        if (f.type === 'doc') parts.push({ type: 'data-doc', data: f.doc })
        else if (temporary) {
          const url = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(f.blob) })
          parts.push({ type: 'file', mediaType: 'image/jpeg', filename: f.name, url })
        } else {
          const { url } = await api<{ url: string }>('/api/files', { method: 'POST', body: f.blob })
          parts.push({ type: 'file', mediaType: 'image/jpeg', filename: f.name, url })
        }
      }
      if (replace) parts.push(...replace.parts.filter((p) => p.type === 'file' || p.type === 'data-doc'))
      if (text) parts.push({ type: 'text', text })
      stick.current = true
      if (!temporary) draft.set('sent:' + id, text)
      if (home && !temporary) go('/c/' + id)
      const said = chat.sendMessage({ role: 'user', parts, metadata: { at: Date.now() }, ...(replace ? { messageId: replace.id } : {}) })
      void said
    },
    [chat, go, home, id, temporary],
  )
  const send = async () => {
    const text = value.trim()
    setSending(true)
    try {
      if (ws.settings.readAloud) unlockSpeech()
      await post(text, files, editing ?? undefined)
      type('')
      setFiles(() => [])
      setEditing(null)
    } catch {
      toast('Chưa gửi được ảnh. Kiểm tra mạng rồi thử lại', { tone: 'bad' })
    } finally {
      setSending(false)
    }
  }
  const stop = useCallback(async () => {
    const all = chat.messages
    const at = all.findLastIndex((m) => m.role === 'user')
    const user = all[at]
    const reply = all[at + 1]
    const useful = reply?.parts.some((p) => (p.type === 'text' && p.text.trim()) || isToolUIPart(p)) ? reply : null
    const run = chat.run
    await chat.stop()
    if (!useful) {
      chat.messages = all.slice(0, at)
      if (textOf(user)) type(textOf(user))
      draft.set('sent:' + id, '')
    }
    if (!temporary)
      await api(`/api/chats/${id}?space=${space}`, {
        method: 'PUT',
        json: { run, user, reply: useful, title: textOf(user).split('\n')[0].slice(0, 60) || 'Cuộc trò chuyện', afterId: all.slice(0, at).findLast((m) => m.role === 'assistant')?.id ?? null },
      }).catch(() => {})
  }, [chat, id, space, temporary, type])
  const again = useCallback(() => { stick.current = true; void chat.regenerate() }, [chat])
  const edit = useCallback((m: KimMessage) => { setEditing(m); setValue(textOf(m)); composer.current?.focus() }, [])

  /* ---------- reading aloud ---------- */
  const read = useCallback(
    async (m: KimMessage) => {
      speaker.current?.stop()
      if (reading === m.id) return setReading(null)
      const v = await vietnameseVoice()
      if (!v || !canSpeak()) return toast('Máy này chưa có giọng đọc tiếng Việt', { tone: 'bad' })
      setReading(m.id)
      speaker.current = new Speaker({ talking: () => {}, done: () => setReading(null) }, v)
      speaker.current.feed(textOf(m), true)
    },
    [reading, toast],
  )
  useEffect(() => () => speaker.current?.stop(), [])

  /* ---------- after each reply ---------- */
  const was = useRef(status)
  useEffect(() => {
    const before = was.current
    was.current = status
    if ((before === 'streaming' || before === 'submitted') && status === 'ready') {
      const m = chat.messages.at(-1)
      if (m?.role !== 'assistant') return
      setFlash(m.parts.some((p) => isToolUIPart(p) && p.state === 'output-available') ? 'success' : 'happy')
      if (ws.settings.readAloud && !voice) void read(m)
      if (messages.length % 6 === 0) void refreshAi(true)
    }
  }, [status, chat, ws.settings.readAloud, voice, read, refreshAi, messages.length])
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 2200)
    return () => clearTimeout(t)
  }, [flash])

  /* ---------- time of day, and Kim dozing off ---------- */
  useEffect(() => {
    const tick = () => setPart(partOfDay())
    tick()
    const t = setInterval(tick, 60_000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    setTired(false)
    const t = setTimeout(() => setTired(true), 75_000)
    return () => clearTimeout(t)
  }, [value, messages, focused, flash])

  useEffect(() => {
    setSlow(false)
    if (status !== 'submitted') return
    const t = setTimeout(() => setSlow(true), 7000)
    return () => clearTimeout(t)
  }, [status])

  /* ---------- scrolling ---------- */
  useLayoutEffect(() => {
    const s = scroller.current
    if (s && stick.current) s.scrollTop = s.scrollHeight
  }, [messages, status])
  // Cards and pictures can grow after the text has settled.
  useEffect(() => {
    const s = scroller.current
    if (!s) return
    const o = new ResizeObserver(() => { if (stick.current) s.scrollTop = s.scrollHeight })
    o.observe(s)
    o.observe(s.firstElementChild!)
    return () => o.disconnect()
  }, [empty])
  const onScroll = () => {
    const s = scroller.current!
    const gap = s.scrollHeight - s.scrollTop - s.clientHeight
    stick.current = gap < 60
    setAway(gap > 240)
  }

  const last = messages.at(-1)
  const asked = messages.findLast((m) => m.role === 'user')
  const tool = last?.role === 'assistant' && last.parts.some((p) => isToolUIPart(p) && p.state !== 'output-available' && p.state !== 'output-error')
  const spoke = last?.role === 'assistant' && last.parts.some((p) => p.type === 'text' && p.text)
  const mood: Mood =
    status === 'error' ? 'error' : tool ? 'working' : busy ? (spoke ? 'speaking' : 'thinking')
    : flash ?? (hearing ? 'listening' : value ? 'curious' : tired ? 'sleepy' : 'idle')
  const bad = status === 'error' ? trouble(troubleIn(error), ai) : null
  const touch = () => {
    const now = Date.now()
    setDressed(false)
    taps.current = [...taps.current.filter((t) => now - t < 2500), now]
    kim.current?.react('touch')
    setFlash(taps.current.length >= 5 ? 'skeptical' : taps.current.length === 3 ? 'excited' : 'happy')
  }
  const hello = greeting(ws, me.name)
  const connect = ai !== null && !ai.connected
  const event = empty && !temporary && dressed && !focused && !value ? moment(ws)?.pose : undefined
  const holding = files.length ? (files.some((f) => f.type === 'doc') ? 'read' : 'camera') : undefined
  const pose = flash === 'skeptical' ? 'side' : holding ?? (event === 'sleep' ? undefined : event)
  const asleep = empty && part === 'night' && !focused && !value && !flash
  const next = busy || bad || editing || value || last?.metadata?.finish === 'length' ? [] : followups(messages, ws, temporary)
  const ticked = useCallback((all: boolean) => { setDressed(true); setFlash(all ? 'excited' : 'success') }, [])
  return (
    <section
      className={'chat' + (empty ? ' chat-home studio' : '') + (focused ? ' chat-typing' : '')} data-part={part}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrop(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(false) }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setDrop(false); composer.current?.add(e.dataTransfer.files) } }}
    >
      {empty ? (
        <div className="stage" data-part={part}>
          <div className="hello">
            <h1>{temporary ? 'Nói xong là quên' : hello.title}</h1>
            <p>{temporary ? 'Cuộc này không lưu lại, và Kim không dùng trí nhớ.' : hello.line}</p>
          </div>
          <button className={'stage-kim' + (pose ? ' stage-pose' : asleep ? ' stage-asleep' : '')} onClick={touch} aria-label="Chạm vào Kim">
            {pose ? <KimPose key={pose} pose={pose} /> : asleep ? <KimPose pose="sleep" /> : <Kim ref={kim} mood={mood} follow />}
          </button>
        </div>
      ) : (
        <div className="talk" ref={scroller} onScroll={onScroll}>
          <div className="talk-in">
            {messages.map((m, i) => (m.role === 'user' || m.parts.length > 0) && (
              <Message key={m.id} message={m} last={i === messages.length - 1} live={busy && i === messages.length - 1} locked={busy || sending} reading={reading === m.id} onEdit={edit} onAgain={again} onRead={read} />
            ))}
            {status === 'submitted' && <div className="wait" role="status">{slow && <KimPose pose="laptop" />}<p className="aside doing">{slow ? 'Kim vẫn đang làm, câu này hơi lâu' : 'Kim đang nghĩ'}</p></div>}
            {!busy && last?.metadata?.finish === 'length' && <button className="btn btn-quiet" onClick={() => void post('Viết tiếp phần còn lại nhé.')}>Viết tiếp</button>}
            {next.length > 0 && <div className="chips next" role="group" aria-label="Gợi ý nói tiếp">{next.map((f) => <button key={f.text} className="chip" onClick={() => void post(f.say)}>{f.text}</button>)}</div>}
            {bad && (
              <div className="trouble" role="alert">
                <KimPose pose={troubleIn(error) === 'quota' ? 'yawn' : 'box'} />
                <div>
                  <p>{bad.text}</p>
                  {bad.fix === 'connect' ? <ConnectButton /> : (
                    <span>
                      {bad.fix !== 'none' && <button className="btn" onClick={again}>Thử lại</button>}
                      {bad.fix === 'settings' && <button className="btn btn-quiet" onClick={() => go('/settings')}>Mở cài đặt</button>}
                      {asked && (last === asked || !textOf(last!)) && <button className="btn btn-quiet" onClick={() => edit(asked)}>Sửa tin nhắn</button>}
                    </span>
                  )}
                  {detailIn(error) && <small>Dịch vụ báo: {detailIn(error)}</small>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="dock">
        {!empty && away && <button className="down" aria-label="Xuống cuối" onClick={() => { stick.current = true; scroller.current!.scrollTo({ top: scroller.current!.scrollHeight, behavior: 'smooth' }) }}><ArrowDown /></button>}
        {!empty && <button className="peek" onClick={touch} aria-label="Chạm vào Kim" data-busy={busy || undefined}><Kim ref={kim} mood={mood} crop="peek" follow /></button>}
        <div className="dock-in">
          {empty && !temporary && (connect ? (
            <div className="connect">
              <h2>Kết nối một lần để bắt đầu</h2>
              <p>Kim cần một tài khoản OpenRouter miễn phí để suy nghĩ. Không cần thẻ, và mọi thiết bị của bạn dùng chung.</p>
              <ConnectButton />
            </div>
          ) : null)}
          {empty && !temporary && !connect && <NowCard onDone={ticked} />}
          <Composer
            ref={composer} value={value} onChange={type} files={files} setFiles={setFiles} busy={busy} sending={sending} editing={!!editing} temporary={temporary}
            placeholder={empty ? 'Nhắn cho Kim' : 'Nhắn tiếp'} onSend={send} onStop={stop} onVoice={() => { speaker.current?.stop(); setReading(null); setVoice(true) }}
            onCancelEdit={() => { setEditing(null); type('') }} onFocus={setFocused} onListening={setHearing} onSound={() => kim.current?.react('sound')}
          />
          {empty && !temporary && !connect && !value && !focused && files.length === 0 && (
            <ul className="hints">
              {hints(ws).map((h) => {
                const Icon = ICONS[h.icon]
                return <li key={h.text}><button onClick={() => { if ('go' in h) go(h.go); else if (h.say === '@file') composer.current?.pick(); else { type(h.say); composer.current?.focus() } }}><Icon /><span>{h.text}</span></button></li>
              })}
            </ul>
          )}
        </div>
      </div>
      {drop && <div className="dropping"><KimPose pose="read" />Thả vào đây, Kim đọc cho</div>}
      {voice && <VoiceMode chat={chat} part={part} onSend={(t) => post(t)} onStop={stop} onClose={() => setVoice(false)} />}
    </section>
  )
}
export function ConnectButton({ label = 'Kết nối miễn phí' }: { label?: string }) {
  return <form action="/api/connect" method="post"><button className="btn">{label}</button></form>
}
