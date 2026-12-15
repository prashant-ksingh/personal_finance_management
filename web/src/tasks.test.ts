import { describe, expect, test } from 'vitest'
import { decodeEntry, encodeEntry, newEntry, type Entry } from './records'
import { board, nextDay, taskRefs, taskStatus, todayTasks, updateTask } from './tasks'

const now = new Date('2026-12-16T04:00:00Z')
const task = (id: string, text: string, extra: Partial<Entry> = {}, at = now): Entry =>
  ({ ...newEntry({ area: 'personal', kind: 'task', text }, at, id), ...extra })

describe('task fields', () => {
  test('a new task can carry status, priority, due day and label, and they survive the stored form', () => {
    const e = newEntry({ area: 'professional', kind: 'task', text: 'File the GST papers', status: 'progress', priority: 'urgent', due: '2026-12-18', label: 'Papers' }, now, 't1')
    const back = decodeEntry(encodeEntry(e), 't1', 1)
    expect(back).toMatchObject({ status: 'progress', priority: 'urgent', due: '2026-12-18', label: 'Papers' })
  })
  test('old tasks with no status count as Todo', () => {
    expect(taskStatus(task('a', 'x'))).toBe('todo')
  })
  test('status and priority belong to tasks only', () => {
    expect(() => newEntry({ area: 'both', kind: 'note', text: 'n', status: 'done' }, now, 'n1')).toThrow()
    expect(() => newEntry({ area: 'both', kind: 'note', text: 'n', priority: 'high' }, now, 'n1')).toThrow()
  })
  test('bad values are refused when read back', () => {
    const e = task('t2', 'x')
    for (const bad of [{ status: 'later' }, { priority: 'huge' }, { due: '16-12-2026' }, { label: 'x'.repeat(41) }]) {
      const bytes = new TextEncoder().encode(JSON.stringify({ ...e, ...bad }))
      expect(decodeEntry(bytes, 't2', 1)).toBeNull()
    }
  })
})

describe('task changes', () => {
  test('a change is a new version; the old one stays untouched', () => {
    const e = task('t3', 'Call the bank')
    const later = new Date('2026-12-16T05:00:00Z')
    const next = updateTask(e, { status: 'done', priority: 'high' }, later)
    expect(next).toMatchObject({ id: 't3', version: 2, status: 'done', priority: 'high', created: later.toISOString() })
    expect(e.status).toBeUndefined()
  })
  test('clearing the due day or label removes it', () => {
    const e = task('t4', 'x', { due: '2026-12-20', label: 'Home' })
    const next = updateTask(e, { due: null, label: null }, now)
    expect(next.due).toBeUndefined()
    expect(next.label).toBeUndefined()
  })
  test('a blank title is refused', () => {
    expect(() => updateTask(task('t5', 'x'), { text: '  ' }, now)).toThrow()
  })
  test('next day crosses months and years', () => {
    expect(nextDay('2026-12-31')).toBe('2027-01-01')
    expect(nextDay('2026-02-28')).toBe('2026-03-01')
  })
})

describe('task numbers', () => {
  test('T-1, T-2… in the order tasks were first written, stable after edits', () => {
    const a = task('b', 'first', {}, new Date('2026-12-01T00:00:00Z'))
    const b = task('a', 'second', {}, new Date('2026-12-02T00:00:00Z'))
    const a2 = updateTask(a, { status: 'done' }, new Date('2026-12-10T00:00:00Z'))
    const refs = taskRefs([b, a2, a])
    expect(refs.get('b')).toBe('T-1')
    expect(refs.get('a')).toBe('T-2')
  })
})

describe('board and today', () => {
  const day = '2026-12-16'
  const list = [
    task('1', 'low one', { priority: 'low' }),
    task('2', 'urgent one', { priority: 'urgent' }),
    task('3', 'in progress', { status: 'progress', due: '2026-12-15' }),
    task('4', 'backlog', { status: 'backlog' }),
    task('5', 'done today', { status: 'done', due: day }),
    task('6', 'cancelled', { status: 'cancelled' }),
    task('7', 'tomorrow', { due: '2026-12-17' }),
    task('8', 'done last week', { status: 'done', due: '2026-12-09' }),
  ]
  test('columns by status, most urgent first', () => {
    const b = board(list)
    expect(b.todo.map((e) => e.id)).toEqual(['2', '1', '7'])
    expect(b.backlog.map((e) => e.id)).toEqual(['4'])
    expect(b.progress.map((e) => e.id)).toEqual(['3'])
    expect(b.done.map((e) => e.id)).toEqual(['5', '8'])
    expect(b.cancelled.map((e) => e.id)).toEqual(['6'])
  })
  test('today: due today or late and still open, plus what was done today', () => {
    expect(todayTasks(list, day).map((e) => e.id).sort()).toEqual(['1', '2', '3', '5'])
  })
  test('only tasks go on the board', () => {
    const note = newEntry({ area: 'both', kind: 'note', text: 'n' }, now, 'n')
    expect(Object.values(board([note])).flat()).toEqual([])
  })
})
