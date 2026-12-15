// Relationships: people, when he last was in touch, notes, and decisions about
// them ("do not lend Ravi money again"). Pure functions.

import { latest, statusOf, type Decision } from './decisions'
import { localDay, MAX_TEXT, type Entry } from './records'

export interface Person {
  type: 'person'
  id: string
  version: number
  created: string
  name: string
  /** Free words: cousin, mentor, client… */
  relation: string
  /** How often he wants to be in touch, in days (optional). */
  keepInTouchDays?: number
  notes: string
  status: 'active' | 'archived'
  /** How this person is for him: red harmful, orange careful, green good, blue priority. */
  colour?: PersonColour
  /** The most he spends on this person in a month, in paise. 0 = nothing. */
  monthlyLimit?: number
}

export const PERSON_COLOURS = {
  red: { label: 'Harmful', hint: 'Keep away; spend nothing' },
  orange: { label: 'Careful', hint: 'Mostly takes; keep it small' },
  green: { label: 'Good', hint: 'Good for you' },
  blue: { label: 'Priority', hint: 'Comes first' },
} as const
export type PersonColour = keyof typeof PERSON_COLOURS
const isColour = (c: unknown): c is PersonColour => typeof c === 'string' && Object.prototype.hasOwnProperty.call(PERSON_COLOURS, c)
const okLimit = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0

export const HOW = ['met', 'call', 'message', 'helped', 'other'] as const
export type How = (typeof HOW)[number]
export const HOW_LABEL: Record<How, string> = { met: 'Met', call: 'Call', message: 'Message', helped: 'Helped them', other: 'Other' }

export interface Contact {
  type: 'contact'
  id: string
  version: 1
  created: string
  personId: string
  /** YYYY-MM-DD */
  day: string
  how: How
  note: string
  /** A binding decision this contact went against, and why. */
  againstDecision?: string
  reason?: string
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const dayNumber = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, dd) / 86_400_000
}

function checkGap(n: number | undefined): number | undefined {
  if (n === undefined) return undefined
  if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('Keep in touch every 1 to 365 days.')
  return n
}

export function newPerson(f: { name: string; relation: string; notes: string; keepInTouchDays?: number }, now: Date, id: string): Person {
  const name = f.name.trim()
  if (!name || name.length > 100) throw new Error('Give a name.')
  const p: Person = { type: 'person', id, version: 1, created: now.toISOString(), name, relation: f.relation.trim().slice(0, 60), notes: f.notes.slice(0, MAX_TEXT), status: 'active' }
  const gap = checkGap(f.keepInTouchDays)
  if (gap !== undefined) p.keepInTouchDays = gap
  return p
}

export function updatePerson(p: Person, patch: Partial<Pick<Person, 'notes' | 'relation' | 'keepInTouchDays' | 'status' | 'colour' | 'monthlyLimit'>>, now: Date): Person {
  const next: Person = { ...p, ...patch, version: p.version + 1, created: now.toISOString() }
  if ('colour' in patch) {
    if (patch.colour === undefined) delete next.colour
    else if (!isColour(patch.colour)) throw new Error('Pick a colour.')
  }
  if ('monthlyLimit' in patch) {
    if (patch.monthlyLimit === undefined) delete next.monthlyLimit
    else if (!okLimit(patch.monthlyLimit)) throw new Error('A limit is zero or more rupees.')
  }
  if ('keepInTouchDays' in patch) {
    const gap = checkGap(patch.keepInTouchDays)
    if (gap === undefined) delete next.keepInTouchDays
    else next.keepInTouchDays = gap
  }
  next.notes = next.notes.slice(0, MAX_TEXT)
  return next
}

export function newContact(
  f: { personId: string; day: string; how: How; note: string; againstDecision?: string; reason?: string },
  now: Date,
  id: string,
): Contact {
  if (!DAY.test(f.day)) throw new Error('Pick the day.')
  const c: Contact = { type: 'contact', id, version: 1, created: now.toISOString(), personId: f.personId, day: f.day, how: f.how, note: f.note.trim().slice(0, MAX_TEXT) }
  if (f.againstDecision) {
    const reason = f.reason?.trim()
    if (!reason) throw new Error('Say why you went against the decision.')
    c.againstDecision = f.againstDecision
    c.reason = reason.slice(0, MAX_TEXT)
  }
  return c
}

