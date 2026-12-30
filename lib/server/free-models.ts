import 'server-only'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { APICallError, type LanguageModel } from 'ai'
import { modelName, type Effort, type ModelInfo } from '../shared/choice'
import { readJson, root, store, writeJson } from './store'
import { open, seal } from './vault'

/** A test double may replace the provider locally; a deployment can never do this. */
const base = () => (!process.env.VERCEL && process.env.KIM_TEST_AI_URL) || 'https://openrouter.ai/api/v1'

/* ---------- the owner's key ---------- */
type AiDoc = { sealed: string; at: number; allowTraining?: boolean }
const file = () => root() + 'ai.json'
let doc: { at: number; value: AiDoc | null } | null = null
async function aiDoc() {
  if (!doc || Date.now() - doc.at > 60_000) doc = { at: Date.now(), value: (await readJson<AiDoc>(file()))?.value ?? null }
  return doc.value
}
export async function saveKey(key: string) {
  const old = await aiDoc()
  const value = { sealed: await seal('ai-key', { key }), at: Date.now(), allowTraining: old?.allowTraining }
  await writeJson(file(), value)
  doc = { at: Date.now(), value }
}
export async function setAllowTraining(allow: boolean) {
  const old = await aiDoc()
  const value = { sealed: '', at: Date.now(), ...old, allowTraining: allow }
  await writeJson(file(), value)
  doc = { at: Date.now(), value }
}
export async function forgetKey() {
  await store().remove(file())
  doc = { at: Date.now(), value: null }
}
export async function aiKey(): Promise<{ key: string; source: 'server' | 'account'; allowTraining: boolean } | null> {
  const d = await aiDoc()
  const allowTraining = !!d?.allowTraining
  if (process.env.OPENROUTER_API_KEY) return { key: process.env.OPENROUTER_API_KEY, source: 'server', allowTraining }
  const opened = d?.sealed ? await open<{ key: string }>('ai-key', d.sealed) : null
  return opened?.key ? { key: opened.key, source: 'account', allowTraining } : null
}

/* ---------- proof that a model costs nothing ---------- */
export type CatalogModel = {
  id: string
  name?: string
  /** Which thinking levels the model accepts; sending another one can be refused. */
  reasoning?: { mandatory?: boolean; supported_efforts?: string[] | null } | null
  pricing: Record<string, unknown>
  supported_parameters?: string[]
  architecture?: { input_modalities?: string[]; output_modalities?: string[] }
  context_length?: number
}
/** Every price OpenRouter publishes for the model must be exactly zero. */
export function isFree(m: CatalogModel) {
  const prices = Object.values(m.pricing ?? {}).filter((v) => typeof v === 'string' || typeof v === 'number')
  return (
    (m.id.endsWith(':free') || m.id === 'openrouter/free') &&
    m.pricing?.prompt !== undefined &&
    m.pricing?.completion !== undefined &&
    prices.every((v) => Number(v) === 0)
  )
}
/** Best first, judged on Vietnamese, tool use and size. Unlisted free models come after these. */
const PREFERRED = [/^z-ai\/glm/, /^google\/gemma-4-31b/, /^nvidia\/nemotron-3-ultra/, /^prime-intellect\/intellect/, /^nvidia\/nemotron-3\.5-super/, /^google\/gemma/]
const PREFERRED_VISION = [/^google\/gemma-4-31b/, /^google\/gemma/, /^nvidia\/nemotron-3\.5-super/, /^particle-ai/]
const SKIP = /lfm|toolcall|nano|^~/
export function choose(models: CatalogModel[], vision: boolean): string[] {
  const order = vision ? PREFERRED_VISION : PREFERRED
  const score = (id: string) => {
    const i = order.findIndex((r) => r.test(id))
    return id === 'openrouter/free' ? 99 : i < 0 ? 50 : i
  }
  return models
    .filter(isFree)
    .filter((m) => m.supported_parameters?.includes('tools') && !SKIP.test(m.id))
    .filter((m) => !vision || m.architecture?.input_modalities?.includes('image'))
    .map((m) => m.id)
    .sort((a, b) => score(a) - score(b))
}
export class NotVerified extends Error {}
let catalog: { at: number; models: CatalogModel[] } | null = null
type Thinking = { effort?: string; enabled?: boolean }
const WANT: Record<Effort, string[]> = { low: ['low', 'minimal', 'none', 'medium', 'high'], medium: ['medium', 'high', 'low'], high: ['high', 'xhigh', 'max', 'medium'] }
/** The owner's level in the words this model understands. */
export function thinking(m: CatalogModel | undefined, level: Effort): Thinking {
  const r = m?.reasoning
  if (!r) return {}
  if (r.supported_efforts === null) return { effort: level }
  if (r.supported_efforts) {
    const effort = WANT[level].find((e) => r.supported_efforts!.includes(e) && !(e === 'none' && r.mandatory))
    return effort ? { effort } : {}
  }
  return r.mandatory ? {} : { enabled: level !== 'low' }
}
const same = (a: Thinking, b: Thinking) => a.effort === b.effort && a.enabled === b.enabled
/** Only the levels that make a real difference for this model. */
export function levels(m: CatalogModel | undefined): Effort[] {
  const kept: Effort[] = []
  for (const l of ['low', 'high', 'medium'] as const) if (!kept.some((k) => same(thinking(m, k), thinking(m, l)))) kept.push(l)
  return kept.length < 2 ? [] : (['low', 'medium', 'high'] as const).filter((l) => kept.includes(l))
}
const nameOf = (m: CatalogModel | undefined, id: string) => m?.name?.replace(/^[^:]+:\s*/, '').replace(/\s*\(free\)\s*$/i, '').trim() || modelName(id)
export async function modelList(): Promise<ModelInfo[]> {
  const ids = (await verifiedModels(false)).filter((i) => i !== 'openrouter/free')
  return ids.map((id) => {
    const m = catalog?.models.find((x) => x.id === id)
    return { id, name: nameOf(m, id), maker: m?.name?.match(/^([^:]+):/)?.[1] ?? '', vision: !!m?.architecture?.input_modalities?.includes('image'), levels: levels(m) }
  })
}
export const answeredBy = (id: string) => nameOf(catalog?.models.find((m) => m.id === id), id)
async function verifiedModels(vision: boolean) {
  if (!catalog || Date.now() - catalog.at > 6 * 3_600_000) {
    try {
      const r = await fetch(base() + '/models', { signal: AbortSignal.timeout(8000), cache: 'no-store' })
      if (!r.ok) throw new Error(String(r.status))
      catalog = { at: Date.now(), models: (await r.json()).data }
    } catch {
      // An old list no longer proves today's price, so stop rather than guess.
      catalog = null
      throw new NotVerified()
    }
  }
  const ids = choose(catalog.models, vision)
  if (!ids.length) throw new NotVerified()
  return ids
}

