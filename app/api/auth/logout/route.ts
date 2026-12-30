import { dropPay } from '@/lib/server/apps/links'
import { signOut } from '@/lib/server/apps/kimpay'
import { endSession, guard, json, saveAuth } from '@/lib/server/auth'

export async function POST(req: Request) {
  const no = await guard(req)
  if (no) return no
  if (new URL(req.url).searchParams.has('everywhere')) await saveAuth((d) => ({ ...d, epoch: d.epoch + 1 }))
  // KimPay is opened per device, so leaving this device closes it too.
  await signOut().catch(dropPay)
  await endSession()
  return json({ ok: true })
}
