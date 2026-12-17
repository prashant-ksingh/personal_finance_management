import { expect, test } from 'vitest'
import type { Entry } from './records'
import cases from './weekly-cases.json'
import { nameHider, PARTS, sitdown, spanOf, SPANS, spanWords, summaryText, type WeeklyData } from './weekly'

const now = new Date(cases.now)
const data = cases.data as unknown as WeeklyData
const none: WeeklyData = { entries: [], limits: [], people: [], health: [], healthTargets: [], meals: [], habits: [], ticks: [], usage: [], usageLimits: [], inbox: [] }

test.each(SPANS)('%s: the shared cases', (kind) => {
  const s = sitdown(data, kind, now)
  const row = (g: { label: string; percent: number; flag?: string; text: string }) => [g.label, g.percent, g.flag ?? '', g.text]
  expect(summaryText(data, { kind, parts: [...PARTS], names: false }, now).split('\n')).toEqual(cases.want[kind].text)
  expect(s.stats.map((x) => [x.title, x.value, x.sub])).toEqual(cases.want[kind].stats)
  expect(s.goals.map(row)).toEqual(cases.want[kind].goals)
  expect(s.caps.map(row)).toEqual(cases.want[kind].caps)
})

test('the summary never holds the words of a record', () => {
  for (const names of [true, false]) for (const kind of SPANS) expect(summaryText(data, { kind, parts: [...PARTS], names }, now)).not.toMatch(/secret|Instagram|cousin|friend/)
})

test('names of people only when asked for, also inside the name of a limit', () => {
  const hidden = summaryText(data, { kind: 'week', parts: [...PARTS], names: false }, now)
  expect(hidden).not.toMatch(/Ravi|Kumar|Meera/i)
  expect(hidden).toContain('Calls with Person A')
  const shown = summaryText(data, { kind: 'week', parts: [...PARTS], names: true }, now)
  expect(shown).toContain('Given to Ravi Kumar: ₹12,000.')
  expect(shown).toContain('Calls with Ravi')
  expect(nameHider(data.people)('ravi kumar, RAVI and Meera; not Ravinder')).toBe('Person A, Person A and Person B; not Ravinder')
})

test('only the parts that are ticked', () => {
  const t = summaryText(data, { kind: 'week', parts: ['tasks'], names: false }, now)
  expect(t).toBe('This week: Mon 14 Dec to Thu 17 Dec 2026, 4 days of 7 so far\n\nTasks\n- Done: 1.\n- Open now: 3, 2 past their day.\n')
})

test('an empty board says so and draws no measures', () => {
  const s = sitdown(none, 'week', now)
  expect([s.goals, s.caps]).toEqual([[], []])
  expect(s.lines).toEqual({ money: ['Nothing spent.', 'No monthly budget is set.'], food: ['No meals written down.'], health: ['Nothing written down.'], screen: ['Nothing counted.'], tasks: ['Done: 0.', 'Open now: 0.'], inbox: ['Came in: 0.', 'Nothing is waiting.'] })
})

test('spans: one day, a year change, a short month', () => {
  const on = (day: string) => new Date(`${day}T09:00:00`)
  expect(spanWords(spanOf('week', on('2026-12-14')))).toBe('Mon 14 Dec 2026')
  expect(spanOf('lastWeek', on('2027-01-03'))).toEqual({ kind: 'lastWeek', from: '2026-12-21', to: '2026-12-27', days: 7, full: 7 })
  expect(spanOf('week', on('2027-01-03'))).toEqual({ kind: 'week', from: '2026-12-28', to: '2027-01-03', days: 7, full: 7 })
  expect(spanOf('month', on('2027-02-10'))).toEqual({ kind: 'month', from: '2027-02-01', to: '2027-02-10', days: 10, full: 28 })
})

test('a task done, opened again and done again counts on the last day it was done', () => {
  const t = (version: number, status: string, day: string) => ({ id: 't', version, created: `${day}T10:00:00`, day: '2026-12-01', area: 'both', kind: 'task', text: 'x', status }) as Entry
  const all = [t(1, 'done', '2026-12-08'), t(2, 'todo', '2026-12-09'), t(3, 'done', '2026-12-15')]
  const lines = (entries: Entry[], kind: 'week' | 'lastWeek') => sitdown({ ...none, entries }, kind, now).lines.tasks[0]
  expect([lines(all, 'week'), lines(all, 'lastWeek'), lines(all.slice(0, 2), 'lastWeek')]).toEqual(['Done: 1.', 'Done: 0.', 'Done: 0.'])
})

test('a habit still to tick today is not called short', () => {
  const habits = [{ type: 'habit', id: 'h', version: 1, created: '2026-12-17T08:00:00', name: 'Walk', mode: 'daily', when: 'any', start: '2026-12-17', area: 'both', status: 'active' }] as WeeklyData['habits']
  expect(sitdown({ ...none, habits }, 'week', now).goals).toEqual([{ key: 'habits', label: 'Habits', percent: 0, text: 'Habits: kept 0 of 1 times' }])
})
