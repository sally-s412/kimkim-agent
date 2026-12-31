import { z } from 'zod'
import { guard, json } from '@/lib/server/auth'
import { loadChat, loadWorkspace, mutate, removeChat, updateChat } from '@/lib/server/workspace'
import type { KimMessage, Space } from '@/lib/shared/types'

type Ctx = { params: Promise<{ id: string }> }
const spaceOf = (req: Request): Space => (new URL(req.url).searchParams.get('space') === 'work' ? 'work' : 'personal')

export async function GET(req: Request, { params }: Ctx) {
  const me = await guard(req)
  if (me instanceof Response) return me
  try {
    return json((await loadChat(me, spaceOf(req), (await params).id)).doc)
  } catch {
    return json({ error: 'offline' }, 503)
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const { id } = await params
  await removeChat(me, spaceOf(req), id)
  return json(await mutate(me, spaceOf(req), [{ op: 'chat.remove', id }]))
}

const stop = z.object({
  run: z.string().max(100),
  title: z.string().trim().min(1).max(100),
  afterId: z.string().max(100).nullable(),
  user: z.looseObject({ id: z.string().max(100), role: z.literal('user'), parts: z.array(z.looseObject({ type: z.string() })).max(8) }),
  reply: z.looseObject({ id: z.string().max(100), role: z.literal('assistant'), parts: z.array(z.looseObject({ type: z.string() })).max(40) }).nullable(),
})
/** Stop: keep exactly what was on screen, and tell the running reply not to save. */
export async function PUT(req: Request, { params }: Ctx) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const raw = await req.text()
  if (raw.length > 400_000) return json({ error: 'length' }, 413)
  const p = stop.safeParse((() => { try { return JSON.parse(raw) } catch { return null } })())
  if (!p.success) return json({ error: 'length' }, 400)
  const { id } = await params
  const space = spaceOf(req)
  const { user, reply, afterId, title, run } = p.data as unknown as { run: string; user: KimMessage; reply: KimMessage | null; afterId: string | null; title: string }
  await updateChat(me, space, id, (d) => {
    const at = afterId === null ? -1 : d.messages.findIndex((m) => m.id === afterId)
    const before = afterId !== null && at < 0 ? d.messages : d.messages.slice(0, at + 1)
    return { id, messages: reply ? [...before, user, reply] : before, stopped: [...(d.stopped ?? []), run].slice(-20) }
  })
  const { ws } = await loadWorkspace(me, space)
  if (reply && !ws.chats.some((c) => c.id === id && !c.legacy)) await mutate(me, space, [{ op: 'chat.put', id, title, at: Date.now() }])
  return json({ ok: true })
}
