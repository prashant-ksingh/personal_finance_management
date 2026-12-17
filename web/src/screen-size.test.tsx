// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { drawnFor, screenSize } from './screen-size'
import { ScreenSizeRow } from './screens/ScreenSize'

const kept = new Map<string, string>()
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('automatic goes by the window; a pick wins, but a phone stays a phone', () => {
  expect([390, 601, 900, 901, 1399, 1400, 1639, 1640].map((w) => drawnFor('auto', w))).toEqual(['phone', 'tablet', 'tablet', '13', '13', '14', '14', '16'])
  expect(drawnFor('13', 1800)).toBe('13')
  expect(drawnFor('16', 390)).toBe('phone')
})

test('an unknown kept value means automatic', () => {
  kept.set('prfc.screen', '99')
  expect(screenSize.get()).toBe('auto')
})

test('a pick shows at once; Cancel goes back and keeps nothing; Save keeps it on this device', () => {
  const onPreview = vi.fn(), onSaved = vi.fn()
  render(<ScreenSizeRow onPreview={onPreview} onSaved={onSaved} />)
  fireEvent.click(screen.getByRole('button', { name: 'Change size' }))
  fireEvent.click(screen.getByLabelText(/^Tablet/))
  expect(onPreview).toHaveBeenLastCalledWith('tablet')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(onPreview).toHaveBeenLastCalledWith('auto')
  expect(screenSize.get()).toBe('auto')
  fireEvent.click(screen.getByRole('button', { name: 'Change size' }))
  fireEvent.click(screen.getByLabelText(/^13 inch/))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screenSize.get()).toBe('13')
  expect(onSaved).toHaveBeenCalledOnce()
})
