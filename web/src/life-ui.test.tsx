// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import type { BoardRecord } from './decisions'
import { newLimit } from './finance'
import type { HealthLog, HealthTarget } from './health'
import { currentPlanner, type Grocery, type Habit, type HabitTick, type Meal, type MealPlan, type Planner, type Portion } from './life'
import type { Entry } from './records'
import { Health } from './screens/Health'

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
  Element.prototype.scrollIntoView ??= () => {}
})
afterEach(cleanup)

const saved: BoardRecord[] = []
let fail = false
function Board({ start }: { start: BoardRecord[] }) {
  const [all, setAll] = useState(start)
  const of = <T extends BoardRecord>(type: string) => all.filter((r) => 'type' in r && r.type === type) as T[]
  return (
    <Health logs={of<HealthLog>('health')} targets={of<HealthTarget>('healthTarget')} now={new Date()} onStore={vi.fn()} onShow={vi.fn()} usage={{ usage: [], limits: [] }}
      onSave={async (r) => { if (fail) throw new Error('The disk is full.'); saved.push(r); setAll((xs) => [...xs, r]) }}
      life={{
        habits: of<Habit>('habit'), ticks: of<HabitTick>('habitTick'), portions: of<Portion>('portion'), meals: of<Meal>('meal'), groceries: of<Grocery>('grocery'), plans: of<MealPlan>('mealPlan'),
        planner: currentPlanner(of<Planner>('planner')), entries: all.filter((r): r is Entry => !('type' in r)), limits: all.filter((r) => 'type' in r && r.type === 'limit') as never, photos: [],
      }} />
  )
}
function open(start: BoardRecord[] = []) {
  saved.length = 0
  fail = false
  render(<Board start={start} />)
}
const press = async (name: string | RegExp, where = screen as Pick<typeof screen, 'getByRole'>) => { await act(async () => { fireEvent.click(where.getByRole('button', { name })) }) }
const part = (name: string) => press(name, within(screen.getByRole('navigation', { name: 'Parts of Health' })))
const type = (label: string | RegExp, value: string, where = screen as Pick<typeof screen, 'getByLabelText'>) => fireEvent.change(where.getByLabelText(label), { target: { value } })
const card = (name: string) => screen.getByRole('region', { name })

test('water works with no setup, in ml and litres, and the last one can be taken back', async () => {
  open()
  const water = card('Water today')
  expect(water.textContent).toContain('0 ml of 2 L')
  expect(water.textContent).not.toMatch(/glass/i)
  await press('+250 ml')
  await press('+500 ml')
  expect(water.textContent).toContain('750 ml of 2 L')
  await press('Undo 500 ml')
  expect(water.textContent).toContain('250 ml of 2 L')
  type('Another amount (ml)', 'abc')
  await press('Add water')
  expect(within(water).getByRole('alert').textContent).toContain('Water: enter 1 to 10,000 ml.')
  type('Another amount (ml)', '800')
  await press('Add water')
  expect(water.textContent).toContain('1.05 L of 2 L')
})

test('my own bottle: added where it is used, one tap adds its exact amount, a later change keeps the old entry', async () => {
  open()
  await press('Customise water')
  const dialog = () => screen.getByRole('dialog', { name: 'My bottles and mugs' })
  type('Name', 'Green tin bottle', within(dialog()))
  type('Holds (ml)', '750', within(dialog()))
  await press('Add it', within(dialog()))
  await press('Close', within(dialog()))
  await press('Green tin bottle · 750 ml')
  expect(card('Water today').textContent).toContain('750 ml of 2 L')
  await press('Customise water')
  await press('Edit Green tin bottle', within(dialog()))
  type('Holds (ml)', '900', within(dialog()))
  await press('Save the change', within(dialog()))
  expect(card('Water today').textContent).toContain('750 ml of 2 L')
  await press('Hide Green tin bottle', within(dialog()))
  await press('Close', within(dialog()))
  expect(screen.queryByRole('button', { name: /Green tin bottle/ })).toBeNull()
})

test('mood: a face and a word', async () => {
  open()
  type('A word about it (optional)', 'Calm')
  await press('Good')
  expect(card('Mood now').textContent).toContain('Last today: Good, Calm')
})

test('habits: an idea, a tick that can be taken back, a challenge, a slip', async () => {
  open()
  await part('Habits')
  await press('Make the bed')
  await press('Add habit')
  await press('Early to bed')
  await press('Add habit')
  await press('No sugar')
  await press('Add habit')
  const morning = card('Morning routine')
  await act(async () => { fireEvent.click(within(morning).getByRole('checkbox', { name: 'Make the bed' })) })
  expect(morning.textContent).toContain('1 day in a row')
  await act(async () => { fireEvent.click(within(morning).getByRole('checkbox', { name: 'Make the bed' })) })
  expect(morning.textContent).toContain('Not started')
  const any = card('Any time')
  expect(any.textContent).toContain('Level 1 · day 1 of 7 · 0 done')
  await press('I slipped: No sugar')
  await press('Undo the slip: No sugar')
  expect(saved.filter((r) => 'type' in r && r.type === 'habitTick').map((r) => (r as HabitTick).done)).toEqual([true, false, false, true])
  await press('Edit Make the bed')
  await press('Put it away')
  expect(screen.queryByRole('region', { name: 'Morning routine' })).toBeNull()
  await press('Bring back Make the bed')
  expect(card('Morning routine')).toBeTruthy()
})

