// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, expect, test } from 'vitest'
import type { BoardRecord } from './decisions'
import { newInbox, type InboxItem } from './inbox'
import { newProject } from './projects'
import type { Entry } from './records'
import { Filed, Inbox } from './screens/Inbox'

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)

const T = new Date('2026-12-17T10:00:00')
const project = newProject({ name: 'Balcony', area: 'personal', start: '2026-12-01', due: '2027-01-20' }, T, 'p1')
const link = (id: string, title: string, more: Partial<InboxItem> = {}) => newInbox({ title, url: `https://example.com/${id}`, note: '', tags: [], area: 'personal', ...more }, T, id)
let saved: BoardRecord[] = []
let failAt = 0
function Board({ start, findId }: { start: InboxItem[]; findId?: string }) {
  const [items, setItems] = useState(start)
  return (
    <>
      <Inbox items={items} projects={[project]} now={T} findId={findId} onSave={async (r) => {
        if (failAt && saved.length + 1 === failAt) throw new Error('The disk is full.')
        saved.push(r)
        if ('type' in r && r.type === 'inbox') setItems((xs) => [...xs, r])
      }} />
      <aside><Filed items={items} projectId="p1" /></aside>
    </>
  )
}
function open(start: InboxItem[] = [], findId?: string) {
  saved = []
  failAt = 0
  render(<Board start={start} findId={findId} />)
}
const card = (name: string) => screen.getByRole('article', { name })
const press = async (name: string | RegExp, where = screen as Pick<typeof screen, 'getByRole'>) => { await act(async () => { fireEvent.click(where.getByRole('button', { name })) }) }
const last = () => saved.at(-1) as InboxItem

test('a pasted link is cleaned and kept with its idea, tags and area; an empty box says what to do', async () => {
  open()
  await press('Keep it')
  expect(screen.getByRole('alert').textContent).toBe('Paste a link or write something first.')
  const box = screen.getByLabelText('Paste a link, or write anything') as HTMLTextAreaElement
  fireEvent.change(box, { target: { value: 'Balcony garden https://www.instagram.com/reel/A1/?igsh=zz' } })
  await press('Health')
  fireEvent.change(screen.getByLabelText('Tags (optional)'), { target: { value: '#Garden, diy' } })
  fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'both' } })
  await press('Keep it')
  expect(last()).toMatchObject({ title: 'Balcony garden', url: 'https://www.instagram.com/reel/A1/', idea: 'health', area: 'both', status: 'new' })
  expect(box.value).toBe('')
  expect(within(card('Balcony garden')).getByRole('link').getAttribute('rel')).toBe('noopener noreferrer')
  fireEvent.change(box, { target: { value: 'https://www.instagram.com/reel/A1/?igsh=other' } })
  expect(screen.getByText(/Already in the Inbox \(New\)/)).toBeTruthy()
})

test('what could not be saved stays in the box', async () => {
  open()
  failAt = 1
  const box = screen.getByLabelText('Paste a link, or write anything') as HTMLTextAreaElement
  fireEvent.change(box, { target: { value: 'Call the plumber' } })
  await press('Keep it')
  expect(screen.getByRole('alert').textContent).toBe('The disk is full.')
  expect(box.value).toBe('Call the plumber')
})

test('a task, a note and a planned time are made with the same area, and the item is then used', async () => {
  open([link('a', 'One', { area: 'professional' }), link('b', 'Two'), link('c', 'Three')])
  await press('Make a task', within(card('One')))
  const task = saved[0] as Entry
  expect(task).toMatchObject({ kind: 'task', area: 'professional' })
  expect(task.text).toContain('https://example.com/a')
  expect(last()).toMatchObject({ id: 'a', status: 'used', madeId: task.id, version: 2 })
  expect(last()).not.toHaveProperty('since')
  await press('Make a note', within(card('Two')))
  expect(saved[2]).toMatchObject({ kind: 'note' })
  await press('Plan a time', within(card('Three')))
  fireEvent.change(within(card('Three')).getByLabelText('Day'), { target: { value: '2026-12-20' } })
  fireEvent.change(within(card('Three')).getByLabelText('Time'), { target: { value: '07:15' } })
  await press('Plan it', within(card('Three')))
  expect(saved[4]).toMatchObject({ kind: 'schedule', day: '2026-12-20', time: '07:15' })
  expect(screen.getByRole('button', { name: 'New 0' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Used 3' })).toBeTruthy()
})

test('if the task is not saved, the item stays new', async () => {
  open([link('a', 'One')])
  failAt = 1
  await press('Make a task', within(card('One')))
  expect(within(card('One')).getByRole('alert').textContent).toBe('The disk is full.')
  expect(saved).toEqual([])
})

test('filed under a project it shows there; put away comes back', async () => {
  open([link('a', 'One'), link('b', 'Two')])
  await press('File under a project', within(card('One')))
  await press('File it', within(card('One')))
  expect(within(card('One')).getByRole('alert').textContent).toBe('Pick a project.')
  fireEvent.change(within(card('One')).getByLabelText('Project'), { target: { value: 'p1' } })
  await press('File it', within(card('One')))
  expect(last()).toMatchObject({ status: 'used', projectId: 'p1' })
  expect(within(screen.getByRole('region', { name: 'From the Inbox' })).getByRole('link', { name: /One/ })).toBeTruthy()
  await press('Put away', within(card('Two')))
  await press('Put away 1')
  await press('Back to New', within(card('Two')))
  expect(last()).toMatchObject({ id: 'b', status: 'new' })
})

test('a search result opens the right list', () => {
  open([link('a', 'One'), link('b', 'Two', {}), { ...link('c', 'Gone'), status: 'away' }], 'c')
  expect(card('Gone')).toBeTruthy()
  expect(screen.queryByRole('article', { name: 'One' })).toBeNull()
})
