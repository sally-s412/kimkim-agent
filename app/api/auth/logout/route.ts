import { dropPay } from '@/lib/server/apps/links'
import { signOut } from '@/lib/server/apps/kimpay'
import { endSession, guard, json, saveAuth } from '@/lib/server/auth'

export async function POST(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  if (new URL(req.url).searchParams.has('everywhere')) await saveAuth(me, (d) => ({ ...d, epoch: d.epoch + 1 }))
  // KimPay is opened per device, so leaving this device closes it too.
  await signOut(me).catch(dropPay)
  await endSession()
  return json({ ok: true })
}
