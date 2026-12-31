import 'server-only'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { BlobNotFoundError, BlobPreconditionFailedError, del, get, list, put } from '@vercel/blob'

export class Conflict extends Error {}
export type Stored = { body: Buffer; etag: string; type: string }
type Store = {
  read(key: string): Promise<Stored | null>
  /** etag null means "must not exist yet"; undefined means "overwrite". */
  write(key: string, body: Buffer | string, etag?: string | null, type?: string): Promise<string>
  remove(key: string): Promise<void>
  /** Everything under a member's folder. Refuses any other place. */
  clear(folder: string): Promise<void>
}
const MEMBER_FOLDER = /^kim-v4(-preview)?\/u\/u[0-9a-f]{24}\/$/
const onlyMember = (folder: string) => { if (!MEMBER_FOLDER.test(folder)) throw new Error('Not a member folder') }

/** Production data and preview data never share a folder. */
export const root = () => (process.env.VERCEL_ENV === 'production' || !process.env.VERCEL ? 'kim-v4/' : 'kim-v4-preview/')
export const legacyRoot = () => (process.env.VERCEL_ENV === 'production' || !process.env.VERCEL ? 'desk-v3/' : 'test-v3/')

const blob: Store = {
  async read(key) {
    try {
      const r = await get(key, { access: 'private', useCache: false })
      if (!r || r.statusCode !== 200) return null
      return {
        body: Buffer.from(await new Response(r.stream).arrayBuffer()),
        etag: r.blob.etag,
        type: r.blob.contentType ?? 'application/octet-stream',
      }
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null
      throw e
    }
  },
  async write(key, body, etag, type = 'application/json') {
    try {
      const r = await put(key, body, {
        access: 'private',
        contentType: type,
        addRandomSuffix: false,
        allowOverwrite: etag !== null,
        ...(etag ? { ifMatch: etag } : {}),
      })
      return r.etag
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || /already exists|precondition/i.test(String(e))) throw new Conflict()
      throw e
    }
  },
  async remove(key) {
    await del(key)
  },
  async clear(folder) {
    onlyMember(folder)
    for (;;) {
      const { blobs, hasMore } = await list({ prefix: folder, limit: 1000 })
      if (blobs.length) await del(blobs.map((b) => b.pathname))
      if (!hasMore) return
    }
  },
}

/** Local folder used for development and tests, when no Blob store is connected. */
const dir = () => process.env.KIM_DATA_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data')
const tag = (b: Buffer | string) => createHash('sha1').update(b).digest('hex')
let chain: Promise<unknown> = Promise.resolve()
const disk: Store = {
  async read(key) {
    try {
      const body = await readFile(path.join(/*turbopackIgnore: true*/ dir(), key))
      return { body, etag: tag(body), type: key.endsWith('.jpg') ? 'image/jpeg' : 'application/json' }
    } catch {
      return null
    }
  },
  write(key, body, etag) {
    const job = chain.then(async () => {
      if (etag !== undefined) {
        const now = await disk.read(key)
        if ((now?.etag ?? null) !== etag) throw new Conflict()
      }
      const file = path.join(/*turbopackIgnore: true*/ dir(), key)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file + '.tmp', body)
      await rename(file + '.tmp', file)
      return tag(body)
    })
    chain = job.catch(() => {})
    return job
  },
  async remove(key) {
    await rm(path.join(/*turbopackIgnore: true*/ dir(), key), { force: true })
  },
  async clear(folder) {
    onlyMember(folder)
    await rm(path.join(/*turbopackIgnore: true*/ dir(), folder), { recursive: true, force: true })
  },
}

export const hasBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN || !!process.env.BLOB_STORE_ID
export function store(): Store {
  if (hasBlob()) return blob
  if (process.env.VERCEL) throw new Error('No storage connected')
  return disk
}

export async function readJson<T>(key: string): Promise<{ value: T; etag: string } | null> {
  const r = await store().read(key)
  return r && { value: JSON.parse(r.body.toString('utf8')) as T, etag: r.etag }
}
export const writeJson = (key: string, value: unknown, etag?: string | null) =>
  store().write(key, JSON.stringify(value), etag)
