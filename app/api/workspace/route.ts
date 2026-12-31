import { guard, json } from '@/lib/server/auth'
import { loadWorkspace, mutate } from '@/lib/server/workspace'
import { opsSchema } from '@/lib/shared/ops'

const spaceOf = (req: Request) => (new URL(req.url).searchParams.get('space') === 'work' ? 'work' : 'personal')

export async function GET(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  try {
    return json((await loadWorkspace(me, spaceOf(req))).ws)
  } catch (e) {
    console.error('load failed', (e as Error).message)
    return json({ error: 'offline' }, 503)
  }
}
export async function POST(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const ops = opsSchema.safeParse(await req.json().catch(() => null))
  if (!ops.success) return json({ error: 'invalid' }, 400)
  try {
    return json(await mutate(me, spaceOf(req), ops.data))
  } catch (e) {
    console.error('save failed', (e as Error).message)
    return json({ error: 'offline' }, 503)
  }
}
