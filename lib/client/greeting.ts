import { addDays, clashes, clock, day, minutesOf, partOfDay, rank, shortDate } from '../shared/dates'
import type { Workspace } from '../shared/types'
import { moment } from './moment'

export type Hint = { icon: 'plan' | 'mail' | 'chat' | 'doc'; text: string } & ({ say: string } | { go: string })

/** Kim's opening line. It only ever mentions things that are really there. */
export function greeting(ws: Workspace, called: string, now = Date.now()): { title: string; line: string } {
  const part = partOfDay(now)
  const today = day(0, now)
  const name = called.replaceAll(' ', '\u00a0')
  const title =
    part === 'morning' ? `Chào\u00a0buổi\u00a0sáng, ${name}` : part === 'noon' ? `Chào ${name}` : part === 'evening' ? `Tối rồi, ${name}` : `Khuya rồi, ${name}`
  const open = ws.tasks.filter((t) => !t.done)
  const waiting = ws.approvals.filter((a) => a.state === 'waiting')
  const due = rank(open.filter((t) => t.date === today), today)
  const late = open.filter((t) => t.date && t.date < today)
  const soon = due.filter((t) => t.time && minutesOf(t.time) >= minutesOf(clock(now))).sort((a, b) => a.time.localeCompare(b.time))[0]
  const clash = clashes(open.filter((t) => t.date === today))[0]
  if (waiting.length) return { title, line: waiting.length === 1 ? 'Có một việc đang chờ bạn duyệt, bạn xem giúp mình nhé.' : `Có ${waiting.length} việc đang chờ bạn duyệt, bạn xem giúp mình nhé.` }
  if (clash) return { title, line: `“${clash[0].title}” và “${clash[1].title}” đang trùng giờ, mình dời giúp bạn nhé?` }
  // The card below already names each task, so Kim only says what it cannot.
  const left = soon ? minutesOf(soon.time) - minutesOf(clock(now)) : 0
  if (soon && left <= 90) return { title, line: left < 1 ? `Đến giờ “${soon.title}” rồi.` : `Còn ${left} phút nữa là tới “${soon.title}”.` }
  if (late.length) return { title, line: late.length === 1 ? 'Có một việc quá hạn, mình cùng xem lại nhé.' : `Có ${late.length} việc quá hạn, mình cùng xem lại nhé.` }
  if (due.length) return { title, line: due.length === 1 ? 'Hôm nay bạn chỉ có một việc thôi.' : `Hôm nay bạn có ${due.length} việc, mình làm từng cái một nhé.` }
  const event = moment(ws, now)
  if (event?.line) return { title, line: event.line }
  const next = open.filter((t) => t.date > today && t.date <= addDays(today, 3)).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (next) return { title, line: `Hôm nay bạn thảnh thơi. ${shortDate(next.date, today)} có “${next.title}”.` }
  return {
    title,
    line: part === 'night' ? 'Muộn rồi, bạn nhớ nghỉ sớm nhé.' : 'Hôm nay mình bắt đầu từ đâu nhỉ?',
  }
}
export function hints(ws: Workspace, now = Date.now()): Hint[] {
  const part = partOfDay(now)
  const out: Hint[] = []
  const mail = ws.approvals.find((a) => a.state === 'waiting' && a.kind === 'email')
  if (mail?.kind === 'email') out.push(mail.chatId ? { icon: 'mail', text: `Xem lại email “${mail.subject || 'chưa có tiêu đề'}”`, go: '/c/' + mail.chatId } : { icon: 'mail', text: 'Xem email đang chờ', go: '/activity' })
  if (part === 'evening' || part === 'night') out.push({ icon: 'plan', text: 'Lên lịch cho ngày mai', say: 'Giúp mình lên lịch ngày mai. ' })
  else out.push({ icon: 'plan', text: 'Sắp xếp ngày hôm nay', say: 'Hôm nay mình cần: ' })
  const last = ws.chats.filter((c) => !c.archived).sort((a, b) => b.at - a.at)[0]
  if (last && now - last.at < 3 * 86_400_000) out.push({ icon: 'chat', text: `Tiếp tục “${last.title}”`, go: '/c/' + last.id })
  if (out.length < 3) out.push({ icon: 'mail', text: 'Soạn một email', say: 'Soạn giúp mình email gửi ' })
  if (out.length < 3) out.push({ icon: 'doc', text: 'Đọc và tóm tắt một tài liệu', say: '@file' })
  return out.slice(0, 3)
}
