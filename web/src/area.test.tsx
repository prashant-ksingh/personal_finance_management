// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { inView, todayArea } from './area'
import type { Entry } from './records'
import { Home } from './screens/Home'

const now = new Date(2026, 11, 17, 9, 0)
const base = { type: 'entry', version: 1, created: '2026-12-17T03:30:00.000Z', day: '2026-12-17' } as const
const task = (id: string, area: Entry['area'], text: string) => ({ ...base, id, area, kind: 'task', text, status: 'todo', due: '2026-12-17' }) as Entry
const entries: Entry[] = [
  task('1', 'personal', 'Buy medicine'),
  task('2', 'professional', 'Send the invoice'),
  task('3', 'both', 'File the tax papers'),
  { ...base, id: '4', area: 'professional', kind: 'schedule', text: 'Call the architect', time: '16:30' } as Entry,
  { ...base, id: '5', area: 'personal', kind: 'schedule', text: 'Dentist', time: '12:00' } as Entry,
  { ...base, id: '6', area: 'personal', kind: 'budget', text: 'Monthly budget', amount: 100000 } as Entry,
  { ...base, id: '7', area: 'professional', kind: 'spend', text: 'Printer ink', amount: 40000, category: 'other', necessary: true } as Entry,
]
const draw = () => {
  const onAdd = vi.fn(async () => {})
  render(<Home entries={entries} limits={[]} now={now} onAdd={onAdd} onSave={vi.fn(async () => {})} onGo={vi.fn()} />)
  return { onAdd }
}
const tasks = () => within(screen.getByRole('article', { name: "Today's tasks" }))

// Node has a localStorage of its own without a place to write; a plain one is used here.
beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Personal, Both, Work on Today (owner 2026-12-17)', () => {
  test('a record marked both is in every view; without an area it always shows', () => {
    expect(inView('personal', 'professional')).toBe(false)
    expect(inView('professional', 'personal')).toBe(false)
    for (const v of ['personal', 'both', 'professional'] as const) {
      expect(inView(v, 'both')).toBe(true)
      expect(inView(v, undefined)).toBe(true)
      expect(inView(v, v)).toBe(true)
    }
  })

  test('kept on this device; anything unknown is Both', () => {
    expect(todayArea.get()).toBe('both')
    todayArea.set('professional')
    expect(todayArea.get()).toBe('professional')
    localStorage.setItem('prfc.todayArea', 'elsewhere')
    expect(todayArea.get()).toBe('both')
  })

  test('tasks, the count and the schedule follow; money does not', () => {
    draw()
    expect(tasks().getByText('0 of 3 done')).toBeTruthy()
    const left = screen.getByText('₹600').textContent
    fireEvent.click(screen.getByRole('button', { name: 'Work' }))
    expect(tasks().getByText('0 of 2 done')).toBeTruthy()
    expect(tasks().queryByText('Buy medicine')).toBeNull()
    expect(tasks().getByText('File the tax papers')).toBeTruthy()
    const today = within(screen.getByRole('article', { name: 'Today' }))
    expect(today.getByText('Call the architect')).toBeTruthy()
    expect(today.queryByText('Dentist')).toBeNull()
    expect(screen.getByText('₹600').textContent).toBe(left)
    expect(screen.getByText(/Money, people and health show everything/)).toBeTruthy()
    expect(screen.queryByRole('article', { name: 'Personal' })).toBeNull()
    expect(todayArea.get()).toBe('professional')
  })

  test('it opens where it was left, and a new entry takes the area', async () => {
    todayArea.set('personal')
    const { onAdd } = draw()
    expect(screen.getByRole('button', { name: 'Personal' }).getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByLabelText('Area') as HTMLSelectElement).value).toBe('personal')
    fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: 'Call Mehta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Work' })) // what is typed stays
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await vi.waitFor(() => expect(onAdd).toHaveBeenCalledWith({ area: 'professional', kind: 'note', text: 'Call Mehta' }))
  })

  test('each task row shows its area', () => {
    draw()
    expect(tasks().getByText('Personal')).toBeTruthy()
    expect(tasks().getByText('Work')).toBeTruthy()
    expect(tasks().getByText('Both')).toBeTruthy()
  })
})
