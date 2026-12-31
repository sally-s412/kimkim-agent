import { guard, json } from '@/lib/server/auth'
import { saveFile } from '@/lib/server/workspace'
import { uid } from '@/lib/shared/types'

/** Receives a photo the browser has already shrunk to a small JPEG. */
export async function POST(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const body = Buffer.from(await req.arrayBuffer())
  if (body.length > 1_500_000) return json({ error: 'length' }, 413)
  if (body[0] !== 0xff || body[1] !== 0xd8) return json({ error: 'invalid' }, 400)
  const id = uid()
  await saveFile(me, id, body)
  return json({ url: '/api/files/' + id })
}
