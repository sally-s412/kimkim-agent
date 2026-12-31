import { describe, expect, it } from 'vitest'
import { clashes, day, parseTask, partOfDay, rank, shortDate } from '@/lib/shared/dates'
import { applyOp } from '@/lib/shared/ops'
import { recall } from '@/lib/shared/recall'
import { emptyWorkspace, type Memory, type Task } from '@/lib/shared/types'
import { calendarFile } from '@/lib/client/calendar'
import { quickCommand } from '@/lib/server/quick'
import { choose, isFree, levels, thinking } from '@/lib/server/free-models'
import { instructions } from '@/lib/server/tools'
import { fromLegacy, legacyMessages } from '@/lib/server/workspace'

const now = Date.parse('2026-12-30T03:00:00Z') // 10:00 in Vietnam
const task = (x: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'a', date: '', time: '', minutes: 60, high: false, done: false, ...x })

describe('reading Vietnamese dates', () => {
  it.each([
    ['mua sữa ngày mai', 'mua sữa', '2026-12-31', ''],
    ['gọi mẹ 19h mai', 'gọi mẹ', '2026-12-31', '19:00'],
    ['họp dev lúc 10h ngày mai', 'họp dev', '2026-12-31', '10:00'],
    ['nộp báo cáo 15/1', 'nộp báo cáo', '2027-01-15', ''],
    ['ăn tối lúc 7 giờ rưỡi tối nay', 'ăn tối', '2026-12-30', '19:30'],
    ['tập gym 5h30 chiều', 'tập gym', '2026-12-30', '17:30'],
    ['mua bánh mai', 'mua bánh', '2026-12-31', ''],
    ['đọc sách', 'đọc sách', '', ''],
    ['họp 31/2', 'họp 31/2', '', ''],
  ])('%s', (line, title, date, time) => {
    const t = parseTask(line, now)
    expect([t.title.toLowerCase(), t.date, t.time]).toEqual([title, date, time])
  })
  it('marks urgent tasks', () => expect(parseTask('gửi hợp đồng gấp', now).high).toBe(true))
  it('uses the Vietnamese day after 17:00 UTC', () => expect(day(0, Date.parse('2026-12-30T17:30:00Z'))).toBe('2026-12-31'))
  it('knows the part of the day', () => expect(partOfDay(now)).toBe('morning'))
  it('names near dates', () => expect(shortDate('2026-12-31', '2026-12-30')).toBe('Ngày mai'))
})

describe('tasks', () => {
  it('finds overlapping times on the same day only', () => {
    const a = task({ date: '2026-12-31', time: '10:00' }), b = task({ date: '2026-12-31', time: '10:30' })
    const c = task({ date: '2026-12-31', time: '11:30' }), d = task({ date: '2027-01-01', time: '10:00' })
    expect(clashes([c, b, d, a])).toEqual([[a, b]])
  })
  it('puts due work before important work without a date', () => {
    const due = task({ date: '2026-12-30' }), big = task({ high: true })
    expect(rank([big, due], '2026-12-30')[0]).toBe(due)
  })
})

describe('operations', () => {
  it('deletes tasks only after approval', () => {
    const t = task({ id: 't1' })
    const ws = { ...emptyWorkspace(), tasks: [t] }
    const asked = applyOp(ws, { op: 'approval.put', approval: { id: 'a', kind: 'remove-tasks', state: 'waiting', at: 1, taskIds: ['t1'], titles: ['a'] } })
    expect(asked.tasks).toHaveLength(1)
    expect(applyOp(asked, { op: 'approval.resolve', id: 'a', approve: false, at: 2 }).tasks).toHaveLength(1)
    const yes = applyOp(asked, { op: 'approval.resolve', id: 'a', approve: true, at: 2 })
    expect(yes.tasks).toHaveLength(0)
    expect(yes.approvals[0].state).toBe('completed')
    expect(applyOp(yes, { op: 'approval.resolve', id: 'a', approve: false, at: 3 })).toBe(yes)
  })
  it('keeps a renamed title when the chat is saved again', () => {
    let ws = applyOp(emptyWorkspace(), { op: 'chat.put', id: 'c', title: 'Một', at: 1 })
    ws = applyOp(ws, { op: 'chat.patch', id: 'c', title: 'Tên mới' })
    expect(applyOp(ws, { op: 'chat.put', id: 'c', title: 'Một', at: 9 }).chats[0]).toMatchObject({ title: 'Tên mới', at: 9 })
  })
})

describe('memory', () => {
  const m = (kind: Memory['kind'], text: string): Memory => ({ id: text, kind, text, at: 0 })
  it('sends core facts and related ones, nothing else', () => {
    const all = [m('profile', 'Tên là San San'), m('project', 'Dự án Năng lực số có deadline tháng 1'), m('person', 'Chị Lan thích hoa'), m('goal', 'Tiết kiệm mua nhà')]
    expect(recall(all, 'tóm tắt dự án năng lực số').map((x) => x.id)).toEqual([all[0].id, all[1].id])
  })
})

