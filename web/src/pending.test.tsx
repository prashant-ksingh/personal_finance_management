// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import type { BoardRecord } from './decisions'
import type { FileMeta } from './files'
import { askWords, closedPending, decodePending, editPending, isLate, kindOf, leftOf, newPending, openPending, owed, paymentEntry, payPending, pendingTasks, setPending, type Pending as Item } from './pending'
import { newPerson } from './people'
import { newEntry, type Entry } from './records'
import { Pending } from './screens/Pending'

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)

const now = new Date(2026, 11, 17, 9, 0)
const ravi = newPerson({ name: 'Ravi', relation: 'Cousin', notes: '' }, now, 'ravi')
const loan = newPending({ area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: 'ravi', day: '2026-12-01', due: '2026-12-15', why: 'He set the date' }, now, 'loan')
const gift = newPending({ area: 'personal', side: 'mine', title: 'Gift share', amount: 200000, day: '2026-12-10', due: '2026-12-21' }, now, 'gift')
const plan = newPending({ area: 'both', side: 'mine', title: 'Send the plan', day: '2026-12-16' }, now, 'plan')
const raw = (v: object) => decodePending(JSON.parse(JSON.stringify(v)))

describe('Pending rules (owner 2026-12-17, D23)', () => {
  test('parts are paid until nothing is left, and never more', () => {
    const a = payPending(loan, 500000, now)
    expect([leftOf(a), a.status, a.version]).toEqual([1000000, 'open', 2])
    expect(() => payPending(a, 1000001, now)).toThrow(/more than what is left/)
    expect(() => payPending(a, 0, now)).toThrow()
    const b = payPending(a, 1000000, now)
    expect([leftOf(b), b.status]).toEqual([0, 'done'])
    expect(() => payPending(b, 1, now)).toThrow()
    expect(() => payPending(plan, 100, now)).toThrow()
    expect(() => editPending(a, { amount: 400000 }, now)).toThrow(/already paid/)
  })

  test('late first, then the soonest, then no date; totals count what is left', () => {
    expect(openPending([plan, gift, loan]).map((p) => p.id)).toEqual(['loan', 'gift', 'plan'])
    expect([loan, gift, plan].map((p) => isLate(p, now))).toEqual([true, false, false])
    expect(isLate({ ...loan, due: '2026-12-17' }, now)).toBe(false)
    expect([loan, gift, plan].map(kindOf)).toEqual(['Owed to me', 'I owe', 'I promised'])
    expect(owed([loan, payPending(loan, 500000, now), gift])).toEqual({ mine: 200000, theirs: 1000000 })
    expect(closedPending([loan, setPending(loan, 'dropped', now)])).toHaveLength(1)
  })

  test('work tasks and finished ones stay out', () => {
    const t = (id: string, area: 'personal' | 'professional', status?: 'done') => newEntry({ area, kind: 'task', text: id, ...(status ? { status } : {}) }, now, id)
    expect(pendingTasks([t('a', 'personal'), t('b', 'professional')]).map((e) => e.id)).toEqual(['a'])
  })

  test('the Finance entry: what I pay is a spend, what I get names the person', () => {
    expect(paymentEntry(gift, 100, 'upi')).toMatchObject({ kind: 'spend', category: 'other', method: 'upi', amount: 100 })
    expect(paymentEntry(loan, 100, undefined)).toMatchObject({ kind: 'received', personId: 'ravi' })
    expect(paymentEntry({ ...loan, personId: undefined }, 100, undefined)).toBeNull()
  })

  test('the words to ask with: what is left, and the day', () => {
    expect(askWords(payPending(loan, 500000, now), 'Ravi')).toBe('Hi Ravi, a reminder about ₹10,000 (Rent help), due 15 Dec. When can you do it?')
    expect(askWords(plan, 'Anita')).toBe('Hi Anita, a reminder about "Send the plan". When can you do it?')
  })

  test('the decoder keeps good records and refuses broken ones', () => {
    for (const p of [loan, gift, plan, payPending(loan, 500000, now)]) expect(raw(p)).toEqual(p)
    for (const bad of [{ side: 'x' }, { title: ' ' }, { amount: -1 }, { amount: 1.5 }, { paid: 1500001 }, { day: 'today' }, { due: 'soon' }, { method: 'gold' }, { status: 'late' }, { area: 'x' }, { notes: 5 }])
      expect(raw({ ...loan, ...bad }), JSON.stringify(bad)).toBeNull()
    expect(raw({ ...plan, paid: 5 })).toBeNull()
  })
})

