export type Me = { id: string; name: string; owner: boolean; email?: string }
/** What Kim may call someone. It goes into Kim's instructions, so it can only ever be a name. */
export const cleanName = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim()
