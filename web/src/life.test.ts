import { describe, expect, test } from 'vitest'
import { decodeAny, type BoardRecord } from './decisions'
import foods from './foods.json'
import cases from './habit-cases.json'
import { currentLogs, newHealthLog, removeLog, weekSummary } from './health'
import {
  changeGrocery, changeHabit, changeMeal, changePortion, foodToday, FOODS, groceryList, habitState, newGrocery, newHabit, newMeal, newPlan, newPortion, newTick,
  BASIC_PLANNER, changePlanner, currentPlanner, decodeLife, habitGroups, planFor, portionsFor, scaled, waterToday, type HabitMode, type HabitTick,
} from './life'

const now = new Date('2026-12-17T10:00:00')
const later = (min: number) => new Date(now.getTime() + min * 60_000)
let n = 0
const id = () => `id-${++n}`
const back = (r: BoardRecord) => decodeAny(new TextEncoder().encode(JSON.stringify(r)), r.id, r.version)

describe('habits, the cases shared with the phone', () => {
  test.each(cases.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const h = newHabit({ name: 'X', mode: c.mode as HabitMode, start: c.start, days: c.days as 7 | undefined, area: 'personal' }, now, 'h')
    const ticks: HabitTick[] = c.ticks.map(([day, done], i) => newTick('h', day as string, done as boolean, later(i), id()))
    const s = habitState(h, [...ticks, newTick('other', c.today, true, now, id())], c.today)
    expect(s).toEqual({ doneToday: c.doneToday, run: c.run, best: c.best, ...(c.level ? { level: c.level, day: c.day, count: c.count, state: c.state } : {}), ...(c.next ? { next: c.next } : {}) })
  })
})

test('water: exact amounts, the day only, and taken back', () => {
  const log = (value: number, day = '2026-12-17') => newHealthLog({ kind: 'water', day, value, note: '' }, now, id())
  const [a, b] = [log(250), log(750)]
  expect(waterToday([a, b, log(500, '2026-12-16')], [], '2026-12-17')).toEqual({ ml: 1000, goal: 2000 })
  const gone = removeLog(b, later(1))
  expect(waterToday([a, b, gone], [], '2026-12-17').ml).toBe(250)
  expect(currentLogs([a, gone, b])).toEqual([a])
  expect(weekSummary([a, b, gone], now).workouts).toBe(0)
  expect(back(gone)).toEqual(gone)
  expect(() => log(0)).toThrow()
  expect(() => log(10_001)).toThrow()
})

test('mood is 1 to 5, with a word', () => {
  expect(back(newHealthLog({ kind: 'mood', day: '2026-12-17', value: 4, note: 'calm' }, now, 'm'))).toMatchObject({ value: 4, note: 'calm' })
  expect(() => newHealthLog({ kind: 'mood', day: '2026-12-17', value: 6, note: '' }, now, id())).toThrow()
})

test('my portions: nothing is needed to begin; a new one shows; renaming one keeps old entries', () => {
  expect(portionsFor([], 'water')).toEqual([])
  const bottle = newPortion({ use: 'water', name: 'Green tin bottle', amount: 750, unit: 'ml', icon: '🟢' }, now, 'p1')
  const mug = newPortion({ use: 'water', name: 'Office mug', amount: 300, unit: 'ml' }, later(1), 'p2')
  expect(portionsFor([bottle, mug], 'water').map((p) => p.name)).toEqual(['Green tin bottle', 'Office mug'])
  const drink = newHealthLog({ kind: 'water', day: '2026-12-17', value: bottle.amount, note: bottle.name }, now, id())
  const renamed = changePortion(bottle, { name: 'Steel bottle', amount: 900 }, later(2))
  expect(drink).toMatchObject({ value: 750, note: 'Green tin bottle' })
  expect(portionsFor([bottle, mug, renamed], 'water')[0]).toMatchObject({ name: 'Steel bottle', amount: 900 })
  expect(portionsFor([bottle, mug, renamed, changePortion(mug, { hidden: true }, later(3))], 'water')).toHaveLength(1)
  expect(portionsFor([bottle, changePortion(bottle, { order: 2e13 }, later(4)), mug], 'water').map((p) => p.id)).toEqual(['p2', 'p1'])
  expect(() => newPortion({ use: 'water', name: 'Cup', amount: 100, unit: 'g' }, now, id())).toThrow('Water is measured in ml.')
})

test('food: a portion scales; the day adds up; the goal is 60 g until it is changed', () => {
  expect(FOODS).toEqual(foods)
  const egg = FOODS.find((f) => f.name === 'Egg')!
  expect(scaled(egg, 2)).toEqual({ amount: 2, unit: 'pieces', protein: 12, kcal: 150 })
  expect(scaled(FOODS[0], 100)).toEqual({ amount: 100, unit: 'g', protein: 6, kcal: 100 })
  const meal = (text: string, protein?: number, day = '2026-12-17') => newMeal({ day, meal: 'lunch', text, place: 'home', area: 'personal', protein, kcal: protein && protein * 10 }, now, id())
  const [a, b] = [meal('Dal', 9), meal('Something', undefined)]
  expect(foodToday([a, b, meal('Yesterday', 50, '2026-12-16')], [], '2026-12-17')).toMatchObject({ protein: 9, kcal: 90, goal: 60 })
  const gone = changeMeal(a, { removed: true }, later(1))
  expect(foodToday([a, gone, b], [], '2026-12-17').meals.map((m) => m.text)).toEqual(['Something'])
})