describe('The Pending page', () => {
  const draw = (items: Item[], onSave = vi.fn(async (r: BoardRecord) => void r), files: FileMeta[] = []) => {
    const onAddProof = vi.fn(), onTasks = vi.fn(), onShow = vi.fn()
    const entries: Entry[] = [newEntry({ area: 'personal', kind: 'task', text: 'Renew passport', due: '2026-12-20' }, now, 't')]
    render(<Pending items={items} entries={entries} people={[ravi]} decisions={[]} files={files} now={now} onSave={onSave} onTasks={onTasks} onShow={onShow} onAddProof={onAddProof} />)
    return { onSave, onAddProof, onTasks, onShow }
  }

  test('rows say brief, tag and due; tabs narrow them; a task goes to Tasks', () => {
    const { onTasks } = draw([loan, gift, plan])
    const row = screen.getByRole('button', { name: 'Open Rent help' })
    expect(row.textContent).toMatch(/Rent help.*Ravi.*₹15,000.*Owed to me.*Late: 15 Dec/)
    fireEvent.click(screen.getByRole('button', { name: 'Open the task Renew passport' }))
    expect(onTasks).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Promises 1' }))
    expect(screen.queryByRole('button', { name: 'Open Rent help' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open Send the plan' })).toBeTruthy()
  })

  test('details show reason and its own proof only', () => {
    const file = (id: string, pendingId: string) => ({ type: 'file', id, name: `${id}.jpg`, pendingId }) as FileMeta
    const { onAddProof, onShow } = draw([loan], undefined, [file('upi', 'loan'), file('other', 'gift')])
    fireEvent.click(screen.getByRole('button', { name: 'Open Rent help' }))
    expect(screen.getByText('He set the date')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Open other.jpg' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open upi.jpg' }))
    expect(onShow).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Add proof' }))
    expect(onAddProof).toHaveBeenCalledWith('loan')
  })

  test('a payment that failed only in Finance is not recorded twice', async () => {
    let fail = true
    const onSave = vi.fn(async (r: BoardRecord) => { if ('kind' in r && r.kind === 'received' && fail) { fail = false; throw new Error('offline') } })
    draw([loan], onSave)
    fireEvent.click(screen.getByRole('button', { name: 'Open Rent help' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record a payment' }))
    const form = screen.getByRole('form', { name: 'Record a payment' })
    fireEvent.change(within(form).getByLabelText('Amount (₹)'), { target: { value: '5000' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save payment' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not in Finance yet/)
    fireEvent.click(within(form).getByRole('button', { name: 'Save payment' }))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Record a payment' })).toBeNull())
    const saved = onSave.mock.calls.map(([r]) => r)
    expect(saved.filter((r) => 'type' in r && r.type === 'pending')).toHaveLength(1)
    const money = saved.filter((r) => 'kind' in r && r.kind === 'received')
    expect(money).toHaveLength(2)
    expect(money[0]).toEqual(money[1]) // the same record, tried again
    expect(money[1]).toMatchObject({ amount: 500000, personId: 'ravi', version: 1, why: 'Paid back to me' })
  })

  test('a settled item opened from search is on the page', () => {
    const done = setPending(plan, 'done', now)
    render(<Pending items={[loan, done]} entries={[]} people={[]} decisions={[]} files={[]} find={{ card: 'plan' }} now={now} onSave={vi.fn()} onTasks={vi.fn()} onShow={vi.fn()} onAddProof={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Open Send the plan' })).toBeTruthy()
  })

  test('a new promise is saved; money without an amount is refused', async () => {
    const { onSave } = draw([])
    fireEvent.click(screen.getByRole('button', { name: 'Add to pending' }))
    const form = screen.getByRole('form', { name: 'New pending item' })
    fireEvent.change(within(form).getByLabelText('In short'), { target: { value: 'Signed copy' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/amount in rupees/)
    fireEvent.change(within(form).getByLabelText('What is it?'), { target: { value: 'promise' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: 'pending', side: 'theirs', title: 'Signed copy', status: 'open' })
  })
})
