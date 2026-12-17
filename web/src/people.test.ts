import { describe, expect, test } from 'vitest'
import { decodeAny, newDecision } from './decisions'
import { conflicts, daysSinceContact, dueForContact, lastContact, lastMet, newContact, newPerson, ratePerson, RATING_WORDS, ratingHistory, ratingOf, updatePerson } from './people'

const T = new Date('2026-12-15T10:00:00')
const ravi = newPerson({ name: 'Ravi', relation: 'Cousin', keepInTouchDays: 14, notes: '' }, new Date('2026-11-01T10:00:00'), 'ravi')
const met = (day: string, how: Parameters<typeof newContact>[0]['how'] = 'call') => newContact({ personId: 'ravi', day, how, note: '' }, T, `c-${day}`)

describe('the full record and the rating (owner 2026-12-17, D25 and D26)', () => {
  const read = (p: object, v: number) => decodeAny(new TextEncoder().encode(JSON.stringify(p)), 'ravi', v)

  test('the colour gives a starting number until one is set', () => {
    expect(RATING_WORDS).toHaveLength(11)
    expect(ratingOf(ravi)).toBeNull()
    const start = (colour: 'blue' | 'green' | 'orange' | 'red') => ratingOf(updatePerson(ravi, { colour }, T))
    expect([start('blue'), start('green'), start('orange'), start('red')].map((r) => r?.value)).toEqual([0, 3, 5, 10])
    const rated = ratePerson(updatePerson(ravi, { colour: 'red' }, T), 0, '', T)
    expect(ratingOf(rated)).toEqual({ value: 0, set: true })
  })

  test('history: only real changes, newest first, each with its own reason', () => {
    const a = ratePerson(ravi, 3, 'first', T)
    const b = updatePerson(a, { notes: 'x' }, T)
    const c = ratePerson(b, 7, '', T)
    expect('ratingWhy' in c).toBe(false)
    expect(ratingHistory([c, ravi, b, a], 'ravi').map((h) => [h.value, h.why])).toEqual([[7, undefined], [3, 'first']])
    expect(() => ratePerson(ravi, 11, '', T)).toThrow(/0 to 10/)
    expect(() => ratePerson(ravi, 2.5, '', T)).toThrow(/0 to 10/)
  })

  test('name, relation and how they know each other are edited and stored', () => {
    const a = updatePerson(ravi, { name: ' Ravi K ', relation: 'Friend', known: ' School ' }, T)
    expect(a).toMatchObject({ name: 'Ravi K', relation: 'Friend', known: 'School', version: 2 })
    expect(read(a, 2)).toEqual(a)
    expect('known' in updatePerson(a, { known: '' }, T)).toBe(false)
    expect(() => updatePerson(a, { name: ' ' }, T)).toThrow(/Give a name/)
    expect(read({ ...a, rating: 11 }, 2)).toBeNull()
    expect(read({ ...a, ratingWhy: 'no rating' }, 2)).toBeNull()
  })

  test('last met is not last contact', () => {
    const all = [met('2026-12-01', 'met'), met('2026-12-10')]
    expect([lastMet(ravi, all), lastContact(ravi, all)]).toEqual(['2026-12-01', '2026-12-10'])
  })
})

describe('keeping in touch', () => {
  test('last contact is the latest day logged', () => {
    expect(lastContact(ravi, [met('2026-12-01'), met('2026-12-10'), met('2026-11-20')])).toBe('2026-12-10')
    expect(lastContact(ravi, [])).toBeNull()
  })

  test('days since contact, and due once the chosen gap has passed', () => {
    expect(daysSinceContact(ravi, [met('2026-12-10')], T)).toBe(5)
    expect(dueForContact(ravi, [met('2026-12-10')], T)).toBe(false)
    expect(dueForContact(ravi, [met('2026-12-01')], T)).toBe(true)
  })

  test('never contacted: due once the gap has passed since adding them', () => {
    expect(dueForContact(ravi, [], T)).toBe(true)
    const fresh = newPerson({ name: 'Asha', relation: '', notes: '', keepInTouchDays: 30 }, new Date('2026-12-10T10:00:00'), 'asha')
    expect(dueForContact(fresh, [], T)).toBe(false)
  })

  test('without a chosen gap nobody is ever due', () => {
    const p = newPerson({ name: 'Old colleague', relation: '', notes: '' }, new Date('2020-01-01T00:00:00'), 'x')
    expect(dueForContact(p, [], T)).toBe(false)
  })

  test('notes change as new versions', () => {
    const u = updatePerson(ravi, { notes: 'Owes ₹5,000 since March' }, T)
    expect(u.version).toBe(2)
    expect(u.notes).toBe('Owes ₹5,000 since March')
  })
})

describe('the board holds him to decisions about people', () => {
  const dontLend = { ...newDecision({ area: 'personal', title: 'Do not lend Ravi money again', reason: 'Never repaid', coolingHours: 24, personId: 'ravi' }, new Date('2026-12-01T10:00:00'), 'd1') }

  test('helping someone a binding decision is about is named as a conflict', () => {
    expect(conflicts('ravi', 'helped', [dontLend], T).map((d) => d.id)).toEqual(['d1'])
  })

  test('ordinary contact is not a conflict, and nor is a decision still cooling', () => {
    expect(conflicts('ravi', 'call', [dontLend], T)).toEqual([])
    const cooling = newDecision({ area: 'personal', title: 'x', reason: '', coolingHours: 24, personId: 'ravi' }, new Date('2026-12-15T09:00:00'), 'd2')
    expect(conflicts('ravi', 'helped', [cooling], T)).toEqual([])
  })

  test('a contact against a decision keeps which decision and why', () => {
    const c = newContact({ personId: 'ravi', day: '2026-12-15', how: 'helped', note: 'Paid his hospital bill', againstDecision: 'd1', reason: 'Medical emergency' }, T, 'c9')
    expect(c).toMatchObject({ againstDecision: 'd1', reason: 'Medical emergency' })
    expect(() => newContact({ personId: 'ravi', day: '2026-12-15', how: 'helped', note: '', againstDecision: 'd1' }, T, 'c10')).toThrow()
  })
})

describe('stored form', () => {
  const bytes = (v: object) => new TextEncoder().encode(JSON.stringify(v))
  test('people, contacts and decisions about people read back; bad ones are refused', () => {
    expect(decodeAny(bytes(ravi), 'ravi', 1)).toEqual(ravi)
    const c = met('2026-12-10')
    expect(decodeAny(bytes(c), c.id, 1)).toEqual(c)
    const d = newDecision({ area: 'personal', title: 'x', reason: '', coolingHours: 24, personId: 'ravi' }, T, 'd5')
    expect(decodeAny(bytes(d), 'd5', 1)).toEqual(d)
    expect(decodeAny(bytes({ ...ravi, keepInTouchDays: -3 }), 'ravi', 1)).toBeNull()
    expect(decodeAny(bytes({ ...c, how: 'stalked' }), c.id, 1)).toBeNull()
    expect(decodeAny(bytes({ ...d, personId: 7 }), 'd5', 1)).toBeNull()
  })
})
