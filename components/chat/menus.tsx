'use client'
import { Camera, Check, File, Image as Photo } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useApp } from '@/lib/client/app'
import { EFFORTS, modelName, PLUGINS, STYLES, type Effort, type ModelInfo, type Plugin, type Style } from '@/lib/shared/choice'
import { Sheet, Switch } from '../ui/bits'

let known: ModelInfo[] | null = null
/** Today's verified free models. Asked once per visit. */
export function useModels() {
  const { ai } = useApp()
  const [models, setModels] = useState(known)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (known || !ai?.connected) return
    let on = true
    api<ModelInfo[]>('/api/connect?models').then((m) => { known = m; if (on) setModels(m) }, () => on && setFailed(true))
    return () => { on = false }
  }, [ai?.connected])
  return { models, failed }
}
/** What will really be used: a model that is no longer free quietly gives way to Kim's pick. */
export function useChoice() {
  const { ws } = useApp()
  const { models, failed } = useModels()
  const picked = ws.settings.model ? models?.find((m) => m.id === ws.settings.model) : undefined
  const model = ws.settings.model && (picked || !models) ? ws.settings.model : ''
  const levels = (picked ?? (model ? undefined : models?.[0]))?.levels ?? []
  const want = ws.settings.effort ?? 'low'
  const effort: Effort | null = !levels.length ? null : levels.includes(want) ? want : want === 'medium' ? 'high' : levels[0]
  return { models, failed, model, levels, effort, name: model ? (picked?.name ?? modelName(model)) : 'Tự chọn' }
}

export function ModelMenu({ at, onClose }: { at: DOMRect; onClose(): void }) {
  const { act, ai, refreshAi } = useApp()
  useEffect(() => { void refreshAi(true) }, [refreshAi])
  const { models, failed, model, levels, effort } = useChoice()
  const pick = (id: string) => act({ op: 'settings', model: id })
  const q = ai?.quota
  const row = (id: string, name: string, hint: string) => (
    <button key={id} role="radio" aria-checked={model === id} className="pick" onClick={() => pick(id)}><span><b>{name}</b><small>{hint}</small></span>{model === id && <Check />}</button>
  )
  return (
    <Sheet title="Mô hình" at={at} onClose={onClose}>
      {levels.length > 0 && (
        <section className="effort">
          <h3 id="effort">Mức suy nghĩ</h3>
          <div className="seg" role="radiogroup" aria-labelledby="effort">
            {levels.map((l) => <button key={l} role="radio" aria-checked={effort === l} onClick={() => act({ op: 'settings', effort: l })}>{EFFORTS[l]}</button>)}
          </div>
          <p>{effort === 'low' ? 'Trả lời ngay, hợp với chuyện hằng ngày.' : effort === 'medium' ? 'Nghĩ thêm một chút trước khi trả lời.' : 'Nghĩ lâu hơn cho việc khó, có thể mất vài chục giây.'}</p>
        </section>
      )}
      <div role="radiogroup" aria-label="Mô hình" className="picks">
        {row('', 'Tự chọn', 'Kim lấy mô hình tốt nhất đang rảnh')}
        {models?.map((m) => row(m.id, m.name, [m.maker, m.vision ? 'xem được ảnh' : ''].filter(Boolean).join(', ')))}
        {!models && <p className="note" role="status">{failed ? 'Chưa tải được danh sách. Kim vẫn tự chọn được.' : 'Đang tải danh sách'}</p>}
      </div>
      <p className="fine">Tất cả đều miễn phí.{q?.ok && q.remaining !== null ? ` Hôm nay còn ${q.remaining}${q.limit ? '/' + q.limit : ''} lượt.` : ''} Nếu mô hình bạn chọn đang bận, Kim nhờ mô hình khác và ghi tên dưới câu trả lời.</p>
    </Sheet>
  )
}

export function PlusMenu({ at, onClose, onPick, temporary }: { at: DOMRect; onClose(): void; onPick(kind: 'file' | 'photo' | 'camera'): void; temporary: boolean }) {
  const { act, ws } = useApp()
  const { off = [], style = 'natural', memory } = ws.settings
  const on = (p: Plugin) => (p === 'memory' ? memory : true) && !off.includes(p)
  const flip = (p: Plugin, v: boolean) => {
    const rest = off.filter((x) => x !== p)
    act(p === 'memory' ? { op: 'settings', memory: v, off: rest } : { op: 'settings', off: v ? rest : [...rest, p] })
  }
  return (
    <Sheet title="Thêm vào cuộc trò chuyện" at={at} onClose={onClose}>
      <div className="tiles">
        <button onClick={() => onPick('file')}><File />Tệp</button>
        <button onClick={() => onPick('photo')}><Photo />Ảnh</button>
        <button onClick={() => onPick('camera')}><Camera />Chụp</button>
      </div>
      <h3>Plugin</h3>
      {temporary ? <p className="note">Trò chuyện tạm không dùng plugin nào.</p>
        : (Object.keys(PLUGINS) as Plugin[]).map((p) => <Switch key={p} on={on(p)} set={(v) => flip(p, v)} label={PLUGINS[p][0]} hint={PLUGINS[p][1]} />)}
      <h3 id="style">Phong cách trả lời</h3>
      <div className="chips" role="radiogroup" aria-labelledby="style">
        {(Object.keys(STYLES) as Style[]).map((s) => <button key={s} className="chip" role="radio" aria-checked={style === s} onClick={() => act({ op: 'settings', style: s })}>{STYLES[s][0]}</button>)}
      </div>
    </Sheet>
  )
}
