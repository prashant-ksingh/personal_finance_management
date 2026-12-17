// Decisions and bylaws: the board's teeth. Pure rules, no storage or crypto.
// The server cannot read records, so these rules are enforced here, on the device.
//
// Decision: Cooling (24 h or 48 h; change or withdraw = the appeal) → Binding
//   → Overturned (only in the evening review, with the discussion written down)
//   / Completed / Expired (after the end date). Points can be made any time while open.
// Bylaws: change only in the monthly review; the founding bylaws while none exist.

import { decodeLimit, type Limit } from './finance'
import { decodeHealthLog, decodeHealthTarget, type HealthLog, type HealthTarget } from './health'
import { decodeContact, decodePerson, type Contact, type Person } from './people'
import { decodeProject, type Project } from './projects'
import { decodeReview, type Review } from './reviews'
import { decodeInbox, type InboxItem } from './inbox'
import { decodeLife, type LifeRecord } from './life'
import { decodeUsage, type PhoneSetup, type Usage, type UsageLimit } from './usage'
import { decodeProfile, type Profile } from './profile'
import { decodeFile, decodeFileChunk, type FileChunk, type FileMeta } from './files'
import { AREAS, decodeEntry, localDay, MAX_TEXT, type Area, type Entry } from './records'

export const COOLING_HOURS = [24, 48] as const
export type CoolingHours = (typeof COOLING_HOURS)[number]

/** What is stored. "binding" and "expired" are never stored: they follow from the clock. */
export type StoredStatus = 'cooling' | 'withdrawn' | 'overturned' | 'completed'
export type Status = 'cooling' | 'binding' | 'withdrawn' | 'overturned' | 'completed' | 'expired'
export const CLOSED: Status[] = ['withdrawn', 'overturned', 'completed', 'expired']

export interface Decision {
  type: 'decision'
  id: string
  version: number
  created: string
  area: Area
  title: string
  reason: string
  /** When the current cooling began (a change during cooling starts it again). */
  startedAt: string
  coolingHours: CoolingHours
  /** Last day it applies (YYYY-MM-DD), if it has one. */
  endDate?: string
  status: StoredStatus
  /** The evening-review conclusion when overturned. */
  note?: string
  /** The person this decision is about, if any. */
  personId?: string
}

export interface Point {
  type: 'point'
  id: string
  version: 1
  created: string
  decisionId: string
  text: string
}

export interface Bylaw {
  type: 'bylaw'
  id: string
  version: number
  created: string
  number: number
  title: string
  text: string
  status: 'in-force' | 'repealed'
}

export type BoardRecord = Entry | Decision | Point | Bylaw | Limit | Project | Person | Contact | HealthLog | HealthTarget | Review | Profile | FileMeta | FileChunk | LifeRecord | InboxItem | Usage | UsageLimit | PhoneSetup

export const MAX_TITLE = 200
const DAY = /^\d{4}-\d{2}-\d{2}$/

function need(text: string, what: string, max: number): string {
  const t = text.trim()
  if (!t) throw new Error(`${what} is empty`)
  if (t.length > max) throw new Error(`${what} is too long`)
  return t
}

// ------------------------------------------------------------------ decisions

export interface DecisionFields {
  area: Area
  title: string
  reason: string
  coolingHours: CoolingHours
  endDate?: string
  personId?: string
}

export function newDecision(f: DecisionFields, now: Date, id: string): Decision {
  const d: Decision = {
    type: 'decision',
    id,
    version: 1,
    created: now.toISOString(),
    area: f.area,
    title: need(f.title, 'The decision', MAX_TITLE),
    reason: f.reason.trim().slice(0, MAX_TEXT),
    startedAt: now.toISOString(),
    coolingHours: f.coolingHours,
    status: 'cooling',
  }
  if (f.endDate) d.endDate = f.endDate
  if (f.personId) d.personId = f.personId
  return d
}

export function bindingAt(d: Decision): Date {
  return new Date(Date.parse(d.startedAt) + d.coolingHours * 3_600_000)
}

export function statusOf(d: Decision, now: Date): Status {
  if (d.status !== 'cooling') return d.status
  if (now < bindingAt(d)) return 'cooling'
  if (d.endDate && localDay(now) > d.endDate) return 'expired'
  return 'binding'
}

export type Action = 'change' | 'withdraw' | 'point' | 'complete' | 'overturn'
export interface Context {
  now: Date
  inEveningReview: boolean
}
export type Verdict = { ok: true } | { ok: false; why: string }

export function allowed(d: Decision, action: Action, ctx: Context): Verdict {
  const s = statusOf(d, ctx.now)
  if (CLOSED.includes(s)) return { ok: false, why: 'This decision is closed.' }
  switch (action) {
    case 'point':
      return { ok: true }
    case 'change':
    case 'withdraw':
      return s === 'cooling' ? { ok: true } : { ok: false, why: 'It is binding now. Only the evening review can overturn it.' }
    case 'complete':
      return s === 'binding' ? { ok: true } : { ok: false, why: 'It is still cooling.' }
    case 'overturn':
      if (s === 'cooling') return { ok: false, why: 'It is still cooling: change or withdraw it instead.' }
      return ctx.inEveningReview ? { ok: true } : { ok: false, why: 'Only the evening review can overturn a binding decision.' }
  }
}

function must(v: Verdict) {
  if (!v.ok) throw new Error(v.why)
}

const next = (d: Decision, now: Date, patch: Partial<Decision>): Decision => ({ ...d, ...patch, version: d.version + 1, created: now.toISOString() })

