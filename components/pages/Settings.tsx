'use client'
import { startRegistration } from '@simplewebauthn/browser'
import { useEffect, useState } from 'react'
import { api, useApp, type Theme } from '@/lib/client/app'
import { saveFile } from '@/lib/client/calendar'
import { canSpeak } from '@/lib/client/speech'
import { day, shortDate } from '@/lib/shared/dates'
import type { ChatDoc } from '@/lib/shared/types'
import { ConnectButton } from '../chat/ChatPage'
import { KimPose } from '../kim/Kim'
import { Sheet, Switch } from '../ui/bits'
import { GoogleButton } from '../ui/GoogleButton'
import { People } from './People'

type Key = { id: string; name: string; at: number }
export function Settings() {
  const { theme, setTheme, ws, act, ai, refreshAi, toast, space, signOut, me, rename } = useApp()
  const [keys, setKeys] = useState<Key[] | null>(null)
  const [google, setGoogle] = useState<{ ready: boolean; email: string | null } | null>(null)
  const [canKey, setCanKey] = useState(false)
  const [install, setInstall] = useState<'done' | 'ios' | 'other'>('done')
  const [sure, setSure] = useState<'ai' | 'out' | 'gone' | null>(null)
  const [name, setName] = useState(me.name)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    void refreshAi(true)
    void api<Key[]>('/api/auth/passkey').then(setKeys, () => {})
    void api<{ ready: boolean; email: string | null }>('/api/auth/google').then(setGoogle, () => {})
    setCanKey('PublicKeyCredential' in window)
    if (!matchMedia('(display-mode: standalone)').matches) setInstall(/iPhone|iPad/.test(navigator.userAgent) ? 'ios' : 'other')
  }, [refreshAi])
  const addKey = async () => {
    try {
      const options = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>('/api/auth/passkey?step=add-options', { method: 'POST' })
      await api('/api/auth/passkey?step=add', { json: await startRegistration({ optionsJSON: options }) })
      setKeys(await api<Key[]>('/api/auth/passkey'))
      localStorage.setItem('kim-face', '1')
      toast('Lần sau bạn mở bằng khuôn mặt hoặc vân tay')
    } catch (e) {
      if ((e as Error).name !== 'NotAllowedError') toast('Chưa thêm được, thử lại nhé', { tone: 'bad' })
    }
  }
  const backup = async () => {
    setSaving(true)
    try {
      const chats: ChatDoc[] = []
      for (const c of ws.chats) chats.push(await api<ChatDoc>(`/api/chats/${c.id}?space=${space}`))
      await saveFile(`kimkim-${space}-${day()}.json`, 'application/json', JSON.stringify({ workspace: ws, chats }, null, 1))
    } catch { toast('Chưa tải đủ dữ liệu, thử lại khi có mạng', { tone: 'bad' }) }
    setSaving(false)
  }
  const saveName = async () => {
    const n = name.trim()
    if (!n || n === me.name) return setName(me.name)
    try { await rename(n); toast('Kim nhớ tên bạn rồi') } catch { setName(me.name); toast('Chưa lưu được tên này, thử lại nhé', { tone: 'bad' }) }
  }
  const q = ai?.quota
  return (
    <>
      <header className="page-head"><h1>Cài đặt</h1></header>
      <section>
        <h2>Bạn</h2>
        <form className="form invite" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur() }}>
          <label>Kim gọi bạn là<input className="field" value={name} maxLength={40} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onBlur={() => void saveName()} /></label>
        </form>
      </section>
      <section>
        <h2>Giao diện</h2>
        <div className="seg" role="radiogroup" aria-label="Giao diện">
          {([['system', 'Theo máy'], ['light', 'Sáng'], ['dark', 'Tối']] as [Theme, string][]).map(([t, l]) => <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}>{l}</button>)}
        </div>
        <Switch on={ws.settings.readAloud} set={(readAloud) => { if (readAloud && !canSpeak()) return toast('Máy này không đọc được', { tone: 'bad' }); act({ op: 'settings', readAloud }) }} label="Đọc to câu trả lời" />
      </section>

      <section>
        <h2>Bộ não của Kim</h2>
        {ai && !ai.connected ? (
          <div className="gap"><p className="note">Chưa kết nối. Bạn chỉ cần đăng nhập tài khoản OpenRouter miễn phí một lần.</p><ConnectButton /></div>
        ) : (
          <>
            <div className="row">
              <span>
                <b>{!q ? 'Đã kết nối' : !q.ok ? (q.reason === 'revoked' ? 'Kết nối đã hết hiệu lực' : 'Chưa kiểm tra được hạn mức') : q.remaining !== null ? `Còn ${q.remaining}${q.limit ? '/' + q.limit : ''} lượt hôm nay` : 'Đã kết nối'}</b>
                <small>Chỉ dùng mô hình có giá bằng 0. Lượt mới lúc 7 giờ sáng.{q?.ok && q.expiresAt ? ` Kết nối lại trước ${shortDate(q.expiresAt.slice(0, 10))}.` : ''}</small>
              </span>
            </div>
            {q && !q.ok && q.reason === 'revoked' && <ConnectButton label="Kết nối lại" />}
            <Switch on={!ai?.allowTraining} label="Chỉ dùng mô hình không giữ nội dung" hint="Riêng tư nhất nhưng còn rất ít mô hình, dễ bận. Tắt đi thì dùng được tất cả, đổi lại nhà cung cấp có thể lưu nội dung và dùng để huấn luyện."
              set={async (strict) => { await api('/api/connect', { method: 'PATCH', json: { allowTraining: !strict } }).catch(() => toast('Chưa lưu được', { tone: 'bad' })); void refreshAi() }} />
            {ai?.source === 'account' && <button className="link link-bad" onClick={() => setSure('ai')}>Ngắt kết nối</button>}
          </>
        )}
      </section>

      <section>
        <h2>Đăng nhập</h2>
        {google?.email && <div className="row"><span><b>Google</b><small>{google.email}</small></span>{me.owner && <button className="link" onClick={async () => { try { await api('/api/auth/google', { method: 'DELETE' }); setGoogle({ ...google, email: null }); toast('Đã gỡ Google. Bạn vẫn vào được bằng mật mã.') } catch { toast('Chưa gỡ được, thử lại nhé', { tone: 'bad' }) } }}>Gỡ</button>}</div>}
        {me.owner && google?.ready && !google.email && <div className="link-google"><p className="note">Liên kết một lần, sau đó bạn vào KimKim bằng Google mà không cần gõ mật mã. Chỉ đúng tài khoản này mở được dữ liệu của bạn.</p><GoogleButton link label="Liên kết tài khoản Google" /></div>}
        {keys?.map((k) => <div className="row" key={k.id}><span><b>{k.name}</b><small>Thêm {shortDate(day(0, k.at))}</small></span><button className="link" onClick={async () => { await api('/api/auth/passkey?id=' + encodeURIComponent(k.id), { method: 'DELETE' }); setKeys(keys.filter((x) => x.id !== k.id)) }}>Gỡ</button></div>)}
        {canKey && <button className="row" onClick={addKey}><span><b>Mở bằng khuôn mặt hoặc vân tay</b><small>Thêm thiết bị này để mở nhanh hơn</small></span></button>}
        <button className="row" onClick={() => void signOut()}><b>Đăng xuất</b></button>
        <button className="row row-bad" onClick={() => setSure('out')}><b>Đăng xuất mọi thiết bị</b></button>
      </section>

      <section>
        <h2>Dữ liệu</h2>
        <button className="row" onClick={backup} disabled={saving}><span><b>{saving ? 'Đang gom dữ liệu' : 'Tải bản sao'}</b><small>Việc, trí nhớ và các cuộc trò chuyện của không gian đang mở</small></span></button>
        {!me.owner && <>
          <p className="note">Dữ liệu của bạn được để riêng, không ai xem được từ trong KimKim. Kho chứa do người mời bạn quản lý.</p>
          <button className="row row-bad" onClick={() => setSure('gone')}><b>Xoá tài khoản</b></button>
        </>}
      </section>

      {me.owner && <People />}

      {install !== 'done' && (
        <section className="install">
          <KimPose pose="run" />
          <div><h2>Đưa Kim ra màn hình chính</h2><p className="note">{install === 'ios' ? 'Trong Safari, bấm nút Chia sẻ rồi chọn “Thêm vào MH chính”.' : 'Trong menu trình duyệt, chọn “Cài đặt KimKim” hoặc “Thêm vào Dock”.'}</p></div>
        </section>
      )}
      {sure && (
        <Sheet title={sure === 'ai' ? 'Ngắt kết nối bộ não?' : sure === 'gone' ? 'Xoá tài khoản?' : 'Đăng xuất mọi thiết bị?'} onClose={() => setSure(null)}>
          <p className="note">{sure === 'ai' ? 'Kim sẽ không trò chuyện được cho tới khi bạn kết nối lại. Dữ liệu vẫn còn nguyên.' : sure === 'gone' ? 'Toàn bộ việc, trí nhớ, trò chuyện, ảnh và kết nối của bạn trong KimKim bị xoá, không lấy lại được. Bạn nên tải bản sao trước.' : 'Bạn sẽ phải đăng nhập lại trên từng thiết bị.'}</p>
          <button className="btn btn-bad btn-wide" onClick={async () => { if (sure === 'out') return signOut(true); if (sure === 'gone') { try { await api('/api/me', { method: 'DELETE' }) } catch { setSure(null); return toast('Chưa xoá được, thử lại nhé', { tone: 'bad' }) } return signOut(false, true) } await api('/api/connect', { method: 'DELETE' }).catch(() => {}); setSure(null); void refreshAi() }}>{sure === 'ai' ? 'Ngắt kết nối' : sure === 'gone' ? 'Xoá tài khoản và dữ liệu' : 'Đăng xuất tất cả'}</button>
        </Sheet>
      )}
    </>
  )
}
