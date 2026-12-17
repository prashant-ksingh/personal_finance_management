// Reviews: the evening review (about 10 minutes) and the weekly, monthly,
// quarterly, six-monthly and yearly reviews. Each belongs to one period. It can
// be moved only inside that period, every move is kept, and a review that
// cannot happen is marked Absent with a reason. An open evening review is the
// only place a binding decision can be overturned; an open monthly review is
// the only time bylaws can change. Pure functions.

import { localDay, MAX_TEXT } from './records'

export const PERIODS = ['evening', 'weekly', 'monthly', 'quarterly', 'halfyear', 'yearly'] as const
export type Period = (typeof PERIODS)[number]
export const PERIOD_LABEL: Record<Period, string> = {
  evening: 'Evening review',
  weekly: 'Weekly review',
  monthly: 'Monthly review',
  quarterly: 'Quarterly review',
  halfyear: 'Six-monthly review',
  yearly: 'Yearly review',
}

export interface Move {
  from: string
  to: string
  at: string
}

export interface Review {
  type: 'review'
  id: string
  version: number
  created: string
  period: Period
  /** Which period: 2026-12-17, W2026-12-14, 2026-12, 2026-Q4, 2026-H2, 2026 */
  key: string
  scheduledAt: string
  status: 'scheduled' | 'open' | 'done' | 'absent'
  moves: Move[]
  startedAt?: string
  finishedAt?: string
  conclusion?: string
  /** Tomorrow's plan items approved in an evening review (entry ids). */
  plan?: string[]
  absentReason?: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m, d, h, min)

export function periodKey(period: Period, now: Date): string {
  const y = now.getFullYear()
  const m = now.getMonth()
  switch (period) {
    case 'evening':
      return localDay(now)
    case 'weekly': {
      const back = (now.getDay() + 6) % 7
      return `W${localDay(local(y, m, now.getDate() - back, 12))}`
    }
    case 'monthly':
      return `${y}-${pad(m + 1)}`
    case 'quarterly':
      return `${y}-Q${Math.floor(m / 3) + 1}`
    case 'halfyear':
      return `${y}-H${m < 6 ? 1 : 2}`
    case 'yearly':
      return String(y)
  }
}

/** Start (included) and end (excluded) of a period, in local time. */
export function periodBounds(period: Period, key: string): { start: Date; end: Date } {
  const num = (s: string) => Number(s)
  switch (period) {
    case 'evening': {
      const [y, m, d] = key.split('-').map(num)
      return { start: local(y, m - 1, d), end: local(y, m - 1, d + 1) }
    }
    case 'weekly': {
      const [y, m, d] = key.slice(1).split('-').map(num)
      return { start: local(y, m - 1, d), end: local(y, m - 1, d + 7) }
    }
    case 'monthly': {
      const [y, m] = key.split('-').map(num)
      return { start: local(y, m - 1, 1), end: local(y, m, 1) }
    }
    case 'quarterly': {
      const y = num(key.slice(0, 4))
      const q = num(key.slice(-1)) - 1
      return { start: local(y, q * 3, 1), end: local(y, q * 3 + 3, 1) }
    }
    case 'halfyear': {
      const y = num(key.slice(0, 4))
      const h = num(key.slice(-1)) - 1
      return { start: local(y, h * 6, 1), end: local(y, h * 6 + 6, 1) }
    }
    case 'yearly': {
      const y = num(key)
      return { start: local(y, 0, 1), end: local(y + 1, 0, 1) }
    }
  }
}

/** Evening at 9 pm; the others on the last day of their period at 8 pm. */
function defaultTime(period: Period, key: string): Date {
  const { start, end } = periodBounds(period, key)
  if (period === 'evening') return local(start.getFullYear(), start.getMonth(), start.getDate(), 21)
  return local(end.getFullYear(), end.getMonth(), end.getDate() - 1, 20)
}

export function newReview(period: Period, now: Date, id: string): Review {
  const key = periodKey(period, now)
  return { type: 'review', id, version: 1, created: now.toISOString(), period, key, scheduledAt: defaultTime(period, key).toISOString(), status: 'scheduled', moves: [] }
}

const bump = (r: Review, now: Date, patch: Partial<Review>): Review => ({ ...r, ...patch, version: r.version + 1, created: now.toISOString() })
const OUT = 'It cannot move out of its own period. Mark it Absent with the reason instead.'

