// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { markReview, newDecision } from './decisions'
import { newLimit } from './finance'
import { onTop, type TopData } from './on-top'
import { newPending, payPending, setPending } from './pending'
import { newPerson, updatePerson } from './people'
import { newProject, setStatus } from './projects'
import { newEntry, type NewEntry } from './records'
import { OnTop } from './screens/OnTop'
import { updateTask } from './tasks'

afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)
const none: TopData = { entries: [], limits: [], pending: [], people: [], projects: [], decisions: [] }
const ravi = updatePerson(newPerson({ name: 'Ravi', relation: 'Cousin', notes: '' }, now, 'ravi'), { monthlyLimit: 200000 }, now)
const owes = (id: string, due: string | undefined, more = {}) => newPending({ area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: 'ravi', day: '2026-12-01', due, ...more }, now, id)
const entry = (id: string, f: Partial<NewEntry>) => newEntry({ area: 'personal', kind: 'spend', text: id, ...f } as NewEntry, now, id)
const keys = (tab: string, d: Partial<TopData>) => onTop(tab, { ...none, ...d }, now).map((r) => r.key)

describe('What needs him first (owner 2026-12-17, D28)', () => {
  test('a return is late, due today or close; later and settled ones are not shown', () => {
    const late = payPending(owes('late', '2026-12-15'), 500000, now)
    const rows = onTop('pending', { ...none, people: [ravi], pending: [owes('far', '2026-12-21'), owes('close', '2026-12-20'), owes('day', '2026-12-17'), late, owes('none', undefined), setPending(owes('gone', '2026-12-01'), 'dropped', now)] }, now)
    expect(rows.map((r) => [r.key, r.sub, r.bad])).toEqual([
      ['late', 'Owed to me · was due 15 Dec, passed', true],
      ['day', 'Owed to me · due today', false],
      ['close', 'Owed to me · due 20 Dec, close', false],
    ])
    expect(rows[0].title).toBe('Ravi · Rent help · ₹10,000')
  })

  test('Finance: the budget and limits that are crossed, then money only', () => {
    const entries = [entry('b', { kind: 'budget', amount: 100000 }), entry('s', { amount: 150000, category: 'food' })]
    const promise = newPending({ area: 'personal', side: 'mine', title: 'Call', day: '2026-12-01', due: '2026-12-10' }, now, 'promise')
    expect(keys('money', { entries, limits: [newLimit('food', 140000, now, 'l'), newLimit('family', 10, now, 'm')], pending: [promise, owes('loan', '2026-12-15')] })).toEqual(['budget', 'limit-food', 'loan'])
    expect(keys('money', { entries, limits: [newLimit('food', 150000, now, 'l')] })).toEqual(['budget']) // exactly at the limit is within it
  })

  test('People: his own late money and limit, opening the person', () => {
    const rows = onTop('people', { ...none, people: [ravi], entries: [entry('s', { amount: 250000, personId: 'ravi' })], pending: [owes('loan', '2026-12-15'), owes('who', '2026-12-15', { personId: undefined })] }, now)
    expect(rows.map((r) => [r.title, r.go?.card])).toEqual([['Ravi · Rent help · ₹15,000', 'ravi'], ['Ravi: over the limit by ₹500', 'ravi']])
  })

  test('Tasks: late and still open', () => {
    const t = (id: string, due: string) => entry(id, { kind: 'task', due })
    expect(keys('tasks', { entries: [t('b', '2026-12-16'), t('a', '2026-12-10'), t('today', '2026-12-17'), updateTask(t('done', '2026-12-10'), { status: 'done' }, now)] })).toEqual(['a', 'b'])
  })

  test('Projects: blocked or close; behind has its own notice', () => {
    const p = (id: string, due: string) => newProject({ name: id, area: 'both', start: '2026-12-01', due }, now, id)
    expect(keys('projects', { projects: [p('past', '2026-12-10'), p('near', '2026-12-19'), setStatus(p('stuck', '2027-02-01'), 'blocked', now, 'No permit'), setStatus(p('over', '2026-12-18'), 'done', now)] })).toEqual(['near', 'stuck'])
  })

  test('Decisions: marked for review, then those binding within a day', () => {
    const d = (id: string, hoursAgo: number, cool: 24 | 48) => newDecision({ area: 'both', title: id, reason: '', coolingHours: cool }, new Date(now.getTime() - hoursAgo * 3_600_000), id)
    const rows = onTop('decisions', { ...none, decisions: [d('soon', 10, 24), d('later', 10, 48), d('locked', 30, 24), markReview(d('look', 30, 24), true, now)] }, now)
    expect(rows.map((r) => [r.key, r.sub])).toEqual([['look', 'Marked for the evening review'], ['soon', 'Cooling: binds in 14 h']])
  })

  test('nothing to say on an empty board, or on Today', () => {
    for (const tab of ['money', 'pending', 'people', 'tasks', 'projects', 'decisions', 'home', 'health']) expect(keys(tab, {})).toEqual([])
    const { container } = render(<OnTop rows={[]} onGo={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })

  test('three rows, then the rest on request; Open goes to the record', () => {
    const onGo = vi.fn()
    render(<OnTop rows={onTop('pending', { ...none, pending: ['a', 'b', 'c', 'd', 'e'].map((id) => owes(id, '2026-12-15', { title: id })) }, now)} onGo={onGo} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Open e · ₹15,000' }))
    expect(onGo).toHaveBeenCalledWith({ tab: 'pending', card: 'e' })
  })
})
