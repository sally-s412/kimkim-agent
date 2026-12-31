import { describe, expect, it } from 'vitest'
import { followups } from '@/lib/client/followups'
import { greeting, hints } from '@/lib/client/greeting'
import { moment, season, todayOf } from '@/lib/client/moment'
import { emptyWorkspace, type KimMessage, type Task, type Workspace } from '@/lib/shared/types'

const at = (iso: string) => Date.parse(iso + '+07:00')
const task = (x: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'Họp', date: '2026-12-30', time: '', minutes: 60, high: false, done: false, ...x })
const now = at('2026-12-30T10:00')
const ws = (x: Partial<Workspace> = {}): Workspace => ({ ...emptyWorkspace(), chats: [{ id: 'c', title: 'Hôm qua', at: now - 3600_000 } as Workspace['chats'][number]], ...x })

describe('moments worth a picture', () => {
  const done = task({ done: true, doneAt: now - 1000 })
  it.each([
    ['nothing special', ws(), '2026-12-30T10:00', undefined],
    ['open work', ws({ tasks: [task({})] }), '2026-12-30T12:00', undefined],
    ['everything done', ws({ tasks: [done] }), '2026-12-30T10:00', 'sing'],
    ['everything done, late at night', ws({ tasks: [done] }), '2026-12-30T22:30', 'sleep'],
    ['late work still open', ws({ tasks: [done, task({ date: '2026-12-01' })] }), '2026-12-30T10:00', undefined],
    ['done yesterday', ws({ tasks: [task({ done: true, doneAt: now - 864e5 })] }), '2026-12-30T10:00', undefined],
    ['lunch', ws(), '2026-12-30T12:00', 'lick'],
    ['first visit', ws({ chats: [] }), '2026-12-30T10:00', 'smile'],
    ['back after days', ws(), '2027-01-04T10:00', 'bow'],
    ['christmas', ws(), '2026-12-24T10:00', 'winter'],
  ])('%s', (_, w, when, pose) => expect(moment(w, at(when))?.pose).toBe(pose))
  it('dresses for the seasons', () => expect([season('2027-02-05'), season('2026-10-31'), season('2026-07-01')]).toEqual(['tet', 'halloween', null]))
  it('counts late work as today and ignores work without a day', () => expect(todayOf(ws({ tasks: [task({ date: '2026-12-01' }), task({ date: '' }), task({ date: '2026-12-31' })] }), now).open).toHaveLength(1))
  it('says what the card cannot', () => {
    expect(greeting(ws({ tasks: [task({ time: '10:40' })] }), 'Lan Anh', now).line).toBe('Còn 40 phút nữa là tới “Họp”.')
    expect(greeting(ws({ tasks: [task({}), task({})] }), 'Lan Anh', now).line).toContain('2 việc')
    expect(greeting(ws({ tasks: [done] }), 'Lan Anh', now).line).toContain('giỏi quá')
    expect(hints(ws(), now)).toHaveLength(3)
  })
})

describe('what to say next', () => {
  const user: KimMessage = { id: 'u', role: 'user', parts: [{ type: 'text', text: 'Giúp mình' }] }
  const kim = (text: string, ...more: unknown[]) => [user, { id: 'k', role: 'assistant', parts: [{ type: 'text', text }, ...more] } as KimMessage]
  const tool = (name: string, output: object) => ({ type: 'tool-' + name, toolCallId: 'x', state: 'output-available', input: {}, output })
  const texts = (m: KimMessage[], w = ws(), temporary = false) => followups(m, w, temporary).map((x) => x.text)
  it('offers nothing after small talk or before an answer', () => {
    expect(texts(kim('Chào bạn, mình đây.'))).toEqual([])
    expect(texts([user])).toEqual([])
  })
  it('turns a list into tasks, but only where tasks can be saved', () => {
    const list = 'Bạn cần làm:\n- Gọi khách\n- Gửi báo giá'
    expect(texts(kim(list))).toEqual(['Thêm vào lịch'])
    expect(texts(kim(list), ws(), true)).toEqual([])
    expect(texts(kim(list), ws({ settings: { ...ws().settings, off: ['tasks'] } }))).toEqual([])
  })
  it('shortens long answers and accepts an offer', () => {
    expect(texts(kim('Câu này dài lắm. '.repeat(40)))).toContain('Viết ngắn hơn')
    expect(texts(kim('Mình dời cuộc họp sang chiều giúp bạn nhé?'))).toEqual(['Được, bạn làm nhé'])
  })
  it('follows the tool that was used', () => {
    const a = task({ id: 'a', time: '09:00' }), b = task({ id: 'b', time: '09:30' })
    expect(texts(kim('', tool('add_tasks', { taskIds: ['a', 'b'] })), ws({ tasks: [a, b] }))).toEqual(['Dời cho hết trùng giờ', 'Nên làm gì trước?'])
    const mail = { id: 'm', kind: 'email', state: 'waiting', to: '', subject: '', body: '', at: 1 } as unknown as Workspace['approvals'][number]
    expect(texts(kim('Xong', tool('draft_email', { approvalId: 'm' })), ws({ approvals: [mail] }))).toHaveLength(3)
    expect(texts(kim('Xong', tool('draft_email', { approvalId: 'm' })), ws({ approvals: [{ ...mail, state: 'completed' } as typeof mail] }))).toEqual([])
  })
})
