// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { clockWords, readFocus, secondsLeft } from './focus'
import { newEntry } from './records'
import { newReview, reviewStreak, type Review } from './reviews'
import { FocusCard } from './screens/Focus'

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
  vi.useFakeTimers({ now: new Date(2026, 11, 17, 9, 0) })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

test('the clock: counts down, stops at nothing, and a broken one is refused', () => {
  const f = { taskId: '', start: new Date(2026, 11, 17, 9, 0).toISOString(), minutes: 25 }
  expect([secondsLeft(f, new Date(2026, 11, 17, 9, 0, 30)), secondsLeft(f, new Date(2026, 11, 17, 10, 0))]).toEqual([1470, 0])
  expect([clockWords(1470), clockWords(5)]).toEqual(['24:30', '0:05'])
  for (const bad of [null, 'x', '{}', '{"taskId":"a","start":"soon","minutes":5}', '{"taskId":"a","start":"2026-12-17T03:30:00Z","minutes":0}']) expect(readFocus(bad)).toBeNull()
})

test('a focus runs, is kept over a reload, ends, and finishes the task', async () => {
  const task = newEntry({ area: 'personal', kind: 'task', text: 'Write the letter' }, new Date(), 't')
  const onSave = vi.fn(async () => {})
  const page = () => render(<FocusCard tasks={[task]} all={[task]} onSave={onSave} />)
  page()
  fireEvent.change(screen.getByLabelText('On'), { target: { value: 't' } })
  fireEvent.click(screen.getByRole('button', { name: '10 min' }))
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  act(() => { vi.advanceTimersByTime(60_000) })
  expect(screen.getByRole('timer').textContent).toBe('9:00')
  cleanup()
  page()
  expect(screen.getByRole('timer').textContent).toBe('9:00')
  act(() => { vi.advanceTimersByTime(600_000) })
  expect(screen.getByRole('status').textContent).toBe('Time is up.')
  fireEvent.click(screen.getByRole('button', { name: '5 more' }))
  expect(screen.getByRole('timer').textContent).toBe('5:00')
  fireEvent.click(screen.getByRole('button', { name: 'Task done' }))
  await act(async () => {})
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'done' }))
  expect(screen.queryByRole('timer')).toBeNull()
})

test('evenings in a row: tonight counts once held, a gap ends it', () => {
  const now = new Date(2026, 11, 17, 22)
  const held = (day: number, status: Review['status'] = 'done'): Review => ({ ...newReview('evening', new Date(2026, 11, day, 21), `r${day}`), status })
  expect(reviewStreak([held(16), held(15), held(13)], now)).toBe(2)
  expect(reviewStreak([held(17), held(16), held(15)], now)).toBe(3)
  expect(reviewStreak([held(16, 'absent'), held(15)], now)).toBe(0)
  expect(reviewStreak([], now)).toBe(0)
})
