import { addDays, clock, day, partOfDay } from '../shared/dates'
import type { Workspace } from '../shared/types'
import type { Pose } from '../../components/kim/Kim'

const TET = ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23']
/** Kim dresses up for a few days a year. */
export function season(today: string): Pose | null {
  const md = today.slice(5)
  if (TET.some((t) => today >= addDays(t, -7) && today <= addDays(t, 5))) return 'tet'
  if (md >= '10-28' && md <= '10-31') return 'halloween'
  if (md >= '12-22' && md <= '12-26') return 'winter'
  return null
}

/** What is still open for today, and what was finished today. */
export function todayOf(ws: Workspace, now = Date.now()) {
  const today = day(0, now)
  return {
    open: ws.tasks.filter((t) => !t.done && t.date && t.date <= today),
    done: ws.tasks.filter((t) => t.done && t.doneAt && day(0, t.doneAt) === today),
  }
}

export type Moment = { pose: Pose; line?: string }
/** Something worth a whole picture of Kim. Most of the time there is none, and Kim is simply there. */
export function moment(ws: Workspace, now = Date.now()): Moment | null {
  const today = day(0, now)
  const dressed = season(today)
  if (dressed) return { pose: dressed }
  const night = partOfDay(now) === 'night'
  const { open, done } = todayOf(ws, now)
  if (!open.length && done.length) return { pose: night ? 'sleep' : 'sing', line: done.length === 1 ? 'Việc hôm nay xong rồi. Bạn giỏi quá!' : `Xong cả ${done.length} việc hôm nay rồi. Bạn giỏi quá!` }
  if (open.length || night) return null
  const at = clock(now)
  if (today.slice(5) === '01-01') return { pose: 'crown', line: 'Chúc mừng năm mới, chúc bạn một năm thật nhẹ nhàng.' }
  if (!ws.chats.length) return { pose: 'smile', line: 'Mình là Kim. Kể mình nghe hôm nay của bạn nhé.' }
  if (now - Math.max(...ws.chats.map((c) => c.at)) > 3 * 86_400_000) return { pose: 'bow', line: 'Mấy hôm không gặp, mình nhớ bạn lắm.' }
  if (at >= '11:15' && at < '13:00') return { pose: 'lick', line: 'Đến giờ trưa rồi, bạn ăn gì chưa?' }
  const weekday = new Date(today).getUTCDay()
  if (weekday === 0 && at < '11:00') return { pose: 'towel', line: 'Sáng Chủ nhật, mình vừa tắm xong thơm phức.' }
  if (weekday % 6 === 0 && at >= '14:00' && at < '17:30' && today.slice(5, 7) >= '05' && today.slice(5, 7) <= '08') return { pose: 'pool', line: 'Cuối tuần nóng ghê, hay mình đi bơi nhỉ?' }
  return null
}
