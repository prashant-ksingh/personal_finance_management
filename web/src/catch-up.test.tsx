// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { catchUp } from './catch-up'
import { newLimit } from './finance'
import { newPending } from './pending'
import { newEntry } from './records'
import { CatchUpList, QuickAdd } from './screens/Flyouts'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)
const since = new Date(2026, 11, 15, 21), opened = new Date(2026, 11, 17, 9), now = new Date(2026, 11, 17, 9, 5)
const old = new Date(2026, 11, 1), between = new Date(2026, 11, 16, 12)

test('what came from another device, and what time itself changed', () => {
  const records = [
    newLimit('food', 50000, old, 'l'),
    newEntry({ area: 'personal', kind: 'spend', text: 'Old dinner', amount: 40000, category: 'food', necessary: true }, old, 'before'),
    newEntry({ area: 'personal', kind: 'spend', text: 'Dinner', amount: 20000, category: 'food', necessary: true }, between, 'dinner'),
    newEntry({ area: 'personal', kind: 'note', text: 'Just now' }, now, 'mine'),
    newPending({ area: 'personal', side: 'mine', title: 'Return the drill', day: '2026-12-01', due: '2026-12-16' }, old, 'drill'),
    newPending({ area: 'personal', side: 'mine', title: 'Long late', day: '2026-12-01', due: '2026-12-10' }, old, 'long'),
  ]
  expect(catchUp(records, since, opened, now).map((n) => n.key)).toEqual(['limit-food', 'late-drill', 'doc-dinner'])
  expect(catchUp(records, now, now, now)).toEqual([])
})

test('the list: unread first, all on request, and all marked read', () => {
  const news = ['a', 'b'].map((key) => ({ key, title: key, sub: 'x', tab: 'tasks' }))
  const onOpen = vi.fn(), onAllRead = vi.fn()
  render(<CatchUpList news={news} read={new Set(['b'])} since={since} now={now} onOpen={onOpen} onAllRead={onAllRead} onClose={vi.fn()} />)
  expect(screen.queryByRole('button', { name: /^b/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'All 2' }))
  fireEvent.click(screen.getByRole('button', { name: /^b/ }))
  expect(onOpen).toHaveBeenCalledWith(news[1])
  fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
  expect(onAllRead).toHaveBeenCalled()
})

test('quick add: nine kinds, each with a hint', () => {
  const onPick = vi.fn()
  render(<QuickAdd onPick={onPick} onClose={vi.fn()} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(9)
  fireEvent.click(screen.getByRole('button', { name: /Decision/ }))
  expect(onPick).toHaveBeenCalledWith('decision')
})
