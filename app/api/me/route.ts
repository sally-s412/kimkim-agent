import { dropPay } from '@/lib/server/apps/links'
import { signOut } from '@/lib/server/apps/kimpay'
import { endSession, guard, json, saveAuth } from '@/lib/server/auth'
import { removePerson, renamed } from '@/lib/server/people'
import { cleanName } from '@/lib/shared/people'

export async function PATCH(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const name = cleanName(String((await req.json().catch(() => null))?.name ?? ''))
  if (!name) return json({ error: 'bad' }, 400)
  await saveAuth(me, (d) => ({ ...d, name }))
  await renamed(me, name)
  return json({ name })
}
/** Someone leaving takes everything with them. The owner's own data is never removed this way. */
export async function DELETE(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  if (me.owner) return json({ error: 'forbidden' }, 403)
  await signOut(me).catch(dropPay)
  await removePerson(me.id)
  await endSession()
  return json({ ok: true })
}
