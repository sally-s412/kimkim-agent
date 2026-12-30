'use client'
import { getToolName, isToolUIPart } from 'ai'
import { Copy, FileText, Pencil, RotateCcw, Square, Volume2 } from 'lucide-react'
import { memo, useState } from 'react'
import { textOf, useApp } from '@/lib/client/app'
import type { ApprovalOut, ListOut, MemoryOut, TasksOut } from '@/lib/server/tools'
import type { DocPart, KimMessage } from '@/lib/shared/types'
import { Sheet } from '../ui/bits'
import { EventsCard, LogCard, MealCard, NotesCard, SpendCard } from './app-cards'
import { ApprovalCard, MemoryLine, TaskCard } from './cards'
import { Markdown } from './Markdown'

const DOING: Record<string, string> = {
  add_tasks: 'Kim đang ghi việc', list_tasks: 'Kim đang xem lịch của bạn', update_task: 'Kim đang sửa việc', remove_tasks: 'Kim đang tìm việc cần xoá',
  draft_email: 'Kim đang soạn thư', remember: 'Kim đang ghi nhớ', forget: 'Kim đang tìm trong trí nhớ',
  see_spending: 'Kim đang xem sổ chi tiêu', log_expense: 'Kim đang điền khoản chi', see_meals: 'Kim đang hỏi Bistro', search_notes: 'Kim đang tìm trong ghi chú', see_events: 'Kim đang xem lịch của bạn',
}
type Part = KimMessage['parts'][number]

function ToolPart({ part, live }: { part: Extract<Part, { toolCallId: string }>; live: boolean }) {
  const { ws, loaded } = useApp()
  const name = getToolName(part)
  if (part.state === 'output-error') return <p className="aside aside-bad">Kim chưa làm được bước này. Chưa có gì thay đổi.</p>
  if (part.state !== 'output-available') return live ? <p className="aside doing">{DOING[name] ?? 'Kim đang làm'}</p> : null
  if (name === 'draft_email' || name === 'remove_tasks' || name === 'forget') {
    const a = ws.approvals.find((x) => x.id === (part.output as ApprovalOut).approvalId)
    return a ? <ApprovalCard approval={a} /> : loaded && !live ? null : <p className="aside doing">Kim đang chuẩn bị</p>
  }
  if (name === 'remember') {
    const o = part.output as MemoryOut
    return o.memoryId && o.text ? <MemoryLine id={o.memoryId} text={o.text} /> : null
  }
  if (name === 'add_tasks' || name === 'update_task' || name === 'list_tasks') {
    const o = part.output as TasksOut & ListOut
    return <TaskCard ids={o.taskIds} day={name === 'add_tasks' ? o.day : undefined} />
  }
  const out = part.output as object
  // Why it failed is in Kim's own answer; an empty card would only repeat it.
  if ('failed' in out) return null
  if (name === 'see_spending') return <SpendCard out={out as never} />
  if (name === 'log_expense') return <LogCard out={out as never} />
  if (name === 'see_meals') return <MealCard out={out as never} />
  if (name === 'search_notes') return <NotesCard out={out as never} />
  if (name === 'see_events') return <EventsCard out={out as never} />
  return null
}

export function DocChip({ doc }: { doc: DocPart }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="file" onClick={() => setOpen(true)}><FileText /><span><b>{doc.name}</b><small>{doc.kind}</small></span></button>
      {open && (
        <Sheet title={doc.name} onClose={() => setOpen(false)} tall>
          {doc.truncated && <p className="note">Tài liệu dài, Kim chỉ đọc phần đầu này.</p>}
          <p className="pre doc-text">{doc.text}</p>
        </Sheet>
      )}
    </>
  )
}

type Props = {
  message: KimMessage; live: boolean; last: boolean; locked: boolean; reading: boolean
  onEdit(m: KimMessage): void; onAgain(): void; onRead(m: KimMessage): void
}
export const Message = memo(function Message({ message: m, live, last, locked, reading, onEdit, onAgain, onRead }: Props) {
  const { toast } = useApp()
  const [open, setOpen] = useState(false)
  const text = textOf(m)
  const copy = () => navigator.clipboard.writeText(text).then(() => toast('Đã chép'), () => toast('Trình duyệt không cho chép', { tone: 'bad' }))
  if (m.role === 'user') {
    const files = m.parts.filter((p) => p.type === 'file')
    return (
      <article className="msg msg-you" data-open={open || undefined}>
        <h3 className="sr">Bạn</h3>
        {files.length > 0 && <div className="photos">{files.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.filename ?? 'Ảnh bạn gửi'} /></a>)}</div>}
        {m.parts.map((p, i) => p.type === 'data-doc' && <DocChip key={i} doc={p.data} />)}
        {text && <div className="bubble" onClick={() => getSelection()?.isCollapsed && setOpen((o) => !o)}>{text}</div>}
        {text && (
          <div className="acts">
            <button className="icon" onClick={copy} aria-label="Chép tin nhắn"><Copy /></button>
            {!locked && <button className="icon" onClick={() => onEdit(m)} aria-label="Sửa tin nhắn"><Pencil /></button>}
          </div>
        )}
      </article>
    )
  }
  const used = m.metadata?.remembered
  return (
    <article className="msg msg-kim">
      <h3 className="sr">Kim</h3>
      {m.parts.map((p, i) =>
        p.type === 'text' ? p.text.trim() && <Markdown key={i} text={p.text} />
        : isToolUIPart(p) ? <ToolPart key={p.toolCallId} part={p as never} live={live} />
        : p.type === 'data-doc' ? <DocChip key={i} doc={p.data} />
        : null,
      )}
      {!live && (
        <div className="acts acts-kim">
          {text && <button className="icon" onClick={copy} aria-label="Chép câu trả lời"><Copy /></button>}
          {text && <button className="icon" onClick={() => onRead(m)} aria-label={reading ? 'Dừng đọc' : 'Đọc to'} aria-pressed={reading}>{reading ? <Square /> : <Volume2 />}</button>}
          {last && !locked && <button className="icon" onClick={onAgain} aria-label="Trả lời lại"><RotateCcw /></button>}
          {used && used.length > 0 && <Used texts={used} />}
          {m.metadata?.model && <small className="by">{m.metadata.model}</small>}
        </div>
      )}
    </article>
  )
})
function Used({ texts }: { texts: string[] }) {
  const [open, setOpen] = useState(false)
  const { go } = useApp()
  return (
    <>
      <button className="link" onClick={() => setOpen(true)}>Dùng {texts.length} điều đã nhớ</button>
      {open && (
        <Sheet title="Kim đã dùng những điều này" onClose={() => setOpen(false)}>
          <ul className="plain">{texts.map((t, i) => <li key={i}>{t}</li>)}</ul>
          <button className="btn btn-quiet btn-wide" onClick={() => go('/memory')}>Mở trí nhớ</button>
        </Sheet>
      )}
    </>
  )
}
