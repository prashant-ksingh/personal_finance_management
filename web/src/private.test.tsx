// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { newDecision, type BoardRecord } from './decisions'
import { oneOfEveryKind } from './every-kind.test-data'
import type { FileMeta } from './files'
import { withoutPrivate } from './private'
import { newEntry, type Area, type Entry } from './records'
import { ShowPrivateDialog } from './screens/Private'

beforeAll(() => { HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true } })
afterEach(cleanup)
const now = new Date(2026, 11, 17, 9)
const spend = (id: string, area: Area): Entry => newEntry({ area, kind: 'spend', text: id, amount: 100, category: 'food' }, now, id)
const bill = (id: string, more: Partial<FileMeta>): FileMeta => ({ type: 'file', id, version: 1, created: now.toISOString(), kind: 'bill', name: id, mime: 'image/png', size: 1, chunks: 1, sha256: '', day: '2026-12-17', ...more })

test('personal is hidden, work and both stay; papers and points follow their own thing', () => {
  const all: BoardRecord[] = [
    spend('mine', 'personal'), spend('office', 'professional'), spend('home', 'both'),
    newDecision({ area: 'personal', title: 'Own', reason: '', coolingHours: 24 }, now, 'd1'), { type: 'point', id: 'p1', version: 1, created: now.toISOString(), decisionId: 'd1', text: 'x' },
    bill('of-mine', { spendId: 'mine' }), bill('of-office', { spendId: 'office' }), bill('alone', {}), bill('bank', { kind: 'statement' }),
  ]
  const { shown, hidden } = withoutPrivate(all)
  expect(shown.map((r) => r.id)).toEqual(['office', 'home', 'of-office'])
  expect(hidden).toBe(6)
})

test('the newest version decides, for the older ones too', () => {
  const first = spend('s', 'personal')
  expect(withoutPrivate([first, { ...first, version: 2, area: 'professional' }]).shown).toHaveLength(2)
  expect(withoutPrivate([{ ...first, area: 'professional' }, { ...first, version: 2 }])).toEqual({ shown: [], hidden: 1 })
})

test('of every kind of record, no people, health, food, habit, phone use or review is left', async () => {
  const all = await oneOfEveryKind(now)
  const left = new Set(withoutPrivate(all).shown.map((r) => ('type' in r ? r.type : 'entry')))
  for (const t of ['person', 'contact', 'health', 'healthTarget', 'habit', 'habitTick', 'portion', 'meal', 'grocery', 'mealPlan', 'planner', 'usage', 'usageLimit', 'review']) expect(left.has(t as never), t).toBe(false)
  expect(left.has('profile')).toBe(true)
  for (const r of withoutPrivate(all).shown) expect('area' in r && r.area === 'personal').toBe(false)
})

test('only the right password shows them', async () => {
  const onShown = vi.fn()
  const check = vi.fn(async (p: string) => { if (p !== 'right') throw new Error('wrong') })
  render(<ShowPrivateDialog check={check} onShown={onShown} onClose={() => {}} />)
  const type = (v: string) => { fireEvent.change(screen.getByLabelText('Board password'), { target: { value: v } }); fireEvent.click(screen.getByRole('button', { name: 'Show' })) }
  type('wrong')
  await screen.findByText("That password doesn't open this board.")
  expect(onShown).not.toHaveBeenCalled()
  type('right')
  await waitFor(() => expect(onShown).toHaveBeenCalled())
})
