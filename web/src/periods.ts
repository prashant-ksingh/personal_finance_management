// Money by period (owner 2026-12-17, D35): any day, week, month or year, and income against expense.
// Pure functions. The phone has the same rules in app/lib/src/periods.dart.

import { formatRupees, latestVersions, localDay, type Category, type Entry } from './records'

export const SPANS = ['day', 'week', 'month', 'year'] as const
export type Span = (typeof SPANS)[number]
export const SPAN_LABEL: Record<Span, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' }
/** Both days are inside. */
export interface Period { span: Span; from: string; to: string; label: string }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// Noon, so that a change of the clocks never moves the day.
const at = (y: number, m: number, d: number) => localDay(new Date(y, m, d, 12))
const parts = (day: string) => day.split('-').map(Number) as [number, number, number]
const short = (day: string) => `${parts(day)[2]} ${MONTHS[parts(day)[1] - 1].slice(0, 3)}`

/** The day, week (Monday to Sunday), month or year around this day. */
export function periodOf(span: Span, day: string): Period {
  const [y, m, d] = parts(day)
  if (span === 'day') return { span, from: day, to: day, label: `${short(day)} ${y}` }
  if (span === 'week') {
    const back = (new Date(y, m - 1, d, 12).getDay() + 6) % 7
    const from = at(y, m - 1, d - back), to = at(y, m - 1, d - back + 6)
    return { span, from, to, label: `${short(from)} – ${short(to)} ${to.slice(0, 4)}` }
  }
  if (span === 'month') return { span, from: at(y, m - 1, 1), to: at(y, m, 0), label: `${MONTHS[m - 1]} ${y}` }
  return { span, from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) }
}
export function stepPeriod(p: Period, by: number): Period {
  const [y, m, d] = parts(p.from)
  return periodOf(p.span, p.span === 'day' ? at(y, m - 1, d + by) : p.span === 'week' ? at(y, m - 1, d + 7 * by) : p.span === 'month' ? at(y, m - 1 + by, 1) : at(y + by, 0, 1))
}
export const within = (p: Period, day: string) => day >= p.from && day <= p.to
/** Another length around the same days; around today when today is inside. */
export const respan = (p: Period, span: Span, today: string) => periodOf(span, within(p, today) ? today : p.from)
/** "this month" while it runs, otherwise null. */
export const nowWords = (p: Period, today: string) => (within(p, today) ? (p.span === 'day' ? 'today' : `this ${p.span}`) : null)
/** Under a column of the tracker. */
export function tick(p: Period): string {
  const [y, m, d] = parts(p.from)
  if (p.span === 'month') return MONTHS[m - 1].slice(0, 3)
  if (p.span === 'day') return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(y, m - 1, d, 12).getDay()]
  return p.span === 'year' ? p.label : short(p.from)
}

export interface Flow { income: number; spent: number }
export function flowIn(entries: Entry[], p: Period): Flow {
  const out = { income: 0, spent: 0 }
  for (const e of latestVersions(entries)) {
    if (!within(p, e.day)) continue
    if (e.kind === 'received') out.income += e.amount ?? 0
    if (e.kind === 'spend') out.spent += e.amount ?? 0
  }
  return out
}
export const leftWords = (f: Flow) => (f.income >= f.spent ? `${formatRupees(f.income - f.spent)} left over` : `${formatRupees(f.spent - f.income)} more spent than came in`)

/** What the Finance page shows of one period. */
export function moneyIn(entries: Entry[], p: Period) {
  const rows = latestVersions(entries).filter((e) => within(p, e.day)).sort((a, b) => b.day.localeCompare(a.day) || b.created.localeCompare(a.created))
  const spends = rows.filter((e) => e.kind === 'spend')
  const spent: Partial<Record<Category, number>> = {}
  const need = { necessary: 0, notNecessary: 0, unanswered: 0 }
  for (const e of spends) {
    const n = e.amount ?? 0, c = e.category ?? 'other'
    spent[c] = (spent[c] ?? 0) + n
    need[e.necessary === true ? 'necessary' : e.necessary === false ? 'notNecessary' : 'unanswered'] += n
  }
  return { spends, got: rows.filter((e) => e.kind === 'received'), spent, need }
}

/** The columns of the tracker: the latest ones, or those up to the chosen period when it is older. */
export function recent(p: Period, today: string): Period[] {
  const n = p.span === 'day' ? 7 : p.span === 'year' ? 5 : 6
  const last = periodOf(p.span, today)
  const upTo = (end: Period) => Array.from({ length: n }, (_, i) => stepPeriod(end, i - n + 1))
  const now = upTo(last)
  return p.from >= now[0].from && p.from <= last.from ? now : upTo(p)
}
/** Every period with money in it, the newest first. */
export function everyPeriod(entries: Entry[], span: Span): { period: Period; flow: Flow }[] {
  const found = new Map<string, { period: Period; flow: Flow }>()
  for (const e of latestVersions(entries)) {
    if (e.kind !== 'spend' && e.kind !== 'received') continue
    const period = periodOf(span, e.day)
    const row = found.get(period.from) ?? { period, flow: { income: 0, spent: 0 } }
    row.flow[e.kind === 'spend' ? 'spent' : 'income'] += e.amount ?? 0
    found.set(period.from, row)
  }
  return [...found.values()].sort((a, b) => b.period.from.localeCompare(a.period.from))
}

/** A bar for each day, or each month of a year; days still to come are left out. */
export function spendBars(entries: Entry[], p: Period, today: string, category?: Category): { key: string; label: string; value: number; text: string }[] {
  const all = moneyIn(entries, p).spends.filter((e) => !category || (e.category ?? 'other') === category)
  const unit: Span = p.span === 'year' ? 'month' : 'day'
  const out = []
  for (let u = periodOf(unit, p.from); u.from <= p.to && u.from <= today; u = stepPeriod(u, 1)) {
    const value = all.filter((e) => within(u, e.day)).reduce((s, e) => s + (e.amount ?? 0), 0)
    const name = unit === 'month' ? tick(u) : short(u.from)
    out.push({ key: unit === 'month' ? u.from.slice(0, 7) : u.from, label: unit === 'month' ? name : p.span === 'week' ? name : String(parts(u.from)[2]), value, text: `${name}: ${formatRupees(value)}` })
  }
  return out
}
