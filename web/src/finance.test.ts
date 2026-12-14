import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { byCategory, currentLimits, necessity, newLimit, overLimits, type Limit } from './finance'
import { decodeEntry, encodeEntry, newEntry, type Entry, type NewEntry } from './records'

const T = new Date('2026-12-15T12:00:00')
let n = 0
const spend = (amount: number, category: NonNullable<NewEntry['category']>, extra: Partial<NewEntry> = {}, when = T): Entry =>
  newEntry({ area: 'personal', kind: 'spend', text: 'x', amount, category, necessary: true, ...extra }, when, `s${++n}`)
const budget = (amount: number) => newEntry({ area: 'personal', kind: 'budget', text: 'Monthly budget', amount }, T, `b${++n}`)

describe('limits', () => {
  test('the newest limit per category counts', () => {
    const limits: Limit[] = [
      newLimit('food', 500000, new Date('2026-12-01T09:00:00'), 'l1'),
      newLimit('food', 600000, new Date('2026-12-05T09:00:00'), 'l2'),
      newLimit('transport', 200000, T, 'l3'),
    ]
    expect(currentLimits(limits)).toEqual({ food: 600000, transport: 200000 })
  })

  test('spending is summed by category for the month only', () => {
    const entries = [spend(10000, 'food'), spend(5000, 'food'), spend(7000, 'transport'), spend(99999, 'food', {}, new Date('2026-11-30T12:00:00'))]
    expect(byCategory(entries, '2026-12')).toEqual({ food: 15000, transport: 7000 })
  })
})

describe('the board pushes back', () => {
  const limits = [newLimit('food', 20000, T, 'l1')]

  test('a spend within every limit passes quietly', () => {
    expect(overLimits([spend(15000, 'food')], limits, '2026-12', { category: 'food', amount: 5000 })).toEqual([])
  })

  test('a spend that breaks the category limit is named, with by how much', () => {
    expect(overLimits([spend(15000, 'food')], limits, '2026-12', { category: 'food', amount: 6000 })).toEqual(['Over the Food limit by ₹10.'])
  })

  test('a spend that breaks the monthly budget is named too', () => {
    const entries = [budget(100000), spend(95000, 'transport')]
    expect(overLimits(entries, [], '2026-12', { category: 'shopping', amount: 10000 })).toEqual(['Over the monthly budget by ₹50.'])
  })

  test('already over: every further spend is still named', () => {
    expect(overLimits([spend(25000, 'food')], limits, '2026-12', { category: 'food', amount: 100 })).toEqual(['Over the Food limit by ₹51.'])
  })
})

describe('necessity', () => {
  test('splits the month into necessary, not necessary and not answered', () => {
    const entries = [spend(100, 'food', { necessary: true }), spend(200, 'shopping', { necessary: false }), spend(300, 'other', { necessary: undefined })]
    expect(necessity(entries, '2026-12')).toEqual({ necessary: 100, notNecessary: 200, unanswered: 300 })
  })
})

describe('stored form', () => {
  test('spends keep their category, necessity, importance and over-limit reason', () => {
    const e = spend(5000, 'family', { necessary: false, important: true, overReason: 'Sister’s fees were due' })
    expect(decodeEntry(encodeEntry(e), e.id, 1)).toEqual(e)
  })

  test('an unknown category is refused', () => {
    const e = { ...spend(5000, 'food'), category: 'gambling' }
    expect(decodeEntry(encodeEntry(e as Entry), e.id, 1)).toBeNull()
  })

  test('limits read back as themselves; bad ones are refused', () => {
    const l = newLimit('health', 300000, T, 'l9')
    const bytes = (v: object) => new TextEncoder().encode(JSON.stringify(v))
    expect(decodeAny(bytes(l), 'l9', 1)).toEqual(l)
    expect(decodeAny(bytes({ ...l, amount: -1 }), 'l9', 1)).toBeNull()
    expect(decodeAny(bytes({ ...l, category: 'casino' }), 'l9', 1)).toBeNull()
  })
})
