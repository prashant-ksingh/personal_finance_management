import { describe, expect, test } from 'vitest'
import {
  allowed,
  amendBylaw,
  becameBylaw,
  bindingAt,
  canEditBylaws,
  change,
  complete,
  decodeAny,
  inForce,
  markReview,
  newBylaw,
  newDecision,
  newPoint,
  overturn,
  place,
  repealBylaw,
  sectionOf,
  statusOf,
  waitingForBylaws,
  withdraw,
  type Decision,
} from './decisions'
import { encodeEntry, newEntry } from './records'

const T0 = new Date('2026-12-15T20:00:00')
const hours = (h: number) => new Date(T0.getTime() + h * 3_600_000)
const day = { now: T0, inEveningReview: false }
const evening = (h: number) => ({ now: hours(h), inEveningReview: true })

const make = (over: Partial<Parameters<typeof newDecision>[0]> = {}) =>
  newDecision({ area: 'personal', title: 'No lending money this month', reason: 'Savings goal', coolingHours: 24, ...over }, T0, 'd-1')

describe('where a decision is (owner 2026-12-17, D24)', () => {
  const read = (d: object, v: number) => decodeAny(new TextEncoder().encode(JSON.stringify(d)), 'd-1', v)

  test('pending, locked, for review, in place, closed', () => {
    const d = make()
    expect(sectionOf(d, hours(1))).toBe('pending')
    expect(sectionOf(d, hours(25))).toBe('locked')
    const r = markReview(d, true, hours(25))
    expect(sectionOf(r, hours(26))).toBe('review')
    expect(sectionOf(markReview(r, false, hours(26)), hours(26))).toBe('locked')
    const p = place(r, 'implemented', '2027-01-01', hours(26))
    expect([sectionOf(p, hours(26)), statusOf(p, hours(26)), p.review]).toEqual(['placed', 'binding', undefined])
    expect(sectionOf(markReview(p, true, hours(27)), hours(27))).toBe('review')
    expect(sectionOf(overturn(p, 'Changed our mind', evening(27)), hours(27))).toBe('closed')
  })

  test('refused while cooling, when closed, without a day, and once it is a bylaw', () => {
    const d = make()
    expect(() => place(d, 'bylaw', '2027-01-01', hours(1))).toThrow(/cooling/)
    expect(() => markReview(d, true, hours(1))).toThrow(/cooling/)
    expect(() => place(withdraw(d, hours(1)), 'bylaw', '2027-01-01', hours(25))).toThrow(/closed/)
    expect(() => place(d, 'bylaw', '', hours(25))).toThrow(/Pick the day/)
    const sent = place(d, 'bylaw', '2027-01-01', hours(25))
    expect(waitingForBylaws([d, sent], hours(26)).map((x) => x.id)).toEqual(['d-1'])
    const law = becameBylaw(sent, 'b-9', hours(26))
    expect(waitingForBylaws([d, sent, law], hours(27))).toEqual([])
    expect(() => place(law, 'implemented', '2027-01-01', hours(27))).toThrow(/bylaw now/)
    expect(() => becameBylaw(place(d, 'implemented', '2027-01-01', hours(25)), 'b-9', hours(26))).toThrow(/not sent/)
  })

  test('stored form: kept as written; half-filled or unknown is refused', () => {
    const sent = place(make(), 'bylaw', '2027-01-01', hours(25))
    expect(read(sent, 2)).toEqual(JSON.parse(JSON.stringify(sent)))
    expect(read({ ...sent, effective: undefined }, 2)).toBeNull()
    expect(read({ ...sent, placed: undefined }, 2)).toBeNull()
    expect(read({ ...sent, placed: 'shelf' }, 2)).toBeNull()
    expect(read({ ...sent, placed: 'implemented', bylawId: 'b' }, 2)).toBeNull()
    expect(read({ ...sent, review: false }, 2)).toBeNull()
  })
})

