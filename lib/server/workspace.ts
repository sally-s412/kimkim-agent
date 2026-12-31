import 'server-only'
import { applyOps, type Op } from '../shared/ops'
import { emptyWorkspace, type Approval, type ChatDoc, type ChatInfo, type KimMessage, type Space, type Workspace } from '../shared/types'
import { Conflict, legacyRoot, readJson, store, writeJson } from './store'
import { home, type Who } from './who'

/* ---------- data written by version 3 ---------- */
type LegacyMessage = {
  id: string
  q: string
  answer: string
  engine: string
  ids: string[]
  draft?: { subject: string; body: string; state: 'pending' | 'opened' | 'cancelled' }
}
type LegacyDoc = {
  revision: number
  data: {
    tasks: { id: string; title: string; date: string; high: boolean; done: boolean }[]
    chats: { id: string; title: string; messages: LegacyMessage[] }[]
  }
}
/** Version 3 only ever had one person, so nobody else is shown its file. */
const legacyDoc = async (who: Who, space: Space) => (who.owner ? readJson<LegacyDoc>(legacyRoot() + space + '.json') : null)

/** Builds the new workspace from the old file. The old file is only ever read. */
export function fromLegacy(old: LegacyDoc, now = Date.now()): Workspace {
  const chats: ChatInfo[] = old.data.chats.map((c, i) => ({ id: c.id, title: c.title || 'Trò chuyện', at: -i, legacy: true }))
  const approvals: Approval[] = old.data.chats.flatMap((c) =>
    c.messages
      .filter((m) => m.draft?.state === 'pending')
      .map((m) => ({
        id: m.id,
        kind: 'email' as const,
        state: 'waiting' as const,
        at: now,
        chatId: c.id,
        to: '',
        subject: m.draft!.subject,
        body: m.draft!.body,
      })),
  )
  return {
    ...emptyWorkspace(),
    importedAt: now,
    tasks: old.data.tasks.map((t) => ({ ...t, date: /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : '', time: '', minutes: 60 })),
    chats,
    approvals,
  }
}
export function legacyMessages(messages: LegacyMessage[]): KimMessage[] {
  return messages.flatMap((m): KimMessage[] => [
    { id: m.id + '-q', role: 'user', parts: [{ type: 'text', text: m.q }] },
    { id: m.id, role: 'assistant', parts: [{ type: 'text', text: m.answer }] },
  ])
}

/* ---------- workspace ---------- */
const file = (who: Who, space: Space) => `${home(who)}${space}/workspace.json`

export async function loadWorkspace(who: Who, space: Space): Promise<{ ws: Workspace; etag: string | null }> {
  const r = await readJson<Workspace>(file(who, space))
  if (r) return { ws: { ...emptyWorkspace(), ...r.value }, etag: r.etag }
  const old = await legacyDoc(who, space)
  // Not written here: the import is saved together with the first change.
  return { ws: old ? fromLegacy(old.value) : emptyWorkspace(), etag: null }
}

export async function mutate(who: Who, space: Space, ops: Op[]): Promise<Workspace> {
  for (let i = 0; ; i++) {
    const { ws, etag } = await loadWorkspace(who, space)
    const next = applyOps(ws, ops)
    try {
      await writeJson(file(who, space), next, etag)
      return next
    } catch (e) {
      if (!(e instanceof Conflict) || i >= 5) throw e
      await new Promise((r) => setTimeout(r, 60 * 2 ** i + Math.random() * 60))
    }
  }
}

/* ---------- conversations ---------- */
const safe = (id: string) => /^[\w-]{1,100}$/.test(id)
const chatFile = (who: Who, space: Space, id: string) => `${home(who)}${space}/chats/${id}.json`

export async function loadChat(who: Who, space: Space, id: string): Promise<{ doc: ChatDoc; etag: string | null }> {
  if (!safe(id)) throw new Error('Bad chat id')
  const r = await readJson<ChatDoc>(chatFile(who, space, id))
  if (r) return { doc: r.value, etag: r.etag }
  const old = await legacyDoc(who, space)
  const c = old?.value.data.chats.find((x) => x.id === id)
  return { doc: { id, messages: c ? legacyMessages(c.messages) : [] }, etag: null }
}
export async function updateChat(who: Who, space: Space, id: string, change: (d: ChatDoc) => ChatDoc | null) {
  for (let i = 0; ; i++) {
    const { doc, etag } = await loadChat(who, space, id)
    const next = change(doc)
    if (!next) return doc
    try {
      await writeJson(chatFile(who, space, id), next, etag)
      return next
    } catch (e) {
      if (!(e instanceof Conflict) || i >= 4) throw e
      await new Promise((r) => setTimeout(r, 80 * 2 ** i))
    }
  }
}
export async function removeChat(who: Who, space: Space, id: string) {
  if (!safe(id)) return
  const { doc } = await loadChat(who, space, id)
  await store().remove(chatFile(who, space, id))
  for (const p of doc.messages.flatMap((m) => m.parts))
    if (p.type === 'file' && p.url.startsWith('/api/files/')) await removeFile(who, p.url.slice(11)).catch(() => {})
}

/* ---------- images ---------- */
const imageFile = (who: Who, id: string) => `${home(who)}files/${id}.jpg`
export async function saveFile(who: Who, id: string, body: Buffer) {
  await store().write(imageFile(who, id), body, null, 'image/jpeg')
}
export const readFile = (who: Who, id: string) => (safe(id) ? store().read(imageFile(who, id)) : Promise.resolve(null))
export const removeFile = (who: Who, id: string) => (safe(id) ? store().remove(imageFile(who, id)) : Promise.resolve())
