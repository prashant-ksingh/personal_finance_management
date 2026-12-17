// What needs the owner first on each tab (owner 2026-12-17, D28): late or close returns, late
// promises, limits crossed, decisions to review. Pure; the phone has the same in app/lib/src/on_top.dart.

import { bindingAt, latest, sectionOf, type Decision } from './decisions'
import { byCategory, currentLimits, type Limit } from './finance'
import { isLate, kindOf, leftOf, openPending, type Pending } from './pending'
import { overPersonLimit, type Person } from './people'
import { projectOpen, type Project } from './projects'
import { CATEGORIES, CATEGORY_LABEL, formatRupees, latestVersions, localDay, moneyLeft, type Entry } from './records'
import { OPEN_STATUSES, taskStatus } from './tasks'

export interface TopRow {
  key: string
  title: string
  sub: string
  /** Late or crossed; otherwise only close. */
  bad: boolean
  /** The record it opens, when it is about one. */
  go?: { tab: 'pending' | 'people' | 'tasks' | 'projects' | 'decisions'; card: string }
}
export interface TopData {
  entries: Entry[]
  limits: Limit[]
  pending: Pending[]
  people: Person[]
  projects: Project[]
  decisions: Decision[]
}

/** A day this many days away, or nearer, is close. */
const CLOSE_DAYS = 3
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const words = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`

export function onTop(tab: string, d: TopData, now: Date): TopRow[] {
  const today = localDay(now)
  const month = today.slice(0, 7)
  const soon = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + CLOSE_DAYS))
  const people = latest(d.people)
  const dueWords = (day: string) => (day < today ? `was due ${words(day)}, passed` : day === today ? 'due today' : `due ${words(day)}, close`)
  const due = openPending(d.pending).filter((p) => p.due && p.due <= soon)
  const name = (p: Pending) => people.find((x) => x.id === p.personId)?.name
  const pendingRow = (p: Pending, tab: 'pending' | 'people' = 'pending'): TopRow => ({
    key: p.id,
    title: [name(p), p.title, ...(p.amount === undefined ? [] : [formatRupees(leftOf(p))])].filter(Boolean).join(' · '),
    sub: `${kindOf(p)} · ${dueWords(p.due!)}`,
    bad: isLate(p, now),
    go: { tab, card: tab === 'people' ? p.personId! : p.id },
  })
  const lateFirst = (rows: TopRow[]) => [...rows.filter((r) => r.bad), ...rows.filter((r) => !r.bad)]

  switch (tab) {
    case 'money': {
      const out: TopRow[] = []
      const { budget, spent } = moneyLeft(d.entries, month)
      if (budget !== null && spent > budget) out.push({ key: 'budget', title: `Over the monthly budget by ${formatRupees(spent - budget)}`, sub: `${formatRupees(spent)} of ${formatRupees(budget)} this month`, bad: true })
      const limits = currentLimits(d.limits)
      const used = byCategory(d.entries, month)
      for (const c of CATEGORIES) {
        const limit = limits[c]
        if (limit !== undefined && (used[c] ?? 0) > limit) out.push({ key: `limit-${c}`, title: `Over the ${CATEGORY_LABEL[c]} limit by ${formatRupees(used[c]! - limit)}`, sub: `${formatRupees(used[c]!)} of ${formatRupees(limit)} this month`, bad: true })
      }
      return lateFirst([...out, ...due.filter((p) => p.amount !== undefined).map((p) => pendingRow(p))])
    }
    case 'pending':
      return due.map((p) => pendingRow(p))
    case 'people': {
      const active = people.filter((p) => p.status === 'active')
      const entries = latestVersions(d.entries)
      return lateFirst([
        ...due.filter((p) => active.some((x) => x.id === p.personId)).map((p) => pendingRow(p, 'people')),
        ...active.flatMap((p): TopRow[] => {
          const over = overPersonLimit(p, entries, month, 0)
          return over ? [{ key: `over-${p.id}`, title: `${p.name}: over the limit by ${formatRupees(over)}`, sub: `At most ${formatRupees(p.monthlyLimit!)} a month`, bad: true, go: { tab: 'people', card: p.id } }] : []
        }),
      ])
    }
    case 'tasks':
      return latestVersions(d.entries)
        .filter((e) => e.kind === 'task' && e.due && e.due < today && OPEN_STATUSES.includes(taskStatus(e)))
        .sort((a, b) => a.due!.localeCompare(b.due!) || a.id.localeCompare(b.id))
        .map((e) => ({ key: e.id, title: e.text, sub: dueWords(e.due!), bad: true, go: { tab: 'tasks', card: e.id } }))
    case 'projects':
      // Behind (and past its day) has its own notice on this tab.
      return latest(d.projects)
        .filter((p) => projectOpen(p) && (p.status === 'blocked' || (p.due >= today && p.due <= soon)))
        .sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id))
        .map((p) => ({ key: p.id, title: p.name, sub: p.status === 'blocked' ? `Blocked: ${p.blockedReason}` : dueWords(p.due), bad: p.status === 'blocked', go: { tab: 'projects', card: p.id } }))
    case 'decisions': {
      const all = latest(d.decisions)
      const row = (x: Decision, sub: string): TopRow => ({ key: x.id, title: x.title, sub, bad: false, go: { tab: 'decisions', card: x.id } })
      return [
        ...all.filter((x) => sectionOf(x, now) === 'review').map((x) => row(x, 'Marked for the evening review')),
        ...all.filter((x) => sectionOf(x, now) === 'pending' && bindingAt(x).getTime() - now.getTime() <= 24 * 3_600_000)
          .sort((a, b) => bindingAt(a).getTime() - bindingAt(b).getTime())
          .map((x) => row(x, `Cooling: binds in ${Math.max(1, Math.ceil((bindingAt(x).getTime() - now.getTime()) / 3_600_000))} h`)),
      ]
    }
    default:
      return []
  }
}
