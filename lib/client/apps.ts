'use client'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { AppStatus, CalEvent, Glance } from '../shared/apps'
import { day } from '../shared/dates'
import { api, useApp } from './app'

/** Kept in memory only: spending, meals and events are never written to this device by KimKim. */
type Kept = { status: AppStatus | null; failed: boolean; glance: Glance | null; at: number; on: string }
const blank: Kept = { status: null, failed: false, glance: null, at: 0, on: '' }
let kept = blank
const hear = new Set<() => void>()
const set = (k: Partial<Kept>) => { kept = { ...kept, ...k }; hear.forEach((f) => f()) }
const listen = (f: () => void) => { hear.add(f); return () => void hear.delete(f) }
export const forgetApps = () => set(blank)

export const connected = (s: AppStatus | null) => !!s && !!(s.kimpay || s.notes || s.bistro || s.calendar.length)
export function useApps() {
  const k = useSyncExternalStore(listen, () => kept, () => blank)
  const refresh = useCallback(async () => {
    try { set({ status: await api<AppStatus>('/api/apps'), failed: false, at: 0 }) } catch { set({ failed: true }) }
  }, [])
  return { ...k, refresh }
}
/** Events, the next meal and today's spending, for the home card. Read again after five minutes. */
export function useGlance() {
  const { session } = useApp()
  const { glance, on, status, at, refresh } = useApps()
  useEffect(() => {
    if (session !== 'in') return
    const look = async () => {
      if (document.visibilityState !== 'visible') return
      if (!kept.status) await refresh()
      if (!connected(kept.status)) return
      if (kept.on === day() && Date.now() - kept.at < 5 * 60_000) return
      set({ at: Date.now(), on: day() })
      try { set({ glance: await api<Glance>('/api/apps?glance') }) } catch { set({ at: 0 }) }
    }
    void look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [session, refresh, status])
  return at && on === day() && connected(status) ? glance : null
}
/** Events for the two weeks the day strip shows. */
let weeks: { key: string; at: number; events: CalEvent[] } | null = null
export const loadEvents = async (from: string, to: string) => {
  const key = from + to
  if (weeks?.key === key && Date.now() - weeks.at < 5 * 60_000) return weeks.events
  const { events } = await api<{ events: CalEvent[] }>(`/api/apps?events&from=${from}&to=${to}`)
  weeks = { key, at: Date.now(), events }
  return events
}
export const forgetEvents = () => { weeks = null }
