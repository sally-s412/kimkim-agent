'use client'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '@/lib/client/app'
import { MEMORY_KINDS, SPACES, uid, type Memory as Item, type MemoryKind } from '@/lib/shared/types'
import { KimPose } from '../kim/Kim'
import { Empty, Sheet, Switch } from '../ui/bits'

export function Memory() {
  const { ws, act, space, toast, loaded } = useApp()
  const [edit, setEdit] = useState<Item | null>(null)
  const [wipe, setWipe] = useState(false)
  const kinds = (Object.keys(MEMORY_KINDS) as MemoryKind[]).filter((k) => ws.memories.some((m) => m.kind === k))
  return (
    <>
      <header className="page-head">
        <h1>Kim nhớ gì về bạn</h1>
        <button className="icon" aria-label="Thêm điều cần nhớ" onClick={() => setEdit({ id: '', kind: 'profile', text: '', at: 0 })}><Plus /></button>
      </header>
      <Switch on={ws.settings.memory} set={(memory) => act({ op: 'settings', memory })} label="Cho Kim ghi nhớ"
        hint={`Chỉ trong không gian ${SPACES[space]}. Mỗi câu hỏi chỉ gửi kèm những điều có liên quan.`} />
      {loaded && !ws.memories.length && <Empty pose="tilt" title="Chưa có gì trong đầu">Kể cho Kim nghe về bạn, hoặc thêm bằng nút dấu cộng ở trên.</Empty>}
      <div className={ws.settings.memory ? '' : 'muted'}>
        {kinds.map((k) => (
          <section key={k}>
            <h2>{MEMORY_KINDS[k]}</h2>
            <ul className="lines">{ws.memories.filter((m) => m.kind === k).map((m) => <li key={m.id}><button onClick={() => setEdit(m)}>{m.text}</button></li>)}</ul>
          </section>
        ))}
      </div>
      {ws.memories.length > 0 && <button className="link link-bad" onClick={() => setWipe(true)}>Quên tất cả</button>}
      {wipe && (
        <Sheet title={`Quên cả ${ws.memories.length} điều?`} onClose={() => setWipe(false)}>
          <KimPose pose="beg" /><p className="note">Kim sẽ không còn biết những điều này. Không lấy lại được.</p>
          <button className="btn btn-bad btn-wide" onClick={() => { for (let i = 0; i < ws.memories.length; i += 100) act(...ws.memories.slice(i, i + 100).map((m) => ({ op: 'memory.remove' as const, id: m.id }))); setWipe(false); toast('Kim đã quên hết') }}>Quên tất cả</button>
        </Sheet>
      )}
      {edit && (
        <Sheet title={edit.id ? 'Sửa điều Kim nhớ' : 'Dặn Kim nhớ'} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const text = edit.text.trim(); if (!text) return; act({ op: 'memory.put', memory: { ...edit, id: edit.id || uid(), text, at: Date.now() } }); setEdit(null) }}>
            <textarea className="field" rows={3} maxLength={600} autoFocus={!edit.id} aria-label="Nội dung" placeholder="Ví dụ: Mình không họp trước 9 giờ" value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
            <div className="chips" role="group" aria-label="Loại">{(Object.keys(MEMORY_KINDS) as MemoryKind[]).map((k) => <button type="button" key={k} className="chip" aria-pressed={edit.kind === k} onClick={() => setEdit({ ...edit, kind: k })}>{MEMORY_KINDS[k]}</button>)}</div>
            <button className="btn btn-wide" disabled={!edit.text.trim()}>Lưu</button>
            {edit.id && <button type="button" className="btn btn-quiet btn-wide" onClick={() => { const old = edit; act({ op: 'memory.remove', id: edit.id }); setEdit(null); toast('Kim đã quên', { action: { label: 'Hoàn tác', run: () => act({ op: 'memory.put', memory: ws.memories.find((m) => m.id === old.id) ?? old }) } }) }}>Quên điều này</button>}
          </form>
        </Sheet>
      )}
    </>
  )
}
