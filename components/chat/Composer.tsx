'use client'
import { ArrowUp, AudioLines, ChevronDown, FileText, Mic, Plus, Square, X } from 'lucide-react'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useApp } from '@/lib/client/app'
import { ACCEPT, AttachError, readAttachment, type Attachment } from '@/lib/client/attach'
import { canListen, hear } from '@/lib/client/speech'
import { EFFORTS } from '@/lib/shared/choice'
import { ModelMenu, PlusMenu, useChoice } from './menus'

export type ComposerHandle = { focus(): void; pick(): void; add(files: Iterable<File>): void }
type Props = {
  ref?: Ref<ComposerHandle>
  value: string; onChange(v: string): void
  files: Attachment[]; setFiles(f: (old: Attachment[]) => Attachment[]): void
  busy: boolean; sending: boolean; editing: boolean; temporary: boolean; placeholder: string
  onSend(): void; onStop(): void; onVoice(): void; onCancelEdit(): void
  onFocus?(focused: boolean): void; onListening?(on: boolean): void; onSound?(): void
}
export function Composer(p: Props) {
  const { toast, ai } = useApp()
  const choice = useChoice()
  const [menu, setMenu] = useState<{ kind: 'plus' | 'model'; at: DOMRect } | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const session = useRef<ReturnType<typeof hear> | null>(null)
  const [listening, setListening] = useState<'off' | 'opening' | 'on'>('off')
  const [reading, setReading] = useState(0)
  const [voice, setVoice] = useState(false)
  useEffect(() => { setVoice(canListen()) }, [])
  useEffect(() => () => session.current?.cancel(), [])
  useLayoutEffect(() => {
    const t = area.current!
    t.style.height = '0'
    t.style.height = Math.min(t.scrollHeight, Math.round(window.innerHeight * 0.34)) + 'px'
  }, [p.value])

  const add = async (list: Iterable<File>) => {
    for (const f of [...list].slice(0, 5)) {
      setReading((n) => n + 1)
      try {
        const a = await readAttachment(f)
        p.setFiles((old) => {
          if (old.length >= 5) { toast('Mỗi tin nhắn tối đa 5 tệp', { tone: 'bad' }); return old }
          return [...old, a]
        })
      } catch (e) {
        toast(e instanceof AttachError ? e.message : 'Không đọc được tệp này', { tone: 'bad' })
      } finally {
        setReading((n) => n - 1)
      }
    }
  }
  useImperativeHandle(p.ref, () => ({ focus: () => area.current?.focus(), pick: () => picker.current?.click(), add }))

  const choose = (kind: 'file' | 'photo' | 'camera') => {
    const i = picker.current!
    setMenu(null)
    i.accept = kind === 'file' ? ACCEPT : 'image/*'
    i.toggleAttribute('capture', kind === 'camera')
    i.click()
  }
  const dictate = () => {
    if (listening !== 'off') return session.current?.stop()
    const before = p.value ? p.value.trimEnd() + ' ' : ''
    setListening('opening')
    session.current = hear({
      start: () => { setListening('on'); p.onListening?.(true) },
      sound: () => p.onSound?.(),
      words: (w) => p.onChange(before + w),
      end: (_, err) => {
        setListening('off')
        p.onListening?.(false)
        if (err === 'denied') toast('Hãy cho phép micro trong cài đặt trình duyệt', { tone: 'bad' })
        else if (err === 'unavailable') toast('Máy này chưa nghe được ở đây. Bạn dùng nút micro trên bàn phím nhé', { tone: 'bad' })
        else area.current?.focus()
      },
    })
  }
  const full = p.value.trim() !== '' || p.files.length > 0
  return (
    <>
    <form
      className={'composer' + (listening === 'on' ? ' composer-hearing' : '')}
      onSubmit={(e) => { e.preventDefault(); if (full && !reading && !p.busy && !p.sending) p.onSend() }}
    >
      {p.editing && <div className="editing"><span>Đang sửa tin nhắn</span><button type="button" className="link" onClick={p.onCancelEdit}>Huỷ</button></div>}
      {(p.files.length > 0 || reading > 0) && (
        <ul className="attached">
          {p.files.map((f) => (
            <li key={f.id}>
              {f.type === 'image' ? <img src={f.preview} alt={f.name} /> : <span className="file"><FileText /><span><b>{f.name}</b><small>{f.doc.kind}</small></span></span>}
              <button type="button" aria-label={'Bỏ ' + f.name} onClick={() => p.setFiles((o) => o.filter((x) => x.id !== f.id))}><X /></button>
            </li>
          ))}
          {reading > 0 && <li className="file file-reading" role="status">Đang đọc tệp</li>}
        </ul>
      )}
      <input ref={picker} type="file" hidden multiple accept={ACCEPT} aria-label="Chọn tệp" onChange={(e) => { void add(e.target.files ?? []); e.target.value = '' }} />
      <textarea
          ref={area} rows={1} value={p.value} maxLength={24_000} aria-label="Nhắn cho Kim" enterKeyHint="send" autoComplete="off"
          placeholder={listening === 'on' ? 'Kim đang nghe' : p.placeholder}
          onChange={(e) => p.onChange(e.target.value)}
          onFocus={() => p.onFocus?.(true)} onBlur={() => p.onFocus?.(false)}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void add(e.clipboardData.files) } }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); e.currentTarget.form!.requestSubmit() }
            if (e.key === 'Escape' && p.editing) p.onCancelEdit()
          }}
        />
      <div className="composer-row">
        <button type="button" className="icon" aria-label="Thêm tệp, plugin và phong cách" aria-haspopup="dialog" onClick={(e) => setMenu({ kind: 'plus', at: e.currentTarget.getBoundingClientRect() })}><Plus /></button>
        <i />
        {ai?.connected && (
          <button type="button" className="model" aria-haspopup="dialog" aria-label={`Mô hình: ${choice.name}${choice.effort ? ', mức ' + EFFORTS[choice.effort] : ''}`} onClick={(e) => setMenu({ kind: 'model', at: e.currentTarget.getBoundingClientRect() })}>
            <span>{choice.name}</span>{choice.effort && <small>{EFFORTS[choice.effort]}</small>}<ChevronDown />
          </button>
        )}
        {voice && (!full || listening !== 'off') && !p.busy && (
          <button type="button" className={'icon' + (listening === 'on' ? ' icon-live' : '')} aria-pressed={listening !== 'off'} aria-label={listening === 'off' ? 'Đọc để nhập chữ' : 'Dừng nghe'} onClick={dictate}><Mic /></button>
        )}
        {p.busy ? <button type="button" className="go" aria-label="Dừng" onClick={p.onStop}><Square className="solid" /></button>
          : full ? <button className="go" aria-label="Gửi" disabled={reading > 0 || p.sending}><ArrowUp /></button>
          : <button type="button" className="go" aria-label="Trò chuyện bằng giọng nói" onClick={p.onVoice}><AudioLines /></button>}
      </div>
    </form>
      {menu?.kind === 'plus' && <PlusMenu at={menu.at} temporary={p.temporary} onClose={() => setMenu(null)} onPick={choose} />}
      {menu?.kind === 'model' && <ModelMenu at={menu.at} onClose={() => setMenu(null)} />}
    </>
  )
}
