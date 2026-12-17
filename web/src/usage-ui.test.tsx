// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, expect, test } from 'vitest'
import type { BoardRecord } from './decisions'
import { UsagePart } from './screens/Usage'
import type { Usage, UsageLimit } from './usage'

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
afterEach(cleanup)

const day = (d: string, insta: number, maps: number): Usage => ({
  type: 'usage', id: d, version: 1, created: `${d}T23:59:00Z`, phone: 'a', day: d, minutes: insta + maps, pickups: 40,
  apps: [{ app: 'insta', name: 'Instagram', minutes: insta }, { app: 'maps', name: 'Maps', minutes: maps }],
})
const saved: BoardRecord[] = []
function Board({ usage }: { usage: Usage[] }) {
  const [limits, setLimits] = useState<UsageLimit[]>([])
  return <UsagePart usage={usage} limits={limits} now={new Date('2026-12-17T10:00:00')} onSave={async (r) => { saved.push(r); setLimits((xs) => [...xs, r as UsageLimit]) }} />
}
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

test('nothing counted yet: says where to turn it on', () => {
  render(<Board usage={[]} />)
  expect(screen.getByRole('heading', { name: 'No screen time yet' })).toBeTruthy()
  expect(screen.getByText(/Profile › What PRFC may read/)).toBeTruthy()
})

test('the week in words, and a limit made, broken, changed and taken off', async () => {
  saved.length = 0
  render(<Board usage={[day('2026-12-15', 30, 30), day('2026-12-16', 95, 25)]} />)
  const week = screen.getByRole('region', { name: 'Last 7 days' })
  expect(week.textContent).toContain('1 h 30 min')
  expect(week.textContent).toContain('40 unlocks')
  expect(screen.getByLabelText('Instagram: 2 h 5 min')).toBeTruthy()

  await press('Add a limit')
  await press('Save')
  expect(screen.getByRole('alert').textContent).toBe('Name the limit, like Social media.')
  type('Name', 'Social media')
  type('Minutes a day', '60')
  fireEvent.click(screen.getByLabelText('Instagram'))
  await press('Save')
  expect(saved[0]).toMatchObject({ type: 'usageLimit', name: 'Social media', minutes: 60, apps: [{ app: 'insta', name: 'Instagram' }] })
  const limits = screen.getByRole('region', { name: 'Limits' })
  expect(within(limits).getByText('35 min over').className).toBe('bad')
  expect(limits.textContent).toContain('over on 1 of 2 days')

  await press('Change Social media')
  type('Minutes a day', '100')
  await press('Save')
  expect(limits.textContent).toContain('1 h 35 min used on Wed')
  expect(within(limits).getByRole('progressbar').className).toBe('hbar warn')
  await press('Change Social media')
  await press('Take it off')
  expect(limits.textContent).toContain('No limits.')
})