/** The appeal: a changed decision cools again from now. */
export function change(d: Decision, f: Partial<Omit<DecisionFields, 'coolingHours'>> & { coolingHours?: CoolingHours }, now: Date): Decision {
  must(allowed(d, 'change', { now, inEveningReview: false }))
  const patch: Partial<Decision> = { startedAt: now.toISOString() }
  if (f.title !== undefined) patch.title = need(f.title, 'The decision', MAX_TITLE)
  if (f.reason !== undefined) patch.reason = f.reason.trim().slice(0, MAX_TEXT)
  if (f.area !== undefined) patch.area = f.area
  if (f.coolingHours !== undefined) patch.coolingHours = f.coolingHours
  if (f.endDate !== undefined) patch.endDate = f.endDate || undefined
  return next(d, now, patch)
}

export function withdraw(d: Decision, now: Date): Decision {
  must(allowed(d, 'withdraw', { now, inEveningReview: false }))
  return next(d, now, { status: 'withdrawn' })
}

export function complete(d: Decision, now: Date): Decision {
  must(allowed(d, 'complete', { now, inEveningReview: false }))
  return next(d, now, { status: 'completed' })
}

export function overturn(d: Decision, conclusion: string, ctx: Context): Decision {
  must(allowed(d, 'overturn', ctx))
  return next(d, ctx.now, { status: 'overturned', note: need(conclusion, 'The conclusion', MAX_TEXT) })
}

export function newPoint(decisionId: string, text: string, now: Date, id: string): Point {
  return { type: 'point', id, version: 1, created: now.toISOString(), decisionId, text: need(text, 'The point', MAX_TEXT) }
}

/** Newest version of each record id. */
export function latest<T extends { id: string; version: number }>(rows: T[]): T[] {
  const m = new Map<string, T>()
  for (const r of rows) {
    const seen = m.get(r.id)
    if (!seen || r.version > seen.version) m.set(r.id, r)
  }
  return [...m.values()]
}

// ------------------------------------------------------------------ bylaws

/** Founding: the first bylaws can be written until 24 hours after the first one. */
export const FOUNDING_HOURS = 24

export function canEditBylaws(all: Bylaw[], ctx: { inMonthlyReview: boolean; now: Date }): Verdict {
  if (ctx.inMonthlyReview) return { ok: true }
  const first = Math.min(...all.map((b) => Date.parse(b.created)))
  if (!all.length || ctx.now.getTime() < first + FOUNDING_HOURS * 3_600_000) return { ok: true }
  return { ok: false, why: 'Bylaws change only in the monthly review.' }
}

export function newBylaw(number: number, title: string, text: string, now: Date, id: string): Bylaw {
  return { type: 'bylaw', id, version: 1, created: now.toISOString(), number, title: need(title, 'The title', MAX_TITLE), text: need(text, 'The bylaw', 5000), status: 'in-force' }
}

export function amendBylaw(b: Bylaw, title: string, text: string, now: Date): Bylaw {
  return { ...b, version: b.version + 1, created: now.toISOString(), title: need(title, 'The title', MAX_TITLE), text: need(text, 'The bylaw', 5000) }
}

export function repealBylaw(b: Bylaw, now: Date): Bylaw {
  return { ...b, version: b.version + 1, created: now.toISOString(), status: 'repealed' }
}

export function inForce(all: Bylaw[]): Bylaw[] {
  return latest(all)
    .filter((b) => b.status === 'in-force')
    .sort((a, b) => a.number - b.number)
}

// ------------------------------------------------------------------ stored form

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && v.includes('T')

/** Reads any opened record. Anything unexpected is refused (null), never guessed. */
export function decodeAny(bytes: Uint8Array, id: string, version: number): BoardRecord | null {
  let v: Record<string, unknown>
  try {
    v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return null
  }
  if (typeof v !== 'object' || v === null || v.id !== id || v.version !== version || !isIso(v.created)) return null
  switch (v.type) {
    case undefined:
      return decodeEntry(bytes, id, version)
    case 'decision': {
      const ok =
        AREAS.includes(v.area as Area) &&
        isStr(v.title, MAX_TITLE) && (v.title as string).trim() !== '' &&
        isStr(v.reason, MAX_TEXT) &&
        isIso(v.startedAt) &&
        COOLING_HOURS.includes(v.coolingHours as CoolingHours) &&
        (v.endDate === undefined || (typeof v.endDate === 'string' && DAY.test(v.endDate))) &&
        ['cooling', 'withdrawn', 'overturned', 'completed'].includes(v.status as string) &&
        (v.note === undefined || isStr(v.note, MAX_TEXT)) &&
        (v.personId === undefined || isStr(v.personId, 100))
      return ok ? (v as unknown as Decision) : null
    }
    case 'point':
      return version === 1 && isStr(v.decisionId, 100) && isStr(v.text, MAX_TEXT) ? (v as unknown as Point) : null
    case 'bylaw': {
      const ok =
        Number.isSafeInteger(v.number) && (v.number as number) > 0 &&
        isStr(v.title, MAX_TITLE) && isStr(v.text, 5000) &&
        (v.status === 'in-force' || v.status === 'repealed')
      return ok ? (v as unknown as Bylaw) : null
    }
    case 'limit':
      return decodeLimit(v)
    case 'project':
      return decodeProject(v)
    case 'person':
      return decodePerson(v)
    case 'contact':
      return decodeContact(v, version)
    case 'health':
      return decodeHealthLog(v, version)
    case 'healthTarget':
      return decodeHealthTarget(v, version)
    case 'profile':
      return decodeProfile(v)
    case 'file':
      return decodeFile(v)
    case 'fileChunk':
      return decodeFileChunk(v)
    case 'review':
      return decodeReview(v)
    case 'inbox':
      return decodeInbox(v)
    default:
      return decodeLife(v, version) ?? decodeUsage(v, version)
  }
}
