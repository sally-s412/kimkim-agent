import 'server-only'
import { hkdfSync } from 'node:crypto'
import { EncryptJWT, jwtDecrypt } from 'jose'

export const hasSecret = () => !process.env.VERCEL || !!(process.env.KIM_SECRET || process.env.BLOB_READ_WRITE_TOKEN)
/** One master secret, one derived key per purpose. */
function key(purpose: string) {
  const master = process.env.KIM_SECRET || process.env.BLOB_READ_WRITE_TOKEN
  if (!master && process.env.VERCEL) throw new Error('No secret configured')
  return new Uint8Array(hkdfSync('sha256', master || 'local-development-only', 'kimkim-agent-v4', purpose, 32))
}
export async function seal(purpose: string, payload: Record<string, unknown>, ttl?: string) {
  const jwt = new EncryptJWT(payload).setProtectedHeader({ alg: 'dir', enc: 'A256GCM' }).setIssuedAt()
  if (ttl) jwt.setExpirationTime(ttl)
  return jwt.encrypt(key(purpose))
}
export async function open<T>(purpose: string, token?: string): Promise<(T & { iat: number }) | null> {
  if (!token) return null
  try {
    const { payload } = await jwtDecrypt(token, key(purpose), {
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    })
    return payload as T & { iat: number }
  } catch {
    return null
  }
}
