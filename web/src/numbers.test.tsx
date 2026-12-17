// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { BoardData } from './dashboard'
import { newHealthLog, newHealthTarget } from './health'
import { againstLastMonth, numbersFor, numWords } from './numbers'
import { newPending } from './pending'
import { newPerson, ratePerson } from './people'
import { newEntry, type Entry, type NewEntry } from './records'
import { Numbers } from './screens/Numbers'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const now = new Date(2026, 11, 17, 9, 0)
let n = 0
const entry = (f: Partial<NewEntry>) => newEntry({ area: 'personal', kind: 'spend', text: 'x', day: '2026-12-17', ...f }, now, `e${n++}`)
const none: BoardData & { entries: Entry[] } = { entries: [], people: [], contacts: [], projects: [], decisions: [], reviews: [], health: [], healthTargets: [], pending: [] }
const by = (tab: string, d: Partial<typeof none>) => Object.fromEntries(numbersFor(tab, { ...none, ...d }, now).map((x) => [x.label, [x.value, x.note, x.tone]]))

test('every tab that has numbers has four, also on an empty board', () => {
  for (const tab of ['home', 'money', 'tasks', 'projects', 'people', 'health', 'reports']) expect(numbersFor(tab, none, now), tab).toHaveLength(4)
  expect(numbersFor('bylaws', none, now)).toEqual([])
})

test('finance: spent against the same days last month, earned, and owed both ways', () => {
  const entries = [entry({ amount: 5000 }), entry({ amount: 10000, day: '2026-11-17' }), entry({ amount: 99900, day: '2026-11-18' }), entry({ kind: 'received', amount: 70000, personId: 'p' })]
  expect(againstLastMonth(entries, now)).toEqual({ words: '50% less than by this day last month', more: false })
  const pending = [
    newPending({ area: 'personal', side: 'theirs', title: 'a', day: '2026-12-01', amount: 1500000, due: '2026-12-15' }, now, 'a'),
    newPending({ area: 'personal', side: 'mine', title: 'b', day: '2026-12-01', amount: 20000 }, now, 'b'),
  ]
  const r = by('money', { entries, pending })
  expect(r['Spent this month']).toEqual([5000, '50% less than by this day last month', 'good'])
  expect(r['Earned this month']).toEqual([70000, '1 time', undefined])
  expect(r['Others owe you']).toEqual([1500000, '1 late', 'bad'])
  expect(r['You owe']).toEqual([20000, '1 open item', undefined])
})

test('tasks: open, blocked, done this week, late', () => {
  const t = (f: Partial<Entry>) => ({ ...entry({ kind: 'task' }), ...f }) as Entry
  const r = by('tasks', { entries: [t({ due: '2026-12-16' }), t({ status: 'blocked' }), t({ status: 'done' }), t({ status: 'done', created: new Date(2026, 11, 10, 9).toISOString() })] })
  expect(Object.values(r).map((x) => x[0])).toEqual([2, 1, 1, 1])
})

test('people and health', () => {
  const p = newPerson({ name: 'A', relation: '', notes: '' }, now, 'p1')
  expect(by('people', { people: [p, ratePerson(p, 7, 'late', now)] })['Rated 4 to 10'][0]).toBe(1)
  const h = by('health', { health: [newHealthLog({ kind: 'walk', day: '2026-12-17', value: 4000, note: '' }, now, 'w')], healthTargets: [newHealthTarget('stepsPerDay', 8000, now, 't')] })
  expect(h['Steps a day']).toEqual([1000, 'target 8,000', 'bad']) // over the four days so far
  expect(h['Sleep a night'][0]).toBeNull()
})

test('words, and a number that is simply there when motion is reduced', () => {
  expect([numWords('rupees', 150000), numWords('hours', 6.24), numWords('percent', 70), numWords('number', 12345)]).toEqual(['₹1,500', '6.2 h', '70%', '12,345'])
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  render(<Numbers rows={[{ label: 'Open', value: 7, show: 'number', note: 'x' }, { label: 'None', value: null, show: 'kg', note: 'y' }]} />)
  expect(screen.getByText('7')).toBeTruthy()
  expect(screen.getByText('—')).toBeTruthy()
})

test('with motion it starts at nothing, but says the whole number', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  render(<Numbers rows={[{ label: 'Open', value: 70, show: 'number', note: 'x' }]} />)
  expect(screen.getByLabelText('70').textContent).toBe('0')
})
