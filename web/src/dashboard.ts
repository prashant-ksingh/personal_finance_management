// What the Today dashboard shows. Pure functions over the board's records, so the screen only draws.
import { bindingAt, latest, statusOf, type Decision } from './decisions'
import { daysSinceContact, dueForContact, type Contact, type Person } from './people'
import { isLate, leftOf, openPending, type Pending } from './pending'
import { expectedProgress, isBehind, type Project } from './projects'
import { shortfalls, type HealthLog, type HealthTarget } from './health'
import { current, eveningDue, latestReviews, overdue, PERIOD_LABEL, type Review } from './reviews'
import { formatRupees, latestVersions, localDay, moneyLeft, scheduleFor, type Area, type Entry } from './records'
import { taskStatus, todayTasks } from './tasks'

export type View = 'home' | 'reviews' | 'tasks' | 'money' | 'pending' | 'projects' | 'people' | 'health' | 'decisions' | 'bylaws' | 'reports'

export interface BoardData {
  people: Person[]
  contacts: Contact[]
  projects: Project[]
  decisions: Decision[]
  reviews: Review[]
  health: HealthLog[]
  healthTargets: HealthTarget[]
  pending?: Pending[]
}

export type Tone = 'blue' | 'red' | 'gold' | 'grey'

export interface NeedItem {
  key: string
  title: string
  sub: string
  tag: string
  tone: Tone
  view: View
  /** What its button says. */
  act: string
  /** The record it opens on that tab; without one, the tab. */
  card?: string
  /** The area of the record it is about, when it has one. */
  area?: Area
}

export interface SpendDay {
  day: string
  count: number
  /** Paise. */
  total: number
  /** none: nothing spent; necessary: every spend was necessary; unnecessary: at least one was not, or was not answered. */
  mark: 'none' | 'necessary' | 'unnecessary'
}

const pad = (n: number) => String(n).padStart(2, '0')
const spendsIn = (entries: Entry[], month: string) => latestVersions(entries).filter((e) => e.kind === 'spend' && e.day.startsWith(`${month}-`))

/** One cell for each day of `month` (YYYY-MM). */
export function spendDays(entries: Entry[], month: string): SpendDay[] {
  const [y, m] = month.split('-').map(Number)
  const length = new Date(y, m, 0).getDate()
  const spends = spendsIn(entries, month)
  return Array.from({ length }, (_, i) => {
    const day = `${month}-${pad(i + 1)}`
    const xs = spends.filter((e) => e.day === day)
    const total = xs.reduce((s, e) => s + (e.amount ?? 0), 0)
    const mark = !xs.length ? 'none' : xs.every((e) => e.necessary === true) ? 'necessary' : 'unnecessary'
    return { day, count: xs.length, total, mark }
  })
}

/** Total spent so far this month, at the end of each day up to today. */
export function runningSpend(entries: Entry[], now: Date): number[] {
  const today = localDay(now)
  const days = spendDays(entries, today.slice(0, 7)).filter((d) => d.day <= today)
  let run = 0
  return days.map((d) => (run += d.total))
}

const at = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

function whenLabel(when: Date, now: Date): string {
  const today = localDay(now)
  const tomorrow = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const day = localDay(when)
  if (day === today) return `today at ${at(when)}`
  if (day === tomorrow) return `tomorrow at ${at(when)}`
  return `${when.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} at ${at(when)}`
}

