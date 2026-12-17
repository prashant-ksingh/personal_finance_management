// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { BASIC_LABELS, changeLabels, colourOf, currentLabels, decodeLabels, LABELS_ID, renamedTasks } from './labels'
import { decodeEntry, encodeEntry, newEntry, type Entry } from './records'
import { Tasks } from './screens/Tasks'
import { labelsOf, updateTask } from './tasks'

// Node has a localStorage of its own without a place to write; a plain one is used here.
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9, 0)
const task = (id: string, labels: string[]) => updateTask(newEntry({ area: 'personal', kind: 'task', text: id }, now, id), { labels }, now)

test('several labels: the first is also the old single one, and an old single one is read', () => {
  const e = newEntry({ area: 'personal', kind: 'task', text: 'x', label: 'Home' }, now, 't')
  expect(labelsOf(e)).toEqual(['Home'])
  const two = updateTask(e, { labels: ['Bank', 'Home'] }, now)
  expect([two.label, two.labels]).toEqual(['Bank', ['Bank', 'Home']])
  expect(decodeEntry(encodeEntry(two), two.id, two.version)).toEqual(two)
  const one = updateTask(two, { labels: ['Home'] }, now)
  expect([one.label, one.labels]).toEqual(['Home', undefined])
  expect(labelsOf(updateTask(two, { labels: [] }, now))).toEqual([])
  expect(labelsOf(updateTask(two, { status: 'done' }, now))).toEqual(['Bank', 'Home'])
  expect(labelsOf(updateTask(two, { label: 'Papers' }, now))).toEqual(['Papers'])
  for (const labels of [['a', 'a'], [''], ['x'.repeat(41)], Array.from({ length: 11 }, (_, i) => `l${i}`)]) expect(() => updateTask(e, { labels }, now)).toThrow()
  const raw = (labels: unknown) => decodeEntry(new TextEncoder().encode(JSON.stringify({ ...two, labels })), two.id, two.version)
  expect([raw(['Home', 'Bank']), raw(['Bank']), raw('Bank'), raw(['Bank', 3])]).toEqual([null, null, null, null])
})

test('the list: basic until changed, newest wins, no double names, refused when broken', () => {
  expect(currentLabels([]).list).toHaveLength(6)
  const a = changeLabels(BASIC_LABELS, [{ name: ' Garden ', colour: 'green' }], now)
  expect(currentLabels([a]).list).toEqual([{ name: 'Garden', colour: 'green' }])
  expect([colourOf(a, 'Garden'), colourOf(a, 'Gone')]).toEqual(['green', 'grey'])
  expect(() => changeLabels(a, [{ name: 'A', colour: 'red' }, { name: 'a', colour: 'blue' }], now)).toThrow('there already')
  expect(() => changeLabels(a, [{ name: ' ', colour: 'red' }], now)).toThrow()
  expect(decodeLabels({ ...a })).toEqual(a)
  for (const bad of [{ id: 'x' }, { list: [{ name: 'A', colour: 'pink' }] }, { list: [null] }, { list: 'A' }]) expect(decodeLabels({ ...a, ...bad })).toBeNull()
  expect(a.id).toBe(LABELS_ID)
})

test('a renamed label is put on its tasks; two that become one are kept once', () => {
  const out = renamedTasks([task('a', ['Home', 'Bank']), task('b', ['Papers'])], new Map([['Home', 'Bank']]), now)
  expect(out.map((e) => [e.id, labelsOf(e)])).toEqual([['a', ['Bank']]])
})

const open = (entries: Entry[]) => {
  const onSave = vi.fn(async () => {})
  render(<Tasks entries={entries} now={now} onSave={onSave} onAdd={vi.fn()} />)
  return onSave
}

test('the board: pick several labels, write a new one, and save once', () => {
  const onSave = open([task('Pay rent', ['Home'])])
  fireEvent.click(screen.getByRole('button', { name: 'Labels of T-1: Home' }))
  const d = within(screen.getByRole('dialog', { name: 'Labels of T-1' }))
  expect((d.getByRole('checkbox', { name: 'Home' }) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(d.getByRole('checkbox', { name: 'Bank' }))
  fireEvent.change(d.getByLabelText('A new label'), { target: { value: 'Urgent mail' } })
  fireEvent.click(d.getByRole('button', { name: 'Save' })) // what is still in the box counts too
  expect(onSave).toHaveBeenCalledOnce()
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ label: 'Home', labels: ['Home', 'Bank', 'Urgent mail'] }))
})

test('the board: filter by label and by priority', () => {
  open([task('a', ['Home', 'Bank']), updateTask(task('b', ['Papers']), { priority: 'high' }, now)])
  const cards = () => screen.getAllByRole('article').map((x) => x.getAttribute('aria-label')!.split(' ')[1])
  expect(cards()).toHaveLength(2)
  fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Bank' } })
  expect(cards()).toEqual(['a'])
  fireEvent.click(screen.getByRole('button', { name: 'Show everything' }))
  fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } })
  expect(cards()).toEqual(['b'])
})

test('the manager: a new name goes to the tasks first, then the list', async () => {
  const onSave = open([task('a', ['Home'])])
  fireEvent.click(screen.getByRole('button', { name: 'Manage labels' }))
  const d = within(screen.getByRole('dialog', { name: 'Labels' }))
  fireEvent.change(d.getByDisplayValue('Home'), { target: { value: 'Flat' } })
  fireEvent.change(d.getByLabelText('Colour of Bank'), { target: { value: 'teal' } })
  fireEvent.click(d.getByRole('button', { name: 'Take out Papers' }))
  fireEvent.click(d.getByRole('button', { name: 'Save' }))
  await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
  const [[first], [second]] = onSave.mock.calls as unknown as [[Entry], [typeof BASIC_LABELS]]
  expect(first.label).toBe('Flat')
  expect(second.list.map((l) => l.name)).toEqual(['Bank', 'Health', 'Flat', 'Clients', 'Family'])
  expect(second.list[0].colour).toBe('teal')
})
