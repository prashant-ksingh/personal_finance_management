// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { markReview, newDecision, place, withdraw, type BoardRecord, type Bylaw, type Decision } from './decisions'
import { Bylaws } from './screens/Bylaws'
import { Decisions } from './screens/Decisions'

afterEach(cleanup)

const now = new Date(2026, 11, 17, 9, 0)
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
const make = (id: string, title: string, h: number) => newDecision({ area: 'personal', title, reason: 'Because', coolingHours: 24 }, ago(h), id)
const pending = make('a', 'Cooling one', 2)
const locked = make('b', 'Locked one', 60)
const placed = place(make('c', 'Savings first', 60), 'bylaw', '2027-01-01', now)
const marked = markReview(make('d', 'Marked one', 60), true, now)
const closed = withdraw(make('e', 'Closed one', 2), ago(1))
const all = [pending, locked, placed, marked, closed]
const tab = (name: RegExp) => within(screen.getByRole('group', { name: 'Show decisions' })).getByRole('button', { name })
const cards = () => screen.queryAllByRole('article').map((x) => x.getAttribute('aria-label'))

describe('Decisions: tabs (owner 2026-12-17, D24)', () => {
  test('each tab counts and shows its own; All shows everything', () => {
    render(<Decisions decisions={all} points={[]} now={now} onSave={vi.fn()} />)
    expect(cards().sort()).toEqual(['Closed one', 'Cooling one', 'Locked one', 'Marked one', 'Savings first'])
    for (const [name, title] of [[/^Pending 1$/, 'Cooling one'], [/^Locked 1$/, 'Locked one'], [/^In place 1$/, 'Savings first'], [/^For review 1$/, 'Marked one'], [/^Closed 1$/, 'Closed one']] as const) {
      fireEvent.click(tab(name))
      expect(tab(name).getAttribute('aria-pressed')).toBe('true')
      expect(cards()).toEqual([title])
    }
  })

  test('a decision opened from search is never hidden by the tab', () => {
    const at = (find: object | null) => <Decisions decisions={all} points={[]} find={find} now={now} onSave={vi.fn()} />
    const { rerender } = render(at(null))
    fireEvent.click(tab(/^Pending/))
    rerender(at({ card: 'b' }))
    expect(cards()).toContain('Locked one')
    fireEvent.click(tab(/^Pending/))
    rerender(at({ card: 'b' }))
    expect(cards()).toContain('Locked one')
  })

  test('put in place with a day; mark for review; a cooling one offers neither', async () => {
    const onSave = vi.fn(async (r: BoardRecord) => void r)
    render(<Decisions decisions={all} points={[]} now={now} onSave={onSave} />)
    const card = within(screen.getByRole('article', { name: 'Locked one' }))
    expect(within(screen.getByRole('article', { name: 'Cooling one' })).queryByRole('button', { name: /Put in place|Mark for review/ })).toBeNull()
    fireEvent.click(card.getByRole('button', { name: 'Put in place' }))
    fireEvent.change(card.getByLabelText('In effect from'), { target: { value: '2027-02-01' } })
    fireEvent.click(card.getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'b', version: 2, placed: 'implemented', effective: '2027-02-01' })))
    fireEvent.click(card.getByRole('button', { name: 'Mark for review' }))
    await vi.waitFor(() => expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'b', review: true })))
  })
})

describe('Bylaws: decisions sent to them wait, and are written only when bylaws can change', () => {
  const old: Bylaw = { type: 'bylaw', id: 'l1', version: 1, created: ago(900).toISOString(), number: 1, title: 'First', text: 'One', status: 'in-force' }
  test('outside the monthly review it only waits', () => {
    render(<Bylaws bylaws={[old]} decisions={all} now={now} onSave={vi.fn()} />)
    expect(screen.getByText('Savings first')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /as a bylaw/ })).toBeNull()
  })

  test('in the monthly review it fills the form; adopting saves the bylaw and links the decision', async () => {
    const saved: BoardRecord[] = []
    render(<Bylaws bylaws={[old]} decisions={all} inMonthlyReview now={now} onSave={async (r) => void saved.push(r)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Write Savings first as a bylaw' }))
    expect((screen.getByLabelText(/Bylaw 2 — title/) as HTMLInputElement).value).toBe('Savings first')
    fireEvent.click(screen.getByRole('button', { name: 'Adopt bylaw 2' }))
    await vi.waitFor(() => expect(saved).toHaveLength(2))
    expect(saved[0]).toMatchObject({ type: 'bylaw', number: 2, title: 'Savings first' })
    expect((saved[0] as Bylaw).text).toContain('In effect from 1 Jan 2027')
    expect((saved[1] as Decision).bylawId).toBe(saved[0].id)
  })
})

test('the form opens from its button, and closes once the decision is recorded', async () => {
  const onSave = vi.fn(async (r: BoardRecord) => void r)
  render(<Decisions decisions={[]} points={[]} now={now} onSave={onSave} />)
  expect(screen.queryByLabelText('What was decided')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Record a decision' }))
  fireEvent.change(screen.getByLabelText('What was decided'), { target: { value: 'No sweets' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record decision' }))
  await vi.waitFor(() => expect(screen.queryByLabelText('What was decided')).toBeNull())
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'No sweets', status: 'cooling' }))
  expect(screen.getByText('Recorded. It is under Pending.')).toBeTruthy()
})