export function reschedule(r: Review, to: Date, now: Date): Review {
  if (r.status !== 'scheduled') throw new Error('Only a review not yet started can be moved.')
  const { start, end } = periodBounds(r.period, r.key)
  if (to < start || to >= end) throw new Error(OUT)
  if (to < now) throw new Error('Pick a time that has not passed.')
  return bump(r, now, { scheduledAt: to.toISOString(), moves: [...r.moves, { from: r.scheduledAt, to: to.toISOString(), at: now.toISOString() }] })
}

export function start(r: Review, now: Date): Review {
  if (r.status !== 'scheduled') throw new Error('This review has already started or ended.')
  const { start: s, end } = periodBounds(r.period, r.key)
  if (now >= end) throw new Error('Its period is over. Mark it Absent with the reason.')
  if (now < s) throw new Error('Its period has not begun.')
  return bump(r, now, { status: 'open', startedAt: now.toISOString() })
}

export function finish(r: Review, conclusion: string, now: Date, plan?: string[]): Review {
  if (r.status !== 'open') throw new Error('Only an open review can be finished.')
  const patch: Partial<Review> = { status: 'done', finishedAt: now.toISOString(), conclusion: conclusion.trim().slice(0, MAX_TEXT) }
  if (plan) patch.plan = plan
  return bump(r, now, patch)
}

export function markAbsent(r: Review, reason: string, now: Date): Review {
  if (r.status === 'done' || r.status === 'absent') throw new Error('This review has already ended.')
  const why = reason.trim()
  if (!why) throw new Error('Say why the review could not happen.')
  return bump(r, now, { status: 'absent', absentReason: why.slice(0, MAX_TEXT) })
}

/** Its period is over and it was neither held nor marked absent. */
export function overdue(r: Review, now: Date): boolean {
  return (r.status === 'scheduled' || r.status === 'open') && now >= periodBounds(r.period, r.key).end
}

/** Evenings held one after another, up to today; tonight's counts once it is held. */
export function reviewStreak(all: Review[], now: Date): number {
  const held = new Set(latestReviews(all).filter((r) => r.period === 'evening' && r.status === 'done').map((r) => r.key))
  const key = (back: number) => periodKey('evening', new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12))
  let n = 0
  for (let back = held.has(key(0)) ? 0 : 1; held.has(key(back)); back++) n++
  return n
}

/** Newest version of each review. */
export function latestReviews(all: Review[]): Review[] {
  const best = new Map<string, Review>()
  for (const r of all) {
    const b = best.get(r.id)
    if (!b || r.version > b.version) best.set(r.id, r)
  }
  return [...best.values()]
}

/** The review of this kind for the current period, if one exists. */
export function current(all: Review[], period: Period, now: Date): Review | undefined {
  const key = periodKey(period, now)
  return latestReviews(all)
    .filter((r) => r.period === period && r.key === key)
    .sort((a, b) => b.created.localeCompare(a.created))[0]
}

/** Is a review of this kind open right now, in its own period? */
export function inReview(all: Review[], period: Period, now: Date): boolean {
  const r = current(all, period, now)
  return !!r && r.status === 'open' && now < periodBounds(r.period, r.key).end
}

const ISO = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v))

export function decodeReview(v: Record<string, unknown>): Review | null {
  const moves = v.moves
  const ok =
    PERIODS.includes(v.period as Period) &&
    typeof v.key === 'string' && v.key.length <= 12 &&
    ISO(v.scheduledAt) &&
    ['scheduled', 'open', 'done', 'absent'].includes(v.status as string) &&
    Array.isArray(moves) && moves.length <= 100 && moves.every((m) => m && ISO(m.from) && ISO(m.to) && ISO(m.at)) &&
    (v.conclusion === undefined || (typeof v.conclusion === 'string' && v.conclusion.length <= MAX_TEXT)) &&
    (v.plan === undefined || (Array.isArray(v.plan) && v.plan.length <= 200 && v.plan.every((x) => typeof x === 'string'))) &&
    (v.status !== 'absent' || (typeof v.absentReason === 'string' && v.absentReason.trim() !== '' && v.absentReason.length <= MAX_TEXT))
  return ok ? (v as unknown as Review) : null
}

/** Today's evening review is due: its time has come and it is not done or absent (or it is open). */
export function eveningDue(all: Review[], now: Date): boolean {
  const r = current(all, 'evening', now) ?? newReview('evening', now, 'not-saved')
  if (r.status === 'open') return true
  return r.status === 'scheduled' && now >= new Date(r.scheduledAt)
}
