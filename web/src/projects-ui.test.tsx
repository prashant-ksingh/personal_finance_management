// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import type { BoardRecord } from './decisions'
import { decodeProject, newProject, projectOpen, setStatus } from './projects'
import { decodeEntry, newEntry, type Entry, type NewEntry } from './records'
import { Projects } from './screens/Projects'
import { Tasks } from './screens/Tasks'
import { projectWork, todayTasks, updateTask } from './tasks'

// Node has a localStorage of its own without a place to write; a plain one is used here.
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })

beforeAll(() => { window.scrollTo = vi.fn() as unknown as typeof window.scrollTo })
afterEach(cleanup)

const now = new Date(2026, 11, 17, 9, 0)
const kitchen = newProject({ name: 'New kitchen', area: 'personal', start: '2026-12-10', due: '2027-02-01' }, now, 'k')
const site = setStatus(newProject({ name: 'Client site', area: 'professional', start: '2026-12-10', due: '2027-02-01' }, now, 's'), 'blocked', now, 'Waiting for the logo')
const task = (id: string, text: string, more: Partial<NewEntry> = {}) => newEntry({ area: 'personal', kind: 'task', text, ...more }, now, id)
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))

describe('Blocked always says why (owner 2026-12-17, D21)', () => {
  test('a task: needed to block, kept by other edits, gone when it moves on', () => {
    const t = task('t1', 'Order tiles', { due: '2026-12-17' })
    expect(() => updateTask(t, { status: 'blocked' }, now)).toThrow(/blocking/)
    const b = updateTask(t, { status: 'blocked', blockedReason: ' Shop is shut ' }, now)
    expect(b.blockedReason).toBe('Shop is shut')
    expect(updateTask(b, { priority: 'high' }, now).blockedReason).toBe('Shop is shut')
    expect('blockedReason' in updateTask(b, { status: 'progress' }, now)).toBe(false)
    expect(todayTasks([b], '2026-12-17')).toEqual([b]) // blocked work never drops out of Today
    expect(decodeEntry(bytes(b), 't1', 2)).toEqual(b)
    expect(decodeEntry(bytes({ ...b, blockedReason: undefined }), 't1', 2)).toBeNull()
    expect(decodeEntry(bytes({ ...t, blockedReason: 'x' }), 't1', 1)).toBeNull()
    expect(() => task('t2', 'x', { status: 'blocked' })).toThrow(/blocking/)
  })

  test('a project: the same, and the old three statuses still read', () => {
    expect(() => setStatus(kitchen, 'blocked', now)).toThrow(/blocking/)
    expect(site.blockedReason).toBe('Waiting for the logo')
    expect('blockedReason' in setStatus(site, 'active', now)).toBe(false)
    const raw = (p: object) => decodeProject(JSON.parse(JSON.stringify(p)))
    expect(raw(site)).toEqual(site)
    for (const status of ['active', 'paused', 'done']) expect(raw({ ...kitchen, status })).not.toBeNull()
    expect(raw({ ...kitchen, status: 'blocked' })).toBeNull()
    expect(projectOpen(setStatus(kitchen, 'cancelled', now))).toBe(false)
  })
})

test('work items: done of total, cancelled not counted, put in and taken out', () => {
  const a = task('a', 'Tiles', { projectId: 'k' })
  const b = updateTask(task('b', 'Paint', { projectId: 'k' }), { status: 'done' }, now)
  const c = updateTask(task('c', 'Skylight', { projectId: 'k' }), { status: 'cancelled' }, now)
  const w = projectWork([a, b, c, task('d', 'Other')], 'k')
  expect([w.items.length, w.done, w.total]).toEqual([3, 1, 2])
  expect('projectId' in updateTask(a, { projectId: null }, now)).toBe(false)
  expect(() => newEntry({ area: 'personal', kind: 'note', text: 'x', projectId: 'k' }, now, 'n')).toThrow(/are for tasks/)
})

describe('Projects: status tabs, and a project opens its work', () => {
  const draw = (entries: Entry[] = [], onAdd = vi.fn(async () => {})) => {
    const onSave = vi.fn(async (r: BoardRecord) => void r)
    render(<Projects projects={[kitchen, site]} inbox={[]} entries={entries} now={now} onSave={onSave} onAdd={onAdd} />)
    return { onSave, onAdd }
  }
  const tab = (name: RegExp) => within(screen.getByRole('group', { name: 'Show by status' })).getByRole('button', { name })

  test('tabs count and filter; the reason shows', () => {
    draw()
    fireEvent.click(tab(/^Blocked 1$/))
    expect(screen.getByText('Blocked: Waiting for the logo')).toBeTruthy()
    expect(screen.queryByRole('article', { name: 'New kitchen' })).toBeNull()
  })

  test('choosing Blocked asks why first', async () => {
    const { onSave } = draw()
    const card = within(screen.getByRole('article', { name: 'New kitchen' }))
    fireEvent.change(card.getByLabelText('Status of New kitchen'), { target: { value: 'blocked' } })
    fireEvent.click(card.getByRole('button', { name: 'Save as blocked' }))
    expect(card.getByRole('alert').textContent).toBe('Say what is blocking it.')
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.change(card.getByLabelText('What is blocking it?'), { target: { value: 'No permit' } })
    fireEvent.click(card.getByRole('button', { name: 'Save as blocked' }))
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'k', status: 'blocked', blockedReason: 'No permit' })))
  })

  test('its tasks only, as a list or a board; a new one lands in the project', async () => {
    const { onAdd } = draw([task('a', 'Tiles', { projectId: 'k' }), task('d', 'Something else')])
    fireEvent.click(screen.getByRole('button', { name: 'Work items of New kitchen' }))
    expect(screen.getByText('Tiles')).toBeTruthy()
    expect(screen.queryByText('Something else')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Board' }))
    expect(screen.getByRole('article', { name: 'T-1 Tiles' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New task in Todo'), { target: { value: 'Paint' } })
    fireEvent.submit(screen.getByLabelText('New task in Todo').closest('form')!)
    await vi.waitFor(() => expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ text: 'Paint', projectId: 'k', area: 'personal' })))
  })
})

test('Tasks: a task opened from search is never hidden by a tab', () => {
  const at = (find: object | null) => <Tasks entries={[task('a', 'Tiles')]} projects={[kitchen]} find={find} now={now} onSave={vi.fn()} onAdd={vi.fn()} />
  const { rerender } = render(at(null))
  fireEvent.click(screen.getByRole('button', { name: /Done/ }))
  expect(screen.queryByRole('article')).toBeNull()
  rerender(at({ card: 'a' }))
  expect(screen.getByRole('article', { name: 'T-1 Tiles' })).toBeTruthy()
  expect(within(screen.getByLabelText('Project of T-1')).getByRole('option', { name: 'New kitchen' })).toBeTruthy()
})
