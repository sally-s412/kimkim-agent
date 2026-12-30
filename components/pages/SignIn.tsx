'use client'
import { startAuthentication } from '@simplewebauthn/browser'
import { ArrowRight, ScanFace } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, useApp } from '@/lib/client/app'
import { OWNER } from '@/lib/client/greeting'
import { clock, partOfDay } from '@/lib/shared/dates'
import { Kim, type KimHandle, type Mood } from '../kim/Kim'

export function SignIn() {
  const { gate, signIn } = useApp()
  const [code, setCode] = useState('')
  const [said, setSaid] = useState('')
  const [mood, setMood] = useState<Mood>('idle')
  const [busy, setBusy] = useState(false)
  const [part, setPart] = useState('morning')
  const kim = useRef<KimHandle>(null)
  useEffect(() => setPart(partOfDay()), [])
  const welcome = () => { setMood('success'); setTimeout(signIn, 420) }
  const enter = async () => {
    if (!code || busy) return
    setBusy(true)
    const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: code }) }).catch(() => null)
    setBusy(false)
    if (r?.ok) return welcome()
    const body = await r?.json().catch(() => null)
    setMood('skeptical')
    setCode('')
    setSaid(!r ? 'Không có mạng. Thử lại nhé.' : body?.error === 'locked' ? `Sai nhiều lần quá. Đợi tới ${clock(body.until)} rồi thử lại.` : 'Mật mã chưa đúng. Kim đang nhìn đấy.')
  }
  const face = async () => {
    try {
      const options = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/api/auth/passkey?step=login-options', { method: 'POST' })
      await api('/api/auth/passkey?step=login', { json: await startAuthentication({ optionsJSON: options }) })
      welcome()
    } catch (e) {
      if ((e as Error).name !== 'NotAllowedError') setSaid('Chưa nhận ra bạn. Dùng mật mã nhé.')
    }
  }
  return (
    <main className="signin studio" data-part={part}>
      <div className="hello">
        <h1>{gate.ready ? `${OWNER} phải không?` : 'Còn một bước nữa'}</h1>
        <p role="status">{said || (gate.ready ? 'Mở cửa là Kim ra ngay.' : gate.storage ? 'Đặt biến KIM_PASSCODE (ít nhất 8 ký tự) trong cài đặt dự án trên Vercel rồi triển khai lại. Chỉ làm một lần.' : 'Kho dữ liệu chưa được nối với dự án trên Vercel.')}</p>
      </div>
      <button className="stage-kim" onClick={() => kim.current?.react()} aria-label="Chạm vào Kim"><Kim ref={kim} mood={mood} follow /></button>
      {gate.ready && (
        <form className="dock" onSubmit={(e) => { e.preventDefault(); void enter() }}>
          <div className="dock-in">
            {gate.passkey && <button type="button" className="btn btn-wide" onClick={face}><ScanFace />Mở bằng khuôn mặt hoặc vân tay</button>}
            <input type="text" name="username" autoComplete="username" value="kimkim" readOnly hidden />
            <div className="passcode">
              <input type="password" autoComplete="current-password" aria-label="Mật mã" placeholder="Mật mã" value={code} onChange={(e) => { setCode(e.target.value); setMood(e.target.value ? 'curious' : 'idle') }} />
              <button className="go" aria-label="Mở cửa" disabled={!code || busy}><ArrowRight /></button>
            </div>
          </div>
        </form>
      )}
    </main>
  )
}
