import { parseTask } from '../shared/dates'

export type Quick = { tool: 'add_tasks'; input: { tasks: { title: string; date?: string; time?: string; high?: boolean }[] } } | { tool: 'list_tasks'; input: { to?: string } }

/**
 * A few unmistakable commands run without the AI: they are instant, private and
 * keep working when the free quota is used up.
 */
export function quickCommand(text: string, today: string): Quick | null {
  const clean = text.replace(/^(?:hey )?kim(?:\s?kim)?(?: ơi)?[,!]?\s*/i, '').trim()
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
    if (tasks.length) return { tool: 'add_tasks', input: { tasks } }
  }
  if (
    /^(?:(?:hôm nay )?(?:mình |tôi )?(?:cần làm gì|có (?:những )?việc gì|có gì cần làm)|xem (?:danh sách )?việc(?: cần làm)?|việc hôm nay|danh sách việc cần làm)(?: hôm nay)?[.?!]*$/i.test(clean)
  )
    return { tool: 'list_tasks', input: /hôm nay/i.test(clean) ? { to: today } : {} }
  return null
}
