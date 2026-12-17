// The weekly sit-down: a week (or month) against its plan, and the summary the owner may pass to an AI.
// Everything is worked out on this device. The summary holds counts and short lines made here, never a
// record's own words; names of people are left out unless the owner asks for them. Nothing is sent.
// The phone has the same rules (app/lib/src/weekly.dart); src/weekly-cases.json keeps the two together.
import { latest } from './decisions'
import { aliases, hideNames } from './export'
import { byCategory, currentLimits, type Limit } from './finance'
import { counting, currentTargets, weekOf, type HealthKind, type HealthLog, type HealthTarget } from './health'
import { inboxList, type InboxItem } from './inbox'
import { PROTEIN_GOAL_G, WATER_GOAL_ML, type Habit, type HabitTick, type Meal } from './life'
import type { Person } from './people'
import { CATEGORIES, CATEGORY_LABEL, formatRupees, latestVersions, localDay, moneyLeft, type Entry } from './records'
import { taskStatus } from './tasks'
import { limitDay, spent, usageDays, usageLimits, type Usage, type UsageLimit } from './usage'

export const SPANS = ['week', 'lastWeek', 'month'] as const
export type SpanKind = (typeof SPANS)[number]
export const SPAN_LABEL: Record<SpanKind, string> = { week: 'This week', lastWeek: 'Last week', month: 'This month' }

export const PARTS = ['money', 'food', 'health', 'screen', 'tasks', 'inbox'] as const
export type Part = (typeof PARTS)[number]
export const PART_LABEL: Record<Part, string> = { money: 'Money', food: 'Food', health: 'Health', screen: 'Screen time', tasks: 'Tasks', inbox: 'Inbox' }

export interface Span {
  kind: SpanKind
  from: string
  /** Never after today. */
  to: string
  /** Days from `from` to `to`, both counted. */
  days: number
  /** The whole week or month, also the days still to come. */
  full: number
}

export interface WeeklyData {
  entries: Entry[]
  limits: Limit[]
  people: Person[]
  health: HealthLog[]
  healthTargets: HealthTarget[]
  meals: Meal[]
  habits: Habit[]
  ticks: HabitTick[]
  usage: Usage[]
  usageLimits: UsageLimit[]
  inbox: InboxItem[]
}

/** One measure against its plan, as a share of the plan (100 = exactly the plan). */
export interface Gauge { key: string; label: string; percent: number; text: string; flag?: string }

export interface Sitdown {
  span: Span
  stats: { key: Part; title: string; value: string; sub: string }[]
  /** To reach: more is better. */
  goals: Gauge[]
  /** To stay under: less is better. */
  caps: Gauge[]
  lines: Record<Part, string[]>
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const at = (day: string) => new Date(`${day}T12:00:00`)
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
const shortDay = (day: string) => `${at(day).getDate()} ${MONTHS[at(day).getMonth()].slice(0, 3)}`
const n = (v: number) => v.toLocaleString('en-IN')
const share = (v: number, plan: number) => Math.round((v / plan) * 100)
const days = (k: number) => `${k} ${k === 1 ? 'day' : 'days'}`
const sum = (v: number[]) => v.reduce((s, x) => s + x, 0)

export function spanOf(kind: SpanKind, now: Date): Span {
  const today = localDay(now)
  const made = (from: string, end: string): Span => {
    const to = end < today ? end : today
    return { kind, from, to, days: dayNumber(to) - dayNumber(from) + 1, full: dayNumber(end) - dayNumber(from) + 1 }
  }
  if (kind === 'month') return made(`${today.slice(0, 7)}-01`, localDay(new Date(now.getFullYear(), now.getMonth() + 1, 0, 12)))
  const w = weekOf(kind === 'week' ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7, 12))
  return made(w.start, w.end)
}

/** "Mon 14 Dec to Thu 17 Dec 2026". */
export function spanWords(s: Span): string {
  const word = (d: string) => `${DAYS[at(d).getDay()]} ${shortDay(d)}`
  return s.from === s.to ? `${word(s.to)} ${s.to.slice(0, 4)}` : `${word(s.from)} to ${word(s.to)} ${s.to.slice(0, 4)}`
}