/* ---------- the model Kim talks through ---------- */
function group(key: string, ids: string[], allowTraining: boolean, think: Thinking) {
  const provider = createOpenAICompatible({
    name: 'openrouter',
    baseURL: base(),
    apiKey: key,
    headers: { 'X-Title': 'KimKim Agent' },
    transformRequestBody: (body) => ({
      ...body,
      model: ids[0],
      models: ids,
      reasoning: { exclude: true, ...think },
      // Second lock, enforced by OpenRouter itself: refuse any endpoint above zero.
      provider: {
        max_price: { prompt: 0, completion: 0, request: 0, image: 0 },
        data_collection: allowTraining ? 'allow' : 'deny',
      },
    }),
  })
  return provider.chatModel(ids[0])
}
type V4 = ReturnType<typeof group>
/** Tries the next group of free models only when nothing has been said yet. */
export async function kimModel(vision: boolean, pick = '', level: Effort = 'low'): Promise<LanguageModel | null> {
  const k = await aiKey()
  if (!k) return null
  const ids = await verifiedModels(vision)
  const last = ids.includes('openrouter/free') ? ['openrouter/free'] : []
  const named = ids.filter((i) => i !== 'openrouter/free')
  const how = (id: string) => thinking(catalog?.models.find((m) => m.id === id), level)
  const alike = (list: string[], n: number) => list.filter((id) => same(how(id), how(list[0]))).slice(0, n)
  // A picked model goes first and alone. It must still be on today's verified free list; the rest only step in if it cannot answer.
  const lead = pick && named.includes(pick) ? [pick] : alike(named, 3)
  const rest = alike(named.filter((i) => !lead.includes(i)), 3)
  const groups = [lead, [...rest.slice(0, 3 - last.length), ...last]].filter((g) => g.length)
  const models = groups.map((g) => group(k.key, g, k.allowTraining, how(g[0])))
  const first = models[0]
  const attempt = async <T>(run: (m: V4) => PromiseLike<T>): Promise<T> => {
    for (let i = 0; ; i++) {
      try {
        return await run(models[i])
      } catch (e) {
        const code = APICallError.isInstance(e) ? e.statusCode : 0
        const dailyLimit = APICallError.isInstance(e) && /per-day|daily/i.test(e.responseBody ?? '')
        if (i + 1 >= models.length || code === 401 || code === 402 || dailyLimit || (e as Error)?.name === 'AbortError') throw e
      }
    }
  }
  return new Proxy(first, {
    get(target, prop, self) {
      if (prop === 'doStream') return (o: Parameters<V4['doStream']>[0]) => attempt((m) => m.doStream(o))
      if (prop === 'doGenerate') return (o: Parameters<V4['doGenerate']>[0]) => attempt((m) => m.doGenerate(o))
      return Reflect.get(target, prop, self)
    },
  })
}

/* ---------- what is left today ---------- */
export async function quota() {
  const k = await aiKey()
  if (!k) return null
  const r = await fetch(base() + '/key', {
    headers: { Authorization: `Bearer ${k.key}` },
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  }).catch(() => null)
  if (!r) return { ok: false as const, reason: 'offline' as const }
  if (r.status === 401) return { ok: false as const, reason: 'revoked' as const }
  if (!r.ok) return { ok: false as const, reason: 'offline' as const }
  const { data } = await r.json()
  const f = data?.free_model_daily_requests
  return {
    ok: true as const,
    limit: typeof f?.limit === 'number' ? f.limit : null,
    remaining: typeof f?.remaining === 'number' ? Math.max(0, f.remaining) : null,
    expiresAt: (data?.expires_at as string | null) ?? null,
  }
}

export type Trouble = 'connect' | 'quota' | 'busy' | 'privacy' | 'unverified' | 'length' | 'offline'
export function troubleOf(e: unknown): Trouble {
  if (e instanceof NotVerified) return 'unverified'
  const err = (e as { lastError?: unknown })?.lastError ?? e
  if (APICallError.isInstance(err)) {
    const text = err.responseBody ?? ''
    if (err.statusCode === 401) return 'connect'
    if (err.statusCode === 402) return 'quota'
    if (err.statusCode === 429) return /per-day|daily/i.test(text) ? 'quota' : 'busy'
    if (err.statusCode === 404 || err.statusCode === 403) return /data polic|privacy|data_collection|guardrail/i.test(text) ? 'privacy' : 'busy'
    if (err.statusCode === 400 && /context|too long|maximum/i.test(text)) return 'length'
    if (err.statusCode === undefined) return 'offline'
    return 'busy'
  }
  return 'busy'
}
export { base as aiBase }
