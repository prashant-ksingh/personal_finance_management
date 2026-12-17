// Health and fitness: workouts, walks, weight and sleep, typed now (voice on
// Day 8, Health Connect in v1.1), with weekly targets. Pure functions.

import { localDay, MAX_TEXT } from './records'

export const HEALTH_KINDS = ['workout', 'walk', 'weight', 'sleep', 'water', 'mood', 'heart'] as const
export type HealthKind = (typeof HEALTH_KINDS)[number]
export const HEALTH_LABEL: Record<HealthKind, string> = { workout: 'Workout', walk: 'Walk', weight: 'Weight', sleep: 'Sleep', water: 'Water', mood: 'Mood', heart: 'Heart rate' }
export const HEALTH_UNIT: Record<HealthKind, string> = { workout: 'minutes', walk: 'steps', weight: 'kg', sleep: 'hours', water: 'ml', mood: 'of 5', heart: 'beats a minute' }

/** Allowed range and step for each kind's value. */
const RULES: Record<HealthKind, { min: number; max: number; step: number }> = {
  workout: { min: 1, max: 600, step: 1 },
  walk: { min: 1, max: 100_000, step: 1 },
  weight: { min: 20, max: 300, step: 0.1 },
  sleep: { min: 0.5, max: 24, step: 0.25 },
  water: { min: 1, max: 10_000, step: 1 },
  mood: { min: 1, max: 5, step: 1 },
  heart: { min: 30, max: 230, step: 1 },
}

export interface HealthLog {
  type: 'health'
  id: string
  /** 2 only when it was taken back. */
  version: number
  created: string
  kind: HealthKind
  /** YYYY-MM-DD */
  day: string
  value: number
  note: string
  /** Read by the phone from Health Connect, one number for the day; not typed. */
  from?: 'phone'
  removed?: true
}

export const TARGETS = ['workouts', 'stepsPerDay', 'sleepHours', 'waterMl', 'proteinG'] as const
export type TargetKind = (typeof TARGETS)[number]
export const TARGET_LABEL: Record<TargetKind, string> = { workouts: 'Workouts a week', stepsPerDay: 'Steps a day', sleepHours: 'Sleep a night (hours)', waterMl: 'Water a day (ml)', proteinG: 'Protein a day (g)' }

export interface HealthTarget {
  type: 'healthTarget'
  id: string
  version: 1
  created: string
  target: TargetKind
  amount: number
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

function validValue(kind: HealthKind, value: unknown): value is number {
  const r = RULES[kind]
  if (typeof value !== 'number' || !Number.isFinite(value) || value < r.min || value > r.max) return false
  const steps = value / r.step
  return Math.abs(steps - Math.round(steps)) < 1e-9
}

export function newHealthLog(f: { kind: HealthKind; day: string; value: number; note: string }, now: Date, id: string): HealthLog {
  if (!DAY.test(f.day)) throw new Error('Pick the day.')
  if (!validValue(f.kind, f.value)) {
    const r = RULES[f.kind]
    throw new Error(`${HEALTH_LABEL[f.kind]}: enter ${r.min} to ${r.max.toLocaleString('en-IN')} ${HEALTH_UNIT[f.kind]}.`)
  }
  return { type: 'health', id, version: 1, created: now.toISOString(), kind: f.kind, day: f.day, value: f.value, note: f.note.trim().slice(0, MAX_TEXT) }
}

/** Takes a log back: a second version that says so. */
export const removeLog = (l: HealthLog, now: Date): HealthLog => ({ ...l, version: l.version + 1, created: now.toISOString(), removed: true })

/** The logs that count: not the ones taken back. */
export function currentLogs(logs: HealthLog[]): HealthLog[] {
  const gone = new Set(logs.filter((l) => l.removed).map((l) => l.id))
  return gone.size ? logs.filter((l) => !gone.has(l.id)) : logs
}

/** Steps and sleep typed on a day the phone also counted are the same walk or night: the larger
 * one counts, never both. */
export function counting(logs: HealthLog[]): HealthLog[] {
  const all = currentLogs(logs)
  const key = (l: HealthLog) => `${l.kind} ${l.day}`
  const phone = new Map<string, number>()
  const typed = new Map<string, number>()
  for (const l of all) {
    if (l.kind !== 'walk' && l.kind !== 'sleep') continue
    if (l.from) phone.set(key(l), Math.max(phone.get(key(l)) ?? 0, l.value))
    else typed.set(key(l), (typed.get(key(l)) ?? 0) + l.value)
  }
  const used = new Set<string>()
  return all.filter((l) => {
    const p = phone.get(key(l))
    const t = typed.get(key(l))
    if (p === undefined) return true
    if (!l.from) return t! > p
    if ((t ?? 0) > p || l.value < p || used.has(key(l))) return false
    used.add(key(l))
    return true
  })
}

export function newHealthTarget(target: TargetKind, amount: number, now: Date, id: string): HealthTarget {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('A target is more than zero.')
  return { type: 'healthTarget', id, version: 1, created: now.toISOString(), target, amount }
}

export function currentTargets(targets: HealthTarget[]): Partial<Record<TargetKind, number>> {
  const out: Partial<Record<TargetKind, HealthTarget>> = {}
  for (const t of targets) if (!out[t.target] || t.created > out[t.target]!.created) out[t.target] = t
  return Object.fromEntries(Object.entries(out).map(([k, t]) => [k, t!.amount]))
}

const shift = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12)