describe('commands that need no AI', () => {
  it('adds several tasks', () => expect(quickCommand('Kim ơi, thêm việc mua sữa; gọi mẹ', '2026-12-30')).toMatchObject({ tool: 'add_tasks', input: { tasks: [{ title: 'Mua sữa' }, { title: 'Gọi mẹ' }] } }))
  it('lists today', () => expect(quickCommand('Hôm nay mình cần làm gì?', '2026-12-30')).toEqual({ plugin: 'tasks', tool: 'list_tasks', input: { to: '2026-12-30' } }))
  it('leaves everything else to the AI', () => expect(quickCommand('Thêm chút muối vào canh được không?', '2026-12-30')).toBeNull())
})

describe('free models', () => {
  const free = { prompt: '0', completion: '0', request: '0' }
  const model = (id: string, pricing: object, extra: object = {}) => ({ id, pricing: pricing as Record<string, unknown>, supported_parameters: ['tools'], ...extra })
  it('needs both the free id and a zero price', () => {
    expect(isFree(model('a/b:free', free))).toBe(true)
    expect(isFree(model('a/b', free))).toBe(false)
    expect(isFree(model('a/b:free', { prompt: '0', completion: '0.000001' }))).toBe(false)
    expect(isFree(model('a/b:free', { ...free, web_search: '0.01' }))).toBe(false)
    expect(isFree(model('a/b:free', {}))).toBe(false)
  })
  it('never offers a paid model, and keeps the router last', () => {
    const ids = choose([model('openrouter/free', free), model('openai/gpt', { prompt: '1', completion: '1' }), model('x/y:free', free), model('z-ai/glm-5.3:free', free)], false)
    expect(ids).toEqual(['z-ai/glm-5.3:free', 'x/y:free', 'openrouter/free'])
  })
})

describe('calendar file', () => {
  it('keeps Vietnamese text, adds an alert and folds long lines', () => {
    const f = calendarFile([task({ id: 'x', title: 'Gọi khách, chốt hợp đồng năng lực số cho đủ các bên liên quan', date: '2026-12-31', time: '09:00' })])
    expect(f).toContain('DTSTART:20261231T020000Z')
    expect(f).toContain('TRIGGER:-PT10M')
    expect(f.replace(/\r\n /g, '')).toContain('SUMMARY:Gọi khách\\, chốt hợp đồng năng lực số cho đủ các bên liên quan')
    for (const line of f.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
  })
})

describe('moving from version 3', () => {
  const old = {
    revision: 3,
    data: {
      tasks: [{ id: 't', title: 'Mua sữa', date: '2026-12-31', high: true, done: false }],
      chats: [{ id: 'c', title: 'Chào', messages: [{ id: 'm', q: 'Hỏi', answer: 'Đáp', engine: 'KimKim AI', ids: [], draft: { subject: 'S', body: 'B', state: 'pending' as const } }] }],
    },
  }
  it('keeps tasks, chats and waiting drafts', () => {
    const ws = fromLegacy(old, 5)
    expect(ws.tasks[0]).toMatchObject({ title: 'Mua sữa', date: '2026-12-31', high: true, time: '' })
    expect(ws.chats[0]).toMatchObject({ id: 'c', title: 'Chào', legacy: true })
    expect(ws.approvals[0]).toMatchObject({ kind: 'email', state: 'waiting', subject: 'S' })
    expect(legacyMessages(old.data.chats[0].messages).map((m) => m.role)).toEqual(['user', 'assistant'])
  })
})

describe('thinking levels', () => {
  const m = (reasoning: unknown) => ({ id: 'a/b:free', pricing: {}, reasoning }) as never
  it('only offers and sends what a model accepts', () => {
    const glm = m({ mandatory: true, supported_efforts: ['max', 'high', 'low'] })
    expect(levels(glm)).toEqual(['low', 'high'])
    expect(thinking(glm, 'medium')).toEqual({ effort: 'high' })
    const ultra = m({ mandatory: false, supported_efforts: ['high', 'medium', 'none'] })
    expect(levels(ultra)).toEqual(['low', 'medium', 'high'])
    expect(thinking(ultra, 'low')).toEqual({ effort: 'none' })
    expect(thinking(m({ mandatory: false }), 'high')).toEqual({ enabled: true })
    expect(levels(m({ mandatory: true }))).toEqual([])
    expect(levels(m(null))).toEqual([])
  })
})

describe("Kim's voice", () => {
  const none = { who: { id: 'owner', owner: true }, pay: null, kimpay: false, notes: false, bistro: false, calendar: false }
  const said = instructions('Lan Anh', 'personal', [], true, false, none, { off: [], style: 'natural' })
  it('is a warm friend, and never haughty', () => {
    expect(said).toContain('Luôn xưng "mình"')
    expect(said).toContain('nhẹ nhàng')
    expect(said).not.toMatch(/hơi kiêu|liếc xéo/)
  })
  it('knows only the person it is talking with', () => {
    expect(said).toContain('trợ lý riêng của Lan Anh')
    expect(said).not.toContain('San San')
  })
  it('does not send people to a Gmail switch that does not exist', () => {
    expect(said).toContain('chưa đọc được Gmail và chưa có chỗ nào để bật')
  })
})
