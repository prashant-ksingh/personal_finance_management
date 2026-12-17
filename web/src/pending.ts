// Pending (owner 2026-12-17, D23): money owed both ways and promises both ways, each a sealed
// record with its reason, proof and part payments. Pure functions; the phone has the same in
// app/lib/src/pending.dart.

import { latest } from './decisions'
import { AREAS, formatRupees, localDay, MAX_TEXT, MAX_WHY, METHODS, type Area, type Entry, type Method, type NewEntry } from './records'
import { OPEN_STATUSES, taskStatus } from './tasks'

export type Side = 'mine' | 'theirs'
export type PendingStatus = 'open' | 'done' | 'dropped'

export interface Pending {
  type: 'pending'
  id: string
  version: number
  created: string
  area: Area
  /** mine: the owner owes it or promised it. theirs: the other person does. */
  side: Side
  title: string
  /** Paise. Without it, it is a promise. */
  amount?: number
  /** Paise already paid back, in parts. */
  paid?: number
  personId?: string
  /** The day it was given or promised (YYYY-MM-DD). */
  day: string
  due?: string
  why?: string
  method?: Method
  decisionId?: string
  notes?: string
  status: PendingStatus
}

export type PendingFields = Pick<Pending, 'area' | 'side' | 'title' | 'day'> & Partial<Pick<Pending, 'amount' | 'personId' | 'due' | 'why' | 'method' | 'decisionId' | 'notes'>>

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_TITLE = 200
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0

function checked(p: Pending): Pending {
  const out: Pending = { ...p, title: p.title.trim() }
  if (!out.title || out.title.length > MAX_TITLE) throw new Error('Write what it is, in under 200 letters.')
  if (!DAY.test(out.day)) throw new Error('Pick the day it was given or promised.')
  if (out.due && !DAY.test(out.due)) throw new Error('A due day is YYYY-MM-DD.')
  if (out.amount !== undefined && !money(out.amount)) throw new Error('The amount must be more than zero.')
  if (out.paid && (out.amount === undefined || out.paid > out.amount)) throw new Error('More was already paid than this amount.')
  out.why = out.why?.trim()
  out.notes = out.notes?.trim()
  if ((out.why?.length ?? 0) > MAX_WHY || (out.notes?.length ?? 0) > MAX_TEXT) throw new Error('That is too long.')
  for (const k of ['amount', 'paid', 'personId', 'due', 'why', 'method', 'decisionId', 'notes'] as const) if (!out[k]) delete out[k]
  return out
}

export const newPending = (f: PendingFields, now: Date, id: string): Pending => checked({ type: 'pending', id, version: 1, created: now.toISOString(), ...f, status: 'open' })

/** A new version with the given fields; an empty one is cleared. */
export const editPending = (p: Pending, f: Partial<PendingFields>, now: Date): Pending => checked({ ...p, ...f, version: p.version + 1, created: now.toISOString() })

export const setPending = (p: Pending, status: PendingStatus, now: Date): Pending => ({ ...p, status, version: p.version + 1, created: now.toISOString() })

export const leftOf = (p: Pending) => (p.amount ?? 0) - (p.paid ?? 0)

/** A part or the whole of it is paid; it is settled when nothing is left. */
export function payPending(p: Pending, amount: number, now: Date): Pending {
  if (p.status !== 'open' || p.amount === undefined) throw new Error('Nothing is owed here.')
  if (!money(amount)) throw new Error('Write the amount in rupees.')
  if (amount > leftOf(p)) throw new Error('That is more than what is left.')
  const paid = (p.paid ?? 0) + amount
  return { ...p, paid, status: paid === p.amount ? 'done' : 'open', version: p.version + 1, created: now.toISOString() }
}

/** The Finance entry for a payment. Money got always names a person, so without one there is none. */
export function paymentEntry(p: Pending, amount: number, method: Method | undefined): (NewEntry & { why: string; method?: Method }) | null {
  if (p.side === 'theirs' && !p.personId) return null
  return {
    area: p.area,
    kind: p.side === 'mine' ? 'spend' : 'received',
    text: p.title,
    amount,
    why: p.side === 'mine' ? 'Paying back what I owed' : 'Paid back to me',
    ...(p.side === 'mine' ? { category: 'other' as const } : {}),
    ...(p.personId ? { personId: p.personId } : {}),
    ...(method ? { method } : {}),
  }
}

export const kindOf = (p: Pending) =>
  p.amount !== undefined ? (p.side === 'mine' ? 'I owe' : 'Owed to me') : p.side === 'mine' ? 'I promised' : 'Promised to me'
export const isLate = (p: Pending, now: Date) => p.status === 'open' && !!p.due && p.due < localDay(now)

/** Open ones: late first, then the soonest due, then those without a date. */
export function openPending(all: Pending[]): Pending[] {
  return latest(all).filter((p) => p.status === 'open').sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.day.localeCompare(b.day) || a.id.localeCompare(b.id))
}
export function closedPending(all: Pending[]): Pending[] {
  return latest(all).filter((p) => p.status !== 'open').sort((a, b) => b.created.localeCompare(a.created))
}
/** Personal tasks still to do; work tasks stay on the Tasks page. */
export function pendingTasks(latestEntries: Entry[]): Entry[] {
  return latestEntries.filter((e) => e.kind === 'task' && e.area !== 'professional' && OPEN_STATUSES.includes(taskStatus(e))).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.created.localeCompare(b.created))
}
/** Paise still owed, each way. */
export function owed(all: Pending[]): { mine: number; theirs: number } {
  const open = openPending(all)
  const sum = (s: Side) => open.filter((p) => p.side === s).reduce((n, p) => n + leftOf(p), 0)
  return { mine: sum('mine'), theirs: sum('theirs') }
}

/** The words he can send himself; nothing is sent from here. */
export function askWords(p: Pending, name: string): string {
  const what = p.amount === undefined ? `"${p.title}"` : `${formatRupees(leftOf(p))} (${p.title})`
  const due = p.due ? `, due ${new Date(`${p.due}T12:00:00`).getDate()} ${MONTHS[Number(p.due.slice(5, 7)) - 1]}` : ''
  return `Hi ${name}, a reminder about ${what}${due}. When can you do it?`
}

export function decodePending(v: Record<string, unknown>): Pending | null {
  const str = (x: unknown, max: number) => typeof x === 'string' && x.length >= 1 && x.length <= max
  const opt = (x: unknown, max: number) => x === undefined || str(x, max)
  const ok =
    AREAS.includes(v.area as Area) && (v.side === 'mine' || v.side === 'theirs') &&
    str(v.title, MAX_TITLE) && (v.title as string).trim() !== '' &&
    (v.amount === undefined || money(v.amount)) &&
    (v.paid === undefined || (money(v.paid) && v.amount !== undefined && (v.paid as number) <= (v.amount as number))) &&
    opt(v.personId, 100) && opt(v.decisionId, 100) && opt(v.why, MAX_WHY) && opt(v.notes, MAX_TEXT) &&
    typeof v.day === 'string' && DAY.test(v.day) &&
    (v.due === undefined || (typeof v.due === 'string' && DAY.test(v.due))) &&
    (v.method === undefined || METHODS.includes(v.method as Method)) &&
    ['open', 'done', 'dropped'].includes(v.status as string)
  return ok ? (v as unknown as Pending) : null
}