/** Monday to Sunday around this day (local time). */
export function weekOf(now: Date): { start: string; end: string } {
  const back = (now.getDay() + 6) % 7
  return { start: localDay(shift(now, -back)), end: localDay(shift(now, 6 - back)) }
}

export interface WeekSummary {
  workouts: number
  workoutMinutes: number
  steps: number
  /** Over the days so far this week. */
  stepsPerDay: number
  sleepAverage: number | null
  sleepNights: number
}

export function weekSummary(logs: HealthLog[], now: Date): WeekSummary {
  const { start, end } = weekOf(now)
  const inWeek = counting(logs).filter((l) => l.day >= start && l.day <= end)
  const of = (k: HealthKind) => inWeek.filter((l) => l.kind === k)
  const sum = (ls: HealthLog[]) => ls.reduce((s, l) => s + l.value, 0)
  const daysSoFar = ((now.getDay() + 6) % 7) + 1
  const sleep = of('sleep')
  const steps = sum(of('walk'))
  return {
    workouts: of('workout').length,
    workoutMinutes: sum(of('workout')),
    steps,
    stepsPerDay: Math.round(steps / daysSoFar),
    sleepAverage: sleep.length ? Math.round((sum(sleep) / sleep.length) * 10) / 10 : null,
    sleepNights: sleep.length,
  }
}

export function weightTrend(logs: HealthLog[], now: Date): { latest: number; day: string; change30: number | null } | null {
  const w = currentLogs(logs).filter((l) => l.kind === 'weight').sort((a, b) => a.day.localeCompare(b.day) || a.created.localeCompare(b.created))
  if (!w.length) return null
  const last = w[w.length - 1]
  const since = localDay(shift(now, -30))
  const before = [...w].reverse().find((l) => l.day <= since)
  return { latest: last.value, day: last.day, change30: before ? Math.round((last.value - before.value) * 10) / 10 : null }
}

const n = (v: number) => v.toLocaleString('en-IN')

/** Where this week falls short of the targets, in plain words. */
export function shortfalls(logs: HealthLog[], targets: HealthTarget[], now: Date): string[] {
  const t = currentTargets(targets)
  const w = weekSummary(logs, now)
  const out: string[] = []
  if (t.workouts !== undefined && w.workouts < t.workouts) out.push(`Workouts: ${w.workouts} of ${n(t.workouts)} this week.`)
  if (t.stepsPerDay !== undefined && w.stepsPerDay < t.stepsPerDay) out.push(`Steps: ${n(w.stepsPerDay)} a day so far; target ${n(t.stepsPerDay)}.`)
  if (t.sleepHours !== undefined && w.sleepAverage !== null && w.sleepAverage < t.sleepHours)
    out.push(`Sleep: ${w.sleepAverage} hours a night; target ${t.sleepHours}.`)
  return out
}

export function decodeHealthLog(v: Record<string, unknown>, version: number): HealthLog | null {
  const ok =
    (v.removed === undefined ? version === 1 : v.removed === true && version > 1) &&
    HEALTH_KINDS.includes(v.kind as HealthKind) &&
    validValue(v.kind as HealthKind, v.value) &&
    typeof v.day === 'string' && DAY.test(v.day) &&
    typeof v.note === 'string' && v.note.length <= MAX_TEXT &&
    (v.from === undefined || v.from === 'phone')
  return ok ? (v as unknown as HealthLog) : null
}

export function decodeHealthTarget(v: Record<string, unknown>, version: number): HealthTarget | null {
  const ok = version === 1 && TARGETS.includes(v.target as TargetKind) && typeof v.amount === 'number' && Number.isFinite(v.amount) && v.amount > 0
  return ok ? (v as unknown as HealthTarget) : null
}
