import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { finish, inReview, markAbsent, newReview, overdue, periodBounds, periodKey, reschedule, start } from './reviews'

const at = (s: string) => new Date(s)
const T = at('2026-12-17T10:00:00') // Thursday

describe('periods', () => {
  test('each review belongs to exactly one period', () => {
    expect(periodKey('evening', T)).toBe('2026-12-17')
    expect(periodKey('weekly', T)).toBe('W2026-12-14')
    expect(periodKey('monthly', T)).toBe('2026-12')
    expect(periodKey('quarterly', T)).toBe('2026-Q4')
    expect(periodKey('halfyear', T)).toBe('2026-H2')
    expect(periodKey('yearly', T)).toBe('2026')
  })

  test('bounds: start included, end excluded, in local time', () => {
    const b = periodBounds('monthly', '2026-12')
    expect(b.start.getTime()).toBe(at('2026-12-01T00:00:00').getTime())
    expect(b.end.getTime()).toBe(at('2027-01-01T00:00:00').getTime())
    expect(periodBounds('weekly', 'W2026-12-14').end.getTime()).toBe(at('2026-12-21T00:00:00').getTime())
    expect(periodBounds('quarterly', '2026-Q4').start.getTime()).toBe(at('2026-10-01T00:00:00').getTime())
  })

  test('default times: evening at 9 pm, others on the last day of the period at 8 pm', () => {
    expect(newReview('evening', T, 'r').scheduledAt).toBe(at('2026-12-17T21:00:00').toISOString())
    expect(newReview('weekly', T, 'r').scheduledAt).toBe(at('2026-12-20T20:00:00').toISOString())
    expect(newReview('monthly', T, 'r').scheduledAt).toBe(at('2026-12-31T20:00:00').toISOString())
    expect(newReview('yearly', T, 'r').scheduledAt).toBe(at('2026-12-31T20:00:00').toISOString())
  })
})

describe('rescheduling stays inside the period', () => {
  test('moving within the period is allowed and every move is kept', () => {
    const r = reschedule(newReview('evening', T, 'r'), at('2026-12-17T22:30:00'), T)
    expect(r.scheduledAt).toBe(at('2026-12-17T22:30:00').toISOString())
    expect(r.moves).toEqual([{ from: at('2026-12-17T21:00:00').toISOString(), to: at('2026-12-17T22:30:00').toISOString(), at: T.toISOString() }])
    expect(r.version).toBe(2)
  })

  test("today's evening review cannot move to tomorrow; this month's cannot move to next month", () => {
    expect(() => reschedule(newReview('evening', T, 'r'), at('2026-12-18T00:30:00'), T)).toThrow(/Mark it Absent/)
    expect(() => reschedule(newReview('monthly', T, 'r'), at('2027-01-01T09:00:00'), T)).toThrow(/Mark it Absent/)
  })

  test('cannot move into the past', () => {
    expect(() => reschedule(newReview('evening', T, 'r'), at('2026-12-17T09:00:00'), T)).toThrow()
  })
})

describe('a review is held, or marked absent with a reason', () => {
  test('start and finish within the period; the conclusion is kept', () => {
    const open = start(newReview('evening', T, 'r'), at('2026-12-17T21:05:00'))
    expect(open.status).toBe('open')
    const done = finish(open, 'Good day. Tomorrow: gym first.', at('2026-12-17T21:15:00'), ['e1', 'e2'])
    expect(done).toMatchObject({ status: 'done', conclusion: 'Good day. Tomorrow: gym first.', plan: ['e1', 'e2'] })
    expect(() => finish(done, 'again', at('2026-12-17T21:20:00'))).toThrow()
  })

  test('cannot start after its period has ended', () => {
    expect(() => start(newReview('evening', T, 'r'), at('2026-12-18T01:00:00'))).toThrow(/Absent/)
  })

  test('absent needs a reason', () => {
    expect(() => markAbsent(newReview('evening', T, 'r'), '  ', T)).toThrow()
    expect(markAbsent(newReview('evening', T, 'r'), 'In hospital with father', T)).toMatchObject({ status: 'absent', absentReason: 'In hospital with father' })
  })

  test('overdue once the period ends without being held or marked', () => {
    const r = newReview('evening', T, 'r')
    expect(overdue(r, at('2026-12-17T23:59:00'))).toBe(false)
    expect(overdue(r, at('2026-12-18T00:01:00'))).toBe(true)
    expect(overdue(markAbsent(r, 'Travel', T), at('2026-12-18T00:01:00'))).toBe(false)
  })
})

describe('what an open review allows', () => {
  test('overturning needs an open evening review today; bylaws an open monthly review', () => {
    const evening = start(newReview('evening', T, 'e'), at('2026-12-17T21:00:00'))
    const monthly = start(newReview('monthly', T, 'm'), at('2026-12-17T21:00:00'))
    const now = at('2026-12-17T21:10:00')
    expect(inReview([evening], 'evening', now)).toBe(true)
    expect(inReview([evening], 'monthly', now)).toBe(false)
    expect(inReview([monthly], 'monthly', now)).toBe(true)
    expect(inReview([evening, finish(evening, 'ok', now)], 'evening', now)).toBe(false) // newest version counts
    expect(inReview([evening], 'evening', at('2026-12-18T00:10:00'))).toBe(false) // yesterday's
  })
})

describe('stored form', () => {
  const bytes = (v: object) => new TextEncoder().encode(JSON.stringify(v))
  test('reviews read back; bad ones are refused', () => {
    const r = finish(start(reschedule(newReview('evening', T, 'r'), at('2026-12-17T22:00:00'), T), at('2026-12-17T22:00:00')), 'Done', at('2026-12-17T22:10:00'), ['e1'])
    expect(decodeAny(bytes(r), 'r', r.version)).toEqual(r)
    expect(decodeAny(bytes({ ...r, period: 'daily' }), 'r', r.version)).toBeNull()
    expect(decodeAny(bytes({ ...r, status: 'skipped' }), 'r', r.version)).toBeNull()
    expect(decodeAny(bytes({ ...r, status: 'absent', absentReason: '' }), 'r', r.version)).toBeNull()
  })
})

describe('the evening review is due', () => {
  test('from its time until it is done or marked absent; also while open', async () => {
    const { eveningDue } = await import('./reviews')
    expect(eveningDue([], at('2026-12-17T20:59:00'))).toBe(false)
    expect(eveningDue([], at('2026-12-17T21:00:00'))).toBe(true)
    const moved = reschedule(newReview('evening', T, 'r'), at('2026-12-17T22:00:00'), T)
    expect(eveningDue([moved], at('2026-12-17T21:30:00'))).toBe(false)
    const open = start(moved, at('2026-12-17T21:30:00'))
    expect(eveningDue([moved, open], at('2026-12-17T21:31:00'))).toBe(true)
    expect(eveningDue([moved, open, finish(open, 'ok', at('2026-12-17T21:40:00'))], at('2026-12-17T21:41:00'))).toBe(false)
    expect(eveningDue([markAbsent(moved, 'Hospital', T)], at('2026-12-17T23:00:00'))).toBe(false)
  })
})
