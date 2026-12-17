// Projects: named, with a timeline and progress. The board works out where a
// project should be by now and asks why when it is behind. Pure functions.

import { AREAS, localDay, MAX_BLOCKED, MAX_TEXT, type Area } from './records'

/** 'active' is shown as In progress. Blocked always says why (owner 2026-12-17, D21). */
export const PROJECT_STATUSES = ['backlog', 'todo', 'active', 'blocked', 'paused', 'done', 'cancelled'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  backlog: 'Backlog', todo: 'Todo', active: 'In progress', blocked: 'Blocked', paused: 'Paused', done: 'Done', cancelled: 'Cancelled',
}
/** Still to be finished: work and links can be filed under it. */
export const projectOpen = (p: Project) => p.status !== 'done' && p.status !== 'cancelled'

export interface Project {
  type: 'project'
  id: string
  version: number
  created: string
  name: string
  area: Area
  /** YYYY-MM-DD */
  start: string
  /** YYYY-MM-DD */
  due: string
  /** 0–100 */
  progress: number
  status: ProjectStatus
  /** Given with this update, when the project was behind. */
  behindReason?: string
  /** What is blocking it; only with status 'blocked'. */
  blockedReason?: string
}

/** Points below the expected progress before a project counts as behind. */
export const BEHIND_BY = 10
const DAY = /^\d{4}-\d{2}-\d{2}$/

const dayNumber = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, dd) / 86_400_000
}

export function newProject(f: { name: string; area: Area; start: string; due: string }, now: Date, id: string): Project {
  const name = f.name.trim()
  if (!name || name.length > 200) throw new Error('Give the project a name.')
  if (!DAY.test(f.start) || !DAY.test(f.due)) throw new Error('Pick a start and a due date.')
  if (f.due < f.start) throw new Error('The due date is before the start.')
  return { type: 'project', id, version: 1, created: now.toISOString(), name, area: f.area, start: f.start, due: f.due, progress: 0, status: 'active' }
}

/** Where progress should be today, rising evenly from start (0) to due date (100). */
export function expectedProgress(p: Project, now: Date): number {
  const today = dayNumber(localDay(now))
  const start = dayNumber(p.start)
  const due = dayNumber(p.due)
  if (today <= start) return 0
  if (today >= due) return 100
  return Math.round(((today - start) / (due - start)) * 100)
}

export function isBehind(p: Project, now: Date): boolean {
  if (p.status !== 'active' || p.progress >= 100) return false
  if (localDay(now) > p.due) return true
  return p.progress < expectedProgress(p, now) - BEHIND_BY
}

export function explainBehind(p: Project, now: Date): string {
  const late = dayNumber(localDay(now)) - dayNumber(p.due)
  if (late > 0) return `${late} day${late === 1 ? '' : 's'} past the due date.`
  return `At ${p.progress}%; should be about ${expectedProgress(p, now)}%.`
}

/** The board asks why whenever a project is behind and this update gave no reason. */
export function needsReason(p: Project, now: Date): boolean {
  return isBehind(p, now) && !p.behindReason
}

/** A progress update is a new version; its reason (if any) belongs to this update only. */
export function setProgress(p: Project, value: number, now: Date, reason?: string): Project {
  if (!Number.isFinite(value) || value < 0) throw new Error('Progress is a number from 0 to 100.')
  const progress = Math.min(100, Math.round(value))
  const status: ProjectStatus = progress >= 100 ? 'done' : p.status === 'done' ? 'active' : p.status
  const next: Project = { ...p, version: p.version + 1, created: now.toISOString(), progress, status }
  delete next.behindReason
  const r = reason?.trim()
  if (r) next.behindReason = r.slice(0, MAX_TEXT)
  return next
}

export function setStatus(p: Project, status: ProjectStatus, now: Date, blockedBy?: string): Project {
  const next: Project = { ...p, version: p.version + 1, created: now.toISOString(), status }
  delete next.behindReason
  delete next.blockedReason
  if (status === 'blocked') {
    const r = blockedBy?.trim()
    if (!r || r.length > MAX_BLOCKED) throw new Error('Say what is blocking it.')
    next.blockedReason = r
  }
  return next
}

export function decodeProject(v: Record<string, unknown>): Project | null {
  const ok =
    typeof v.name === 'string' && v.name.trim() !== '' && v.name.length <= 200 &&
    AREAS.includes(v.area as Area) &&
    typeof v.start === 'string' && DAY.test(v.start) &&
    typeof v.due === 'string' && DAY.test(v.due) && v.due >= v.start &&
    Number.isInteger(v.progress) && (v.progress as number) >= 0 && (v.progress as number) <= 100 &&
    PROJECT_STATUSES.includes(v.status as ProjectStatus) &&
    (v.status === 'blocked' ? typeof v.blockedReason === 'string' && v.blockedReason.length >= 1 && v.blockedReason.length <= MAX_BLOCKED : v.blockedReason === undefined) &&
    (v.behindReason === undefined || (typeof v.behindReason === 'string' && v.behindReason.length <= MAX_TEXT))
  return ok ? (v as unknown as Project) : null
}
