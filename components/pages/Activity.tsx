'use client'
import { useApp } from '@/lib/client/app'
import { ago, day, shortDate } from '@/lib/shared/dates'
import { RUN_STATES } from '@/lib/shared/types'
import { ApprovalCard } from '../chat/cards'
import { Empty } from '../ui/bits'

export function Activity() {
  const { ws, go, act, loaded } = useApp()
  const waiting = ws.approvals.filter((a) => a.state === 'waiting')
  const days = [...new Set(ws.activity.map((a) => day(0, a.at)))]
  return (
    <>
      <header className="page-head"><h1>{waiting.length ? 'Chờ bạn duyệt' : 'Kim đã làm gì'}</h1></header>
      {waiting.map((a) => <ApprovalCard key={a.id} approval={a} />)}
      {waiting.length > 0 && ws.activity.length > 0 && <h2 className="big">Kim đã làm gì</h2>}
      {loaded && !waiting.length && !ws.activity.length && <Empty pose="fish" title="Chưa có gì để kể">Mỗi lần Kim thêm việc, ghi nhớ hay soạn thư, bạn sẽ thấy ở đây.</Empty>}
      {days.map((d) => (
        <section key={d}>
          <h2>{shortDate(d)}</h2>
          <ul className="log">
            {ws.activity.filter((a) => day(0, a.at) === d).map((a) => (
              <li key={a.id} data-state={a.state}>
                <div><b>{a.title}</b>{a.detail && <p>{a.detail}</p>}</div>
                <small>{a.state !== 'completed' && RUN_STATES[a.state] + ', '}{ago(a.at)}</small>
                {a.chatId && ws.chats.some((c) => c.id === a.chatId) && <button className="link" onClick={() => go('/c/' + a.chatId)}>Mở cuộc trò chuyện</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {ws.activity.length > 0 && <button className="link" onClick={() => act({ op: 'activity.clear' })}>Xoá nhật ký</button>}
    </>
  )
}
