import { guard, json } from '@/lib/server/auth'
import { readFile } from '@/lib/server/workspace'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = await guard(req)
  if (no) return no
  const f = await readFile((await params).id)
  if (!f) return json({ error: 'missing' }, 404)
  return new Response(new Uint8Array(f.body), {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  })
}
