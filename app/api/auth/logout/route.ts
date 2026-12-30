import { endSession, guard, json, saveAuth } from '@/lib/server/auth'

export async function POST(req: Request) {
  const no = await guard(req)
  if (no) return no
  if (new URL(req.url).searchParams.has('everywhere')) await saveAuth((d) => ({ ...d, epoch: d.epoch + 1 }))
  await endSession()
  return json({ ok: true })
}
