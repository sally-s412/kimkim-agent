'use client'
/** What stays on the device: unsent drafts, and a copy of recent data for offline reading. */
const DB = 'kimkim'
let db: Promise<IDBDatabase> | undefined
const open = () =>
  (db ??= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  }))
export async function recallLocal<T>(key: string): Promise<T | undefined> {
  try {
    const d = await open()
    return await new Promise((ok) => {
      const r = d.transaction('kv').objectStore('kv').get(key)
      r.onsuccess = () => ok(r.result)
      r.onerror = () => ok(undefined)
    })
  } catch {
    return undefined
  }
}
export async function keepLocal(key: string, value: unknown) {
  try {
    const d = await open()
    d.transaction('kv', 'readwrite').objectStore('kv').put(value, key)
  } catch {}
}
export async function dropLocal(key?: string) {
  try {
    const t = (await open()).transaction('kv', 'readwrite')
    const s = t.objectStore('kv')
    if (key) s.delete(key)
    else s.clear()
    // Waits until it is really gone, since the page may close right after.
    await new Promise<void>((ok) => { t.oncomplete = t.onerror = t.onabort = () => ok() })
  } catch {}
  if (!key) for (const k of Object.keys(localStorage)) if (k.startsWith('kim-draft')) localStorage.removeItem(k)
}
export const draft = {
  get: (id: string) => { try { return localStorage.getItem('kim-draft:' + id) ?? '' } catch { return '' } },
  set: (id: string, v: string) => { try { v ? localStorage.setItem('kim-draft:' + id, v) : localStorage.removeItem('kim-draft:' + id) } catch {} },
}
