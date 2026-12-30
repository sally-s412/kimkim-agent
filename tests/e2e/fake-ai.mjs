// Speaks the same protocol as OpenRouter, for tests only. Behaviour is chosen by words in the question.
import http from 'node:http'
const free = { prompt: '0', completion: '0', request: '0' }
const THINK = { 'z-ai/glm-5.3:free': { mandatory: true, supported_efforts: ['max', 'high', 'low'] }, 'google/gemma-4-31b-it:free': { mandatory: false } }
const NAMES = { 'z-ai/glm-5.3:free': 'Z.ai: GLM 5.3 (free)', 'google/gemma-4-31b-it:free': 'Google: Gemma 4 31B (free)' }
const model = (id, image) => ({ id, name: NAMES[id], reasoning: THINK[id] ?? null, pricing: free, supported_parameters: ['tools'], architecture: { input_modalities: image ? ['text', 'image'] : ['text'] } })
let used = 3
let paid = false
const seen = []
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const server = http.createServer(async (req, res) => {
  let raw = ''
  for await (const c of req) raw += c
  const url = new URL(req.url, 'http://x')
  const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (url.pathname === '/test/seen') return json(seen)
  if (url.pathname === '/test/reset') { seen.length = 0; used = 3; paid = false; return json({}) }
  if (url.pathname === '/test/paid') { paid = true; return json({}) }
  if (url.pathname === '/auth') { res.writeHead(303, { location: `${url.searchParams.get('callback_url')}?code=abc&state=${url.searchParams.get('state')}` }); return res.end() }
  if (url.pathname === '/auth/keys') return json({ key: 'sk-or-v1-test' })
  if (url.pathname === '/models') return json({ data: paid ? [{ ...model('z-ai/glm-5.3:free'), pricing: { prompt: '0.1', completion: '0.1' } }] : [model('z-ai/glm-5.3:free'), model('google/gemma-4-31b-it:free', true), model('openrouter/free', true)] })
  if (url.pathname === '/key') return json({ data: { is_free_tier: true, free_model_daily_requests: { used, limit: 50, remaining: 50 - used }, expires_at: null } })
  if (url.pathname !== '/chat/completions') return json({}, 404)
  const body = JSON.parse(raw)
  seen.push({ auth: req.headers.authorization, body })
  used++
  const users = body.messages.filter((m) => m.role === 'user')
  const lastUser = users.at(-1).content
  const q = typeof lastUser === 'string' ? lastUser : lastUser.map((p) => p.text ?? '').join(' ')
  const after = body.messages.at(-1).role === 'tool'
  if (/hết lượt/.test(q) && !globalThis.quotaOver) return json({ error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } }, 429)
  if ((/đông quá/.test(q)) || (/GLM bận/.test(q) && body.model.startsWith('z-ai/'))) return json({ error: { code: 429, message: 'Provider returned error' } }, 429)
  if (/chính sách/.test(q)) return json({ error: { code: 404, message: 'No endpoints available matching your guardrail restrictions and data policy' } }, 404)
  if (/sai tham số/.test(q)) return json({ error: { code: 400, message: 'Unknown parameter' } }, 400)
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  if (/hỏng giữa luồng/.test(q) && body.model.startsWith('z-ai/')) { res.write(': OPENROUTER PROCESSING\n\n'); res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: body.model, error: { code: 429, message: 'Rate limit exceeded' }, choices: [{ index: 0, delta: { content: '' }, finish_reason: 'error' }] })}\n\n`); return res.end('data: [DONE]\n\n') }
  if (/trả về rỗng/.test(q) && body.model.startsWith('z-ai/')) { res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta: { content: '' }, finish_reason: 'stop' }] })}\n\n`); return res.end('data: [DONE]\n\n') }
  const send = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`)
  const say = async (t, ms = 14) => { for (const w of t.match(/\S+\s*/g)) { if (res.destroyed) return; send({ content: w }); await wait(ms) } }
  const call = (name, args) => send({ tool_calls: [{ index: 0, id: 'call_' + Math.random().toString(36).slice(2), type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
  const end = (r = 'stop') => { send({}, r); res.end('data: [DONE]\n\n') }
  const tomorrow = new Date(Date.now() + 7 * 36e5 + 864e5).toISOString().slice(0, 10)
  send({ role: 'assistant', content: '' })
  await wait(350)
  if (after && /ghi chú/.test(q)) { await say('Khách sạn của bạn là Mây Lang Thang, nhận phòng lúc 14 giờ nhé.'); return end() }
  if (after) { await say('Để ý nhé, hai việc đang trùng giờ. Kim nghĩ nên dời một việc sang 11:30.'); return end() }
  if (/ghi chú/.test(q)) { call('search_notes', { query: 'khách sạn' }); return end('tool_calls') }
  if (/vừa ăn trưa/.test(q)) { await say('Mình điền sẵn rồi, bạn mở KimPay bấm Lưu nhé.'); call('log_expense', { what: 'Ăn trưa', amount: 45000 }); return end('tool_calls') }
  if (/mai mình có/i.test(q)) {
    await say('Kim xếp xong ngày mai cho bạn rồi, việc có hạn chót lên trước.')
    call('add_tasks', { tasks: [
      { title: 'Họp team dự án', date: tomorrow, time: '09:00', minutes: 60, high: true },
      { title: 'Gửi báo cáo cho khách hàng', date: tomorrow, time: '15:30', minutes: 45, high: true },
      { title: 'Đi siêu thị', date: tomorrow, time: '18:00', minutes: 45 },
      { title: 'Gọi cho mẹ', date: tomorrow, time: '20:00', minutes: 30 } ] })
    return end('tool_calls')
  }
  if (/trùng/.test(q)) { call('add_tasks', { tasks: [{ title: 'Họp A', date: tomorrow, time: '09:00' }, { title: 'Họp B', date: tomorrow, time: '09:30' }] }); return end('tool_calls') }
  if (/email/i.test(q)) { await say('Kim soạn xong rồi, bạn xem lại trước khi gửi nhé.'); call('draft_email', { to: 'lan@example.com', subject: 'Dời lịch họp sang thứ Sáu', body: 'Chào chị Lan,\n\nEm xin phép dời buổi họp sang 10 giờ sáng thứ Sáu. Chị xem giúp em khung giờ này có tiện không nhé.\n\nEm cảm ơn chị,\nSan San' }); return end('tool_calls') }
  if (/nhớ giúp/.test(q)) { await say('Kim ghi rồi nhé, không họp sớm.'); call('remember', { kind: 'work', text: 'Không họp trước 9 giờ sáng' }); return end('tool_calls') }
  if (/xoá hết/.test(q)) { const ids = [...JSON.stringify(body.messages).matchAll(/\\"id\\":\\"([\w-]+)\\"/g)].map((m) => m[1]); if (!ids.length) { call('list_tasks', {}); return end('tool_calls') } }
  if (/thật dài/.test(q)) { await say('Ngày xửa ngày xưa có một chú chó Phốc tên Kim. '.repeat(60), 45); return end() }
  if (/bảng/.test(q)) {
    await say('Nên chọn **phương án B** nếu bạn cần xong trong tháng.\n\n| Phương án | Thời gian | Điểm mạnh |\n|---|---|---|\n| A | 6 tuần | Làm kỹ, ít rủi ro |\n| B | 3 tuần | Ra mắt sớm, sửa dần |\n\n')
    await say('Việc cần chốt trước:\n\n- Ai duyệt nội dung\n- Ngày khoá phạm vi\n\n```js\nconst tuan = phuongAn === "B" ? 3 : 6\n```\n')
    return end()
  }
  await say(`Mình là Kim đây. Đây là tin nhắn thứ ${users.length} của bạn trong cuộc này. Bạn cứ nói tiếp, mình đang vểnh tai.`)
  end()
})
if (process.argv[1].endsWith('fake-ai.mjs')) server.listen(+(process.env.PORT ?? 4010), '127.0.0.1')
