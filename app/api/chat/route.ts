import {
  consumeStream, convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, isStepCount, smoothStream,
  streamText, toUIMessageStream, type ModelMessage,
} from 'ai'
import { after } from 'next/server'
import { z } from 'zod'
import { reach, usable } from '@/lib/server/apps'
import { guard, json, meOf } from '@/lib/server/auth'
import { answeredBy, detailOf, kimModel, troubleOf } from '@/lib/server/free-models'
import { quickCommand, sayQuick } from '@/lib/server/quick'
import { instructions, kimTools, type TasksOut } from '@/lib/server/tools'
import type { Who } from '@/lib/server/who'
import { loadChat, loadWorkspace, mutate, readFile, updateChat } from '@/lib/server/workspace'
import { effortSchema, modelSchema, pluginSchema, styleSchema } from '@/lib/shared/choice'
import { day } from '@/lib/shared/dates'
import { recall } from '@/lib/shared/recall'
import { uid, type KimMessage, type Space } from '@/lib/shared/types'

export const maxDuration = 300

const text = z.object({ type: z.literal('text'), text: z.string().max(24_000) })
const doc = z.object({
  type: z.literal('data-doc'),
  data: z.object({ name: z.string().max(200), kind: z.string().max(20), text: z.string().max(60_000), truncated: z.boolean().optional() }),
})
const image = z.object({
  type: z.literal('file'), mediaType: z.literal('image/jpeg'), filename: z.string().max(200).optional(),
  url: z.string().regex(/^(\/api\/files\/[\w-]{1,100}|data:image\/jpeg;base64,[\w+/=]{1,3000000})$/),
})
const userMessage = z.object({
  id: z.string().min(1).max(100), role: z.literal('user'),
  parts: z.array(z.discriminatedUnion('type', [text, doc, image])).min(1).max(8),
})
const body = z.object({
  space: z.enum(['personal', 'work']),
  chatId: z.string().regex(/^[\w-]{1,100}$/),
  /** Names this attempt, so that pressing stop affects no later one. */
  run: z.string().min(1).max(100),
  message: userMessage,
  /** Everything after this message is replaced; null means the very start. */
  afterId: z.string().max(100).nullable(),
  choice: z.object({ model: modelSchema.default(''), effort: effortSchema.default('low'), style: styleSchema.default('natural'), off: z.array(pluginSchema).max(4).default([]) }).default({ model: '', effort: 'low', style: 'natural', off: [] }),
  /** Temporary chats are never stored, so the client carries the history. */
  temporary: z.array(z.object({ id: z.string().max(100), role: z.enum(['user', 'assistant']), text: z.string().max(24_000) })).max(40).optional(),
})

