// "Ask the board": the board's own points, worked out on this device from the records.
// The AI advisers (Claude, through a relay) are not connected yet; when they are, they add to this,
// and only what the owner ticks is sent, with names hidden.
import { latest } from './decisions'
import { byCategory, currentLimits, necessity, type Limit } from './finance'
import { daysSinceContact, dueForContact } from './people'
import { expectedProgress, isBehind } from './projects'
import { currentTargets, shortfalls } from './health'
import { CATEGORY_LABEL, formatRupees, localDay, moneyLeft, newEntry, type Category, type Entry } from './records'
import type { BoardData } from './dashboard'

export const MANAGERS = ['board', 'finance', 'health', 'people', 'projects'] as const
export type Manager = (typeof MANAGERS)[number]
export const MANAGER_LABEL: Record<Manager, string> = {
  board: 'Whole board',
  finance: 'Finance',
  health: 'Health',
  people: 'People',
  projects: 'Projects',
}

export interface AdviceData extends BoardData {
  entries: Entry[]
  limits: Limit[]
}

export interface Advice {
  key: string
  /** What to do, as an instruction. */
  title: string
  /** Why, from the records. */
  why: string
}

const MAX = 3

function finance(d: AdviceData, now: Date): Advice[] {
  const month = localDay(now).slice(0, 7)
  const m = moneyLeft(d.entries, month)
  const out: Advice[] = []
  if (m.budget === null) out.push({ key: 'fin-budget', title: 'Set a monthly budget', why: 'Without a budget the board cannot say what is left.' })
  else if (m.left !== null && m.left < 0) out.push({ key: 'fin-over', title: 'Stop spending that is not necessary until the 1st', why: `Over the budget by ${formatRupees(-m.left)}.` })
  else {
    const day = now.getDate()
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const pace = Math.round((m.budget * day) / days)
    if (m.spent > pace * 1.1) out.push({ key: 'fin-pace', title: 'Slow down for the rest of the month', why: `${formatRupees(m.spent)} spent by day ${day}; on pace would be ${formatRupees(pace)}.` })
  }
  const spent = byCategory(d.entries, month)
  const limit = currentLimits(d.limits)
  for (const c of Object.keys(limit) as Category[]) {
    const s = spent[c] ?? 0
    if (s > limit[c]!) out.push({ key: `fin-limit-${c}`, title: `Hold ${CATEGORY_LABEL[c]} spending for the rest of the month`, why: `${formatRupees(s)} spent against a ${formatRupees(limit[c]!)} limit.` })
  }
  const need = necessity(d.entries, month)
  if (need.notNecessary > 0) out.push({ key: 'fin-unnecessary', title: `Go through the ${formatRupees(need.notNecessary)} marked not necessary`, why: 'Decide which of these stop next month.' })
  return out
}

function health(d: AdviceData, now: Date): Advice[] {
  if (currentTargets(d.healthTargets).stepsPerDay === undefined) return [{ key: 'health-target', title: 'Set a weekly steps target', why: 'The board measures the week against it.' }]
  return shortfalls(d.health, d.healthTargets, now).map((s, i) => ({ key: `health-${i}`, title: 'Catch up this week', why: s }))
}

function people(d: AdviceData, now: Date): Advice[] {
  return latest(d.people)
    .filter((p) => dueForContact(p, d.contacts, now))
    .map((p) => {
      const days = daysSinceContact(p, d.contacts, now)
      return { key: `people-${p.id}`, title: `Get in touch with ${p.name} today`, why: days === null ? 'No contact logged yet.' : `Last contact ${days} days ago.` }
    })
}

function projects(d: AdviceData, now: Date): Advice[] {
  return latest(d.projects)
    .filter((p) => isBehind(p, now))
    .map((p) => ({ key: `project-${p.id}`, title: `Give ${p.name} an hour tomorrow`, why: `${p.progress}% done, ${expectedProgress(p, now)}% expected.` }))
}

/** At most three points, most pressing first. The whole board takes the first point of each manager. */
export function adviceFor(m: Manager, d: AdviceData, now: Date): Advice[] {
  const by = { finance, health, people, projects }
  if (m === 'board') return (['finance', 'projects', 'people', 'health'] as const).flatMap((k) => by[k](d, now).slice(0, 1)).slice(0, MAX)
  return by[m](d, now).slice(0, MAX)
}

/** Adopting a point puts it on tomorrow's list as a task. */
export function adoptAsTask(a: Advice, now: Date, id: string): Entry {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return newEntry({ area: 'both', kind: 'task', text: a.title, day: localDay(t) }, now, id)
}
