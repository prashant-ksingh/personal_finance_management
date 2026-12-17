// Screen time (owner, 2026-12-17): the phone reads how long each app was open, only after the
// owner turns it on, and keeps each finished day as one sealed record. Limits are for a group of
// apps, or for the whole phone, and turn amber near the limit and red over it. Pure functions; the
// phone has the same in app/lib/src/usage.dart, and both run usage-cases.json.

import { latest } from './decisions'

export const HEALTH_READS = ['steps', 'sleep', 'heart'] as const
export type HealthRead = (typeof HEALTH_READS)[number]
const MAX_APPS = 30
const MAX_NAME = 60
const DAY = /^\d{4}-\d{2}-\d{2}$/

export interface AppMinutes { app: string; name: string; minutes: number }

/** One finished day on one phone. Never changed afterwards. */
export interface Usage {
  type: 'usage'
  id: string
  version: 1
  created: string
  phone: string
  day: string
  minutes: number
  /** How often the phone was unlocked, when Android says. */
  pickups?: number
  apps: AppMinutes[]
}

/** No apps in the list: the whole phone. */
export interface UsageLimit {
  type: 'usageLimit'
  id: string
  version: number
  created: string
  name: string
  apps: { app: string; name: string }[]
  /** For one day. */
  minutes: number
  status: 'active' | 'removed'
}

/** What one phone may read. Written by the phone only. */
export interface PhoneSetup {
  type: 'phone'
  id: string
  version: number
  created: string
  phone: string
  screenTime: boolean
  health: HealthRead[]
}

export interface UsageDay { day: string; minutes: number; pickups?: number; apps: AppMinutes[] }