/** `say` is given every word the owner typed (names of limits and people) before it is shown. */
export function sitdown(d: WeeklyData, kind: SpanKind, now: Date, say: (words: string) => string = (w) => w): Sitdown {
  const span = spanOf(kind, now)
  const within = (day: string) => day >= span.from && day <= span.to
  const lines = Object.fromEntries(PARTS.map((p) => [p, [] as string[]])) as Record<Part, string[]>
  const goals: Gauge[] = []
  const caps: Gauge[] = []
  const goal = (key: string, label: string, value: number, plan: number, text: string, stillOpen = false) => {
    const percent = share(value, plan)
    goals.push({ key, label, percent, text: `${label}: ${text}`, ...(value < plan && !stillOpen ? { flag: 'Short' } : {}) })
  }
  const cap = (key: string, label: string, value: number, plan: number, text: string) =>
    caps.push({ key, label, percent: share(value, plan), text: `${label}: ${text}`, ...(value > plan ? { flag: 'Over' } : {}) })

  // Money. Budgets and limits are for a month, so they are read for the month the span ends in.
  const entries = latestVersions(d.entries)
  const spends = entries.filter((e) => e.kind === 'spend' && within(e.day))
  const total = (list: Entry[]) => sum(list.map((e) => e.amount ?? 0))
  const month = span.to.slice(0, 7)
  const monthName = MONTHS[Number(month.slice(5)) - 1]
  lines.money.push(spends.length ? `Spent: ${formatRupees(total(spends))} in ${spends.length} ${spends.length === 1 ? 'spend' : 'spends'}.` : 'Nothing spent.')
  const needless = total(spends.filter((e) => e.necessary === false))
  const unasked = total(spends.filter((e) => e.necessary === undefined))
  if (needless) lines.money.push(`Marked not necessary: ${formatRupees(needless)}.`)
  if (unasked) lines.money.push(`Not answered yet, needed or not: ${formatRupees(unasked)}.`)
  const overBy = (v: number, plan: number) => (v > plan ? `, over by ${formatRupees(v - plan)}` : '')
  const purse = moneyLeft(d.entries, month)
  if (purse.budget) {
    const words = `${formatRupees(purse.spent)} of ${formatRupees(purse.budget)} in ${monthName}${overBy(purse.spent, purse.budget)}`
    lines.money.push(`Budget: ${words}.`)
    cap('budget', 'Budget', purse.spent, purse.budget, words)
  } else lines.money.push('No monthly budget is set.')
  const limits = currentLimits(d.limits)
  const byCat = byCategory(d.entries, month)
  for (const c of CATEGORIES) {
    const plan = limits[c]
    if (plan === undefined) continue
    const words = `${formatRupees(byCat[c] ?? 0)} of ${formatRupees(plan)} in ${monthName}${overBy(byCat[c] ?? 0, plan)}`
    lines.money.push(`${CATEGORY_LABEL[c]} limit: ${words}.`)
    cap(`money-${c}`, CATEGORY_LABEL[c], byCat[c] ?? 0, plan, words)
  }
  latest(d.people)
    .map((p) => ({ p, gave: total(spends.filter((e) => e.personId === p.id)) }))
    .filter((x) => x.gave > 0)
    .sort((a, b) => b.gave - a.gave || a.p.created.localeCompare(b.p.created))
    .slice(0, 5)
    .forEach(({ p, gave }) => lines.money.push(`Given to ${say(p.name)}: ${formatRupees(gave)}.`))

  // Food.
  const targets = currentTargets(d.healthTargets)
  const meals = latest(d.meals).filter((m) => !m.removed && within(m.day))
  const perDay = (pick: (m: Meal) => number | undefined) => {
    const by = new Map<string, number>()
    for (const m of meals) { const v = pick(m); if (v !== undefined) by.set(m.day, (by.get(m.day) ?? 0) + v) }
    return by.size ? { mean: Math.round(sum([...by.values()]) / by.size), days: by.size } : null
  }
  const eaten = new Set(meals.map((m) => m.day)).size
  lines.food.push(meals.length ? `Meals written down on ${eaten} of ${days(span.days)}.` : 'No meals written down.')
  const protein = perDay((m) => m.protein)
  if (protein) {
    const plan = targets.proteinG ?? PROTEIN_GOAL_G
    const words = `${n(protein.mean)} g a day, goal ${n(plan)} g (${days(protein.days)} counted)`
    lines.food.push(`Protein: ${words}.`)
    goal('protein', 'Protein', protein.mean, plan, words)
  }
  const kcal = perDay((m) => m.kcal)
  if (kcal) lines.food.push(`Calories: ${n(kcal.mean)} kcal a day (${days(kcal.days)} counted).`)

  // Health.
  const logs = counting(d.health).filter((l) => within(l.day))
  const ofKind = (k: HealthKind) => logs.filter((l) => l.kind === k)
  const workouts = ofKind('workout')
  const done = workouts.length
  if (targets.workouts !== undefined) {
    const plan = Math.max(1, Math.round((targets.workouts * span.full) / 7))
    const open = span.days < span.full
    const words = `${n(done)} of ${n(plan)}${done < plan && open ? `, ${n(plan - done)} to go` : ''}`
    lines.health.push(`Workouts: ${words}.`)
    goal('workouts', 'Workouts', done, plan, words, open)
  } else if (done) lines.health.push(`Workouts: ${n(done)}.`)
  const walked = sum(ofKind('walk').map((l) => l.value))
  if (walked) {
    const mean = Math.round(walked / span.days)
    const plan = targets.stepsPerDay
    const words = `${n(mean)} a day${plan === undefined ? '' : `, goal ${n(plan)}`}`
    lines.health.push(`Steps: ${words}.`)
    if (plan !== undefined) goal('steps', 'Steps', mean, plan, words)
  } else if (targets.stepsPerDay !== undefined) lines.health.push('No steps counted.')
  const sleep = ofKind('sleep')
  if (sleep.length) {
    const mean = Math.round((sum(sleep.map((l) => l.value)) / sleep.length) * 10) / 10
    const plan = targets.sleepHours
    const words = `${n(mean)} hours a night${plan === undefined ? '' : `, goal ${n(plan)}`} (${sleep.length} ${sleep.length === 1 ? 'night' : 'nights'} counted)`
    lines.health.push(`Sleep: ${words}.`)
    if (plan !== undefined) goal('sleep', 'Sleep', mean, plan, words)
  }
  const water = ofKind('water')
  if (water.length) {
    const on = new Set(water.map((l) => l.day)).size
    const mean = Math.round(sum(water.map((l) => l.value)) / on)
    const plan = targets.waterMl ?? WATER_GOAL_ML
    const words = `${n(mean)} ml a day, goal ${n(plan)} ml (${days(on)} counted)`
    lines.health.push(`Water: ${words}.`)
    goal('water', 'Water', mean, plan, words)
  }
  const kept = habitsKept(d, span, localDay(now))
  if (kept.due) {
    const words = `kept ${kept.done} of ${kept.due} times`
    lines.health.push(`Habits: ${words}.`)
    // Today is not over, so a tick still to come is not a miss.
    goal('habits', 'Habits', kept.done, kept.due, words, kept.missed === 0)
  }
  if (kept.slips) lines.health.push(`Days without: ${kept.slips} ${kept.slips === 1 ? 'slip' : 'slips'}.`)
  if (!lines.health.length) lines.health.push('Nothing written down.')

  // Screen time: finished days only, as on the screen-time page.
  const read = usageDays(d.usage).filter((u) => within(u.day) && u.day < localDay(now))
  const screen = read.length ? Math.round(sum(read.map((u) => u.minutes)) / read.length) : null
  lines.screen.push(screen === null ? 'Nothing counted.' : `Screen time: ${spent(screen)} a day (${days(read.length)} counted).`)
  if (read.length)
    for (const l of usageLimits(d.usageLimits)) {
      const each = read.map((u) => limitDay(l, u))
      const mean = Math.round(sum(each.map((x) => x.used)) / each.length)
      const words = `${spent(mean)} a day, limit ${spent(l.minutes)}, over on ${each.filter((x) => x.state === 'over').length} of ${days(each.length)}`
      const name = say(l.name)
      lines.screen.push(`${name}: ${words}.`)
      cap(`screen-${l.id}`, name, mean, l.minutes, words)
    }

  // Tasks.
  const tasks = entries.filter((e) => e.kind === 'task')
  const ended = doneOn(d.entries)
  const finished = tasks.filter((e) => ended.has(e.id) && within(ended.get(e.id)!)).length
  const open = tasks.filter((e) => ['todo', 'progress', 'blocked'].includes(taskStatus(e)))
  const late = open.filter((e) => (e.due ?? e.day) < localDay(now)).length
  lines.tasks.push(`Done: ${finished}.`, `Open now: ${open.length}${late ? `, ${late} past ${late === 1 ? 'its' : 'their'} day` : ''}.`)

  // Inbox.
  const items = inboxList(d.inbox)
  const came = items.filter((i) => within(localDay(new Date(i.since))))
  const waiting = items.filter((i) => i.status === 'new')
  lines.inbox.push(`Came in: ${came.length}${came.length ? `, ${came.filter((i) => i.status === 'used').length} of them used` : ''}.`)
  lines.inbox.push(waiting.length ? `Not used yet: ${waiting.length}, the oldest from ${shortDay(localDay(new Date(waiting.at(-1)!.since)))}.` : 'Nothing is waiting.')

  return {
    span, goals, caps, lines,
    stats: [
      { key: 'money', title: 'Spent', value: formatRupees(total(spends)), sub: needless ? `${formatRupees(needless)} not necessary` : `${spends.length} ${spends.length === 1 ? 'spend' : 'spends'}` },
      { key: 'screen', title: 'Screen time a day', value: screen === null ? '—' : spent(screen), sub: screen === null ? 'Nothing counted' : `${days(read.length)} counted` },
      { key: 'tasks', title: 'Tasks done', value: String(finished), sub: `${open.length} open${late ? `, ${late} late` : ''}` },
      { key: 'inbox', title: 'Inbox, not used yet', value: String(waiting.length), sub: `${came.length} came in` },
    ],
  }
}

