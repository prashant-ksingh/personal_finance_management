import { describe, expect, test } from 'vitest'
import { decodeEntry, encodeEntry, newEntry, type Entry } from './records'
import { decodePerson, newPerson, overPersonLimit, personHistory, personMoney, updatePerson, PERSON_COLOURS } from './people'

const now = new Date('2026-12-16T04:00:00Z')
const ravi = newPerson({ name: 'Ravi', relation: 'friend', notes: '' }, now, 'p-ravi')
const gave = (id: string, day: string, amount: number, text = 'lunch'): Entry =>
  newEntry({ area: 'personal', kind: 'spend', text, amount, category: 'family', day, personId: 'p-ravi' }, now, id)
const got = (id: string, day: string, amount: number): Entry =>
  newEntry({ area: 'personal', kind: 'received', text: 'paid back', amount, day, personId: 'p-ravi' }, now, id)

describe('colour and monthly limit', () => {
  test('four colours: red harmful, orange careful, green good, blue priority', () => {
    expect(Object.keys(PERSON_COLOURS)).toEqual(['red', 'orange', 'green', 'blue'])
  })
  test('set by a new version, read back', () => {
    const p = updatePerson(ravi, { colour: 'orange', monthlyLimit: 200000 }, now)
    expect(p.version).toBe(2)
    expect(decodePerson(JSON.parse(JSON.stringify(p)))).toMatchObject({ colour: 'orange', monthlyLimit: 200000 })
  })
  test('a limit of zero is allowed (spend nothing); negative or wrong colours are not', () => {
    expect(updatePerson(ravi, { monthlyLimit: 0 }, now).monthlyLimit).toBe(0)
    expect(() => updatePerson(ravi, { monthlyLimit: -1 }, now)).toThrow()
    expect(decodePerson({ ...ravi, colour: 'pink' })).toBeNull()
    expect(decodePerson({ ...ravi, monthlyLimit: 1.5 })).toBeNull()
  })
  test('clearing the limit removes it', () => {
    const p = updatePerson(updatePerson(ravi, { monthlyLimit: 500 }, now), { monthlyLimit: undefined }, now)
    expect('monthlyLimit' in p).toBe(false)
  })
})

describe('money with a person', () => {
  const list = [gave('s1', '2026-12-11', 150000), got('r1', '2026-12-04', 90000), gave('s2', '2026-11-20', 300000), got('r2', '2026-11-28', 100000)]
  test('a spend or money received can name a person; it survives the stored form', () => {
    const back = decodeEntry(encodeEntry(list[1]), 'r1', 1)
    expect(back).toMatchObject({ kind: 'received', personId: 'p-ravi', amount: 90000 })
  })
  test('money received needs an amount; a person only when there is one (D36)', () => {
    const salary = newEntry({ area: 'personal', kind: 'received', text: 'Salary', amount: 100, notes: ' December ' }, now, 'x')
    expect(salary).toMatchObject({ text: 'Salary', amount: 100, notes: 'December' })
    expect(decodeEntry(encodeEntry(salary), 'x', 1)).toEqual(salary)
    expect(() => newEntry({ area: 'personal', kind: 'received', text: 'Salary', amount: 0 }, now, 'x')).toThrow()
    expect(() => newEntry({ area: 'personal', kind: 'received', text: 'x', personId: 'p' }, now, 'x')).toThrow()
  })
  test('a person is only named on money', () => {
    expect(() => newEntry({ area: 'personal', kind: 'note', text: 'x', personId: 'p' }, now, 'x')).toThrow()
  })
  test('totals: all time and this month', () => {
    expect(personMoney(list, 'p-ravi', '2026-12')).toEqual({ gave: 450000, got: 190000, monthGave: 150000, monthGot: 90000 })
  })
  test('history newest first, other people left out', () => {
    const other = newEntry({ area: 'personal', kind: 'spend', text: 'x', amount: 1, category: 'food', day: '2026-12-15', personId: 'p-didi' }, now, 'o')
    expect(personHistory([...list, other], 'p-ravi').map((e) => e.id)).toEqual(['s1', 'r1', 'r2', 's2'])
  })
  test('over the limit by how much; no limit means never over', () => {
    const p = updatePerson(ravi, { monthlyLimit: 200000 }, now)
    expect(overPersonLimit(p, list, '2026-12', 100000)).toBe(50000)
    expect(overPersonLimit(p, list, '2026-12', 40000)).toBe(0)
    expect(overPersonLimit(ravi, list, '2026-12', 9_999_999)).toBe(0)
  })
})
