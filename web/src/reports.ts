// Series for the report graphs. Pure functions over decrypted records.

import { counting, weekOf, type HealthLog } from './health'
import { latestVersions, localDay, type Entry } from './records'

const at = (y: number, m: number, d: number) => new Date(y, m, d, 12)

/** Spending per month for the last `n` months up to now; empty months are zero. */
export function monthlySpend(entries: Entry[], now: Date, n = 6): { month: string; label: string; paise: number }[] {
  const spends = latestVersions(entries).filter((e) => e.kind === 'spend')
  return Array.from({ length: n }, (_, i) => {
    const d = at(now.getFullYear(), now.getMonth() - (n - 1 - i), 1)
    const month = localDay(d).slice(0, 7)
    const paise = spends.filter((e) => e.day.startsWith(`${month}-`)).reduce((s, e) => s + (e.amount ?? 0), 0)
    return { month, label: d.toLocaleDateString('en-IN', { month: 'short' }), paise }
  })
}

/** Average steps a day per week (Monday start); this week over the days so far. */
export function weeklySteps(logs: HealthLog[], now: Date, n = 8): { week: string; stepsPerDay: number }[] {
  const thisWeek = weekOf(now).start
  const daysSoFar = ((now.getDay() + 6) % 7) + 1
  const counted = counting(logs)
  return Array.from({ length: n }, (_, i) => {
    const [y, m, d] = thisWeek.split('-').map(Number)
    const start = localDay(at(y, m - 1, d - 7 * (n - 1 - i)))
    const end = localDay(at(y, m - 1, d - 7 * (n - 1 - i) + 6))
    const steps = counted.filter((l) => l.kind === 'walk' && l.day >= start && l.day <= end).reduce((s, l) => s + l.value, 0)
    return { week: start, stepsPerDay: Math.round(steps / (start === thisWeek ? daysSoFar : 7)) }
  })
}

/** One weight per day (the last logged that day), over the last `days` days. */
export function weightSeries(logs: HealthLog[], now: Date, days = 90): { day: string; kg: number }[] {
  const from = localDay(at(now.getFullYear(), now.getMonth(), now.getDate() - days))
  const byDay = new Map<string, number>()
  for (const l of [...logs].filter((x) => x.kind === 'weight' && x.day >= from).sort((a, b) => a.created.localeCompare(b.created))) byDay.set(l.day, l.value)
  return [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([day, kg]) => ({ day, kg }))
}