export function lastContact(p: Person, contacts: Contact[]): string | null {
  let last: string | null = null
  for (const c of contacts) if (c.personId === p.id && (!last || c.day > last)) last = c.day
  return last
}

export function daysSinceContact(p: Person, contacts: Contact[], now: Date): number | null {
  const last = lastContact(p, contacts)
  return last === null ? null : dayNumber(localDay(now)) - dayNumber(last)
}

export function dueForContact(p: Person, contacts: Contact[], now: Date): boolean {
  if (!p.keepInTouchDays || p.status !== 'active') return false
  const since = lastContact(p, contacts) ?? localDay(new Date(p.created))
  return dayNumber(localDay(now)) - dayNumber(since) >= p.keepInTouchDays
}

/** Binding decisions about this person that helping them would go against. */
export function conflicts(personId: string, how: How, decisions: Decision[], now: Date): Decision[] {
  if (how !== 'helped') return []
  return latest(decisions).filter((d) => d.personId === personId && statusOf(d, now) === 'binding')
}

export function decodePerson(v: Record<string, unknown>): Person | null {
  const ok =
    typeof v.name === 'string' && v.name.trim() !== '' && v.name.length <= 100 &&
    typeof v.relation === 'string' && v.relation.length <= 60 &&
    typeof v.notes === 'string' && v.notes.length <= MAX_TEXT &&
    (v.keepInTouchDays === undefined || (Number.isInteger(v.keepInTouchDays) && (v.keepInTouchDays as number) >= 1 && (v.keepInTouchDays as number) <= 365)) &&
    (v.status === 'active' || v.status === 'archived') &&
    (v.colour === undefined || isColour(v.colour)) &&
    (v.monthlyLimit === undefined || okLimit(v.monthlyLimit))
  return ok ? (v as unknown as Person) : null
}

// ------------------------------------------------------------------ money with a person

const money = (e: Entry, personId: string) => (e.kind === 'spend' || e.kind === 'received') && e.personId === personId && !!e.amount

/** What he gave (spends) and got (money received), all time and in one month (YYYY-MM). Latest versions in. */
export function personMoney(latestEntries: Entry[], personId: string, month: string) {
  const r = { gave: 0, got: 0, monthGave: 0, monthGot: 0 }
  for (const e of latestEntries) {
    if (!money(e, personId)) continue
    const inMonth = e.day.startsWith(`${month}-`)
    if (e.kind === 'spend') { r.gave += e.amount!; if (inMonth) r.monthGave += e.amount! }
    else { r.got += e.amount!; if (inMonth) r.monthGot += e.amount! }
  }
  return r
}

/** Every money record with this person, newest day first. */
export function personHistory(latestEntries: Entry[], personId: string): Entry[] {
  return latestEntries.filter((e) => money(e, personId)).sort((a, b) => b.day.localeCompare(a.day) || b.created.localeCompare(a.created))
}

/** How far a new spend of `amount` would take this month past the person's limit (0 = within, or no limit). */
export function overPersonLimit(p: Person, latestEntries: Entry[], month: string, amount: number): number {
  if (p.monthlyLimit === undefined) return 0
  return Math.max(0, personMoney(latestEntries, p.id, month).monthGave + amount - p.monthlyLimit)
}

export function decodeContact(v: Record<string, unknown>, version: number): Contact | null {
  const ok =
    version === 1 &&
    typeof v.personId === 'string' && v.personId.length <= 100 &&
    typeof v.day === 'string' && DAY.test(v.day) &&
    HOW.includes(v.how as How) &&
    typeof v.note === 'string' && v.note.length <= MAX_TEXT &&
    (v.againstDecision === undefined || (typeof v.againstDecision === 'string' && typeof v.reason === 'string' && v.reason.trim() !== ''))
  return ok ? (v as unknown as Contact) : null
}
