import 'server-only'
import { createHash } from 'node:crypto'
import { root } from './store'

/**
 * The person a request is for. Everything that reads or writes private data takes one,
 * so forgetting whose data it is does not compile.
 */
export type Who = { readonly id: string; readonly owner: boolean }
export const OWNER: Who = { id: 'owner', owner: true }
const MEMBER = /^u[0-9a-f]{24}$/
/** The same Google account always leads to the same folder, without a list to look it up in. */
export const memberOf = (sub: string): Who => ({ id: 'u' + createHash('sha256').update('kimkim-member:' + sub).digest('hex').slice(0, 24), owner: false })
/** Sessions and links made before there were other people carry no name: they are the owner's. */
export const whoFrom = (id: string | undefined): Who | null => (id === undefined || id === OWNER.id ? OWNER : MEMBER.test(id) ? { id, owner: false } : null)
/** The owner's files stay where they have always been; everyone else has a folder of their own. */
export function home(who: Who) {
  if (who.owner) return root()
  if (!MEMBER.test(who.id)) throw new Error('Bad member')
  return `${root()}u/${who.id}/`
}
