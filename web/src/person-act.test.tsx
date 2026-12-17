// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { newPending } from './pending'
import { newPerson } from './people'
import { Decisions } from './screens/Decisions'
import { People } from './screens/People'

beforeAll(() => { window.scrollTo = vi.fn() as unknown as typeof window.scrollTo })
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)
const ravi = newPerson({ name: 'Ravi', relation: 'Cousin', notes: '' }, now, 'ravi')
const anita = newPerson({ name: 'Anita', relation: 'Friend', notes: '' }, now, 'anita')
const loan = newPending({ area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: 'ravi', day: '2026-12-01', due: '2026-12-15' }, now, 'loan')
const gift = newPending({ area: 'personal', side: 'mine', title: 'Gift share', amount: 200000, personId: 'anita', day: '2026-12-01' }, now, 'gift')

test('the brief opens the person, with what is open between them and what he can do', async () => {
  const writeText = vi.fn(async () => {})
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  const onPending = vi.fn(), onDecide = vi.fn()
  render(<People people={[ravi, anita]} contacts={[]} decisions={[]} pending={[loan, gift]} find={{ card: 'ravi', open: true }} now={now} onSave={vi.fn()} onPending={onPending} onDecide={onDecide} />)
  expect(screen.getByRole('heading', { name: 'Ravi', level: 1 })).toBeTruthy()
  expect(screen.queryByText(/Gift share/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Ask about Rent help' }))
  expect(await screen.findByText(/^Copied: Hi Ravi, a reminder about ₹15,000/)).toBeTruthy()
  expect(writeText).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Payment or write off: Rent help' }))
  expect(onPending).toHaveBeenCalledWith('loan')
  fireEvent.click(screen.getByRole('button', { name: 'New decision about Ravi' }))
  expect(onDecide).toHaveBeenCalledWith('ravi')
  vi.unstubAllGlobals()
})

test('what he owes is never asked for', () => {
  render(<People people={[anita]} contacts={[]} decisions={[]} pending={[gift]} find={{ card: 'anita', open: true }} now={now} onSave={vi.fn()} />)
  expect(screen.queryByRole('button', { name: /^Ask about/ })).toBeNull()
})

test('a new decision about a person starts with them chosen', () => {
  render(<Decisions decisions={[]} points={[]} people={[ravi, anita]} about="anita" now={now} onSave={vi.fn()} />)
  expect((screen.getByLabelText('About a person (optional)') as HTMLSelectElement).value).toBe('anita')
})
