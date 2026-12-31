import 'server-only'
import { cleanName } from '../shared/people'
import { authDoc, createAuth, forgetAuth, nameOf } from './auth'
import { Conflict, readJson, root, store, writeJson } from './store'
import { home, memberOf, OWNER, whoFrom, type Who } from './who'

/** Free storage is shared by everyone, so the house stays small. */
export const MAX_PEOPLE = 10
export type Person = { id: string; email: string; name: string; at: number }
export type People = { invites: { email: string; at: number }[]; people: Person[] }
const file = () => root() + 'people.json'

export async function loadPeople() {
  const r = await readJson<People>(file())
  return { doc: r?.value ?? { invites: [], people: [] }, etag: r?.etag ?? null }
}
async function change(f: (d: People) => People | null) {
  for (let i = 0; ; i++) {
    const { doc, etag } = await loadPeople()
    const next = f(doc)
    if (!next) return doc
    try {
      await writeJson(file(), next, etag)
      return next
    } catch (e) {
      if (!(e instanceof Conflict) || i >= 4) throw e
      await new Promise((r) => setTimeout(r, 60 * 2 ** i))
    }
  }
}

/** Gmail ignores dots and what follows a plus, so an invitation should too. */
export function sameMail(a: string, b: string) {
  const plain = (s: string) => {
    const [name, host = ''] = s.trim().toLowerCase().split('@')
    return /^(gmail|googlemail)\.com$/.test(host) ? name.split('+')[0].replaceAll('.', '') + '@gmail.com' : `${name}@${host}`
  }
  return plain(a) === plain(b)
}

export async function invite(email: string): Promise<People | 'full' | 'known'> {
  const mine = (await authDoc(OWNER, true)).doc.google?.email
  if (mine && sameMail(mine, email)) return 'known'
  let no: 'full' | 'known' | null = null
  const doc = await change((d) => {
    no = d.people.some((p) => sameMail(p.email, email)) || d.invites.some((i) => sameMail(i.email, email)) ? 'known' : d.people.length + d.invites.length >= MAX_PEOPLE ? 'full' : null
    return no ? null : { ...d, invites: [...d.invites, { email: email.trim().toLowerCase(), at: Date.now() }] }
  })
  return no ?? doc
}
export const uninvite = (email: string) => change((d) => ({ ...d, invites: d.invites.filter((i) => !sameMail(i.email, email)) }))

/** Closes the account first, then clears everything it kept. The name leaves the list last, so a removal cut short can be tried again. */
export async function removePerson(id: string) {
  const who = whoFrom(id)
  if (!who || who.owner) throw new Error('Only a member can be removed')
  await forgetAuth(who)
  await store().clear(home(who))
  return change((d) => ({ ...d, people: d.people.filter((p) => p.id !== id) }))
}

export type Google = { sub: string; email: string; verified: boolean; name: string }
/** Who a Google account opens the door for: the owner, someone who already lives here, or someone invited. Anyone else is null. */
export async function admit(g: Google): Promise<Who | null> {
  if ((await authDoc(OWNER, true)).doc.google?.sub === g.sub) return OWNER
  const who = memberOf(g.sub)
  const known = await authDoc(who, true)
  const listed = (d: People, name: string): People => ({ invites: d.invites.filter((i) => !sameMail(i.email, g.email)), people: [...d.people, { id: who.id, email: g.email, name, at: Date.now() }] })
  if (known.exists) {
    // Repairs the owner's list if the very first visit was cut short.
    await change((d) => (d.people.some((p) => p.id === who.id) ? null : listed(d, nameOf(who, known.doc))))
    return who
  }
  if (!g.verified || !(await loadPeople()).doc.invites.some((i) => sameMail(i.email, g.email))) return null
  const name = cleanName(g.name) || cleanName(g.email.split('@')[0]) || 'Bạn'
  // Nothing an earlier account may have left behind is ever handed on.
  await store().clear(home(who))
  await createAuth(who, { epoch: 1, passkeys: [], name, google: { sub: g.sub, email: g.email, at: Date.now() } })
  await change((d) => (d.people.some((p) => p.id === who.id) ? null : listed(d, name)))
  return who
}
export const renamed = (who: Who, name: string) => (who.owner ? null : change((d) => ({ ...d, people: d.people.map((p) => (p.id === who.id ? { ...p, name } : p)) })))
