import { describe, expect, it } from 'vitest'
import { mealsOn } from '@/lib/server/apps/bistro'
import { calendarUrl, eventsIn } from '@/lib/server/apps/calendar'
import { rangeOf } from '@/lib/server/apps/dates'
import { expenseLink, spending, type Book } from '@/lib/server/apps/kimpay'
import { find, wordsOf, type Page } from '@/lib/server/apps/notes'
import { quickCommand } from '@/lib/server/quick'
import { fold } from '@/lib/shared/recall'

const cal = (...events: string[][]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
describe('calendar', () => {
  it('only ever opens the calendar services', () => {
    expect(calendarUrl('https://calendar.google.com/calendar/ical/a%40b/private-x/basic.ics')).toBeTruthy()
    expect(calendarUrl('webcal://p12-caldav.icloud.com/published/2/abc')?.protocol).toBe('https:')
    for (const bad of ['http://calendar.google.com/calendar/ical/x', 'https://calendar.google.com/', 'https://calendar.google.com.evil.vn/calendar/ical/x', 'https://evilicloud.com/x', 'https://a@calendar.google.com/calendar/ical/x', 'https://calendar.google.com:8080/calendar/ical/x', 'http://169.254.169.254/', 'file:///etc/passwd', 'abc'])
      expect(calendarUrl(bad), bad).toBeNull()
  })
  it('works out repeats, moved and cancelled days, in Vietnam time', () => {
    const text = cal(
      ['UID:w', 'DTSTART;TZID=Asia/Ho_Chi_Minh:20261207T090000', 'DTEND;TZID=Asia/Ho_Chi_Minh:20261207T093000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=Asia/Ho_Chi_Minh:20261214T090000', 'SUMMARY:Giao ban'],
      ['UID:w', 'RECURRENCE-ID;TZID=Asia/Ho_Chi_Minh:20261221T090000', 'DTSTART;TZID=Asia/Ho_Chi_Minh:20261222T140000', 'DTEND;TZID=Asia/Ho_Chi_Minh:20261222T143000', 'SUMMARY:Giao ban dời'],
      ['UID:u', 'DTSTART:20261221T180000Z', 'DTEND:20261221T190000Z', 'SUMMARY:Gọi đêm'],
      ['UID:d', 'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20261223', 'SUMMARY:Đi chơi'],
    )
    expect(eventsIn(text, '2026-12-14', '2026-12-14')).toEqual([])
    expect(eventsIn(text, '2026-12-21', '2026-12-22').map((e) => [e.date, e.time, e.title])).toEqual([
      ['2026-12-21', '', 'Đi chơi'], ['2026-12-22', '01:00', 'Gọi đêm'], ['2026-12-22', '14:00', 'Giao ban dời'],
    ])
    expect(eventsIn(text, '2026-12-28', '2026-12-28').map((e) => `${e.time}-${e.end}`)).toEqual(['09:00-09:30'])
  })
  it('keeps the wall clock of a zone the file does not describe', () => {
    const [e] = eventsIn(cal(['UID:t', 'DTSTART;TZID=Asia/Ho_Chi_Minh:20261230T150000', 'DTEND;TZID=Asia/Ho_Chi_Minh:20261230T160000', 'SUMMARY:Họp']), '2026-12-30', '2026-12-30')
    expect(e.time).toBe('15:00')
    const [s] = eventsIn(cal(['UID:s', 'DTSTART;TZID=Asia/Seoul:20261230T150000', 'DTEND;TZID=Asia/Seoul:20261230T160000', 'SUMMARY:Seoul']), '2026-12-30', '2026-12-30')
    expect([s.time, s.end]).toEqual(['13:00', '14:00'])
  })
})

describe('KimPay', () => {
  const t = (id: string, more: object) => ({ [id]: { id, type: 'expense', amount: 100, date: '2026-12-10', ...more } })
  const book = (tx: object, more: Partial<Book> = {}): Book => ({ tx, categories: { a: { id: 'a', name: 'Ăn' }, b: { id: 'b', name: 'Cà phê', parent: 'a' }, c: { id: 'c', name: 'Chơi' } }, budgets: {}, recurring: {}, accounts: {}, settings: {}, ...more }) as Book
  it('counts refunds, splits, fees and left-out entries as KimPay does', () => {
    const o = spending(book({
      ...t('1', { categoryId: 'b' }), ...t('2', { type: 'income', amount: 30, refundOf: '1' }),
      ...t('3', { amount: 100, categoryId: 'a', parts: [{ amount: 40, categoryId: 'c' }] }),
      ...t('4', { type: 'transfer', amount: 1000, fee: 5 }), ...t('5', { excluded: true, amount: 999 }), ...t('6', { type: 'income', amount: 500 }), ...t('7', { type: 'lend', amount: 77 }),
    }), {}, '2026-12-15')
    expect(o).toMatchObject({ from: '2026-12-01', to: '2026-12-15', spent: 175, earned: 500 })
    expect(o.categories).toEqual([{ name: 'Ăn', amount: 130 }, { name: 'Chơi', amount: 40 }, { name: 'Chưa phân loại', amount: 5 }])
  })
  it("follows the owner's own month and carries a budget over", () => {
    expect(rangeOf('month', '2026-12-10', 25)).toEqual({ from: '2026-11-25', to: '2026-12-24' })
    expect(rangeOf('week', '2026-12-30')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
    const o = spending(book({ ...t('1', { date: '2026-11-05', categoryId: 'b', amount: 60 }), ...t('2', { categoryId: 'a', amount: 30 }) }, { budgets: { x: { id: 'x', name: 'Ăn', amount: 100, categoryIds: ['a'], period: 'month', start: '2026-11-01', rollover: true } } }), {}, '2026-12-15')
    expect(o.budgets).toEqual([{ name: 'Ăn', limit: 140, spent: 30, left: 110 }])
  })
  it('searches without accents and gives the balance only when asked', () => {
    const b = book({ ...t('1', { note: 'Cà phê Lan', accountId: 'v' }), ...t('2', { note: 'Bún' }) }, { accounts: { v: { id: 'v', type: 'cash', initial: 1000 }, s: { id: 's', type: 'savings', initial: 9000 } } })
    expect(spending(b, { search: 'ca phe' }, '2026-12-15').spent).toBe(100)
    expect(spending(b, {}, '2026-12-15').balance).toBeUndefined()
    expect(spending(b, { balance: true }, '2026-12-15').balance).toBe(900)
  })
  it('writes one clean line for KimPay to read', () => {
    expect(expenseLink('Ăn trưa 45k', 45_000, '2026-12-30').line).toBe('Ăn trưa 45.000đ ngày 30/12/2026')
    expect(expenseLink('Mua 2 đôi tất', 90_000, '2026-12-30').line).toBe('Mua 2 đôi tất 90.000đ ngày 30/12/2026')
  })
})

describe('Bistro and KimNotes', () => {
  it('tells a chosen meal from a suggested or eaten one', () => {
    const s = { picks: { 'd|toi': { id: 'pho_bo' }, 'd|sang': { id: 'pho_bo' }, 'd|trua': { id: null } }, plans: { 'd|toi': { dishId: 'x' } }, eaten: [{ date: 'd', meal: 'sang', dishId: 'pho_bo' }], custom: [{ id: 'x', name: 'Canh', minutes: null }] }
    expect(mealsOn(s, 'd')).toEqual([{ meal: 'sang', name: 'Phở bò', minutes: undefined, state: 'eaten' }, { meal: 'toi', name: 'Canh', minutes: undefined, state: 'chosen' }])
  })
  it('reads every kind of page and points at the right place in it', () => {
    expect(wordsOf({ objects: [{ type: 'sticky', text: 'dán' }, { type: 'ink' }], doc: [{ type: 'p', html: 'a <b>b</b> &amp; c' }], md: { text: '# M' }, background: { text: 'pdf' } })).toBe('pdf\ndán\na b & c\n# M')
    const text = '안녕하세요 '.repeat(100) + 'Mật khẩu wifi quán: caphe123'
    const page: Page = { book: 'b', title: '', text, seek: fold(text), at: 1, gone: false }
    const [hit] = find({ books: new Map([['b', { title: 'Sổ', shut: false }]]), pages: new Map([['p', page]]) }, 'wifi quan')
    expect(hit.text).toContain('wifi quán: caphe123')
    expect(find({ books: new Map([['b', { title: 'Sổ', shut: true }]]), pages: new Map([['p', page]]) }, 'wifi quan')).toEqual([])
  })
})

describe('quick questions about other apps', () => {
  const q = (s: string) => quickCommand(s, '2026-12-30')
  it('knows the plain ones', () => {
    expect(q('Kim ơi, hôm nay mình tiêu bao nhiêu rồi?')).toMatchObject({ tool: 'see_spending', input: { from: '2026-12-30', to: '2026-12-30' } })
    expect(q('tháng này tiêu hết bao nhiêu tiền')).toMatchObject({ tool: 'see_spending', input: {} })
    expect(q('Chi tiêu tuần này')).toMatchObject({ input: { from: '2026-12-28', to: '2026-12-30' } })
    expect(q('tối nay ăn gì nhỉ?')).toMatchObject({ tool: 'see_meals', input: { date: '2026-12-30' } })
    expect(q('Lịch ngày mai')).toMatchObject({ tool: 'see_events', input: { from: '2026-12-31', to: '2026-12-31' } })
    expect(q('tuần sau mình có lịch gì không?')).toMatchObject({ input: { from: '2027-01-04', to: '2027-01-10' } })
  })
  it('leaves anything richer to Kim', () => {
    for (const s of ['tối nay ăn gì cho nhẹ bụng', 'hôm nay tiêu bao nhiêu cho cà phê', 'lịch hôm nay có trùng gì không', 'xếp lịch hôm nay', 'mình nên tiêu bao nhiêu']) expect(q(s), s).toBeNull()
  })
})
