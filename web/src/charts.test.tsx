// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { newHealthLog } from './health'
import { newEntry, type NewEntry } from './records'
import { BarChart } from './screens/Charts'
import { Money } from './screens/Money'
import { healthBehind, spendByDay, spendsBehind, stepsByDay } from './what'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)
const spend = (id: string, day: string, amount: number, more: Partial<NewEntry> = {}) => newEntry({ area: 'personal', kind: 'spend', text: id, amount, category: 'food', day, ...more }, now, id)
const all = [spend('Lunch', '2026-12-16', 25000), spend('Dinner', '2026-12-16', 60000, { necessary: false }), spend('Bus', '2026-12-10', 4000, { category: 'transport' }), spend('Old', '2026-11-30', 999)]

test('behind a day: its spends, the largest first; behind a category: only its own', () => {
  expect(spendsBehind(all, '2026-12-16').map((w) => [w.title, w.sub, w.value])).toEqual([['Dinner', '16 Dec · Food · not necessary', '₹600'], ['Lunch', '16 Dec · Food', '₹250']])
  expect(spendsBehind(all, '2026-12', 'transport').map((w) => w.title)).toEqual(['Bus'])
  // An edit counts once, at its newest amount.
  expect(spendsBehind([all[0], { ...all[0], version: 2, amount: 100 }], '2026-12').map((w) => w.value)).toEqual(['₹1'])
})

test('a bar for every day up to today, and the bars add up to what is behind them', () => {
  const bars = spendByDay(all, now)
  expect([bars.length, bars[0].key, bars.at(-1)!.key]).toEqual([17, '2026-12-01', '2026-12-17'])
  expect(bars.reduce((s, b) => s + b.value, 0)).toBe(89000)
  expect(bars[15].text).toBe('16 Dec: ₹850')
})

test('steps by day, and the entries behind one', () => {
  const walk = (id: string, day: string, value: number) => newHealthLog({ kind: 'walk', day, value, note: '' }, now, id)
  const logs = [walk('a', '2026-12-16', 4000), walk('b', '2026-12-16', 2500), walk('c', '2026-12-01', 900)]
  const bars = stepsByDay(logs, now)
  expect(bars.map((b) => b.value)).toEqual([0, 0, 0, 0, 0, 6500, 0])
  expect(healthBehind(logs, '2026-12-16', '2026-12-16')).toHaveLength(2)
})

test('a chart opens large, steps from bar to bar, and a line opens its record', () => {
  const onOpen = vi.fn(), onGo = vi.fn()
  render(<BarChart title="Spending" head={['Day', 'Spent']} bars={spendByDay(all, now)} what={(d) => spendsBehind(all, d)} onOpen={onOpen} go={{ label: 'Open Finance', onGo }} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Larger: Spending' }))
  const d = within(screen.getByRole('dialog', { name: 'Spending' }))
  expect(d.getByText('Nothing written down.')).toBeTruthy() // today
  expect((d.getByRole('button', { name: 'Next ›' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(d.getByRole('button', { name: '‹ Previous' }))
  fireEvent.click(d.getByRole('button', { name: 'Open Dinner' }))
  expect(onOpen).toHaveBeenCalledWith('Dinner')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('in the large view only a click or the buttons choose a bar; hovering on the way to the list does not', () => {
  render(<BarChart title="Spending" head={['Day', 'Spent']} bars={spendByDay(all, now)} what={(d) => spendsBehind(all, d)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Larger: Spending' }))
  const d = within(screen.getByRole('dialog', { name: 'Spending' }))
  const bar = d.getByRole('listitem', { name: '16 Dec: ₹850' })
  expect(bar.hasAttribute('tabindex')).toBe(false) // the dialog would put the focus on the first bar
  fireEvent.mouseOver(bar)
  expect(d.getByText('Nothing written down.')).toBeTruthy()
  fireEvent.click(bar)
  expect(d.getByText('Dinner')).toBeTruthy()
})

test('Finance: a category opens on its last spend, with every one in the group', () => {
  render(<Money entries={all} limits={[]} now={now} onSave={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'See every spend on Food' }))
  const d = within(screen.getByRole('dialog', { name: 'Food, this month' }))
  expect(within(d.getByRole('region', { name: 'What happened' })).getAllByRole('button')).toHaveLength(2)
  expect(d.getByText('Every one (2)')).toBeTruthy()
})
