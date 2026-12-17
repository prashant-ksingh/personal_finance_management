// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import type { FileMeta } from './files'
import { decodeEntry, encodeEntry, newEntry } from './records'
import { Tasks } from './screens/Tasks'
import { taskHistory, updateTask } from './tasks'

// Node has a localStorage of its own without a place to write; a plain one is used here.
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)
const first = newEntry({ area: 'personal', kind: 'task', text: 'Pay the rent' }, now, 't')

test('notes are kept, cleared when empty, and refused when broken', () => {
  const e = updateTask(first, { notes: ' By transfer ' }, now)
  expect(e.notes).toBe('By transfer')
  expect(decodeEntry(encodeEntry(e), e.id, e.version)).toEqual(e)
  expect('notes' in updateTask(e, { notes: ' ' }, now)).toBe(false)
  expect(() => updateTask(e, { notes: 'x'.repeat(2001) }, now)).toThrow()
  for (const notes of ['', 5, 'x'.repeat(2001)]) expect(decodeEntry(new TextEncoder().encode(JSON.stringify({ ...e, notes })), e.id, e.version)).toBeNull()
})

test('the history says what changed, newest first', () => {
  const b = updateTask(first, { status: 'blocked', blockedReason: 'Bank closed' }, now)
  const c = updateTask(b, { status: 'done', due: '2026-12-18', text: 'Pay rent' }, now)
  expect(taskHistory([c, first, b], 't').map((h) => h.words)).toEqual(['Done · Due 18/12/2026 · New words', 'Blocked: Bank closed', 'Written'])
})

test('a task opens: its words and notes change, its papers are shown and added', () => {
  const onSave = vi.fn(async () => {}), onAdd = vi.fn(), onShow = vi.fn()
  const paper = { id: 'f', name: 'receipt.png', recordId: 't' } as FileMeta
  render(<Tasks entries={[first]} now={now} onSave={onSave} onAdd={vi.fn()} papers={{ files: [paper, { ...paper, id: 'g', name: 'other.png', recordId: 'x' }], onShow, onAdd }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Open T-1' }))
  const d = within(screen.getByRole('dialog', { name: 'T-1' }))
  expect((d.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  expect(d.queryByText('other.png')).toBeNull()
  fireEvent.click(d.getByRole('button', { name: 'Open receipt.png' }))
  expect(onShow).toHaveBeenCalledWith(paper)
  fireEvent.click(d.getByRole('button', { name: 'Add papers' }))
  expect(onAdd).toHaveBeenCalledWith('t')
  fireEvent.change(d.getByLabelText('Notes'), { target: { value: 'By transfer' } })
  fireEvent.click(d.getByRole('button', { name: 'Save' }))
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ text: 'Pay the rent', notes: 'By transfer' }))
})
