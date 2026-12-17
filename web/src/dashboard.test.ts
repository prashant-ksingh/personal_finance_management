import { describe, expect, test } from 'vitest'
import { briefLines, leftToday, needsYou, planFor, runningSpend, spendDays, type BoardData } from './dashboard'
import { newEntry } from './records'
import { newContact, newPerson } from './people'
import { newPending } from './pending'
import { newProject, setProgress } from './projects'
import { newDecision } from './decisions'
import { newReview, start } from './reviews'
import { newHealthLog, newHealthTarget } from './health'

const T = new Date('2026-12-15T10:00:00') // a Tuesday
const spend = (day: string, amount: number, necessary: boolean, id: string) =>
  newEntry({ area: 'personal', kind: 'spend', text: 'x', amount, category: 'food', necessary, day }, T, id)
const empty: BoardData = { people: [], contacts: [], projects: [], decisions: [], reviews: [], health: [], healthTargets: [] }

describe('spend days', () => {
  test('one cell per day of the month, marking days with an unnecessary spend', () => {
    const days = spendDays([spend('2026-12-01', 500, true, 'a'), spend('2026-12-03', 200, true, 'b'), spend('2026-12-03', 900, false, 'c')], '2026-12')
    expect(days).toHaveLength(31)
    expect(days[0]).toEqual({ day: '2026-12-01', count: 1, total: 500, mark: 'necessary' })
    expect(days[1]).toEqual({ day: '2026-12-02', count: 0, total: 0, mark: 'none' })
    expect(days[2]).toEqual({ day: '2026-12-03', count: 2, total: 1100, mark: 'unnecessary' })
  })

  test('February has 28 days in 2026; other months and budgets are left out', () => {
    const days = spendDays([spend('2026-01-31', 500, true, 'a')], '2026-02')
    expect(days).toHaveLength(28)
    expect(days.every((d) => d.count === 0)).toBe(true)
  })

  test('an edited spend counts once, at its latest amount', () => {
    const first = spend('2026-12-05', 100, true, 'a')
    const edited = { ...first, version: 2, amount: 300 }
    expect(spendDays([first, edited], '2026-12')[4].total).toBe(300)
  })
})

describe('running spend', () => {
  test('cumulative total for each day up to today', () => {
    const r = runningSpend([spend('2026-12-01', 500, true, 'a'), spend('2026-12-03', 200, true, 'b')], T)
    expect(r).toEqual([500, 500, 700, 700, 700, 700, 700, 700, 700, 700, 700, 700, 700, 700, 700])
  })
})

