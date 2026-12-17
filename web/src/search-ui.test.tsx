// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { newPerson } from './people'
import { newEntry, type NewEntry } from './records'
import { SearchDialog, TabSearch } from './screens/Search'

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
})
afterEach(cleanup)

const now = new Date('2026-12-17T20:00:00')
let n = 0
const entry = (f: NewEntry) => newEntry(f, now, `e${++n}`)
const records = [
  entry({ area: 'both', kind: 'received', text: 'Salary advance', amount: 1500000, personId: 'ravi' }),
  entry({ area: 'professional', kind: 'task', text: 'Ask about the salary slip', label: 'Bank' }),
  entry({ area: 'professional', kind: 'task', text: 'Walk the dog' }),
  entry({ area: 'professional', kind: 'task', text: 'Talk to Sam' }),
  newPerson({ name: 'Ravi', relation: 'Cousin', notes: 'He keeps the fridge papers' }, now, 'ravi'),
]
const type = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })

function dialog(start = '') {
  const onGo = vi.fn()
  render(<SearchDialog records={records} now={now} start={start} onGo={onGo} onClose={() => {}} />)
  return onGo
}

test('everything: grouped by tab with counts, matches marked, detail, and open on its tab', () => {
  const onGo = dialog()
  expect(screen.queryByRole('region')).toBeNull()
  type('Search everything', 'salary')
  expect(screen.getByRole('status').textContent).toContain('2 found')
  const money = screen.getByRole('region', { name: 'Finance, 1 found' })
  expect(within(money).getByText('Salary', { selector: 'mark' })).toBeTruthy()
  fireEvent.click(within(screen.getByRole('region', { name: 'Tasks, 1 found' })).getByRole('button', { name: /salary slip/ }))
  expect(screen.getByRole('article', { name: 'Ask about the salary slip' }).textContent).toContain('LabelBank')
  fireEvent.click(screen.getByRole('button', { name: 'Open Tasks' }))
  expect(onGo.mock.calls[0][0]).toMatchObject({ tab: 'tasks', title: 'Ask about the salary slip' })
  fireEvent.click(screen.getByRole('button', { name: '‹ Results' }))
  expect(document.activeElement?.textContent).toContain('salary slip')
})

test('a misspelt word: what it shows is said, and the typed word can be kept', () => {
  dialog('slry')
  expect(screen.getByRole('status').textContent).toContain('Showing results for salary')
  fireEvent.click(screen.getByRole('button', { name: 'Search for “slry” instead' }))
  expect(screen.getByRole('status').textContent).toContain('Nothing found for “slry”')
  type('Search everything', 'qalk')
  expect(screen.getByText('Did you mean:')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'walk' }))
  expect(screen.getByRole('button', { name: /Walk the dog/ })).toBeTruthy()
})

test('why it was found is shown when the title does not say it', () => {
  dialog('fridge')
  expect(screen.getByRole('button', { name: /Ravi/ }).textContent).toContain('Notes: He keeps the fridge papers')
})

test('on a tab: only that tab, the screen stays behind with what was half typed, and search everywhere', () => {
  const onEverywhere = vi.fn()
  const { container } = render(
    <TabSearch tab="tasks" records={records} now={now} onGo={() => {}} onEverywhere={onEverywhere}>
      <input aria-label="New task" />
    </TabSearch>,
  )
  type('New task', 'half typed')
  type('Search Tasks', 'advance')
  expect(screen.getByRole('status').textContent).toContain('Nothing found for “advance” in Tasks')
  expect(container.querySelector<HTMLElement>('[hidden]')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Search everywhere' }))
  expect(onEverywhere).toHaveBeenCalledWith('advance')
  fireEvent.click(screen.getByRole('button', { name: 'Clear the search' }))
  expect(container.querySelector('[hidden]')).toBeNull()
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'New task' }).value).toBe('half typed')
})

test('a screen without a list has no box', () => {
  render(<TabSearch records={records} now={now} onGo={() => {}} onEverywhere={() => {}}><p>Today</p></TabSearch>)
  expect(screen.queryByRole('textbox')).toBeNull()
})

test('what is typed is never offered to the browser: no spelling help, no autocomplete', () => {
  dialog()
  const box = screen.getByRole('textbox', { name: 'Search everything' })
  expect([box.getAttribute('spellcheck'), box.getAttribute('autocomplete')]).toEqual(['false', 'off'])
})
