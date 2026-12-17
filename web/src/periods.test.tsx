// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within as inside } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { everyPeriod, flowIn, leftWords, moneyIn, nowWords, periodOf, recent, respan, spendBars, stepPeriod } from './periods'
import { newEntry, type Entry } from './records'
import { FlowCard } from './screens/Flow'
import { Money } from './screens/Money'

afterEach(cleanup)
// A Thursday.
const now = new Date(2026, 11, 17, 12)
const today = '2026-12-17'
const spend = (id: string, day: string, rupees: number, category: 'food' | 'transport' = 'food'): Entry => ({ ...newEntry({ area: 'personal', kind: 'spend', text: id, amount: rupees * 100, category }, now, id), day })
const got = (id: string, day: string, rupees: number): Entry => ({ ...newEntry({ area: 'personal', kind: 'received', text: id, amount: rupees * 100, personId: 'p' }, now, id), day })
const all = [spend('Tea', '2026-12-17', 50), spend('Lunch', '2026-12-14', 200), spend('Bus', '2026-12-01', 30, 'transport'), spend('Rent', '2026-11-30', 9000), got('Salary', '2026-11-28', 20000), spend('Old', '2025-06-02', 70), got('Refund', '2026-12-16', 100)]

test('the day, week, month and year around a day, and the ones beside it', () => {
  expect(periodOf('week', '2026-12-20')).toEqual({ span: 'week', from: '2026-12-14', to: '2026-12-20', label: '14 Dec – 20 Dec 2026' })
  expect(periodOf('month', '2028-02-10')).toMatchObject({ from: '2028-02-01', to: '2028-02-29', label: 'February 2028' })
  expect(periodOf('year', today)).toMatchObject({ from: '2026-01-01', to: '2026-12-31', label: '2026' })
  const back = (span: Parameters<typeof periodOf>[0], day: string) => stepPeriod(periodOf(span, day), -1)
  expect([back('day', '2026-03-01').from, back('week', '2027-01-01').from, back('month', '2026-01-31').label, back('year', today).label]).toEqual(['2026-02-28', '2026-12-21', 'December 2025', '2025'])
  expect([nowWords(periodOf('day', today), today), nowWords(periodOf('year', today), today), nowWords(back('month', today), today)]).toEqual(['today', 'this year', null])
  expect(respan(periodOf('year', today), 'day', today).from).toBe(today)
  expect(respan(periodOf('year', '2025-05-05'), 'month', today).label).toBe('January 2025')
})

test('income and expense of a period, only the newest version counted', () => {
  const edited = { ...all[0], version: 2, amount: 8000, created: new Date(2026, 11, 17, 13).toISOString() }
  const flow = (span: Parameters<typeof periodOf>[0], day = today) => flowIn([...all, edited], periodOf(span, day))
  expect([flow('day'), flow('week'), flow('month'), flow('month', '2026-11-02')]).toEqual([{ income: 0, spent: 8000 }, { income: 10000, spent: 28000 }, { income: 10000, spent: 31000 }, { income: 2000000, spent: 900000 }])
  expect([leftWords({ income: 500, spent: 200 }), leftWords({ income: 0, spent: 200 })]).toEqual(['₹3 left over', '₹2 more spent than came in'])
  expect(moneyIn(all, periodOf('month', today)).spent).toEqual({ food: 25000, transport: 3000 })
})

test('the columns, the list of every period, and the bars', () => {
  expect(recent(periodOf('month', today), today).map((p) => p.from.slice(0, 7))).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
  expect(recent(periodOf('month', '2026-09-09'), today).at(-1)!.from).toBe('2026-12-01')
  expect(recent(periodOf('month', '2025-06-02'), today).at(-1)!.from).toBe('2025-06-01')
  expect(everyPeriod(all, 'month').map((r) => [r.period.label, r.flow.income, r.flow.spent])).toEqual([['December 2026', 10000, 28000], ['November 2026', 2000000, 900000], ['June 2025', 0, 7000]])
  expect(spendBars(all, periodOf('month', today), today)).toHaveLength(17)
  expect(spendBars(all, periodOf('month', '2026-11-02'), today)).toHaveLength(30)
  expect(spendBars(all, periodOf('week', today), today).map((b) => b.value)).toEqual([20000, 0, 0, 5000])
  expect(spendBars(all, periodOf('year', '2025-01-01'), today).map((b) => b.value)[5]).toBe(7000)
})

test("Today's tracker keeps its own period and leads to Finance", () => {
  const onMore = vi.fn()
  render(<FlowCard entries={all} now={now} onMore={onMore} />)
  expect(screen.getByText('₹180 more spent than came in')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'The month after' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /^November 2026: income ₹20,000, expense ₹9,000$/ }))
  expect(screen.getByText('₹11,000 left over')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Open Finance' }))
  expect(onMore).toHaveBeenCalled()
})

test('Finance follows the chosen period', () => {
  render(<Money entries={all} limits={[]} now={now} onSave={async () => {}} />)
  const list = (name: string) => inside(screen.getByRole('region', { name })).queryAllByRole('button').map((b) => b.getAttribute('aria-label'))
  expect(list('Spends this month')).toEqual(['Open Tea', 'Open Lunch', 'Open Bus'])
  fireEvent.click(screen.getByRole('button', { name: 'Day' }))
  expect(list('Spends today')).toEqual(['Open Tea'])
  expect(screen.queryByText('Spending by day')).toBeNull()
  fireEvent.change(screen.getByLabelText('Go to a date'), { target: { value: '2026-11-30' } })
  expect(list('Spends · 30 Nov 2026')).toEqual(['Open Rent'])
  fireEvent.click(screen.getByRole('button', { name: 'Year' }))
  expect(list('Spends this year')).toEqual(['Open Tea', 'Open Lunch', 'Open Bus', 'Open Rent'])
})