/** The day each task now done was finished: the first version of its last unbroken run of "done". */
function doneOn(all: Entry[]): Map<string, string> {
  const by = new Map<string, Entry[]>()
  for (const e of all) if (e.kind === 'task') by.set(e.id, [...(by.get(e.id) ?? []), e])
  const out = new Map<string, string>()
  for (const [id, versions] of by) {
    versions.sort((a, b) => b.version - a.version)
    const open = versions.findIndex((e) => taskStatus(e) !== 'done')
    const run = open === -1 ? versions : versions.slice(0, open)
    if (run.length) out.set(id, localDay(new Date(run.at(-1)!.created)))
  }
  return out
}

/** Active habits, day by day. A habit is due from its start; a challenge only while it runs. */
function habitsKept(d: WeeklyData, span: Span, today: string): { done: number; due: number; missed: number; slips: number } {
  const out = { done: 0, due: 0, missed: 0, slips: 0 }
  for (const h of latest(d.habits)) {
    if (h.status !== 'active') continue
    const last = new Map<string, HabitTick>()
    for (const t of d.ticks) if (t.habitId === h.id && (last.get(t.day)?.created ?? '') <= t.created) last.set(t.day, t)
    const from = Math.max(dayNumber(h.start), dayNumber(span.from))
    const to = Math.min(dayNumber(span.to), h.mode === 'challenge' ? dayNumber(h.start) + h.days! - 1 : Infinity)
    for (let k = from; k <= to; k++) {
      const day = new Date(k * 86_400_000).toISOString().slice(0, 10)
      const t = last.get(day)
      if (h.mode === 'without') { if (t && !t.done) out.slips++; continue }
      out.due++
      if (t?.done) out.done++
      else if (day < today) out.missed++
    }
  }
  return out
}

/** Full names become Person A, Person B… as in the export. A single word of a longer name is hidden too. */
export function nameHider(people: Person[]): (words: string) => string {
  const full = aliases(people)
  const parts = new Map<string, string>()
  for (const [name, as] of full) for (const word of name.split(/\s+/)) if (word.length > 2 && !parts.has(word)) parts.set(word, as)
  return (words) => hideNames(words, new Map([...parts, ...full]))
}

/** The whole text the owner sees, and copies or shares. */
export function summaryText(d: WeeklyData, o: { kind: SpanKind; parts: Part[]; names: boolean }, now: Date): string {
  const s = sitdown(d, o.kind, now, o.names ? undefined : nameHider(d.people))
  const open = s.span.days < s.span.full ? `, ${days(s.span.days)} of ${s.span.full} so far` : ''
  return [
    `${SPAN_LABEL[o.kind]}: ${spanWords(s.span)}${open}`,
    ...PARTS.filter((p) => o.parts.includes(p)).map((p) => `${PART_LABEL[p]}\n${s.lines[p].map((l) => `- ${l}`).join('\n')}`),
  ].join('\n\n') + '\n'
}
