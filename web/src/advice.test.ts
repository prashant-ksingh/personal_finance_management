import { describe, expect, test } from 'vitest'
import { adviceFor, adoptAsTask, type AdviceData } from './advice'
import { newLimit } from './finance'
import { newEntry } from './records'

const NOW = new Date('2026-12-15T10:00:00')
let n = 0
const id = () => `id-${++n}`
const empty: AdviceData = { people: [], contacts: [], projects: [], decisions: [], reviews: [], health: [], healthTargets: [], entries: [], limits: [] }
const spend = (amount: number, category: 'food' | 'transport', necessary: boolean) =>
  newEntry({ area: 'personal', kind: 'spend', text: 'x', amount, category, necessary }, NOW, id())

describe('advice from the board’s own records (no AI yet)', () => {
  test('finance: no budget is raised first', () => {
    expect(adviceFor('finance', empty, NOW)[0]).toMatchObject({ title: 'Set a monthly budget' })
  })

  test('finance: over budget, over a limit, and unnecessary spends, at most three', () => {
    const entries = [newEntry({ area: 'both', kind: 'budget', text: 'Budget', amount: 100000 }, NOW, id()), spend(90000, 'food', false), spend(30000, 'transport', true)]
    const limits = [newLimit('food', 50000, NOW, id())]
    const a = adviceFor('finance', { ...empty, entries, limits }, NOW)
    expect(a.map((x) => x.title)).toEqual([
      'Stop spending that is not necessary until the 1st',
      'Hold Food spending for the rest of the month',
      'Go through the ₹900 marked not necessary',
    ])
    expect(a[0].why).toBe('Over the budget by ₹200.')
    expect(a[1].why).toBe('₹900 spent against a ₹500 limit.')
  })

  test('finance: spending faster than the month allows', () => {
    const entries = [newEntry({ area: 'both', kind: 'budget', text: 'Budget', amount: 3100000 }, NOW, id()), spend(2000000, 'food', true)]
    expect(adviceFor('finance', { ...empty, entries }, NOW)[0]).toMatchObject({ title: 'Slow down for the rest of the month', why: '₹20,000 spent by day 15; on pace would be ₹15,000.' })
  })

  test('people and projects come from what is due and what is behind', () => {
    const people = [{ type: 'person' as const, id: 'p1', version: 1, created: '2026-10-01T00:00:00.000Z', name: 'Ravi', relation: 'friend', keepInTouchDays: 14, notes: '', status: 'active' as const }]
    expect(adviceFor('people', { ...empty, people } as unknown as AdviceData, NOW)[0]?.title).toBe('Get in touch with Ravi today')
    const projects = [{ type: 'project' as const, id: 'j1', version: 1, created: '2026-11-01T00:00:00.000Z', name: 'Home renovation', area: 'personal', start: '2026-11-01', due: '2026-12-20', progress: 0, status: 'active' }]
    expect(adviceFor('projects', { ...empty, projects } as unknown as AdviceData, NOW)[0]).toMatchObject({ title: 'Give Home renovation an hour tomorrow', why: '0% done, 90% expected.' })
  })

  test('nothing to raise gives an empty list; the whole board takes the first of each', () => {
    expect(adviceFor('health', { ...empty, healthTargets: [] }, NOW).map((x) => x.title)).toEqual(['Set a weekly steps target'])
    const board = adviceFor('board', empty, NOW)
    expect(board.length).toBeLessThanOrEqual(3)
    expect(board[0].title).toBe('Set a monthly budget')
  })

  test('adopting a point makes a task for tomorrow', () => {
    const t = adoptAsTask({ key: 'k', title: 'Set a monthly budget', why: 'w' }, NOW, 'new-id')
    expect(t).toMatchObject({ id: 'new-id', kind: 'task', day: '2026-12-16', text: 'Set a monthly budget', area: 'both' })
  })
})