/** Tools that fetch something for Kim to talk about, so a turn never ends on them. */
const READS = new Set(['list_tasks', 'see_spending', 'see_meals', 'search_notes', 'see_events'])
const plain = (m: KimMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')
const titleOf = (m: KimMessage) => {
  const doc = m.parts.find((p) => p.type === 'data-doc')
  const line = plain(m).replace(/^(?:hey )?kim(?: ơi)?[,!]?\s*/i, '').split('\n')[0].trim() || doc?.data.name || 'Ảnh'
  const short = line.length > 60 ? line.slice(0, 60).replace(/\s\S*$/, '') + '…' : line
  return short.charAt(0).toUpperCase() + short.slice(1)
}

/** Recent turns within a fixed budget. Old attachments shrink, old images are dropped. */
async function forModel(who: Who, messages: KimMessage[]): Promise<ModelMessage[]> {
  let budget = 60_000
  const kept: KimMessage[] = []
  for (const m of messages.slice(-30).reverse()) {
    const newest = kept.length === 0
    const parts = await Promise.all(
      m.parts.map(async (p): Promise<KimMessage['parts'][number] | null> => {
        if (p.type === 'data-doc') {
          const t = newest ? p.data.text : p.data.text.slice(0, 6000)
          return { type: 'text', text: `<tep ten="${p.data.name.replace(/["<>]/g, '')}">\n${t}\n</tep>` }
        }
        if (p.type === 'file') {
          if (kept.length > 4) return { type: 'text', text: '[ảnh đã gửi trước đó]' }
          if (p.url.startsWith('data:')) return p
          const f = await readFile(who, p.url.slice('/api/files/'.length))
          return f ? { ...p, url: `data:image/jpeg;base64,${f.body.toString('base64')}` } : { type: 'text', text: '[ảnh không còn]' }
        }
        return p.type === 'reasoning' ? null : p
      }),
    )
    const next = { ...m, parts: parts.filter((p) => p !== null) }
    const size = next.parts.reduce((n, p) => n + (p.type === 'text' ? p.text.length : 400), 0)
    if (!newest && size > budget) break
    budget -= size
    kept.unshift(next)
  }
  while (kept.length > 1 && kept[0].role === 'assistant') kept.shift()
  return convertToModelMessages(kept, { ignoreIncompleteToolCalls: true })
}

export async function POST(req: Request) {
  const me = await guard(req)
  if (me instanceof Response) return me
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json({ error: 'length' }, 400)
  const { space, chatId, afterId, temporary, run, choice } = parsed.data
  const message: KimMessage = { ...parsed.data.message, metadata: { at: Date.now() } }

  let before: KimMessage[]
  if (temporary) before = temporary.map((m) => ({ id: m.id, role: m.role, parts: [{ type: 'text', text: m.text }] }))
  else {
    const { doc } = await loadChat(me, space, chatId)
    const at = afterId === null ? -1 : doc.messages.findIndex((m) => m.id === afterId)
    // A message we never stored (its reply failed) is simply not part of the history.
    before = afterId !== null && at < 0 ? doc.messages : doc.messages.slice(0, at + 1)
  }
  const messages = [...before, message]
  const replyId = uid()

  let settle = () => {}
  const settled = new Promise<void>((r) => (settle = r))
  after(() => settled)

  const save = async (reply: KimMessage) => {
    try {
      if (temporary || !reply.parts.some((p) => p.type !== 'step-start' && p.type !== 'reasoning')) return
      const clean = { ...reply, parts: reply.parts.filter((p) => p.type !== 'reasoning') }
      let stopped = false
      await updateChat(me, space, chatId, (d) => {
        // The person pressed stop: what they kept on screen is the answer.
        if (d.stopped?.includes(run)) {
          stopped = true
          return null
        }
        return { id: chatId, messages: [...messages, clean], stopped: d.stopped }
      })
      if (stopped) return
      const { ws } = await loadWorkspace(me, space)
      const known = ws.chats.find((c) => c.id === chatId)
      if (!known || known.legacy || Date.now() - known.at > 10 * 60_000)
        await mutate(me, space, [{ op: 'chat.put', id: chatId, title: titleOf(messages[0]), at: Date.now() }])
    } catch (e) {
      console.error('save failed', (e as Error).message)
    } finally {
      settle()
    }
  }
  const respond = (stream: ReturnType<typeof createUIMessageStream<KimMessage>>) =>
    createUIMessageStreamResponse({ stream, consumeSseStream: consumeStream, headers: { 'cache-control': 'no-store' } })

  const apps = await reach(me)
  const tools = kimTools(me, space, chatId, apps)
  const question = plain(message)
  const found = temporary || message.parts.some((p) => p.type !== 'text') ? null : quickCommand(question, day())
  const quick = !found || choice.off.includes(found.plugin) || (found.plugin === 'apps' && !usable(apps)[found.tool as 'see_events']) ? null : found
  if (quick) {
    return respond(
      createUIMessageStream<KimMessage>({
        generateId: () => replyId,
        originalMessages: messages,
        execute: async ({ writer }) => {
          writer.write({ type: 'start', messageId: replyId, messageMetadata: { at: Date.now(), local: true } })
          const id = uid()
          const opts = { toolCallId: id, messages: [], context: undefined } as never
          writer.write({ type: 'tool-input-available', toolCallId: id, toolName: quick.tool, input: quick.input })
          const run = tools[quick.tool].execute as unknown as (input: unknown, o: unknown) => Promise<object>
          const output = await run(quick.input, opts)
          writer.write({ type: 'tool-output-available', toolCallId: id, output })
          const said = sayQuick(quick, output)
          writer.write({ type: 'text-start', id: 't' })
          writer.write({ type: 'text-delta', id: 't', delta: said })
          writer.write({ type: 'text-end', id: 't' })
          writer.write({ type: 'finish' })
        },
        onError: () => 'busy',
        onEnd: ({ responseMessage }) => save(responseMessage),
      }),
    )
  }

  try {
    const vision = messages.slice(-5).some((m) => m.parts.some((p) => p.type === 'file'))
    const [{ name }, model, { ws }] = await Promise.all([meOf(me), kimModel(me, vision, choice.model, choice.effort), loadWorkspace(me, space)])
    if (!model) {
      settle()
      return json({ error: 'connect' }, 409)
    }
    const memory = ws.settings.memory && !choice.off.includes('memory')
    const used = temporary || !memory ? [] : recall(ws.memories, question)
    const { add_tasks, list_tasks, update_task, remove_tasks, draft_email, remember, forget } = tools
    const open = Object.fromEntries(Object.entries(usable(apps)).filter(([, on]) => on).map(([name]) => [name, tools[name as keyof typeof tools]]))
    const active = {
      ...(choice.off.includes('tasks') ? {} : { add_tasks, list_tasks, update_task, remove_tasks }),
      ...(choice.off.includes('email') ? {} : { draft_email }),
      ...(memory ? { remember, forget } : {}),
      ...(choice.off.includes('apps') ? {} : open),
    }
    const result = streamText({
      model,
      instructions: instructions(name, space as Space, used, memory, !!temporary, apps, choice),
      messages: await forModel(me, messages),
      tools: temporary || !Object.keys(active).length ? undefined : (active as typeof tools),
      // One request answers most turns: stop as soon as Kim has both acted and spoken.
      stopWhen: [
        isStepCount(5),
        ({ steps }) => {
          const s = steps.at(-1)
          return !!s && s.text.trim().length > 12 && s.toolCalls.length > 0 && s.toolCalls.every((c) => !READS.has(c.toolName)) &&
            s.toolResults.every((r) => !((r.output as TasksOut)?.clashes?.length)) && s.toolResults.length === s.toolCalls.length
        },
      ],
      // Thinking counts towards the reply, so a careful answer needs more room.
      maxOutputTokens: { low: 4000, medium: 10_000, high: 16_000 }[choice.effort],
      maxRetries: 0,
      experimental_transform: smoothStream({ delayInMs: 12 }),
      timeout: { totalMs: 270_000 },
    })
    return respond(
      toUIMessageStream<typeof tools, KimMessage>({
        stream: result.stream as never,
        originalMessages: messages,
        generateMessageId: () => replyId,
        sendReasoning: false,
        messageMetadata: ({ part }) =>
          part.type === 'start'
            ? { at: Date.now(), ...(used.length ? { remembered: used.map((m) => m.text) } : {}) }
            : part.type === 'finish-step'
              ? { model: answeredBy(part.response.modelId) }
            : part.type === 'finish'
              ? { finish: part.finishReason }
              : undefined,
        onError: (e) => {
          const t = troubleOf(e)
          console.error('chat', t, detailOf(e))
          return `${t}: ${detailOf(e)}`
        },
        onEnd: ({ responseMessage }) => save(responseMessage),
      }) as never,
    )
  } catch (e) {
    settle()
    return json({ error: `${troubleOf(e)}: ${detailOf(e)}` }, 503)
  }
}
