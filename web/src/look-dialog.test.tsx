// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { LookDialog } from './screens/Look'

// Node has a localStorage of its own without a place to write; a plain one is used here.
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(cleanup)

const setup = (current: 'system' | 'peach' | 'light' | 'plum' | 'dark' = 'system') => {
  const onPreview = vi.fn()
  const onSave = vi.fn(async () => {})
  const onClose = vi.fn()
  render(<LookDialog open current={current} onPreview={onPreview} onSave={onSave} onClose={onClose} />)
  return { onPreview, onSave, onClose }
}

describe('Look dialog (owner 2026-12-17: the device setting is the default; Cancel goes back)', () => {
  test('five looks, the current one chosen, the device setting first', () => {
    setup()
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios.filter((r) => r.name === 'look').map((r) => r.value)).toEqual(['system', 'peach', 'light', 'plum', 'dark'])
    expect(radios[0].checked).toBe(true)
    expect(screen.getByLabelText(/^Black/)).toBeTruthy()
  })

  test('picking a look previews it at once; nothing is saved yet', () => {
    const { onPreview, onSave } = setup()
    fireEvent.click(screen.getByLabelText(/^Plum/))
    expect(onPreview).toHaveBeenLastCalledWith('plum')
    expect(onSave).not.toHaveBeenCalled()
  })

  test('Cancel takes the preview away and keeps the old look', () => {
    const { onPreview, onSave, onClose } = setup('light')
    fireEvent.click(screen.getByLabelText(/^Peach/))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onPreview).toHaveBeenLastCalledWith(null)
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  test('Save keeps the picked look', async () => {
    const { onPreview, onSave } = setup()
    fireEvent.click(screen.getByLabelText(/^Black/))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith('dark'))
    expect(onPreview).toHaveBeenLastCalledWith(null)
  })
})
