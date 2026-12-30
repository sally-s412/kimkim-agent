'use client'
import { CalendarDays, ExternalLink } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { api, SignedOut, useApp } from '@/lib/client/app'
import { forgetEvents, useApps } from '@/lib/client/apps'
import { connectKimPay } from '@/lib/client/kimpay'
import { APPS, LINKS, type AppId } from '@/lib/shared/apps'
import { Sheet } from '../ui/bits'

const WRONG: Record<string, string> = {
  wrong: 'Tên hoặc mật khẩu chưa đúng. Bạn xem lại giúp mình nhé.',
  figures: 'Mã 6 số chưa đúng hoặc đã hết hạn. Bạn lấy mã mới nhé.',
  slow: 'Thử nhiều lần quá nên ứng dụng đang tạm khoá. Bạn đợi vài phút nhé.',
  expired: 'Phiên vừa hết hạn. Bạn bấm kết nối lại nhé.',
  offline: 'Chưa gọi được ứng dụng này. Bạn thử lại sau một chút nhé.',
  big: 'Lịch này lớn quá nên mình chưa đọc được.',
}
const GONE: Record<AppId, string> = {
  kimpay: '', notes: '',
  bistro: 'Bistro không nhận ra mã này. Bạn chép lại mã đồng bộ trong Bistro nhé.',
  calendar: 'Địa chỉ này không còn dùng được. Bạn chép lại địa chỉ bí mật mới nhé.',
}
const BAD: Record<AppId, string> = {
  kimpay: WRONG.wrong, notes: 'Bạn nhập đủ email và mật khẩu giúp mình nhé.',
  bistro: 'Mã đồng bộ có 24 ký tự, ví dụ ABCD-EFGH và cứ thế tiếp. Bạn chép lại cả mã nhé.',
  calendar: 'Đây chưa phải địa chỉ iCal của Google, Outlook hoặc iCloud. Bạn xem lại các bước ở trên nhé.',
}
const art: Record<string, string> = { kimpay: 'kimpay', notes: 'notes', bistro: 'bistro', KimFilm: 'film', 'KimKim Studio': 'studio' }
const Icon = ({ of }: { of: string }) => (art[of] ? <img className="app-icon" src={`/icons/apps/${art[of]}.webp`} alt="" width={44} height={44} /> : <i className="app-icon"><CalendarDays /></i>)

