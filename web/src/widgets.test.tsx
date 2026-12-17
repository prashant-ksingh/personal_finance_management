// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { changeSticky, decodeSticky, newSticky, pinned, type Sticky } from './stickies'
import { arrange, move, readPref } from './widgets'
import { Home } from './screens/Home'
import { Stickies } from './screens/Widgets'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
})
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)

test('order: his first, a new card keeps a place, unknown ones are dropped', () => {
  expect(arrange(['a', 'b', 'c'], { order: ['c', 'gone', 'a'], hidden: [] })).toEqual(['c', 'a', 'b'])
  expect(move(['a', 'b'], 'b', -1)).toEqual(['b', 'a'])
  expect(move(['a', 'b'], 'b', 1)).toEqual(['a', 'b'])
  for (const bad of [null, 'x', 'null', '{"order":5,"hidden":[1]}']) expect(readPref(bad)).toEqual({ order: [], hidden: [] })
})

test('a sticky: pinned until taken down, and refused when broken', () => {
  const s = newSticky(' Gas ', 'yellow', 'personal', now, 's')
  expect(s.text).toBe('Gas')
  const down = changeSticky(s, { down: true }, now)
  expect(pinned([s, down])).toEqual([])
  expect(pinned([s, down, changeSticky(down, { down: false }, now)])).toHaveLength(1)
  expect(decodeSticky({ ...down })).toEqual(down)
  expect(() => newSticky(' ', 'yellow', 'personal', now, 's')).toThrow()
  for (const bad of [{ text: '' }, { text: 'x'.repeat(281) }, { colour: 'pink' }, { area: 'x' }, { down: false }]) expect(decodeSticky({ ...s, ...bad })).toBeNull()
})

test('Today: a card is moved and hidden, and it stays so', () => {
  const page = () => render(<Home entries={[]} limits={[]} now={now} onAdd={vi.fn()} />)
  const titles = () => [...document.querySelectorAll('.bento h2')].map((h) => h.textContent)
  page()
  const first = titles()
  fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Money left this month' }))
  fireEvent.click(screen.getByRole('button', { name: 'Move Evening review down' }))
  fireEvent.click(screen.getByRole('button', { name: 'Move Evening review down' }))
  expect(titles()).not.toContain('Money left this month')
  expect(titles()[0]).toBe('Today')
  cleanup()
  page()
  expect(titles()[0]).toBe('Today')
  fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
  fireEvent.click(screen.getByRole('button', { name: 'As it was' }))
  expect(titles()).toEqual(first)
})

test('stickies: pinned in the area shown, taken down and put back', async () => {
  const onSave = vi.fn<(s: Sticky) => Promise<void>>(async () => {})
  render(<Stickies all={[newSticky('Gas', 'yellow', 'personal', now, 's'), newSticky('Invoice', 'blue', 'professional', now, 'w')]} area="personal" now={now} onSave={onSave} />)
  expect(screen.queryByText('Invoice')).toBeNull()
  fireEvent.change(screen.getByLabelText('New sticky'), { target: { value: 'Keys' } })
  fireEvent.click(screen.getByRole('button', { name: 'Pin' }))
  await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ text: 'Keys', area: 'personal' })))
  fireEvent.click(screen.getByRole('button', { name: 'Take down: Gas' }))
  await screen.findByRole('button', { name: 'Undo' })
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ id: 's', down: true }))
})
