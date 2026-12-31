import 'server-only'
import { createDecipheriv, hkdfSync } from 'node:crypto'
import { APPS, type Meal, type MealsOut } from '../../shared/apps'
import { day } from '../../shared/dates'
import { AppError, at, call, connect, secretsOf, type Link } from './links'
import type { Who } from '../who'
import names from './bistro-names.json'

const DISHES = names.dishes as unknown as Record<string, [string, number?]>
const GOODS = names.goods as unknown as Record<string, [string, string]>
type State = {
  picks?: Record<string, { id: string | null }>; plans?: Record<string, { dishId: string }>; eaten?: { date: string; meal: string; dishId: string }[]
  pantry?: { items: Record<string, number | null>; sample: boolean }; custom?: { id: string; name: string; minutes: number | null }[]
}
async function read(k: Link['bistro']): Promise<State> {
  const r = await call(at('bistro', APPS.bistro.url) + '/api/dong-bo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ do: 'lay', auth: k.auth, v: 0 }) })
  if (r.status === 404) throw new AppError('gone')
  const b = r.ok ? ((await r.json().catch(() => null)) as { d?: string } | null) : null
  if (!b?.d) throw new AppError('offline')
  const raw = Buffer.from(b.d, 'base64url')
  const open = createDecipheriv('aes-256-gcm', Buffer.from(k.box, 'base64url'), raw.subarray(0, 12)).setAAD(Buffer.from('kimkim-bistro/1')).setAuthTag(raw.subarray(-16))
  return JSON.parse(Buffer.concat([open.update(raw.subarray(12, -16)), open.final()]).toString()) as State
}

export async function connectBistro(who: Who, typed: string) {
  const code = typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!/^[2-9A-HJ-NP-Z]{24}$/.test(code)) throw new AppError('bad')
  const bits = (info: string) => Buffer.from(hkdfSync('sha256', code, '', 'kimkim-bistro/' + info, 32)).toString('base64url')
  const k = { auth: bits('auth'), box: bits('box') }
  await read(k)
  await connect(who, 'bistro', 'bistro', APPS.bistro.name, k)
}

export function mealsOn(s: State, date: string): Meal[] {
  const dish = (id: string) => { const own = s.custom?.find((x) => x.id === id); return own ? { name: own.name, minutes: own.minutes ?? undefined } : { name: DISHES[id]?.[0] ?? 'Một món mới trong Bistro', minutes: DISHES[id]?.[1] } }
  return (['sang', 'trua', 'toi'] as const).flatMap((meal): Meal[] => {
    const key = `${date}|${meal}`
    const ate = s.eaten?.find((e) => e.date === date && e.meal === meal)
    const id = ate?.dishId ?? s.plans?.[key]?.dishId ?? s.picks?.[key]?.id
    return id ? [{ meal, ...dish(id), state: ate ? 'eaten' : s.plans?.[key] ? 'chosen' : 'suggested' }] : []
  })
}
export async function meals(who: Who, date = day(), pantry = false): Promise<MealsOut | null> {
  const [k] = await secretsOf(who, 'bistro')
  if (!k) return null
  const s = await read(k)
  const items = pantry && s.pantry && !s.pantry.sample ? Object.entries(s.pantry.items) : null
  return {
    date, meals: mealsOn(s, date),
    ...(items && { pantry: items.filter(([, n]) => n !== 0).slice(0, 80).map(([id, n]) => { const g = GOODS[id]; return g ? `${g[0]}${n ? ` ${Math.round(n * 10) / 10} ${g[1]}` : ''}` : '' }).filter(Boolean) }),
  }
}