/** Everything waiting on the owner, most urgent kind first. Each item opens the screen where it is dealt with. */
export function needsYou(d: BoardData, now: Date): NeedItem[] {
  const out: NeedItem[] = []
  const reviews = latestReviews(d.reviews)

  for (const r of reviews.filter((r) => overdue(r, now)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)))
    out.push({ key: `missed-${r.id}`, title: `${PERIOD_LABEL[r.period]} missed`, sub: 'Mark it held or absent, with the reason', tag: 'Missed', tone: 'red', view: 'reviews', act: 'Open Reviews' })

  if (eveningDue(d.reviews, now)) {
    const open = current(d.reviews, 'evening', now)?.status === 'open'
    out.push({ key: 'evening', title: 'Evening review', sub: open ? 'In progress' : 'About ten minutes', tag: open ? 'Open' : 'Due', tone: 'blue', view: 'reviews', act: 'Open Reviews' })
  }

  // Late money and promises: the person's own record when there is one, as that is where he can act.
  const known = latest(d.people).filter((p) => p.status === 'active')
  for (const p of openPending(d.pending ?? []).filter((p) => isLate(p, now))) {
    const who = known.find((x) => x.id === p.personId)
    const sum = p.amount === undefined ? '' : formatRupees(leftOf(p))
    const title = !sum ? p.title : p.side === 'mine' ? `you owe ${who ? `${who.name} ` : ''}${sum}` : who ? `${who.name} owes ${sum}` : `${sum} owed to you`
    out.push({
      key: `pending-${p.id}`, title: `Late: ${title}`, sub: `${sum ? `${p.title} · ` : ''}${daysPast(p.due!, now)} past its day`, tag: 'Late', tone: 'red',
      ...(who ? { view: 'people' as const, card: who.id, act: `Open ${who.name}` } : { view: 'pending' as const, card: p.id, act: 'Open it' }), area: p.area,
    })
  }

  for (const p of latest(d.people).filter((p) => dueForContact(p, d.contacts, now))) {
    const days = daysSinceContact(p, d.contacts, now)
    out.push({ key: `person-${p.id}`, title: `Get in touch with ${p.name}`, sub: days === null ? 'No contact logged yet' : `Last contact ${days} days ago`, tag: 'Due', tone: 'blue', view: 'people', card: p.id, act: `Open ${p.name}` })
  }

  for (const p of latest(d.projects).filter((p) => isBehind(p, now)))
    out.push({ key: `project-${p.id}`, title: p.name, sub: `${p.progress}% done, ${expectedProgress(p, now)}% expected`, tag: 'Behind', tone: 'red', view: 'projects', card: p.id, act: 'Open project', area: p.area })

  const day = 24 * 3_600_000
  for (const x of latest(d.decisions).filter((x) => statusOf(x, now) === 'cooling' && bindingAt(x).getTime() - now.getTime() <= day))
    out.push({ key: `decision-${x.id}`, title: x.title, sub: `Binding ${whenLabel(bindingAt(x), now)}`, tag: 'Cooling', tone: 'gold', view: 'decisions', card: x.id, act: 'Open decision', area: x.area })

  const short = shortfalls(d.health, d.healthTargets, now)
  if (short.length) out.push({ key: 'health', title: 'Health this week', sub: short[0], tag: 'Behind', tone: 'red', view: 'health', act: 'Open Health' })

  return out
}

function daysPast(day: string, now: Date): string {
  const n = Math.round((Date.parse(localDay(now)) - Date.parse(day)) / 86_400_000)
  return `${n} ${n === 1 ? 'day' : 'days'}`
}

/** What is left, spread over today and the days to the end of the month; whole rupees, in paise. */
export function leftToday(left: number, now: Date): number {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1
  return Math.max(0, Math.floor(left / days / 100) * 100)
}

/** The brief's two fixed lines: the next task, and what today can cost. Not counted as waiting. */
export function briefLines(entries: Entry[], now: Date): { next: NeedItem | null; money: NeedItem | null } {
  const day = localDay(now)
  const task = todayTasks(latestVersions(entries), day).find((e) => taskStatus(e) !== 'done')
  const { left } = moneyLeft(entries, day.slice(0, 7))
  return {
    next: task ? { key: 'next', title: `Next: ${task.text}`, sub: task.blockedReason ? `Blocked: ${task.blockedReason}` : 'Task for today', tag: 'Task', tone: 'blue', view: 'tasks', card: task.id, act: 'Open task' } : null,
    money: left === null ? null : {
      key: 'money', title: left < 0 ? `Over the budget by ${formatRupees(-left)}` : `Money left today: ${formatRupees(leftToday(left, now))}`,
      sub: left < 0 ? 'This month' : 'To stay inside this month', tag: 'Money', tone: left < 0 ? 'red' : 'grey', view: 'money', act: 'Open Finance',
    },
  }
}

/** Tomorrow's schedule, and whether tonight's evening review approved all of it. */
export function planFor(entries: Entry[], reviews: Review[], now: Date): { items: Entry[]; approved: boolean } {
  const tomorrow = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const items = scheduleFor(entries, tomorrow)
  const plan = current(reviews, 'evening', now)?.plan ?? []
  return { items, approved: items.length > 0 && items.every((e) => plan.includes(e.id)) }
}
