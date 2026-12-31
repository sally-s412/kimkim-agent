import 'server-only'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { APICallError, type LanguageModel } from 'ai'
import { modelName, type Effort, type ModelInfo } from '../shared/choice'
import { readJson, store, writeJson } from './store'
import { open, seal } from './vault'
import { home, type Who } from './who'

/** A test double may replace the provider locally; a deployment can never do this. */
const base = () => (!process.env.VERCEL && process.env.KIM_TEST_AI_URL) || 'https://openrouter.ai/api/v1'

/* ---------- each person's own key ---------- */
type AiDoc = { sealed: string; at: number; allowTraining?: boolean }
const file = (who: Who) => home(who) + 'ai.json'
const docs = new Map<string, { at: number; value: AiDoc | null }>()
const keep = (who: Who, value: AiDoc | null) => {
  if (docs.size > 60) docs.clear()
  docs.set(who.id, { at: Date.now(), value })
  return value
}
async function aiDoc(who: Who) {
  const hit = docs.get(who.id)
  return hit && Date.now() - hit.at < 60_000 ? hit.value : keep(who, (await readJson<AiDoc>(file(who)))?.value ?? null)
}
export async function saveKey(who: Who, key: string) {
  const old = await aiDoc(who)
  const value = { sealed: await seal('ai-key', { key }), at: Date.now(), allowTraining: old?.allowTraining }
  await writeJson(file(who), value)
  keep(who, value)
}
export async function setAllowTraining(who: Who, allow: boolean) {
  const old = await aiDoc(who)
  const value = { sealed: '', at: Date.now(), ...old, allowTraining: allow }
  await writeJson(file(who), value)
  keep(who, value)
}
export async function forgetKey(who: Who) {
  await store().remove(file(who))
  keep(who, null)
}
export async function aiKey(who: Who): Promise<{ key: string; source: 'server' | 'account'; allowTraining: boolean } | null> {
  const d = await aiDoc(who)
  const allowTraining = !!d?.allowTraining
  // A key set on the server is the owner's; nobody else spends it.
  if (who.owner && process.env.OPENROUTER_API_KEY) return { key: process.env.OPENROUTER_API_KEY, source: 'server', allowTraining }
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
type Begun = Awaited<ReturnType<V4['doStream']>>
class StreamFailed extends Error {
  constructor(readonly statusCode: number | undefined, message: string) { super(message) }
}
/** OpenRouter can answer 200 and only then report the failure inside the stream. Wait for the first real word, so another model can still step in. */
async function begun(starting: PromiseLike<Begun>): Promise<Begun> {
  const out = await starting
  const reader = out.stream.getReader()
  const held: unknown[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) throw new StreamFailed(undefined, 'empty reply')
    if (value.type === 'error') {
      void reader.cancel().catch(() => {})
      const e = value.error as { code?: unknown; message?: unknown } | string
      if (e instanceof Error) throw e
      throw new StreamFailed(typeof e === 'object' && Number(e?.code) ? Number(e.code) : undefined, typeof e === 'string' ? e : String(e?.message ?? 'stream error'))
    }
    if (value.type === 'finish') throw new StreamFailed(undefined, 'empty reply: ' + value.finishReason.unified)
    held.push(value)
    if ((value.type === 'text-delta' && value.delta.trim()) || value.type === 'tool-input-start' || value.type === 'tool-call') break
  }
  const stream = new ReadableStream({
    async pull(c) {
      if (held.length) return c.enqueue(held.shift() as never)
      const { done, value } = await reader.read()
      if (done) c.close()
      else c.enqueue(value as never)
    },
    cancel: (why) => reader.cancel(why),
  })
  return { ...out, stream: stream as Begun['stream'] }
}
/** Tries the next group of free models only when nothing has been said yet. */
export async function kimModel(who: Who, vision: boolean, pick = '', level: Effort = 'low'): Promise<LanguageModel | null> {
  const k = await aiKey(who)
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
  // The best group gets one more go after a short breath, this time without asking for a thinking level.
  const turns = [...groups.map((g) => ({ model: group(k.key, g, k.allowTraining, how(g[0])), again: false })), { model: group(k.key, lead, k.allowTraining, {}), again: true }]
  const first = turns[0].model
  const attempt = async <T>(run: (m: V4) => PromiseLike<T>, signal?: AbortSignal): Promise<T> => {
    const failed: { trouble: Trouble; detail: string }[] = []
    let pause = 2500
    for (const t of turns) {
      if (t.again) await new Promise((r) => setTimeout(r, pause))
      try {
        signal?.throwIfAborted()
        return await run(t.model)
      } catch (e) {
        if (signal?.aborted || (e as Error)?.name === 'AbortError') throw e
        const trouble = troubleOf(e)
        failed.push({ trouble, detail: detailOf(e) })
        console.error('model', trouble, failed.at(-1)!.detail)
        if (trouble === 'connect' || trouble === 'quota' || trouble === 'length') break
        const after = APICallError.isInstance(e) ? Number(e.responseHeaders?.['retry-after']) * 1000 : 0
        if (after > 0) pause = Math.min(after, 8000)
      }
    }
    // A reason the owner can act on says more than "busy".
    const tell = failed.find((f) => f.trouble === 'quota') ?? failed.find((f) => f.trouble === 'refused') ?? failed.find((f) => f.trouble === 'privacy') ?? failed[0]
    throw new Unanswered(tell.trouble, tell.detail)
  }
  return new Proxy(first, {
    get(target, prop, self) {
      if (prop === 'doStream') return (o: Parameters<V4['doStream']>[0]) => attempt((m) => begun(m.doStream(o)), o.abortSignal)
      if (prop === 'doGenerate') return (o: Parameters<V4['doGenerate']>[0]) => attempt((m) => m.doGenerate(o), o.abortSignal)
      return Reflect.get(target, prop, self)
    },
  })
}

