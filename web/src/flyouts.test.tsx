// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import type { NeedItem } from './dashboard'
import { exportRanges } from './export'
import { isLater, putOff, readLater } from './later'
import { ExportFlyout, Notices } from './screens/Flyouts'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)
const need = (key: string, p: Partial<NeedItem> = {}): NeedItem => ({ key, title: key, sub: 'Why', tag: 'Late', tone: 'red', view: 'pending', act: 'Open it', ...p })

test('later: gone until that day, back on it, and old days are dropped', () => {
  const l = putOff({ old: '2026-12-01' }, 'a', 3, now)
  expect(l).toEqual({ a: '2026-12-20' })
  expect(isLater(l, 'a', now)).toBe(true)
  expect(isLater(l, 'a', new Date(2026, 11, 20, 0, 1))).toBe(false)
  expect(putOff(l, 'a', 0, now)).toEqual({})
  expect(putOff({}, 'a', 1, new Date(2026, 11, 31, 23, 0))).toEqual({ a: '2027-01-01' })
  for (const bad of [null, '', 'x', '[]', 'null', '{"a":5}', '{"a":"soon"}']) expect(readLater(bad)).toEqual({})
})

test('notifications: opens the record, puts off, and shows again', () => {
  const onOpen = vi.fn(), onLater = vi.fn()
  render(<Notices needs={[need('a'), need('b')]} later={{ b: '2026-12-18' }} now={now} onOpen={onOpen} onLater={onLater} onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /^Late ?a/ }))
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: 'a' }))
  fireEvent.change(screen.getByLabelText('Later: a'), { target: { value: '7' } })
  expect(onLater).toHaveBeenCalledWith('a', 7)
  expect(screen.queryByText('b')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Put off: 1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Show now: b' }))
  expect(onLater).toHaveBeenLastCalledWith('b', 0)
})

test('export panel: the days and the kind go to the form', () => {
  expect(exportRanges(now).map((r) => [r.from, r.to])).toEqual([['2026-12-14', '2026-12-17'], ['2026-12-01', '2026-12-17'], ['2026-11-01', '2026-11-30'], ['2026-04-01', '2026-12-17']])
  expect(exportRanges(new Date(2027, 0, 3, 9))[3].from).toBe('2026-04-01')
  expect(exportRanges(new Date(2027, 0, 3, 9))[0].from).toBe('2026-12-28')
  const onPick = vi.fn()
  render(<ExportFlyout now={now} onPick={onPick} onClose={vi.fn()} />)
  fireEvent.click(screen.getByLabelText('Last month'))
  fireEvent.click(screen.getByRole('button', { name: /For an auditor/ }))
  expect(onPick).toHaveBeenCalledWith({ from: '2026-11-01', to: '2026-11-30', format: 'csv' })
})
