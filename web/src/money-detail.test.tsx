// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import type { Person } from './people'
import { decodeEntry, editMoney, type Entry } from './records'
import { Money } from './screens/Money'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)

const now = new Date(2026, 11, 17, 9, 0)
const spend = { id: 's1', version: 1, created: '2026-12-16T04:00:00.000Z', day: '2026-12-16', area: 'personal', kind: 'spend', text: 'Rent help', amount: 1500000, category: 'family', necessary: true, personId: 'p1' } as Entry
const got = { id: 'g1', version: 1, created: '2026-12-10T04:00:00.000Z', day: '2026-12-10', area: 'personal', kind: 'received', text: 'paid back', amount: 90000, personId: 'p1' } as Entry
const ravi = { type: 'person', id: 'p1', version: 1, created: '2026-12-01T04:00:00.000Z', name: 'Ravi', relation: 'cousin' } as unknown as Person
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))

describe('putting a spend right (owner 2026-12-17: reason and how it was paid)', () => {
  test('a new version; the reason and the method can be set and cleared', () => {
    const a = editMoney(spend, { why: '  His rent was late ', method: 'upi', amount: 1600000 }, now)
    expect(a).toMatchObject({ id: 's1', version: 2, why: 'His rent was late', method: 'upi', amount: 1600000, personId: 'p1' })
    expect(spend.version).toBe(1)
    expect(decodeEntry(bytes(a), 's1', 2)).toEqual(a)
    const b = editMoney(a, { why: '', method: '', personId: '' }, now)
    expect('why' in b || 'method' in b || 'personId' in b).toBe(false)
    expect(decodeEntry(bytes(b), 's1', 3)).toEqual(b)
  })

  test('refused: no amount, a bad day, a long reason or comment, a task', () => {
    expect(() => editMoney(spend, { amount: 0 }, now)).toThrow(/more than zero/)
    expect(() => editMoney(spend, { day: '' }, now)).toThrow(/Pick the day/)
    expect(() => editMoney(spend, { why: 'x'.repeat(501) }, now)).toThrow(/under 500/)
    expect(() => editMoney(spend, { notes: 'x'.repeat(2001) }, now)).toThrow(/comment under 2000/)
    expect(() => editMoney({ ...spend, kind: 'task' }, {}, now)).toThrow()
  })

  test('income needs nobody; a comment is kept, changed and cleared', () => {
    const alone = editMoney(got, { personId: '', notes: ' Bonus inside ' }, now)
    expect(alone.personId).toBeUndefined()
    expect(alone.notes).toBe('Bonus inside')
    expect(decodeEntry(bytes(alone), alone.id, alone.version)).toEqual(alone)
    expect('notes' in editMoney(alone, { notes: ' ' }, now)).toBe(false)
    expect(editMoney(alone, { amount: 5 }, now).notes).toBe('Bonus inside')
  })

  test('old records still read; an unknown method does not', () => {
    expect(decodeEntry(bytes(spend), 's1', 1)).toEqual(spend)
    expect(decodeEntry(bytes({ ...spend, method: 'shells' }), 's1', 1)).toBeNull()
    expect(decodeEntry(bytes({ ...spend, why: '' }), 's1', 1)).toBeNull()
  })
})

describe('Finance: a row opens its details', () => {
  const draw = (onSave = vi.fn(async () => {})) => {
    render(<Money entries={[spend, got]} limits={[]} people={[ravi]} now={now} onSave={onSave} onUpload={vi.fn()} />)
    return onSave
  }
  test('facts in words, Back closes', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Open Rent help' }))
    const d = within(screen.getByRole('dialog', { name: 'Rent help' }))
    for (const t of ['₹15,000', 'Family', 'Ravi', 'Yes']) expect(d.getByText(t)).toBeTruthy()
    expect(d.getAllByText('Not written')).toHaveLength(3)
    expect(d.getByRole('button', { name: 'Add a bill or screenshot' })).toBeTruthy()
    fireEvent.click(d.getByRole('button', { name: 'Back' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('Edit saves the reason and how it was paid; Cancel saves nothing', async () => {
    const onSave = draw()
    fireEvent.click(screen.getByRole('button', { name: 'Open Rent help' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByLabelText('Paid by'), { target: { value: 'upi' } })
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'His rent was late' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', version: 2, method: 'upi', why: 'His rent was late', necessary: true, category: 'family' })))
  })

  test('money got is listed, with the person, and opens too', () => {
    draw()
    const list = within(screen.getByRole('region', { name: 'Money got this month' }))
    expect(list.getByText('+₹900')).toBeTruthy()
    fireEvent.click(list.getByRole('button', { name: 'Open paid back' }))
    expect(within(screen.getByRole('dialog', { name: 'paid back' })).queryByText('Needed?')).toBeNull()
  })
})
