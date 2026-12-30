// Stands in for San San's other apps, for tests only. It speaks their real protocols, sealed data included,
// and the same data can be pushed into the apps' own server code to check that the two agree.
import { createCipheriv, createHash, hkdfSync, pbkdf2Sync, randomBytes } from 'node:crypto'
import http from 'node:http'

export const day = (n = 0) => new Date(Date.now() + 7 * 36e5 + n * 864e5).toISOString().slice(0, 10)
const b64 = (b) => Buffer.from(b).toString('base64url')
const seal = (key, aad, text) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad)); return b64(Buffer.concat([iv, c.update(text), c.final(), c.getAuthTag()])) }

/* ---------- KimPay ---------- */
export const PAY = { login: 'sansan', password: 'mat khau so chi tieu' }
const root = pbkdf2Sync(PAY.password.normalize('NFC'), createHash('sha256').update('kimkim-thu-chi/' + PAY.login).digest(), 600_000, 32, 'sha256')
const expand = (raw, info) => Buffer.from(hkdfSync('sha256', raw, '', 'kimkim-thu-chi/' + info, 32))
const book = randomBytes(32)
export const payAccount = { login: PAY.login, auth: b64(expand(root, 'auth')), key: seal(expand(root, 'box'), 'key', book) }
const things = [
  ['settings', { id: 'main', monthStart: 1 }],
  ['categories', { id: 'an', name: 'Ăn uống' }], ['categories', { id: 'cf', name: 'Cà phê', parent: 'an' }], ['categories', { id: 'xe', name: 'Đi lại' }],
  ['accounts', { id: 'vi', type: 'cash', initial: 5_000_000 }], ['accounts', { id: 'tk', type: 'savings', initial: 90_000_000 }],
  ['tx', { id: 'a', type: 'expense', amount: 45_000, date: day(), time: '12:05', categoryId: 'an', accountId: 'vi', note: 'Bún chả' }],
  ['tx', { id: 'b', type: 'expense', amount: 60_000, date: day(), time: '08:00', categoryId: 'cf', accountId: 'vi', note: 'Cà phê với Lan' }],
  ['tx', { id: 'c', type: 'expense', amount: 80_000, date: day(), time: '09:00', categoryId: 'xe', accountId: 'vi', note: 'Grab' }],
  ['tx', { id: 'd', type: 'expense', amount: 999_000, date: day(), categoryId: 'xe', accountId: 'vi', note: 'Không tính', excluded: true }],
  ['tx', { id: 'e', type: 'expense', amount: 500_000, date: day(-60), categoryId: 'an', accountId: 'vi', note: 'Tháng cũ' }],
  ['tx', { id: 'gone', type: 'expense', amount: 7_000_000, date: day(), categoryId: 'xe', accountId: 'vi', note: 'Đã xoá' }],
  ['budgets', { id: 'n', name: 'Ăn uống', amount: 100_000, categoryIds: ['an'], period: 'month', start: day(-40) }],
  ['recurring', { id: 'r', next: day(3), unit: 'month', every: 1, draft: { type: 'expense', amount: 220_000, note: 'Internet' } }],
]
const rowKey = expand(book, 'rows')
const rows = things.map(([t, v]) => { const k = b64(randomBytes(32)); return [k, seal(rowKey, k, JSON.stringify({ t, id: v.id, v, at: 1 }))] })
/** The deletion arrives later than the row it deletes, as it does in life. */
const gone = rows[things.findIndex(([, v]) => v.id === 'gone')][0]
const deletion = [gone, seal(rowKey, gone, JSON.stringify({ t: 'tx', id: 'gone', v: null, at: 2 }))]
export const payPushes = [rows, [deletion]]

/* ---------- KimKim Bistro ---------- */
export const BISTRO_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const bits = (info) => Buffer.from(hkdfSync('sha256', BISTRO_CODE, '', 'kimkim-bistro/' + info, 32))
export const bistro = { auth: b64(bits('auth')), d: seal(bits('box'), 'kimkim-bistro/1', JSON.stringify({
  v: 9, picks: { [`${day()}|sang`]: { id: 'banh_mi_op_la', trail: [] }, [`${day()}|trua`]: { id: 'pho_bo', trail: [] }, [`${day()}|toi`]: { id: 'pho_bo', trail: [] } },
  plans: { [`${day()}|toi`]: { dishId: 'rieng', servings: 2 } }, eaten: [], pantry: { items: { trung_ga: 4, gao: null }, sample: false }, custom: [{ id: 'rieng', name: 'Cá kho của mẹ', minutes: 40 }],
})) }