/* ---------- what is left today ---------- */
export async function quota(who: Who) {
  const k = await aiKey(who)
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

export type Trouble = 'connect' | 'quota' | 'busy' | 'privacy' | 'refused' | 'unverified' | 'length' | 'offline'
/** Every free model was tried and none answered. */
export class Unanswered extends Error {
  constructor(readonly trouble: Trouble, readonly detail: string) { super(`${trouble}: ${detail}`) }
}
const rootOf = (e: unknown) => (e as { lastError?: unknown })?.lastError ?? e
const statusOf = (e: unknown) => (APICallError.isInstance(e) || e instanceof StreamFailed ? e.statusCode : undefined)
export function troubleOf(e: unknown): Trouble {
  if (e instanceof Unanswered) return e.trouble
  if (e instanceof NotVerified) return 'unverified'
  const err = rootOf(e)
  const code = statusOf(err)
  const text = APICallError.isInstance(err) ? (err.responseBody ?? err.message) : String((err as Error)?.message ?? '')
  if (/per-day|daily/i.test(text) && (code === 429 || code === 402)) return 'quota'
  if (code === 401) return 'connect'
  if (code === 402) return 'quota'
  if (/data polic|privacy|data_collection|guardrail/i.test(text)) return 'privacy'
  if (code === 400 || code === 413) return /context|too long|maximum/i.test(text) ? 'length' : 'refused'
  if (code === 403 || code === 404 || code === 422) return 'refused'
  if (APICallError.isInstance(err) && code === undefined) return 'offline'
  return 'busy'
}
/** What OpenRouter itself said, short enough to read out from a phone screen. */
export function detailOf(e: unknown): string {
  if (e instanceof Unanswered) return e.detail
  const err = rootOf(e)
  let said = String((err as Error)?.message ?? '')
  let from = ''
  if (APICallError.isInstance(err)) {
    try {
      const { error } = JSON.parse(err.responseBody ?? '')
      said = error?.metadata?.raw && typeof error.metadata.raw === 'string' ? error.metadata.raw : (error?.message ?? said)
      from = error?.metadata?.provider_name ?? ''
    } catch {}
  }
  return [statusOf(err), from, said.replace(/sk-or-[\w-]+/g, '').replace(/\s+/g, ' ').slice(0, 160)].filter(Boolean).join(' ')
}
export { base as aiBase }