describe('decision lifecycle', () => {
  test('a new decision cools for 24 hours, then binds', () => {
    const d = make()
    expect(bindingAt(d)).toEqual(hours(24))
    expect(statusOf(d, hours(23.99))).toBe('cooling')
    expect(statusOf(d, hours(24))).toBe('binding')
  })

  test('48 hours of cooling can be chosen', () => {
    const d = make({ coolingHours: 48 })
    expect(statusOf(d, hours(47))).toBe('cooling')
    expect(statusOf(d, hours(48))).toBe('binding')
  })

  test('after the end date it expires', () => {
    const d = make({ endDate: '2026-12-20' })
    expect(statusOf(d, new Date('2026-12-20T23:00:00'))).toBe('binding')
    expect(statusOf(d, new Date('2026-12-21T00:01:00'))).toBe('expired')
  })

  test('during cooling it can be changed (cooling starts again) or withdrawn — the appeal', () => {
    const d = make()
    const changed = change(d, { title: 'Lend at most ₹2,000 this month', reason: 'Family need' }, hours(20))
    expect(changed.version).toBe(2)
    expect(changed.title).toBe('Lend at most ₹2,000 this month')
    expect(statusOf(changed, hours(25))).toBe('cooling')
    expect(statusOf(changed, hours(44))).toBe('binding')

    const gone = withdraw(d, hours(1))
    expect(statusOf(gone, hours(30))).toBe('withdrawn')
  })

  test('once binding it cannot be changed or withdrawn', () => {
    const d = make()
    expect(allowed(d, 'change', { now: hours(25), inEveningReview: false })).toEqual({ ok: false, why: 'It is binding now. Only the evening review can overturn it.' })
    expect(() => change(d, { title: 'x' }, hours(25))).toThrow()
    expect(() => withdraw(d, hours(25))).toThrow()
  })

  test('a binding decision is overturned only in the evening review, with the discussion written down', () => {
    const d = make()
    expect(allowed(d, 'overturn', { now: hours(30), inEveningReview: false }).ok).toBe(false)
    expect(() => overturn(d, 'We talked it over', { now: hours(30), inEveningReview: false })).toThrow()
    expect(() => overturn(d, '   ', evening(30))).toThrow()

    const o = overturn(d, 'Medical emergency in the family; lending is right here.', evening(30))
    expect(statusOf(o, hours(31))).toBe('overturned')
    expect(o.note).toBe('Medical emergency in the family; lending is right here.')
  })

  test('nothing is overturned while still cooling; withdraw instead', () => {
    expect(allowed(make(), 'overturn', evening(2)).ok).toBe(false)
  })

  test('a binding decision can be marked completed', () => {
    expect(allowed(make(), 'complete', day).ok).toBe(false)
    expect(statusOf(complete(make(), hours(30)), hours(31))).toBe('completed')
  })

  test('points can be made any time while the decision is open, never after', () => {
    expect(allowed(make(), 'point', day).ok).toBe(true)
    expect(allowed(make(), 'point', { now: hours(30), inEveningReview: false }).ok).toBe(true)
    expect(allowed(withdraw(make(), hours(1)), 'point', { now: hours(2), inEveningReview: false }).ok).toBe(false)
    const p = newPoint('d-1', 'Cousin asked again today', hours(26), 'p-1')
    expect(p).toMatchObject({ type: 'point', decisionId: 'd-1', version: 1 })
  })

  test('titles must say something', () => {
    expect(() => make({ title: '  ' })).toThrow()
  })
})

describe('bylaws', () => {
  const b1 = newBylaw(1, 'Savings first', 'Save 20% of income before any spending.', T0, 'b-1')

  test('founding bylaws: open until 24 hours after the first one; after that only in the monthly review', () => {
    expect(canEditBylaws([], { inMonthlyReview: false, now: T0 }).ok).toBe(true)
    expect(canEditBylaws([b1], { inMonthlyReview: false, now: hours(23) }).ok).toBe(true)
    expect(canEditBylaws([b1], { inMonthlyReview: false, now: hours(24) })).toEqual({ ok: false, why: 'Bylaws change only in the monthly review.' })
    expect(canEditBylaws([b1], { inMonthlyReview: true, now: hours(500) }).ok).toBe(true)
  })

  test('amending keeps the history; repealing removes it from force but not from the record', () => {
    const amended = amendBylaw(b1, 'Savings first', 'Save 25% of income before any spending.', hours(1))
    expect(amended.version).toBe(2)
    const b2 = newBylaw(2, 'Sleep', 'Lights out by 23:30.', T0, 'b-2')
    expect(inForce([b1, amended, b2]).map((b) => [b.number, b.text])).toEqual([
      [1, 'Save 25% of income before any spending.'],
      [2, 'Lights out by 23:30.'],
    ])
    expect(inForce([b1, amended, b2, repealBylaw(b2, hours(2))]).map((b) => b.number)).toEqual([1])
  })
})

describe('stored form', () => {
  const bytes = (v: object) => new TextEncoder().encode(JSON.stringify(v))

  test('each kind of record reads back as itself', () => {
    const d = make()
    expect(decodeAny(bytes(d), d.id, d.version)).toEqual(d)
    const p = newPoint('d-1', 'a point', T0, 'p-1')
    expect(decodeAny(bytes(p), 'p-1', 1)).toEqual(p)
    const b = newBylaw(1, 'T', 'Text', T0, 'b-1')
    expect(decodeAny(bytes(b), 'b-1', 1)).toEqual(b)
    const e = newEntry({ area: 'both', kind: 'note', text: 'hi' }, T0, 'e-1')
    expect(decodeAny(encodeEntry(e), 'e-1', 1)).toEqual(e)
  })

  test('malformed decisions are refused, not guessed', () => {
    const d = make()
    const bad = (patch: Partial<Decision> | Record<string, unknown>) => decodeAny(bytes({ ...d, ...patch }), d.id, d.version)
    expect(bad({ coolingHours: 1 })).toBeNull()
    expect(bad({ status: 'binding' })).toBeNull() // derived, never stored
    expect(bad({ startedAt: 'yesterday' })).toBeNull()
    expect(bad({ type: 'meeting' })).toBeNull()
    expect(bad({ id: 'other' })).toBeNull()
  })
})