test('food: a common food in another amount, and its cost once in Money', async () => {
  open([newLimit('food', 10000, new Date(), 'l1')])
  await part('Food')
  await press('Lunch')
  await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: / · \d+ (g|ml|pieces?)$/, hidden: true })[0]) })
  const what = (screen.getByLabelText('What') as HTMLInputElement).value
  const protein = Number((screen.getByLabelText('Protein, g (optional)') as HTMLInputElement).value)
  const amount = Number((screen.getByLabelText('How much (optional)') as HTMLInputElement).value)
  type('How much (optional)', String(amount * 2))
  expect(Number((screen.getByLabelText('Protein, g (optional)') as HTMLInputElement).value)).toBeCloseTo(protein * 2, 1)
  type('Where', 'outside')
  type('Cost, ₹ (optional)', '250')
  await press('Add food')
  expect(screen.getByRole('alert').textContent).toContain('Was the spend necessary?')
  type('Necessary?', 'yes')
  await press('Add food')
  expect(screen.getByRole('alert').textContent).toContain('breaks a limit')
  expect(saved).toEqual([]) // nothing half-saved
  type(/Why spend it\?/, 'Client lunch')
  await press('Add food')
  expect(saved).toHaveLength(2)
  const [spend, meal] = saved as [Entry, Meal]
  expect(spend).toMatchObject({ kind: 'spend', category: 'food', amount: 25000, text: what, necessary: true, overReason: 'Client lunch' })
  expect(meal).toMatchObject({ meal: 'lunch', place: 'outside', spendId: spend.id, amount: amount * 2 })
  const today = card('Food today')
  expect(today.textContent).toContain('protein of 60 g')
  expect(today.textContent).toContain('₹250')
  await press(`Edit ${what}`)
  type('What', 'Something else')
  await press('Save the change')
  expect(saved.at(-1)).toMatchObject({ id: meal.id, version: 2, text: 'Something else', spendId: spend.id })
  await press('Remove Something else')
  await press('Remove the food')
  expect(card('Food today').textContent).toContain('Nothing written for this day.')
})

test('groceries and the week: to buy, got, cleared; a planned meal is kept on leaving the box', async () => {
  open()
  await part('Groceries & meals')
  await press('Add')
  expect(screen.getByRole('alert').textContent).toBe('Write what to buy.')
  type('What to buy', 'Milk')
  type('How much (optional)', '2 L')
  await press('Add')
  const list = card('Groceries')
  expect(list.textContent).toContain('1 to buy')
  await act(async () => { fireEvent.click(within(list).getByRole('checkbox')) })
  expect(list.textContent).toContain('0 to buy')
  await press('Clear what I got')
  expect(within(list).queryByRole('checkbox')).toBeNull()
  const box = screen.getAllByRole('textbox', { name: /^Dinner, / })[0]
  fireEvent.change(box, { target: { value: 'Khichdi' } })
  await act(async () => { fireEvent.blur(box) })
  expect(saved.at(-1)).toMatchObject({ type: 'mealPlan', meal: 'dinner', text: 'Khichdi' })
  expect((screen.getAllByRole('textbox', { name: /^Dinner, / })[0] as HTMLInputElement).value).toBe('Khichdi')
})

test('the planner: groceries off, an own part on; cancel changes nothing; back to basic', async () => {
  open()
  const dialog = () => screen.getByRole('dialog', { name: 'Customise your planner' })
  const box = (name: string) => within(dialog()).getByRole('checkbox', { name })
  await press('Customise your planner')
  fireEvent.click(box('Water'))
  await press('Cancel', within(dialog()))
  expect(saved).toEqual([])
  expect(card('Water today')).toBeTruthy()
  await press('Customise your planner')
  for (const x of ['Water', 'Groceries', 'Meals for the week']) fireEvent.click(box(x))
  type('A new part', 'Gym log', within(dialog()))
  await press('Add part', within(dialog()))
  await press('Save', within(dialog()))
  expect(screen.queryByRole('region', { name: 'Water today' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Groceries & meals' })).toBeNull()
  await part('Habits')
  type('Name', 'Squats')
  type('Group', 'part:Gym log')
  await press('Add habit')
  expect(card('Gym log').textContent).toContain('Squats')
  await press('Customise your planner')
  await press('Back to basic', within(dialog()))
  await press('Save', within(dialog()))
  expect(card('Any time').textContent).toContain('Squats') // not lost
})

test('a save that fails is said in words', async () => {
  open()
  fail = true
  await press('+250 ml')
  expect(within(card('Water today')).getByRole('alert').textContent).toBe('The disk is full.')
})