test('groceries: open first, got ones after, removed ones gone', () => {
  const [milk, rice, soap] = ['Milk', 'Rice', 'Soap'].map((t, i) => newGrocery(t, i ? '' : '2 L', later(i), id()))
  const list = groceryList([milk, rice, soap, changeGrocery(milk, { got: true }, later(5)), changeGrocery(soap, { removed: true }, later(6))])
  expect(list.map((g) => [g.text, g.got])).toEqual([['Rice', false], ['Milk', true]])
})

test('meal plan: the last word for a day and meal counts; an empty one clears it', () => {
  const p = (text: string, m: number) => newPlan('2026-12-18', 'dinner', text, later(m), id())
  expect(planFor([p('Pasta', 0), p('Khichdi', 1)], '2026-12-18', 'dinner')).toBe('Khichdi')
  expect(planFor([p('Pasta', 0), p('', 1)], '2026-12-18', 'dinner')).toBe('')
  expect(planFor([p('Pasta', 0)], '2026-12-18', 'lunch')).toBe('')
})

test('every new kind reads back as it was written, and nonsense is refused', () => {
  const habit = newHabit({ name: 'No sugar', mode: 'without', start: '2026-12-17', area: 'both' }, now, id())
  const all: BoardRecord[] = [
    habit, changeHabit(habit, { status: 'archived' }, later(1)), newTick(habit.id, '2026-12-17', false, now, id()),
    newPortion({ use: 'food', name: 'Hostel thali', amount: 1, unit: 'pieces', protein: 22, kcal: 700 }, now, id()),
    newMeal({ day: '2026-12-17', meal: 'dinner', text: 'Thali', place: 'outside', area: 'personal', amount: 1, unit: 'pieces', protein: 22, kcal: 700, spendId: 's1', photoId: 'f1', note: 'With Ravi' }, now, id()),
    newGrocery('Milk', '2 L', now, id()), newPlan('2026-12-18', 'lunch', 'Rajma', now, id()),
  ]
  for (const r of all) {
    expect(back(r)).toEqual(r)
    for (const k of Object.keys(r).filter((k) => !['id', 'version', 'created', 'type'].includes(k)))
      expect(back({ ...r, [k]: { bad: 1 } } as unknown as BoardRecord), `${'type' in r && r.type}.${k}`).toBeNull()
  }
})

test('plain words when something is missing', () => {
  expect(() => newHabit({ name: ' ', mode: 'daily', start: '2026-12-17', area: 'both' }, now, id())).toThrow('Name it first.')
  expect(() => newHabit({ name: 'Run', mode: 'challenge', start: '2026-12-17', area: 'both' }, now, id())).toThrow('Pick 7, 14, 21 or 30 days.')
  expect(() => newMeal({ day: '2026-12-17', meal: 'lunch', text: '', place: 'home', area: 'both' }, now, id())).toThrow('Write what you ate.')
  expect(() => newGrocery('', '', now, id())).toThrow('Write what to buy.')
})

describe('the planner', () => {
  const at = new Date('2026-12-17T10:00:00')
  const made = (name: string, more: Partial<Parameters<typeof newHabit>[0]> = {}) => newHabit({ name, mode: 'daily', start: '2026-12-17', area: 'personal', ...more }, at, `id-${name}`)

  test('works with no setup; parts are switched off and back to basic', () => {
    expect(currentPlanner([])).toBe(BASIC_PLANNER)
    const p = changePlanner(BASIC_PLANNER, { off: ['groceries', 'study'], own: [' Gym log '] }, at)
    expect([p.version, p.off, p.own]).toEqual([1, ['study', 'groceries'], ['Gym log']])
    const back = changePlanner(p, BASIC_PLANNER, at)
    expect(currentPlanner([back, p])).toEqual({ ...BASIC_PLANNER, version: 2, created: at.toISOString() })
    expect(decodeLife(p as unknown as Record<string, unknown>, 1)).toEqual(p)
    expect(decodeLife({ ...p, id: 'x' }, 1)).toBeNull()
    expect(decodeLife({ ...p, off: ['money'] }, 1)).toBeNull()
  })

  test('own parts need a name of their own', () => {
    expect(() => changePlanner(BASIC_PLANNER, { off: [], own: [''] }, at)).toThrow('Name it first.')
    expect(() => changePlanner(BASIC_PLANNER, { off: [], own: ['Gym', 'gym'] }, at)).toThrow('there already')
    expect(() => changePlanner(BASIC_PLANNER, { off: [], own: ['study AND reading'] }, at)).toThrow('there already')
    expect(() => changePlanner(BASIC_PLANNER, { off: [], own: Array.from({ length: 11 }, (_, i) => `P${i}`) }, at)).toThrow('Up to 10')
  })

  test('a habit is never lost when its group is switched off', () => {
    const habits = [made('Bed', { when: 'morning' }), made('Walk'), made('Squats', { part: 'Gym log' }), made('Maths', { part: 'Study and reading' })]
    const names = (p = BASIC_PLANNER) => habitGroups(habits, p).map((g) => `${g.title}: ${g.habits.map((h) => h.name).join(', ')}`)
    expect(names()).toEqual(['Morning routine: Bed', 'Any time: Walk, Squats, Maths', 'Night routine: '])
    expect(names({ ...BASIC_PLANNER, off: ['routines'], own: ['Gym log'] })).toEqual(['Any time: Bed, Walk', 'Study and reading: Maths', 'Gym log: Squats'])
    expect(habitGroups([changeHabit(habits[1], { status: 'archived' }, at), ...habits], BASIC_PLANNER)[1].habits.map((h) => h.name)).toEqual(['Squats', 'Maths'])
  })
})
