'use client'
import { Copy, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useApp } from '@/lib/client/app'
import { day, shortDate } from '@/lib/shared/dates'
import { Sheet } from '../ui/bits'

type House = { ready: boolean; max: number; invites: { email: string; at: number }[]; people: { id: string; email: string; name: string; at: number }[] }
const NO: Record<string, string> = {
  known: 'Email này đã có trong danh sách rồi.', bad: 'Email này chưa đúng, bạn xem lại nhé.',
  full: 'Danh sách đã đầy. Bạn gỡ bớt một người rồi mời tiếp nhé.',
}
/** The owner's list of who may live here. It shows names, never what anyone keeps. */
export function People() {
  const { toast } = useApp()
  const [house, setHouse] = useState<House | null>(null)
  const [email, setEmail] = useState('')
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState<House['people'][number] | null>(null)
  useEffect(() => { void api<House>('/api/people').then(setHouse, () => {}) }, [])
  if (!house) return null
  const letter = () => `Mời bạn dùng KimKim, trợ lý riêng của bạn: ${location.origin}\nBạn bấm “Đăng nhập bằng Google” và chọn đúng email mình đã mời nhé.`
  const copy = () => navigator.clipboard.writeText(letter()).then(() => toast('Đã chép lời mời, bạn dán vào tin nhắn nhé'), () => toast('Chưa chép được', { tone: 'bad' }))
  const invite = async () => {
    if (!email.trim() || busy) return
    setBusy(true)
    setSaid('')
    try {
      setHouse(await api<House>('/api/people', { json: { email } }))
      setEmail('')
      toast('Đã mời. Bạn gửi lời mời cho họ nhé', { action: { label: 'Chép', run: () => void copy() } })
    } catch (e) { setSaid(NO[(e as Error).message] ?? 'Chưa mời được, bạn thử lại nhé.') }
    setBusy(false)
  }
  const drop = async (query: string, done: string) => {
    try { setHouse(await api<House>('/api/people?' + query, { method: 'DELETE' })); toast(done) } catch { toast('Chưa gỡ được, thử lại nhé', { tone: 'bad' }) }
  }
  return (
    <section className="people">
      <h2>Mọi người</h2>
      <p className="note">Mỗi người có tài khoản, dữ liệu và kết nối AI riêng. Bạn không xem được của họ, họ cũng không xem được của bạn.</p>
      {!house.ready && <p className="note">Cần bật đăng nhập Google trên máy chủ trước, vì mọi người vào bằng Google.</p>}
      {house.people.map((p) => <div className="row" key={p.id}><span><b>{p.name}</b><small>{p.email}, vào {shortDate(day(0, p.at)).toLowerCase()}</small></span><button className="link link-bad" aria-label={'Gỡ ' + p.name} onClick={() => setLeaving(p)}>Gỡ</button></div>)}
      {house.invites.map((i) => <div className="row" key={i.email}><span><b>{i.email}</b><small>Đã mời, chưa vào</small></span><button className="link" aria-label={'Huỷ lời mời ' + i.email} onClick={() => void drop('email=' + encodeURIComponent(i.email), 'Đã huỷ lời mời')}>Huỷ</button></div>)}
      {house.ready && (
        <form className="form invite" onSubmit={(e) => { e.preventDefault(); void invite() }}>
          <label>Email Google của người bạn muốn mời<input className="field" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ten@gmail.com" /></label>
          {said && <p className="note late" role="alert">{said}</p>}
          <button className="btn" disabled={!email.trim() || busy}><UserPlus />Mời</button>
          {house.invites.length > 0 && <button type="button" className="link" onClick={copy}><Copy />Chép lời mời để gửi</button>}
        </form>
      )}
      {leaving && (
        <Sheet title={`Gỡ ${leaving.name}?`} onClose={() => setLeaving(null)}>
          <p className="note">Tài khoản này đóng lại và toàn bộ dữ liệu của {leaving.name} trong KimKim bị xoá: việc, trí nhớ, trò chuyện, ảnh và các kết nối. Không lấy lại được.</p>
          <button className="btn btn-bad btn-wide" onClick={async () => { const p = leaving; setLeaving(null); await drop('id=' + p.id, `Đã gỡ ${p.name}`) }}>Gỡ và xoá dữ liệu</button>
        </Sheet>
      )}
    </section>
  )
}
