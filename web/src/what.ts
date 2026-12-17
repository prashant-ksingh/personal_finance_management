// What happened behind a bar of a chart (owner 2026-12-17, D31). Pure functions.

import { counting, HEALTH_LABEL, HEALTH_UNIT, type HealthLog } from './health'
import { CATEGORY_LABEL, formatRupees, latestVersions, localDay, type Category, type Entry } from './records'

/** One line under a chosen bar. `open`: the entry it opens. */
export interface What { key: string; title: string; sub: string; value: string; open?: string }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const shortDay = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`

/** The spends in a day (YYYY-MM-DD), a month (YYYY-MM) or from one day to another, of one category or all, the largest first. */
export function spendsBehind(entries: Entry[], when: string | { from: string; to: string }, category?: Category): What[] {
  return latestVersions(entries)
    .filter((e) => e.kind === 'spend' && (typeof when === 'string' ? e.day.startsWith(when) : e.day >= when.from && e.day <= when.to) && (!category || (e.category ?? 'other') === category))
    .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0) || a.id.localeCompare(b.id))
    .map((e) => ({
      key: e.id,
      title: e.text || 'Spend',
      sub: [shortDay(e.day), CATEGORY_LABEL[e.category ?? 'other'], e.necessary === false ? 'not necessary' : '', e.why ?? ''].filter(Boolean).join(' · '),
      value: formatRupees(e.amount ?? 0),
      open: e.id,
    }))
}

/** A bar for each day of this month up to today. */
export function spendByDay(entries: Entry[], now: Date, category?: Category): { key: string; label: string; value: number; text: string }[] {
  const today = localDay(now)
  const all = latestVersions(entries).filter((e) => e.kind === 'spend' && (!category || (e.category ?? 'other') === category))
  return Array.from({ length: now.getDate() }, (_, i) => {
    const day = `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`
    const value = all.filter((e) => e.day === day).reduce((s, e) => s + (e.amount ?? 0), 0)
    return { key: day, label: String(i + 1), value, text: `${shortDay(day)}: ${formatRupees(value)}` }
  })
}

/** Steps on each of the last 7 days. */
export function stepsByDay(logs: HealthLog[], now: Date): { key: string; label: string; value: number; text: string }[] {
  const walks = counting(logs).filter((l) => l.kind === 'walk')
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i, 12)
    const day = localDay(d)
    const value = walks.filter((l) => l.day === day).reduce((s, l) => s + l.value, 0)
    return { key: day, label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], value, text: `${shortDay(day)}: ${value.toLocaleString('en-IN')} steps` }
  })
}

/** The health entries from one day to another, both counted. */
export function healthBehind(logs: HealthLog[], from: string, to: string, kind?: HealthLog['kind']): What[] {
  return counting(logs)
    .filter((l) => l.day >= from && l.day <= to && (!kind || l.kind === kind))
    .sort((a, b) => a.day.localeCompare(b.day) || a.created.localeCompare(b.created))
    .map((l) => ({ key: l.id, title: HEALTH_LABEL[l.kind], sub: [shortDay(l.day), l.note].filter(Boolean).join(' · '), value: `${l.value.toLocaleString('en-IN')} ${HEALTH_UNIT[l.kind]}`.trim() }))
}