export function Apps() {
  const { status, failed, refresh } = useApps()
  const [open, setOpen] = useState<AppId | null>(null)
  useEffect(() => { void refresh() }, [refresh])
  const on = (id: AppId) => (id === 'calendar' ? !!status?.calendar.length : !!status?.[id])
  const line = (id: AppId) => {
    if (!on(id)) return APPS[id].what
    if (id === 'kimpay') return `Đã kết nối ${status!.kimpay!.login} trên máy này`
    if (id === 'notes') return `Đã kết nối ${status!.notes!.email}`
    if (id === 'calendar') return status!.calendar.map((c) => c.name).join(', ')
    return 'Đã kết nối'
  }
  return (
    <>
      <header className="page-head"><h1>Ứng dụng</h1></header>
      <p className="note">Kết nối rồi bạn cứ hỏi Kim như bình thường, ví dụ “tháng này mình tiêu bao nhiêu”. Kim chỉ đọc, không sửa gì trong các ứng dụng của bạn.</p>
      {failed && !status && <p className="note late" role="status">Chưa xem được các kết nối. <button className="link" onClick={() => void refresh()}>Thử lại</button></p>}
      <section className="apps" aria-label="Kết nối được">
        {(Object.keys(APPS) as AppId[]).map((id) => (
          <button key={id} className="row tie" onClick={() => setOpen(id)} disabled={!status}>
            <Icon of={id} /><span><b>{APPS[id].name}</b><small>{line(id)}</small></span>
            <em className={on(id) ? 'app-on' : 'app-go'}>{on(id) ? 'Đã nối' : 'Kết nối'}</em>
          </button>
        ))}
      </section>
      <section className="apps">
        <h2>Mở nhanh</h2>
        {LINKS.map((l) => (
          <a key={l.name} className="row tie" href={l.url} target="_blank" rel="noreferrer"><Icon of={l.name} /><span><b>{l.name}</b><small>{l.what}</small></span><ExternalLink /></a>
        ))}
      </section>
      <section>
        <h2>Riêng tư</h2>
        <p className="note">Khi bạn hỏi, Kim chỉ gửi phần liên quan tới mô hình AI bạn đang dùng, và câu trả lời nằm trong lịch sử trò chuyện. Nếu bạn hỏi chuyện tiền bạc, hãy bật “Chỉ dùng mô hình không giữ nội dung” trong Cài đặt. Các câu ngắn như “hôm nay tiêu bao nhiêu” được trả lời ngay tại đây, không qua AI.</p>
        <p className="note">Gmail chưa kết nối được vì Google yêu cầu bạn tự tạo và duyệt một ứng dụng riêng trên Google Cloud.</p>
      </section>
      {open && <AppSheet id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function AppSheet({ id, onClose }: { id: AppId; onClose(): void }) {
  const { toast, signOut } = useApp()
  const { status, refresh } = useApps()
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const [second, setSecond] = useState(false)
  const [more, setMore] = useState(false)
  const app = APPS[id]
  const linked = id === 'calendar' ? !!status?.calendar.length : !!status?.[id]
  const done = async (text: string) => { forgetEvents(); await refresh(); toast(text) }
  const submit = async (f: FormData) => {
    const v = (n: string) => String(f.get(n) ?? '')
    setBusy(true)
    setSaid('')
    try {
      if (id === 'kimpay') await connectKimPay(v('login'), v('password'), v('code').replace(/\D/g, '') || undefined)
      else await api('/api/apps', { json: id === 'bistro' ? { app: id, code: v('code') } : id === 'notes' ? { app: id, email: v('login').trim(), password: v('password') } : { app: id, url: v('url').trim() } })
      await done(`Đã kết nối ${app.name}`)
      if (id === 'calendar' && more) setMore(false)
      else onClose()
    } catch (e) {
      if (e instanceof SignedOut) return void signOut()
      const why = (e as Error).message
      if (why === 'second') { setSecond(true); setSaid('KimPay đang bật xác minh hai lớp. Bạn nhập thêm mã 6 số nhé.') }
      else setSaid((why === 'bad' && BAD[id]) || (why === 'gone' && GONE[id]) || WRONG[why] || WRONG.offline)
    }
    setBusy(false)
  }
  const drop = async (which?: string) => {
    setBusy(true)
    try { await api(`/api/apps?app=${id}${which ? '&id=' + which : ''}`, { method: 'DELETE' }); await done(`Đã ngắt ${app.name}`); if (!which || status!.calendar.length < 2) onClose() }
    catch { setSaid('Chưa ngắt được. Bạn thử lại nhé.') }
    setBusy(false)
  }
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="ask-field"><span>{label}</span><input className="field" name={name} required autoCapitalize="none" autoCorrect="off" spellCheck={false} {...props} /></label>
  )
  const FORM: Record<AppId, ReactNode> = {
    kimpay: (
      <>
        <p className="note">Đăng nhập bằng tài khoản KimPay của bạn. Mật khẩu chỉ được dùng trong trình duyệt này, không gửi đi đâu. Mỗi máy kết nối riêng một lần.</p>
        {field('login', 'Tên đăng nhập', { autoComplete: 'off' })}
        {field('password', 'Mật khẩu KimPay', { type: 'password', autoComplete: 'off' })}
        {second && field('code', 'Mã 6 số', { inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: 7, autoFocus: true })}
      </>
    ),
    notes: (
      <>
        <p className="note">Đăng nhập bằng tài khoản KimNotes. Mật khẩu chỉ dùng một lần để kết nối và không được lưu. Sổ đang khoá bằng PIN và sổ trong thùng rác Kim không đọc.</p>
        {field('login', 'Email', { type: 'email', autoComplete: 'off', inputMode: 'email' })}
        {field('password', 'Mật khẩu KimNotes', { type: 'password', autoComplete: 'off' })}
      </>
    ),
    bistro: (
      <>
        <p className="note">Trong Bistro, mở <b>Bếp</b>, chọn đồng bộ giữa các máy rồi chép mã 24 ký tự dán vào đây.</p>
        {field('code', 'Mã đồng bộ', { autoComplete: 'off', placeholder: 'ABCD-EFGH-…' })}
      </>
    ),
    calendar: (
      <>
        <ol className="steps">
          <li>Trên máy tính, mở Google Calendar rồi vào <b>Cài đặt</b>.</li>
          <li>Ở cột trái chọn lịch của bạn, tìm mục <b>Tích hợp lịch</b>.</li>
          <li>Chép <b>Địa chỉ bí mật ở định dạng iCal</b> rồi dán vào đây.</li>
        </ol>
        <p className="note">Lịch Outlook và iCloud cũng được, nếu bạn có địa chỉ iCal. Ai có địa chỉ này đều xem được lịch, nên bạn đừng gửi cho người khác. Lịch công ty chỉ nên thêm khi công ty cho phép.</p>
        {field('url', 'Địa chỉ iCal', { type: 'text', inputMode: 'url', autoComplete: 'off', placeholder: 'https://calendar.google.com/calendar/ical/…' })}
      </>
    ),
  }
  return (
    <Sheet title={app.name} onClose={onClose}>
      {linked && !more ? (
        <div className="gap gap-wide">
          {id === 'calendar'
            ? status!.calendar.map((c) => <div className="row" key={c.id}><b>{c.name}</b><button className="link link-bad" disabled={busy} onClick={() => void drop(c.id)} aria-label={`Ngắt ${c.name}`}>Ngắt</button></div>)
            : <p className="note">{id === 'kimpay' ? 'Đã kết nối trên máy này. Sổ chi tiêu chỉ được mở ra khi bạn hỏi hoặc khi trang chủ xem số đã tiêu hôm nay, rồi bỏ đi ngay.' : (id === 'bistro' ? 'Đã kết nối trên mọi máy của bạn. Kim đọc khi bạn hỏi và để hiện bữa tới ở trang chủ.' : 'Đã kết nối trên mọi máy của bạn. Kim chỉ đọc khi bạn hỏi.')}</p>}
          {id === 'calendar' ? <button className="btn btn-wide" onClick={() => setMore(true)}>Thêm lịch khác</button> : <a className="btn btn-wide" href={app.url} target="_blank" rel="noreferrer">Mở {app.name}</a>}
          {id !== 'calendar' && <button className="btn btn-quiet btn-wide" disabled={busy} onClick={() => void drop()}>Ngắt kết nối</button>}
          {said && <p className="note late" role="alert">{said}</p>}
        </div>
      ) : (
        <form className="gap gap-wide" onSubmit={(e) => { e.preventDefault(); if (!busy) void submit(new FormData(e.currentTarget)) }}>
          {FORM[id]}
          <p className="note late" role="alert">{said}</p>
          <button className="btn btn-wide" disabled={busy}>{busy ? 'Đang kết nối' : 'Kết nối'}</button>
        </form>
      )}
    </Sheet>
  )
}