describe('needs you', () => {
  test('nothing waiting on an empty board', () => {
    expect(needsYou(empty, new Date('2026-12-15T09:00:00'))).toEqual([])
  })

  test('the evening review once it is due', () => {
    const at21 = new Date('2026-12-15T21:30:00')
    const items = needsYou(empty, at21)
    expect(items.map((i) => [i.title, i.tag, i.view])).toEqual([['Evening review', 'Due', 'reviews']])
    const open = start(newReview('evening', at21, 'r'), at21)
    expect(needsYou({ ...empty, reviews: [open] }, at21)[0].tag).toBe('Open')
  })

  test('people due for contact, projects behind, decisions binding within a day, health shortfalls', () => {
    const ravi = newPerson({ name: 'Ravi', relation: 'Cousin', notes: '', keepInTouchDays: 14 }, new Date('2026-11-01T10:00:00'), 'ravi')
    const call = newContact({ personId: 'ravi', day: '2026-11-26', how: 'call', note: '' }, T, 'c1')
    const reno = setProgress(newProject({ name: 'Home renovation', area: 'personal', start: '2026-11-01', due: '2027-01-15' }, new Date('2026-11-01T10:00:00'), 'p'), 20, T, 'Contractor away')
    const loans = newDecision({ area: 'personal', title: 'No loans to friends', reason: '', coolingHours: 24 }, new Date('2026-12-15T08:00:00'), 'd')
    const older = newDecision({ area: 'personal', title: 'Already binding', reason: '', coolingHours: 24 }, new Date('2026-12-01T08:00:00'), 'd2')
    const target = newHealthTarget('workouts', 4, T, 'h')
    const items = needsYou({ ...empty, people: [ravi], contacts: [call], projects: [reno], decisions: [loans, older], healthTargets: [target] }, T)
    expect(items.map((i) => i.title)).toEqual(['Get in touch with Ravi', 'Home renovation', 'No loans to friends', 'Health this week'])
    expect(items[0].sub).toBe('Last contact 19 days ago')
    expect(items[1]).toMatchObject({ tag: 'Behind', tone: 'red', view: 'projects' })
    expect(items[1].sub).toMatch(/^20% done, \d+% expected$/)
    expect(items[2]).toMatchObject({ tag: 'Cooling', tone: 'gold', view: 'decisions', sub: 'Binding tomorrow at 08:00' })
    expect(items[3]).toMatchObject({ sub: 'Workouts: 0 of 4 this week.', view: 'health' })
  })

  test('late money opens the person; without one, the pending item; every line says what its button does', () => {
    const sunil = newPerson({ name: 'Sunil', relation: '', notes: '' }, T, 'sunil')
    const due = { area: 'personal' as const, day: '2026-12-01', due: '2026-12-13' }
    const pending = [
      newPending({ ...due, side: 'theirs', title: 'Urgent loan', amount: 500000, personId: 'sunil' }, T, 'a'),
      newPending({ ...due, side: 'mine', title: 'Gift share', amount: 200000 }, T, 'b'),
      newPending({ ...due, side: 'mine', title: 'Send the plan' }, T, 'c'),
      newPending({ ...due, due: '2026-12-15', side: 'mine', title: 'Today is not late' }, T, 'd'),
    ]
    const items = needsYou({ ...empty, people: [sunil], pending }, T)
    expect(items.map((i) => [i.title, i.sub, i.view, i.card, i.act])).toEqual([
      ['Late: Sunil owes ₹5,000', 'Urgent loan · 2 days past its day', 'people', 'sunil', 'Open Sunil'],
      ['Late: you owe ₹2,000', 'Gift share · 2 days past its day', 'pending', 'b', 'Open it'],
      ['Late: Send the plan', '2 days past its day', 'pending', 'c', 'Open it'],
    ])
  })

  test('the brief: the next task, and what today can cost', () => {
    const budget = (amount: number) => newEntry({ area: 'personal', kind: 'budget', text: 'b', amount }, T, 'b')
    const task = newEntry({ area: 'personal', kind: 'task', text: 'Call the bank', due: '2026-12-15' }, T, 't')
    // 17 days from the 15th to the 31st, both counted.
    expect(leftToday(1700000, T)).toBe(100000)
    expect(leftToday(1700000 + 1699, T)).toBe(100000) // whole rupees, never more than there is
    const b = briefLines([budget(1700000), task], T)
    expect([b.next?.title, b.next?.card, b.money?.title]).toEqual(['Next: Call the bank', 't', 'Money left today: ₹1,000'])
    expect(briefLines([budget(100), spend('2026-12-02', 600, true, 's')], T).money).toMatchObject({ title: 'Over the budget by ₹5', tone: 'red' })
    expect(briefLines([], T)).toEqual({ next: null, money: null })
  })

  test('paused projects and people without a chosen gap never show', () => {
    const p = newPerson({ name: 'Old friend', relation: '', notes: '' }, new Date('2020-01-01T00:00:00'), 'x')
    const proj = { ...newProject({ name: 'Paused one', area: 'personal', start: '2026-01-01', due: '2026-02-01' }, new Date('2026-01-01T10:00:00'), 'p'), status: 'paused' as const }
    expect(needsYou({ ...empty, people: [p], projects: [proj] }, T)).toEqual([])
  })

  test('a missed review of an earlier period shows as Missed', () => {
    const lastWeek = newReview('weekly', new Date('2026-12-08T10:00:00'), 'w')
    const items = needsYou({ ...empty, reviews: [lastWeek] }, T)
    expect(items[0]).toMatchObject({ title: 'Weekly review missed', tag: 'Missed', tone: 'red', view: 'reviews' })
  })

  test('health logged up to the target is not a shortfall', () => {
    const logs = [1, 2, 3, 4].map((i) => newHealthLog({ kind: 'workout', day: '2026-12-15', value: 30, note: '' }, T, `l${i}`))
    expect(needsYou({ ...empty, health: logs, healthTargets: [newHealthTarget('workouts', 4, T, 'h')] }, T)).toEqual([])
  })
})

describe("tomorrow's plan", () => {
  test("tomorrow's schedule, and whether tonight's review approved it", () => {
    const a = newEntry({ area: 'personal', kind: 'schedule', text: 'Gym', time: '07:00', day: '2026-12-16' }, T, 'a')
    const b = newEntry({ area: 'personal', kind: 'schedule', text: 'Bill', time: '19:00', day: '2026-12-16' }, T, 'b')
    const plan = planFor([b, a], [], T)
    expect(plan.items.map((e) => e.text)).toEqual(['Gym', 'Bill'])
    expect(plan.approved).toBe(false)
    const done = { ...start(newReview('evening', new Date('2026-12-15T21:00:00'), 'r'), new Date('2026-12-15T21:00:00')), status: 'done' as const, plan: ['a', 'b'] }
    expect(planFor([a, b], [done], T).approved).toBe(true)
  })
})
