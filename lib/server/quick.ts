import { MEAL_STATE, MEALS, money, type EventsOut, type Failed, type MealsOut, type SpendOut } from '../shared/apps'
import { addDays, parseTask } from '../shared/dates'
import type { Plugin } from '../shared/choice'
import { rangeOf } from './apps/dates'

type Ask<P extends Plugin, T extends string, I> = { plugin: P; tool: T; input: I; when?: string }
export type Quick =
  | Ask<'tasks', 'add_tasks', { tasks: { title: string; date?: string; time?: string; high?: boolean }[] }>
  | Ask<'tasks', 'list_tasks', { to?: string }>
  | Ask<'apps', 'see_spending', { from?: string; to?: string }>
  | Ask<'apps', 'see_meals', { date: string }>
  | Ask<'apps', 'see_events', { from: string; to: string }>

/**
 * A few unmistakable commands run without the AI: they are instant, private and
 * keep working when the free quota is used up.
 */
export function quickCommand(text: string, today: string): Quick | null {
  const clean = text.replace(/^(?:hey )?kim(?:\s?kim)?(?: ơi)?[,!]?\s*/i, '').replace(/^(?:cho (?:mình|tôi) (?:xem|biết|hỏi) )/i, '').trim().normalize('NFC')
  const add = clean.match(
    /^(?:hãy |giúp mình |giúp tôi )?(?:thêm việc|ghi việc|tạo việc|thêm vào danh sách(?: việc cần làm)?|thêm task)(?: giúp mình| cho mình| cho tôi)?[\s:：]+(.+)$/is,
  )
  if (add && add[1].length < 400) {
    const tasks = add[1]
      .split(/[\n;]/)
      .filter((l) => l.trim())
      .slice(0, 20)
      .map((l) => parseTask(l))
      .map((t) => ({ title: t.title, date: t.date || undefined, time: t.time || undefined, high: t.high }))
    if (tasks.length) return { plugin: 'tasks', tool: 'add_tasks', input: { tasks } }
  }
  if (
    /^(?:(?:hôm nay )?(?:mình |tôi )?(?:cần làm gì|có (?:những )?việc gì|có gì cần làm)|xem (?:danh sách )?việc(?: cần làm)?|việc hôm nay|danh sách việc cần làm)(?: hôm nay)?[.?!]*$/i.test(clean)
  )
    return { plugin: 'tasks', tool: 'list_tasks', input: /hôm nay/i.test(clean) ? { to: today } : {} }

  const s = clean.toLowerCase().replace(/[.?!\s]+$/, '').replace(/\s+(?:rồi|vậy|thế|nhỉ|nhé|kim|hả)$/, '')
  const span = '(hôm nay|hôm qua|tuần này|tháng này)'
  const spent = '(?:mình |tôi |em )?(?:đã )?(?:tiêu|chi|xài|chi tiêu|tiêu xài)(?: hết| mất)? (?:bao nhiêu|mấy)(?: tiền)?'
  const money = s.match(new RegExp(`^${span} ${spent}$`)) ?? s.match(new RegExp(`^${spent} ${span}$`)) ?? s.match(new RegExp(`^(?:xem )?chi tiêu ${span}$`))
  if (money) {
    const when = money[1]
    // This month needs no dates: KimPay knows which day the owner's month starts.
    const input = when === 'hôm nay' ? { from: today, to: today } : when === 'hôm qua' ? { from: addDays(today, -1), to: addDays(today, -1) } : when === 'tuần này' ? { from: rangeOf('week', today).from, to: today } : {}
    return { plugin: 'apps', tool: 'see_spending', input, when }
  }
  const eat = s.match(/^(?:(hôm nay|sáng nay|trưa nay|tối nay|ngày mai|mai|sáng mai|trưa mai|tối mai) (?:mình |tôi |em )?ăn gì|(?:mình |tôi |em )?ăn gì (hôm nay|sáng nay|trưa nay|tối nay|ngày mai|sáng mai|trưa mai|tối mai))$/)
  if (eat) {
    const when = eat[1] ?? eat[2]
    return { plugin: 'apps', tool: 'see_meals', input: { date: when.includes('mai') ? addDays(today, 1) : today }, when }
  }
  const cal = s.match(/^(?:(?:xem )?lịch (?:của mình )?(hôm nay|ngày mai|mai|tuần này|tuần sau)|(hôm nay|ngày mai|mai|tuần này|tuần sau) (?:mình |tôi |em )?có (?:lịch|cuộc họp|cuộc hẹn|sự kiện|hẹn)(?: gì| nào)?(?: không)?)$/)
  if (cal) {
    const when = cal[1] ?? cal[2]
    const week = rangeOf('week', when === 'tuần sau' ? addDays(today, 7) : today)
    const input = when === 'hôm nay' ? { from: today, to: today } : when.includes('mai') ? { from: addDays(today, 1), to: addDays(today, 1) } : when === 'tuần này' ? { from: today, to: week.to } : week
    return { plugin: 'apps', tool: 'see_events', input, when }
  }
  return null
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** What Kim says beside the card, made only from what the tool really returned. */
export function sayQuick(q: Quick, output: object): string {
  if ('failed' in output) return (output as Failed).failed
  const when = q.when ?? ''
  if (q.tool === 'add_tasks' || q.tool === 'list_tasks') {
    const { taskIds: { length: n }, clashes = [] } = output as { taskIds: string[]; clashes?: string[] }
    if (q.tool === 'add_tasks') return [`Xong rồi, mình đã ghi ${n} việc cho bạn.`, ...clashes.map((c) => `Bạn để ý giúp mình nhé: ${c}.`)].join(' ')
    return n ? 'Mình xếp các việc đến hạn và việc quan trọng lên trước nhé.' : 'Hiện bạn chưa có việc nào. Có gì cần nhớ, bạn cứ kể mình nghe nhé.'
  }
  if (q.tool === 'see_spending') {
    const o = output as SpendOut
    if (!o.entries.length) return `${cap(when)} bạn chưa ghi khoản nào trong KimPay cả.`
    const top = o.categories.filter((c) => c.amount > 0)[0]
    const over = o.budgets.find((b) => b.left < 0)
    return [
      `${cap(when)} bạn đã tiêu ${money(o.spent)}.`,
      top && o.categories.length > 1 ? `Nhiều nhất là ${top.name.toLowerCase()}, ${money(top.amount)}.` : '',
      over ? `Ngân sách ${over.name} đã vượt ${money(-over.left)}, bạn để ý giúp mình nhé.` : '',
    ].filter(Boolean).join(' ')
  }
  if (q.tool === 'see_meals') {
    const o = output as MealsOut
    const want = when.startsWith('sáng') ? 'sang' : when.startsWith('trưa') ? 'trua' : when.startsWith('tối') ? 'toi' : ''
    const m = o.meals.find((x) => x.meal === want)
    if (want && m) return `${MEALS[m.meal]} ${m.state === 'suggested' ? 'Bistro đang gợi ý' : MEAL_STATE[m.state].replace('đã chọn', 'bạn đã chọn').replace('đã ăn', 'bạn đã ăn')} ${m.name.charAt(0).toLowerCase() + m.name.slice(1)}.`
    return o.meals.length && !want ? `Đây là các bữa ${when} trong Bistro nhé.` : `Bistro chưa có món nào cho ${when}. Bạn mở Bistro chọn một món rồi mình nhớ giúp nhé.`
  }
  const o = output as EventsOut
  const sorry = o.unread?.length ? ` Mình chưa đọc được ${o.unread.join(', ')} nên có thể còn thiếu.` : ''
  return (o.events.length ? `${cap(when)} bạn có ${o.events.length} sự kiện.` : `${cap(when)} lịch của bạn đang trống.`) + sorry
}
