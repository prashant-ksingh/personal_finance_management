// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { Reviews } from './screens/Reviews'
import cases from './weekly-cases.json'
import type { WeeklyData } from './weekly'

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
const copied = vi.fn(async () => {})
beforeEach(() => {
  copied.mockReset()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } })
})
afterEach(cleanup)

const weekly = cases.data as unknown as WeeklyData
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }
const open = async () => {
  render(<Reviews reviews={[]} weekly={weekly} now={new Date(cases.now)} onSave={async () => {}} onAdd={async () => {}} onGo={() => {}}
    data={{ entries: [], limits: [], decisions: [], projects: [], people: [], contacts: [], health: [], healthTargets: [] }} />)
  expect(screen.getByRole('button', { name: 'Start weekly review' })).toBeTruthy()
  await press('Weekly sit-down')
}
const text = () => (screen.getByLabelText('The summary (you can change it)') as HTMLTextAreaElement).value

test('the page: in short, against the plan, in words, and other days', async () => {
  await open()
  expect(screen.queryByRole('button', { name: 'Start weekly review' })).toBeNull()
  expect(screen.getByRole('region', { name: 'This week in short' }).textContent).toContain('₹13,900.50')
  expect(screen.getByRole('listitem', { name: 'Steps: 5,250 a day, goal 8,000 — 66%' }).textContent).toContain('Short')
  expect(screen.getByRole('listitem', { name: /^Calls with Ravi: 1 h 3 min/ }).textContent).toContain('Over')
  expect(within(screen.getByRole('region', { name: 'Tasks' })).getByText('Done: 1.')).toBeTruthy()
  await press('Last week')
  expect(screen.getByText('Mon 7 Dec to Sun 13 Dec 2026')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Last week in short' }).textContent).toContain('₹2,500')
})

test('looking at the sit-down does not lose words typed in a review', async () => {
  await open()
  await press('Reviews')
  await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Mark absent' })[0]) })
  fireEvent.change(screen.getByLabelText('Why can it not happen in its period?'), { target: { value: 'Travelling' } })
  await press('Weekly sit-down')
  await press('Reviews')
  expect((screen.getByLabelText('Why can it not happen in its period?') as HTMLTextAreaElement).value).toBe('Travelling')
})

test('the summary: shown in full, names only when ticked, copied as it is shown', async () => {
  await open()
  await press('Summary for an AI')
  expect(text().split('\n')).toEqual(cases.want.week.text)
  fireEvent.click(screen.getByLabelText('Include names of people'))
  expect(text()).toContain('Given to Ravi Kumar')
  fireEvent.click(screen.getByLabelText('Include names of people'))
  for (const p of ['Money', 'Food', 'Health', 'Screen time', 'Inbox']) fireEvent.click(screen.getByRole('checkbox', { name: p }))
  expect(text()).toBe('This week: Mon 14 Dec to Thu 17 Dec 2026, 4 days of 7 so far\n\nTasks\n- Done: 1.\n- Open now: 3, 2 past their day.\n')
  fireEvent.change(screen.getByLabelText('The summary (you can change it)'), { target: { value: 'My own words' } })
  expect(copied).not.toHaveBeenCalled()
  await press('Copy summary')
  expect(copied.mock.calls).toEqual([['My own words']])
  expect(screen.getByText('Copied. Paste it where you want it.')).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Tasks' }))
  expect((screen.getByRole('button', { name: 'Copy summary' }) as HTMLButtonElement).disabled).toBe(true)
})

test('when the browser refuses to copy, the text is selected', async () => {
  copied.mockRejectedValue(new Error('no'))
  await open()
  await press('Summary for an AI')
  await press('Copy summary')
  expect(screen.getByText(/press Ctrl\+C/)).toBeTruthy()
  expect(document.activeElement?.id).toBe('summary-text')
})
