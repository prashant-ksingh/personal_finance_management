// The four numbers at the top of a tab (owner 2026-12-17, D33). Pure; the phone has the same in
// app/lib/src/numbers.dart.

import type { BoardData } from './dashboard'
import { latest } from './decisions'
import { necessity } from './finance'
import { weekOf, weekSummary, weightTrend, currentTargets } from './health'
import { isLate, openPending, owed } from './pending'
import { dueForContact, ratingOf } from './people'
import { isBehind, projectOpen } from './projects'
import { formatRupees, latestVersions, localDay, moneyLeft, type Entry } from './records'
import { OPEN_STATUSES, taskStatus } from './tasks'

export interface Num {
  label: string
  /** null: nothing to say yet. */
  value: number | null
  show: 'rupees' | 'number' | 'hours' | 'kg' | 'percent'
  note: string
  tone?: 'good' | 'bad'
}

export const numWords = (show: Num['show'], v: number) =>
  show === 'rupees' ? formatRupees(Math.round(v)) : show === 'number' ? Math.round(v).toLocaleString('en-IN') : `${Math.round(v * 10) / 10}${show === 'hours' ? ' h' : show === 'kg' ? ' kg' : '%'}`

/** Spent by this day of the month against the same days of the month before. */
export function againstLastMonth(entries: Entry[], now: Date): { words: string; more: boolean } | null {
  const spends = latestVersions(entries).filter((e) => e.kind === 'spend')
  const upTo = (y: number, m: number) => {
    const month = localDay(new Date(y, m, 1, 12)).slice(0, 7)
    const last = `${month}-${String(now.getDate()).padStart(2, '0')}`
    return spends.filter((e) => e.day.startsWith(`${month}-`) && e.day <= last).reduce((s, e) => s + (e.amount ?? 0), 0)
  }
  const was = upTo(now.getFullYear(), now.getMonth() - 1)
  const is = upTo(now.getFullYear(), now.getMonth())
  if (!was) return null
  const pct = Math.round(((is - was) / was) * 100)
  return { words: pct === 0 ? 'the same as by this day last month' : `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than by this day last month`, more: pct > 0 }
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function numbersFor(tab: string, d: BoardData & { entries: Entry[] }, now: Date): Num[] {
  const today = localDay(now)
  const month = today.slice(0, 7)
  const entries = latestVersions(d.entries)
  const tasks = entries.filter((e) => e.kind === 'task')
  const openTasks = tasks.filter((e) => OPEN_STATUSES.includes(taskStatus(e)))
  const lateTasks = openTasks.filter((e) => e.due && e.due < today).length
  const pending = d.pending ?? []
  const open = openPending(pending)
  const money = moneyLeft(d.entries, month)
  const late = (n: number): Pick<Num, 'tone'> => (n ? { tone: 'bad' } : {})
  const spent = (): Num => {
    const vs = againstLastMonth(d.entries, now)
    return { label: 'Spent this month', value: money.spent, show: 'rupees', note: vs?.words ?? 'nothing to compare with yet', ...(vs && { tone: vs.more ? 'bad' : 'good' }) }
  }

  switch (tab) {
    case 'home': {
      const spends = entries.filter((e) => e.kind === 'spend' && e.day === today)
      const due = openTasks.filter((e) => (e.due ?? e.day) === today).length
      return [
        { label: 'Tasks due today', value: due, show: 'number', note: count(openTasks.length, 'task') + ' open' },
        { label: 'Late tasks', value: lateTasks, show: 'number', note: lateTasks ? 'past their day' : 'nothing late', ...late(lateTasks) },
        { label: 'Spent today', value: spends.reduce((s, e) => s + (e.amount ?? 0), 0), show: 'rupees', note: count(spends.length, 'spend') },
        { label: 'Budget left', value: money.left, show: 'rupees', note: money.left === null ? 'no monthly budget' : 'this month', ...late(money.left !== null && money.left < 0 ? 1 : 0) },
      ]
    }
    case 'money': {
      const got = entries.filter((e) => e.kind === 'received' && e.day.startsWith(`${month}-`))
      const o = owed(pending)
      const side = (s: 'mine' | 'theirs'): Pick<Num, 'note' | 'tone'> => {
        const mine = open.filter((p) => p.side === s && p.amount !== undefined)
        const n = mine.filter((p) => isLate(p, now)).length
        return { note: n ? `${n} late` : count(mine.length, 'open item'), ...late(n) }
      }
      return [
        spent(),
        { label: 'Earned this month', value: got.reduce((s, e) => s + (e.amount ?? 0), 0), show: 'rupees', note: count(got.length, 'time') },
        { label: 'Others owe you', value: o.theirs, show: 'rupees', ...side('theirs') },
        { label: 'You owe', value: o.mine, show: 'rupees', ...side('mine') },
      ]
    }
    case 'tasks': {
      const { start } = weekOf(now)
      const blocked = openTasks.filter((e) => taskStatus(e) === 'blocked').length
      return [
        { label: 'Open tasks', value: openTasks.length, show: 'number', note: count(openTasks.filter((e) => taskStatus(e) === 'progress').length, 'task') + ' in progress' },
        { label: 'Blocked tasks', value: blocked, show: 'number', note: blocked ? 'waiting on something' : 'none waiting', ...late(blocked) },
        { label: 'Done this week', value: tasks.filter((e) => taskStatus(e) === 'done' && localDay(new Date(e.created)) >= start).length, show: 'number', note: 'since Monday' },
        { label: 'Late tasks', value: lateTasks, show: 'number', note: lateTasks ? 'past their day' : 'nothing late', ...late(lateTasks) },
      ]
    }
    case 'projects': {
      const all = latest(d.projects)
      const live = all.filter(projectOpen)
      const behind = live.filter((p) => p.status === 'active' && isBehind(p, now)).length
      const blocked = live.filter((p) => p.status === 'blocked').length
      return [
        { label: 'Open projects', value: live.length, show: 'number', note: `${live.filter((p) => p.status === 'active').length} in progress` },
        { label: 'Behind plan', value: behind, show: 'number', note: behind ? 'less done than expected' : 'all on time', ...late(behind) },
        { label: 'Blocked projects', value: blocked, show: 'number', note: blocked ? 'waiting on something' : 'none waiting', ...late(blocked) },
        { label: 'Finished projects', value: all.filter((p) => p.status === 'done').length, show: 'number', note: 'in all' },
      ]
    }
    case 'people': {
      const all = latest(d.people).filter((p) => p.status === 'active')
      const due = all.filter((p) => dueForContact(p, d.contacts, now)).length
      const careful = all.filter((p) => (ratingOf(p)?.value ?? 0) >= 4).length
      const owing = open.filter((p) => p.side === 'theirs' && p.amount !== undefined && p.personId)
      return [
        { label: 'People you keep', value: all.length, show: 'number', note: `${all.filter((p) => ratingOf(p)).length} rated` },
        { label: 'Due for a call', value: due, show: 'number', note: due ? 'longer than you wanted' : 'all in touch', ...late(due) },
        { label: 'Rated 4 to 10', value: careful, show: 'number', note: 'be careful with them' },
        { label: 'They owe you', value: owing.reduce((s, p) => s + (p.amount ?? 0) - (p.paid ?? 0), 0), show: 'rupees', note: count(new Set(owing.map((p) => p.personId)).size, 'person', 'people') },
      ]
    }
    case 'health': {
      const w = weekSummary(d.health, now)
      const t = currentTargets(d.healthTargets)
      const of = (v: number | null, target: number | undefined, words: string): Pick<Num, 'note' | 'tone'> =>
        target === undefined ? { note: 'no target set' } : { note: `target ${target.toLocaleString('en-IN')}${words}`, ...(v !== null && { tone: v >= target ? 'good' : 'bad' }) }
      const weight = weightTrend(d.health, now)
      return [
        { label: 'Steps a day', value: w.stepsPerDay, show: 'number', ...of(w.stepsPerDay, t.stepsPerDay, '') },
        // The week is not over: fewer workouts than the target is not bad yet.
        { label: 'Workouts this week', value: w.workouts, show: 'number', note: t.workouts === undefined ? 'no target set' : `target ${t.workouts} a week`, ...(t.workouts !== undefined && w.workouts >= t.workouts && { tone: 'good' as const }) },
        { label: 'Sleep a night', value: w.sleepAverage, show: 'hours', ...of(w.sleepAverage, t.sleepHours, ' h') },
        { label: 'Weight now', value: weight?.latest ?? null, show: 'kg', note: !weight ? 'not logged yet' : weight.change30 === null ? 'the last one logged' : `${weight.change30 > 0 ? '+' : ''}${weight.change30} kg in 30 days` },
      ]
    }
    case 'reports': {
      const n = necessity(d.entries, month)
      const total = n.necessary + n.notNecessary + n.unanswered
      const evenings = latest(d.reviews).filter((r) => r.period === 'evening' && r.key.startsWith(`${month}-`))
      return [
        spent(),
        { label: 'Was necessary', value: total ? Math.round((n.necessary * 100) / total) : null, show: 'percent', note: 'of this month\'s spending' },
        { label: 'Evening reviews held', value: evenings.filter((r) => r.status === 'done').length, show: 'number', note: `${evenings.filter((r) => r.status === 'absent').length} absent` },
        { label: 'Tasks finished', value: tasks.filter((e) => taskStatus(e) === 'done' && localDay(new Date(e.created)).startsWith(month)).length, show: 'number', note: 'this month' },
      ]
    }
    default:
      return []
  }
}
