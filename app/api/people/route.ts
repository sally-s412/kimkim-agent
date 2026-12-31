import { z } from 'zod'
import { guard, json } from '@/lib/server/auth'
import { googleReady } from '@/lib/server/firebase'
import { invite, loadPeople, MAX_PEOPLE, removePerson, uninvite, type People } from '@/lib/server/people'

/** Only the owner says who may live here. This never shows anything a person keeps. */
const show = (d: People) => json({ ...d, ready: googleReady(), max: MAX_PEOPLE })
async function owner(req: Request) {
  const me = await guard(req)
  return me instanceof Response ? me : me.owner ? null : json({ error: 'forbidden' }, 403)
}
export async function GET(req: Request) {
  return (await owner(req)) ?? show((await loadPeople()).doc)
}
export async function POST(req: Request) {
  const no = await owner(req)
  if (no) return no
  const b = z.object({ email: z.string().trim().email().max(200) }).safeParse(await req.json().catch(() => null))
  if (!b.success) return json({ error: 'bad' }, 400)
  const r = await invite(b.data.email)
  return typeof r === 'string' ? json({ error: r }, 409) : show(r)
}
export async function DELETE(req: Request) {
  const no = await owner(req)
  if (no) return no
  const q = new URL(req.url).searchParams
  const id = q.get('id'), email = q.get('email')
  if (id && /^u[0-9a-f]{24}$/.test(id)) return show(await removePerson(id))
  if (email) return show(await uninvite(email))
  return json({ error: 'bad' }, 400)
}