/* ---------- KimNotes ---------- */
export const NOTES = { email: 'sansan@example.com', password: 'mat khau ghi chu' }
const text = (t) => [{ id: 'o' + t.length, type: 'text', blocks: [{ runs: t.split(' ').map((w) => ({ text: w + ' ' })) }] }]
const notebook = (id, title, more = {}) => ({ kind: 'notebook', id, data: { id, title, pageOrder: [], updatedAt: Date.now(), ...more } })
const page = (id, notebookId, title, more) => ({ kind: 'page', id, notebookId, data: { id, notebookId, title, objects: [], updatedAt: Date.now(), ...more } })
export const notesItems = [
  notebook('n1', 'Du lịch'), notebook('n2', 'Nhật ký', { locked: true }), notebook('n3', 'Bỏ đi', { trashedAt: 5 }),
  page('p1', 'n1', 'Đà Lạt', { objects: text('Khách sạn ở Đà Lạt tên là Mây Lang Thang, nhận phòng 14 giờ') }),
  page('p2', 'n1', '', { doc: [{ id: 'b1', type: 'p', html: 'Mang theo <b>áo ấm</b> &amp; ô' }, { id: 'b2', type: 'table', rows: [['Vé', 'VJ123']] }] }),
  page('p3', 'n2', 'Bí mật', { objects: text('Khách sạn bí mật không ai được biết') }),
  page('p4', 'n3', 'Cũ', { objects: text('Khách sạn cũ đã bỏ') }),
]

/* ---------- a calendar address ---------- */
const flat = (d) => d.replaceAll('-', '')
export const ics = () => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//', 'X-WR-CALNAME:Lịch San San',
  'BEGIN:VEVENT', 'UID:rep', `DTSTART:${flat(day(-7))}T160000Z`, `DTEND:${flat(day(-7))}T165500Z`, 'RRULE:FREQ=DAILY', 'SUMMARY:Đọc sách', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:all', `DTSTART;VALUE=DATE:${flat(day())}`, `DTEND;VALUE=DATE:${flat(day(1))}`, 'SUMMARY:Sinh nhật Lan', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:off', `DTSTART:${flat(day())}T100000Z`, `DTEND:${flat(day())}T110000Z`, 'STATUS:CANCELLED', 'SUMMARY:Đã huỷ', 'END:VEVENT',
  'END:VCALENDAR', '',
].join('\r\n')

export const server = http.createServer(async (req, res) => {
  let raw = ''
  for await (const c of req) raw += c
  const url = new URL(req.url, 'http://x')
  const json = (o, s = 200, h = {}) => { res.writeHead(s, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)) }
  const b = raw ? JSON.parse(raw) : {}
  if (url.pathname === '/cal.ics') { res.writeHead(200, { 'content-type': 'text/calendar' }); return res.end(ics()) }
  if (url.pathname === '/kimpay/api/cloud') {
    const token = 'T'.repeat(43)
    if (b.do === 'signin') return b.login === payAccount.login && b.auth === payAccount.auth ? json({ login: b.login, key: payAccount.key, empty: false }, 200, { 'set-cookie': `__Host-kk=${token}; Path=/; HttpOnly` }) : json({ error: 'wrong' }, 403)
    if (!(req.headers.cookie ?? '').includes(token)) return json({ error: 'expired' }, 401)
    const all = [...rows.filter(([k]) => k !== gone).map(([k, d]) => [k, 1, d]).sort((x, y) => (x[0] < y[0] ? -1 : 1)), [deletion[0], 2, deletion[1]]]
    return json(b.do === 'pull' ? { rows: all.filter(([k, s]) => s > b.seq || (s === b.seq && k > b.k)), more: false } : {})
  }
  if (url.pathname === '/bistro/api/dong-bo') return b.do === 'lay' && b.auth === bistro.auth ? json({ v: 1, d: bistro.d }) : json({ error: 'gone' }, 404)
  if (url.pathname === '/notes/api/sync') {
    const op = url.searchParams.get('op')
    if (req.method === 'POST' && req.headers['x-kim-sync'] !== '1') return json({ code: 'csrf' }, 403)
    if (op === 'login') return b.email === NOTES.email && b.password === NOTES.password ? json({ user: { email: b.email } }, 200, { 'set-cookie': 'kim_session=abc123; Path=/api; HttpOnly' }) : json({ code: 'bad_login' }, 401)
    if (!(req.headers.cookie ?? '').includes('kim_session=abc123')) return json({ code: 'signed_out' }, 401)
    if (op === 'changes') return json({ items: notesItems.map((x, i) => ({ ...x, seq: i + 1, rev: 1, deleted: false, mine: true })).filter((x) => x.seq > +url.searchParams.get('since')), shares: [], cursor: notesItems.length, more: false })
    return json({})
  }
  json({}, 404)
})
if (process.argv[1]?.endsWith('fake-apps.mjs')) server.listen(+(process.env.PORT ?? 4020), '127.0.0.1')