/** "3 h 20 min", "45 min", "2 h". */
export function spent(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes) % 60
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`
}

/** One entry per day, oldest first; two phones on one day are added up. */
export function usageDays(all: Usage[]): UsageDay[] {
  const kept = new Map<string, Usage>()
  for (const u of all) {
    const k = `${u.day} ${u.phone}`
    const seen = kept.get(k)
    if (!seen || u.created < seen.created) kept.set(k, u)
  }
  const days = new Map<string, UsageDay>()
  for (const u of kept.values()) {
    const d = days.get(u.day) ?? { day: u.day, minutes: 0, apps: [] }
    d.minutes += u.minutes
    if (u.pickups !== undefined) d.pickups = (d.pickups ?? 0) + u.pickups
    d.apps = addApps(d.apps, u.apps)
    days.set(u.day, d)
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day))
}

function addApps(a: AppMinutes[], b: AppMinutes[]): AppMinutes[] {
  const m = new Map(a.map((x) => [x.app, x]))
  for (const x of b) m.set(x.app, { app: x.app, name: x.name, minutes: (m.get(x.app)?.minutes ?? 0) + x.minutes })
  return [...m.values()].sort((x, y) => y.minutes - x.minutes || x.name.localeCompare(y.name))
}

const back = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10)
}

export interface UsageWeek {
  /** The last 7 finished days, oldest first; null where nothing was read. */
  days: { day: string; minutes: number | null }[]
  /** A day, over the days that were read. */
  average: number | null
  before: number | null
  /** Against the 7 days before, in percent. */
  change: number | null
  pickups: number | null
  /** Minutes in these 7 days, most first. */
  apps: AppMinutes[]
}

const mean = (v: number[]) => (v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null)

export function usageWeek(days: UsageDay[], today: string): UsageWeek {
  const span = (from: number) => Array.from({ length: 7 }, (_, i) => back(today, from - i))
  const by = new Map(days.map((d) => [d.day, d]))
  const week = span(7).map((day) => ({ day, d: by.get(day) }))
  const read = week.flatMap((x) => (x.d ? [x.d] : []))
  const average = mean(read.map((d) => d.minutes))
  const before = mean(span(14).flatMap((d) => by.get(d)?.minutes ?? []))
  return {
    days: week.map((x) => ({ day: x.day, minutes: x.d?.minutes ?? null })),
    average,
    before,
    change: average !== null && before ? Math.round(((average - before) / before) * 100) : null,
    pickups: mean(read.flatMap((d) => d.pickups ?? [])),
    apps: read.reduce<AppMinutes[]>((s, d) => addApps(s, d.apps), []),
  }
}

/** "12% less than the week before". */
export const changeWords = (change: number | null) =>
  change === null ? '' : change === 0 ? 'The same as the week before' : `${Math.abs(change)}% ${change < 0 ? 'less' : 'more'} than the week before`

// ------------------------------------------------------------------ limits

export type LimitState = 'ok' | 'near' | 'over'
export interface LimitDay { used: number; state: LimitState; words: string }

/** Near from 80% of the limit; over only when it is passed. */
export function limitDay(l: UsageLimit, d: Pick<UsageDay, 'minutes' | 'apps'>): LimitDay {
  const ids = new Set(l.apps.map((a) => a.app))
  const used = ids.size ? d.apps.filter((a) => ids.has(a.app)).reduce((s, a) => s + a.minutes, 0) : d.minutes
  const state = used > l.minutes ? 'over' : used * 10 >= l.minutes * 8 ? 'near' : 'ok'
  return { used, state, words: state === 'over' ? `${spent(used - l.minutes)} over` : used === l.minutes ? 'At the limit' : `${spent(l.minutes - used)} left` }
}

/** Of the last 7 finished days that were read, how many went over. */
export function limitWeek(l: UsageLimit, days: UsageDay[], today: string): { over: number; read: number } {
  const read = days.filter((d) => d.day < today && d.day >= back(today, 7))
  return { over: read.filter((d) => limitDay(l, d).state === 'over').length, read: read.length }
}

export const usageLimits = (all: UsageLimit[]) => latest(all).filter((l) => l.status === 'active').sort((a, b) => a.name.localeCompare(b.name))

type LimitFields = Pick<UsageLimit, 'name' | 'apps' | 'minutes'>
function checked(l: UsageLimit): UsageLimit {
  const name = l.name.trim()
  if (!name) throw new Error('Name the limit, like Social media.')
  if (name.length > MAX_NAME) throw new Error(`Keep the name under ${MAX_NAME} letters.`)
  if (!Number.isInteger(l.minutes) || l.minutes < 1 || l.minutes > 1440) throw new Error('Write the minutes for a day, 1 to 1,440.')
  if (l.apps.length > MAX_APPS) throw new Error(`Pick ${MAX_APPS} apps at most.`)
  return { ...l, name }
}
export const newUsageLimit = (f: LimitFields, now: Date, id: string): UsageLimit => checked({ type: 'usageLimit', id, version: 1, created: now.toISOString(), ...f, status: 'active' })
export const changeUsageLimit = (l: UsageLimit, patch: Partial<LimitFields & Pick<UsageLimit, 'status'>>, now: Date): UsageLimit =>
  checked({ ...l, ...patch, version: l.version + 1, created: now.toISOString() })

// ------------------------------------------------------------------ stored form

const str = (v: unknown, max: number) => typeof v === 'string' && v.trim() !== '' && v.length <= max
const whole = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isApp = (a: unknown): a is Record<string, unknown> => typeof a === 'object' && a !== null && str((a as AppMinutes).app, 200) && str((a as AppMinutes).name, 100)

export function decodeUsage(v: Record<string, unknown>, version: number): Usage | UsageLimit | PhoneSetup | null {
  if (v.type === 'usage') {
    const ok = version === 1 && str(v.phone, 100) && typeof v.day === 'string' && DAY.test(v.day) && whole(v.minutes, 0, 1500) && (v.pickups === undefined || whole(v.pickups, 0, 10_000)) &&
      Array.isArray(v.apps) && v.apps.length <= MAX_APPS && v.apps.every((a) => isApp(a) && whole(a.minutes, 1, 1500))
    return ok ? (v as unknown as Usage) : null
  }
  if (v.type === 'usageLimit') {
    const ok = str(v.name, MAX_NAME) && whole(v.minutes, 1, 1440) && (v.status === 'active' || v.status === 'removed') && Array.isArray(v.apps) && v.apps.length <= MAX_APPS && v.apps.every(isApp)
    return ok ? (v as unknown as UsageLimit) : null
  }
  if (v.type === 'phone') {
    const ok = str(v.phone, 100) && typeof v.screenTime === 'boolean' && Array.isArray(v.health) && v.health.length <= HEALTH_READS.length && v.health.every((h) => HEALTH_READS.includes(h))
    return ok ? (v as unknown as PhoneSetup) : null
  }
  return null
}
