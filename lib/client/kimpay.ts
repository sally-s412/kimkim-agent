'use client'
import { api } from './app'

/** KimPay's own key steps, done in this browser: the password never leaves it. */
const enc = new TextEncoder()
type Bytes = Uint8Array<ArrayBuffer>
const to64 = (b: Bytes) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const from64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export async function deriveKeys(login: string, password: string) {
  const name = login.normalize('NFC').trim().toLowerCase()
  const salt = await crypto.subtle.digest('SHA-256', enc.encode('kimkim-thu-chi/' + name))
  const typed = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits'])
  const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 }, typed, 256)
  const root = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits'])
  const expand = async (info: string) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('kimkim-thu-chi/' + info) }, root, 256))
  return { login: name, auth: to64(await expand('auth')), box: await expand('box') }
}
export async function openKey(box: Bytes, sealed: string) {
  const key = await crypto.subtle.importKey('raw', box, 'AES-GCM', false, ['decrypt'])
  const b = from64(sealed)
  return to64(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: enc.encode('key') }, key, b.subarray(12))))
}
export async function connectKimPay(login: string, password: string, code?: string) {
  const k = await deriveKeys(login, password)
  const { key } = await api<{ key: string }>('/api/apps', { json: { app: 'kimpay', login: k.login, auth: k.auth, ...(code && { code }) } })
  await api('/api/apps', { json: { app: 'kimpay-key', book: await openKey(k.box, key) } })
}
