import { z } from 'zod'
import { effortSchema, modelSchema, pluginSchema, styleSchema } from './choice'
import type { Activity, Workspace } from './types'
import { uid } from './types'

const id = z.string().min(1).max(100)
export const taskSchema = z.object({
  id,
  title: z.string().trim().min(1).max(350),
  date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
  time: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/),
  minutes: z.number().int().min(5).max(1440),
  high: z.boolean(),
  done: z.boolean(),
  doneAt: z.number().optional(),
  note: z.string().max(2000).optional(),
})
const kind = z.enum(['profile', 'preference', 'work', 'project', 'person', 'decision', 'goal', 'daily'])
export const memorySchema = z.object({ id, kind, text: z.string().trim().min(1).max(600), at: z.number() })
const state = z.enum(['planned', 'running', 'waiting', 'completed', 'failed', 'cancelled'])
const base = { id, state, at: z.number(), resolvedAt: z.number().optional(), chatId: id.optional() }
const approvalSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('email'), to: z.string().max(400), subject: z.string().max(250), body: z.string().max(10_000) }),
  z.object({ ...base, kind: z.literal('remove-tasks'), taskIds: z.array(id).max(200), titles: z.array(z.string()).max(200) }),
  z.object({ ...base, kind: z.literal('forget'), memoryIds: z.array(id).max(200), texts: z.array(z.string()).max(200) }),
])

export const opSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('task.put'), task: taskSchema }),
  z.object({ op: z.literal('task.remove'), id }),
  z.object({ op: z.literal('memory.put'), memory: memorySchema }),
  z.object({ op: z.literal('memory.remove'), id }),
  z.object({ op: z.literal('chat.put'), id, title: z.string().trim().min(1).max(100), at: z.number() }),
  z.object({ op: z.literal('chat.patch'), id, title: z.string().trim().min(1).max(100).optional(), pinned: z.boolean().optional(), archived: z.boolean().optional() }),
  z.object({ op: z.literal('chat.remove'), id }),
  z.object({ op: z.literal('settings'), memory: z.boolean().optional(), readAloud: z.boolean().optional(), model: modelSchema.optional(), effort: effortSchema.optional(), style: styleSchema.optional(), off: z.array(pluginSchema).max(3).optional() }),
  z.object({ op: z.literal('approval.put'), approval: approvalSchema }),
  z.object({ op: z.literal('approval.resolve'), id, approve: z.boolean(), at: z.number() }),
  z.object({ op: z.literal('activity.add'), title: z.string().max(300), detail: z.string().max(600).optional(), state, chatId: id.optional(), at: z.number(), id }),
  z.object({ op: z.literal('activity.clear') }),
])
export type Op = z.infer<typeof opSchema>
export const opsSchema = z.array(opSchema).min(1).max(100)

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list]

/** Pure reducer, shared by the server and by the client's optimistic updates. */
export function applyOp(ws: Workspace, op: Op): Workspace {
  const log = (title: string, state: Activity['state'], at: number, extra: Partial<Activity> = {}): Activity[] =>
    [{ id: uid(), at, title, state, ...extra }, ...ws.activity].slice(0, 200)
  switch (op.op) {
    case 'task.put':
      return { ...ws, tasks: upsert(ws.tasks, op.task).slice(0, 2500) }
    case 'task.remove':
      return { ...ws, tasks: ws.tasks.filter((t) => t.id !== op.id) }
    case 'memory.put':
      return { ...ws, memories: upsert(ws.memories, op.memory).slice(0, 500) }
    case 'memory.remove':
      return { ...ws, memories: ws.memories.filter((m) => m.id !== op.id) }
    case 'chat.put': {
      const old = ws.chats.find((c) => c.id === op.id)
      const next = { ...old, id: op.id, title: old?.title ?? op.title, at: op.at }
      delete next.legacy
      return { ...ws, chats: upsert(ws.chats, next) }
    }
    case 'chat.patch':
      return {
        ...ws,
        chats: ws.chats.map((c) =>
          c.id === op.id
            ? { ...c, title: op.title ?? c.title, pinned: op.pinned ?? c.pinned, archived: op.archived ?? c.archived }
            : c,
        ),
      }
    case 'chat.remove':
      return { ...ws, chats: ws.chats.filter((c) => c.id !== op.id) }
    case 'settings':
      return {
        ...ws,
        settings: { ...ws.settings, ...Object.fromEntries(Object.entries(op).filter(([k, v]) => k !== 'op' && v !== undefined)) },
      }
    case 'approval.put':
      return { ...ws, approvals: upsert(ws.approvals, op.approval).slice(0, 200) }
    case 'approval.resolve': {
      const a = ws.approvals.find((x) => x.id === op.id)
      if (!a || a.state !== 'waiting') return ws
      const approvals = ws.approvals.map((x) =>
        x.id === a.id ? { ...x, state: op.approve ? ('completed' as const) : ('cancelled' as const), resolvedAt: op.at } : x,
      )
      const chatId = a.chatId
      const state = op.approve ? 'completed' : 'cancelled'
      if (a.kind === 'email')
        return {
          ...ws,
          approvals,
          activity: log(
            op.approve ? 'Đã chuyển email sang ứng dụng thư' : 'Đã bỏ bản nháp email',
            state,
            op.at,
            { detail: (a.subject || 'Không có tiêu đề') + (op.approve ? '. Bạn là người bấm gửi.' : ''), chatId },
          ),
        }
      if (a.kind === 'remove-tasks')
        return {
          ...ws,
          approvals,
          tasks: op.approve ? ws.tasks.filter((t) => !a.taskIds.includes(t.id)) : ws.tasks,
          activity: log(op.approve ? `Đã xoá ${a.taskIds.length} việc` : 'Không xoá việc', state, op.at, {
            detail: a.titles.join(', ').slice(0, 300),
            chatId,
          }),
        }
      return {
        ...ws,
        approvals,
        memories: op.approve ? ws.memories.filter((m) => !a.memoryIds.includes(m.id)) : ws.memories,
        activity: log(op.approve ? `Kim đã quên ${a.memoryIds.length} điều` : 'Kim vẫn nhớ', state, op.at, { chatId }),
      }
    }
    case 'activity.add': {
      const { op: _, ...entry } = op
      return { ...ws, activity: [entry, ...ws.activity].slice(0, 200) }
    }
    case 'activity.clear':
      return { ...ws, activity: [] }
  }
}
export const applyOps = (ws: Workspace, ops: Op[]) => ops.reduce(applyOp, ws)
