'use client'
import { Chat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { applyOps, type Op } from '../shared/ops'
import { emptyWorkspace, uid, type ChatDoc, type KimMessage, type Space, type Workspace } from '../shared/types'
import { dropLocal, keepLocal, recallLocal } from './local'

export type Theme = 'system' | 'light' | 'dark'
export type Quota = { ok: true; limit: number | null; remaining: number | null; expiresAt: string | null } | { ok: false; reason: 'offline' | 'revoked' } | null
export type Ai = { connected: boolean; source?: 'server' | 'account'; allowTraining?: boolean; quota?: Quota }
export type Toast = { id: number; text: string; tone?: 'bad'; action?: { label: string; run(): void } }
type Session = 'checking' | 'out' | 'in'
type App = ReturnType<typeof useAppState>
const Ctx = createContext<App | null>(null)
export const useApp = () => use(Ctx)!

export class SignedOut extends Error {}
/** All requests go through here, so an expired session always leads to the same place. */
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  const r = await fetch(url, {
    ...rest,
    ...(json === undefined ? {} : { method: rest.method ?? 'POST', body: JSON.stringify(json), headers: { 'content-type': 'application/json' } }),
  })
  if (r.status === 401) throw new SignedOut()
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'offline')
  return r.json()
}

export const textOf = (m: KimMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('\n').trim()
export const troubleIn = (e: Error | undefined) => {
  if (!e) return undefined
  const m = e.message.match(/quota|busy|connect|privacy|unverified|refused|length|signed-out/)?.[0]
  return m ?? 'offline'
}
/** The provider's own words, shown small under Kim's. */
export const detailIn = (e: Error | undefined) => e?.message.match(/(?:busy|privacy|refused|offline): ([^"]+)/)?.[1]?.trim()

export type KimChat = Chat<KimMessage> & { temporary?: boolean; run?: string }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function useAppState() {
  const [session, setSession] = useState<Session>('checking')
  const [gate, setGate] = useState<{ ready: boolean; passkey: boolean; google?: boolean; need?: string; place?: string }>({ ready: true, passkey: false })
  const [space, setSpaceState] = useState<Space>('personal')
  const [spaces, setSpaces] = useState<Partial<Record<Space, Workspace>>>({})
  const [stale, setStale] = useState(false)
  const [ai, setAi] = useState<Ai | null>(null)
  const [path, setPath] = useState('/')
  const [theme, setThemeState] = useState<Theme>('system')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [palette, setPalette] = useState(false)
  const [drawer, setDrawer] = useState(false)

  const toast = useCallback((text: string, more: Omit<Toast, 'id' | 'text'> = {}) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-1), { id, text, ...more }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), more.action ? 6000 : 3600)
  }, [])
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  /* ---------- navigation ---------- */
  const go = useCallback((to: string, replace = false) => {
    if (to !== location.pathname) history[replace ? 'replaceState' : 'pushState'](null, '', to)
    setPath(to)
    setDrawer(false)
    setPalette(false)
  }, [])
  useEffect(() => {
    const read = () => setPath(location.pathname)
    read()
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])

  /* ---------- theme ---------- */
  const setTheme = useCallback((t: Theme) => {
    localStorage.setItem('kim-theme', t)
    setThemeState(t)
    const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [])
  useEffect(() => {
    const saved = (localStorage.getItem('kim-theme') as Theme | null) ?? 'system'
    setTheme(saved)
    const m = matchMedia('(prefers-color-scheme: dark)')
    const follow = () => setTheme((localStorage.getItem('kim-theme') as Theme | null) ?? 'system')
    m.addEventListener('change', follow)
    return () => m.removeEventListener('change', follow)
  }, [setTheme])

  /* ---------- workspace: shown at once, then saved in order ---------- */
  const queue = useRef<Record<Space, Op[][]>>({ personal: [], work: [] })
  const busy = useRef<Record<Space, boolean>>({ personal: false, work: false })
  const show = useCallback((s: Space, ws: Workspace) => {
    const pending = queue.current[s].flat()
    setSpaces((all) => ({ ...all, [s]: pending.length ? applyOps(ws, pending) : ws }))
    void keepLocal('ws:' + s, ws)
  }, [])
  const leave = useCallback(() => setSession('out'), [])
  const flush = useCallback(
    async (s: Space) => {
      if (busy.current[s]) return
      busy.current[s] = true
      try {
        while (queue.current[s].length) {
          const batch = queue.current[s][0]
          const ws = await api<Workspace>('/api/workspace?space=' + s, { json: batch })
          queue.current[s].shift()
          void keepLocal('ops:' + s, queue.current[s])
          setStale(false)
          show(s, ws)
        }
      } catch (e) {
        if (e instanceof SignedOut) leave()
        else if ((e as Error).message === 'invalid') queue.current[s].shift()
        else setStale(true)
      } finally {
        busy.current[s] = false
      }
    },
    [leave, show],
  )
  const act = useCallback(
    (...ops: Op[]) => {
      queue.current[space].push(ops)
      setSpaces((all) => ({ ...all, [space]: applyOps(all[space] ?? emptyWorkspace(), ops) }))
      void keepLocal('ops:' + space, queue.current[space])
      void flush(space)
    },
    [flush, space],
  )
  const refresh = useCallback(
    async (s: Space) => {
      try {
        if (queue.current[s].length) await flush(s)
        show(s, await api<Workspace>('/api/workspace?space=' + s))
        setStale(false)
      } catch (e) {
        if (e instanceof SignedOut) leave()
        else setStale(true)
      }
    },
    [flush, leave, show],
  )
  const setSpace = useCallback((s: Space) => {
    localStorage.setItem('kim-space', s)
    setSpaceState(s)
  }, [])

  const refreshAi = useCallback(async (check = false) => {
    try {
      const next = await api<Ai>('/api/connect' + (check ? '?check' : ''))
      setAi((old) => ({ ...next, quota: next.quota === undefined ? old?.quota : next.quota }))
    } catch {}
  }, [])

  /* ---------- session ---------- */
  useEffect(() => {
    const saved = localStorage.getItem('kim-space')
    if (saved === 'work') setSpaceState('work')
    api<{ signedIn: boolean; ready: boolean; passkey: boolean; google?: boolean; need?: string; place?: string }>('/api/auth/login')
      .then((s) => {
        setGate(s)
        setSession(s.signedIn ? 'in' : 'out')
      })
      .catch(() => {
        // Offline: a device that was signed in may still read its own copy.
        setStale(true)
        setSession(localStorage.getItem('kim-known') ? 'in' : 'out')
      })
  }, [])
  useEffect(() => {
    if (session !== 'in') return
    localStorage.setItem('kim-known', '1')
    void (async () => {
      const [ws, ops] = await Promise.all([recallLocal<Workspace>('ws:' + space), recallLocal<Op[][]>('ops:' + space)])
      if (ops?.length && !queue.current[space].length) queue.current[space] = ops
      if (ws) setSpaces((all) => (all[space] ? all : { ...all, [space]: applyOps(ws, queue.current[space].flat()) }))
      await refresh(space)
    })()
    void refreshAi()
  }, [session, space, refresh, refreshAi])
  useEffect(() => {
    if (session !== 'in') return
    let last = Date.now()
    const back = () => {
      if (document.hidden || Date.now() - last < 30_000) return
      last = Date.now()
      void refresh(space)
    }
    const online = () => void refresh(space)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('online', online)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('online', online)
    }
  }, [session, space, refresh])

  /* ---------- conversations keep running while you look elsewhere ---------- */
  const chats = useRef(new Map<string, KimChat>())
  /** Read when a message leaves, so a change in the menu counts from the very next one. */
  const settings = useRef<Partial<Record<Space, Workspace['settings']>>>({})
  for (const s of ['personal', 'work'] as const) settings.current[s] = spaces[s]?.settings
  const chatFor = useCallback(
    (id: string, messages: KimMessage[] = [], temporary = false): KimChat => {
      const old = chats.current.get(id)
      if (old) return old
      const s = space
      const recover = async () => {
        // The connection dropped, but the server may well have finished and saved the reply.
        const asked = chat.messages.findLast((m) => m.role === 'user')?.id
        for (const pause of [1500, 4000, 9000, 20_000]) {
          await wait(pause)
          if (chat.status !== 'error') return
          const doc = await api<ChatDoc>(`/api/chats/${id}?space=${s}`).catch(() => null)
          const at = doc?.messages.findIndex((m) => m.id === asked) ?? -1
          if (doc && at >= 0 && doc.messages[at + 1]) {
            chat.messages = doc.messages
            chat.clearError()
            void refresh(s)
            return
          }
        }
      }
      const chat: KimChat = new Chat<KimMessage>({
        id,
        messages,
        generateId: uid,
        transport: new DefaultChatTransport<KimMessage>({
          api: '/api/chat',
          prepareSendMessagesRequest: ({ messages: all }) => {
            const at = all.findLastIndex((m) => m.role === 'user')
            const message = all[at]
            chat.run = uid()
            const { model = '', effort = 'low', style = 'natural', off = [] } = settings.current[s] ?? {}
            return {
              body: {
                space: s,
                chatId: id,
                run: chat.run,
                choice: { model, effort, style, off },
                message: { id: message.id, role: 'user', parts: message.parts },
                afterId: all.slice(0, at).findLast((m) => m.role === 'assistant')?.id ?? null,
                ...(temporary ? { temporary: all.slice(0, at).slice(-40).map((m) => ({ id: m.id, role: m.role, text: textOf(m).slice(0, 24_000) })) } : {}),
              },
            }
          },
        }),
        onError: (e) => {
          const t = troubleIn(e)
          if (t === 'signed-out') leave()
          if (t === 'offline' && !temporary) void recover()
          if (t === 'quota' || t === 'connect') void refreshAi(true)
        },
        onFinish: ({ isError, isAbort }) => {
          if (isError || isAbort || temporary) return
          void keepLocal('chat:' + id, chat.messages.slice(-60))
          void refresh(s)
        },
      })
      chat.temporary = temporary
      chats.current.set(id, chat)
      return chat
    },
    [space, refresh, refreshAi, leave],
  )
  const openChat = useCallback(
    async (id: string): Promise<KimChat> => {
      const live = chats.current.get(id)
      if (live) return live
      const kept = recallLocal<KimMessage[]>('chat:' + id)
      try {
        const doc = await api<ChatDoc>(`/api/chats/${id}?space=${space}`)
        void keepLocal('chat:' + id, doc.messages.slice(-60))
        return chatFor(id, doc.messages)
      } catch (e) {
        if (e instanceof SignedOut) leave()
        const local = await kept
        if (local?.length) return chatFor(id, local)
        throw e
      }
    },
    [chatFor, leave, space],
  )
  const forgetChat = useCallback((id: string) => {
    chats.current.delete(id)
    void dropLocal('chat:' + id)
  }, [])

  const signIn = useCallback(() => setSession('in'), [])
  const signOut = useCallback(async (everywhere = false) => {
    await fetch('/api/auth/logout' + (everywhere ? '?everywhere' : ''), { method: 'POST' }).catch(() => {})
    localStorage.removeItem('kim-known')
    chats.current.clear()
    queue.current = { personal: [], work: [] }
    await dropLocal()
    setSpaces({})
    setAi(null)
    location.assign('/')
  }, [])

  const ws = spaces[space]
  return useMemo(
    () => ({
      session, gate, space, setSpace, ws: ws ?? emptyWorkspace(), loaded: !!ws, stale, act, refresh: () => refresh(space), ai, refreshAi, path, go,
      theme, setTheme, toasts, toast, dismiss, palette, setPalette, drawer, setDrawer, chatFor, openChat, forgetChat, signIn, signOut,
    }),
    [session, gate, space, setSpace, ws, stale, act, refresh, ai, refreshAi, path, go, theme, setTheme, toasts, toast, dismiss, palette, drawer, chatFor, openChat, forgetChat, signIn, signOut],
  )
}
export function AppProvider({ children }: { children: ReactNode }) {
  return <Ctx value={useAppState()}>{children}</Ctx>
}
