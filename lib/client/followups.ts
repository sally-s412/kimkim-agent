import { getToolName, isToolUIPart } from 'ai'
import { clashes } from '../shared/dates'
import type { KimMessage, Workspace } from '../shared/types'

export type Followup = { text: string; say: string }
const textIn = (m: KimMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('\n').trim()

/**
 * The next thing people usually ask after an answer like this one.
 * Worked out here from what is on the screen, so it costs no request and offers nothing Kim cannot do.
 */
export function followups(messages: KimMessage[], ws: Workspace, temporary = false): Followup[] {
  const m = messages.at(-1)
  if (m?.role !== 'assistant') return []
  const asked = messages.findLast((x) => x.role === 'user')
  const said = textIn(m)
  const out: Followup[] = []
  const add = (text: string, say: string) => { if (!out.some((x) => x.text === text)) out.push({ text, say }) }
  const tools = m.parts.filter(isToolUIPart).filter((p) => p.state === 'output-available')
  const last = tools.at(-1)
  const tasks = !temporary && !ws.settings.off?.includes('tasks')

  if (last) {
    const name = getToolName(last)
    if (name === 'draft_email') {
      const a = ws.approvals.find((x) => x.id === (last.output as { approvalId?: string }).approvalId)
      if (a?.state !== 'waiting') return []
      add('Ngắn hơn', 'Viết lại email này ngắn hơn giúp mình.')
      add('Trang trọng hơn', 'Viết lại email này trang trọng hơn giúp mình.')
      add('Thân mật hơn', 'Viết lại email này thân mật hơn giúp mình.')
    } else if (name === 'add_tasks' || name === 'update_task' || name === 'list_tasks') {
      const ids = (last.output as { taskIds?: string[] }).taskIds ?? []
      const open = ws.tasks.filter((t) => ids.includes(t.id) && !t.done)
      if (clashes(open).length) add('Dời cho hết trùng giờ', 'Dời giúp mình để các việc này không trùng giờ nữa.')
      if (open.length > 1) add('Nên làm gì trước?', 'Trong các việc này mình nên làm gì trước?')
      if (open.length > 1 && open.some((t) => !t.time)) add('Xếp giờ cho từng việc', 'Xếp giờ hợp lý cho từng việc giúp mình.')
    } else if (!('failed' in (last.output as object))) {
      const o = last.output as { from?: string; to?: string; entries?: unknown[]; meals?: unknown[]; events?: unknown[]; found?: unknown[] }
      if (name === 'see_spending') {
        if (o.from === o.to) add('Cả tháng này', 'Chi tiêu tháng này')
        else if (o.entries?.length) add('Tiết kiệm được ở đâu?', 'Nhìn vào các khoản này, mình có thể tiết kiệm ở đâu?')
      }
      if (name === 'see_events' && o.from === o.to) add('Cả tuần này', 'Lịch tuần này')
      if (name === 'see_events' && (o.events?.length ?? 0) > 1) add('Lúc nào mình rảnh?', 'Với lịch này thì mình rảnh lúc nào?')
      if (name === 'search_notes' && o.found?.length) add('Tóm tắt giúp mình', 'Tóm tắt những ghi chú này giúp mình.')
    }
    return out.slice(0, 3)
  }

  const doc = asked?.parts.some((p) => p.type === 'data-doc')
  const items = said.match(/^\s*(?:[-*]|\d+[.)])\s+\S/gm)?.length ?? 0
  const offer = /(?:được không|nhé|đúng không|không ạ|chứ)\?["”)]*$/i.test(said)
  if (offer) add('Được, bạn làm nhé', 'Được, bạn làm nhé.')
  if (tasks && items >= 2 && !/```/.test(said)) add('Thêm vào lịch', 'Thêm những việc này vào lịch giúp mình.')
  if (doc && !/việc cần làm/i.test(said)) add('Việc cần làm trong đó', 'Liệt kê những việc cần làm trong tài liệu này.')
  if (said.length > 500) add('Viết ngắn hơn', 'Viết ngắn hơn giúp mình.')
  else if (said.length > 160 && !offer) add('Nói kỹ hơn', 'Nói kỹ hơn giúp mình.')
  if (/```/.test(said)) add('Giải thích từng bước', 'Giải thích đoạn mã này từng bước giúp mình.')
  else if (said.length > 260 && !doc) add('Cho mình ví dụ', 'Cho mình một ví dụ cụ thể.')
  return out.slice(0, 3)
}
