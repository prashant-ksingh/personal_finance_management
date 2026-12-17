import { weeklySteps } from './reports'
import cases from './counting-cases.json'
import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { currentTargets, newHealthLog, newHealthTarget, shortfalls, weekOf, weekSummary, weightTrend } from './health'

const T = new Date('2026-12-17T21:00:00') // a Thursday
let n = 0
const log = (kind: Parameters<typeof newHealthLog>[0]['kind'], day: string, value: number, note = '') => newHealthLog({ kind, day, value, note }, T, `h${++n}`)

describe('values are checked by kind', () => {
  test('sensible values are kept, silly ones refused', () => {
    expect(log('workout', '2026-12-15', 45).value).toBe(45)
    expect(log('weight', '2026-12-15', 78.4).value).toBe(78.4)
    expect(log('sleep', '2026-12-15', 7.5).value).toBe(7.5)
    expect(() => log('workout', '2026-12-15', 0)).toThrow()
    expect(() => log('walk', '2026-12-15', 2.5)).toThrow() // steps are whole
    expect(() => log('weight', '2026-12-15', 800)).toThrow()
    expect(() => log('sleep', '2026-12-15', 25)).toThrow()
  })
})

describe('the week, Monday to Sunday', () => {
  test('weekOf gives Monday and Sunday', () => {
    expect(weekOf(T)).toEqual({ start: '2026-12-14', end: '2026-12-20' })
    expect(weekOf(new Date('2026-12-20T23:00:00'))).toEqual({ start: '2026-12-14', end: '2026-12-20' })
  })

  test('summary counts this week only', () => {
    const logs = [
      log('workout', '2026-12-13', 60), // last week
      log('workout', '2026-12-14', 40),
      log('workout', '2026-12-16', 50),
      log('walk', '2026-12-15', 6000),
      log('walk', '2026-12-16', 9000),
      log('sleep', '2026-12-15', 6),
      log('sleep', '2026-12-16', 7),
    ]
    expect(weekSummary(logs, T)).toEqual({ workouts: 2, workoutMinutes: 90, steps: 15000, stepsPerDay: 3750, sleepAverage: 6.5, sleepNights: 2 })
  })
})

describe('weight', () => {
  test('latest weight and change over 30 days', () => {
    // 30 days before 17 Dec is 17 Nov: the weight then was still 81 (logged 10 Nov).
    const logs = [log('weight', '2026-11-10', 81), log('weight', '2026-11-20', 80.2), log('weight', '2026-12-16', 78.9)]
    expect(weightTrend(logs, T)).toEqual({ latest: 78.9, day: '2026-12-16', change30: -2.1 })
    expect(weightTrend([], T)).toBeNull()
  })
})

describe('targets and where the week falls short', () => {
  test('newest target per kind counts', () => {
    const t = [newHealthTarget('workouts', 3, T, 't1'), newHealthTarget('workouts', 4, new Date('2026-12-17T22:00:00'), 't2')]
    expect(currentTargets(t).workouts).toBe(4)
  })

  test('shortfalls are named in plain words', () => {
    const logs = [log('workout', '2026-12-15', 40), log('walk', '2026-12-15', 4000), log('sleep', '2026-12-15', 6)]
    const targets = [newHealthTarget('workouts', 3, T, 'a'), newHealthTarget('stepsPerDay', 8000, T, 'b'), newHealthTarget('sleepHours', 7, T, 'c')]
    expect(shortfalls(logs, targets, T)).toEqual([
      'Workouts: 1 of 3 this week.',
      'Steps: 1,000 a day so far; target 8,000.',
      'Sleep: 6 hours a night; target 7.',
    ])
  })

  test('steps per day count the days so far this week', () => {
    // Thursday = 4 days so far
    const logs = [log('walk', '2026-12-15', 20000), log('walk', '2026-12-16', 12000)]
    expect(weekSummary(logs, T).stepsPerDay).toBe(8000)
    expect(shortfalls(logs, [newHealthTarget('stepsPerDay', 8000, T, 'b')], T)).toEqual([])
  })
})

describe('stored form', () => {
  const bytes = (v: object) => new TextEncoder().encode(JSON.stringify(v))
  test('logs and targets read back; bad ones are refused', () => {
    const l = log('sleep', '2026-12-15', 7)
    expect(decodeAny(bytes(l), l.id, 1)).toEqual(l)
    const t = newHealthTarget('workouts', 3, T, 'tx')
    expect(decodeAny(bytes(t), 'tx', 1)).toEqual(t)
    expect(decodeAny(bytes({ ...l, value: 30 }), l.id, 1)).toBeNull()
    expect(decodeAny(bytes({ ...l, kind: 'dance' }), l.id, 1)).toBeNull()
    expect(decodeAny(bytes({ ...t, target: 'workouts', amount: 0 }), 'tx', 1)).toBeNull()
  })
})

describe('numbers the phone read', () => {
  const at = new Date('2026-12-17T10:00:00')
  test('typed and phone numbers are never added up for one day: the shared cases', () => {
    for (const c of cases.cases) {
      const logs = (c.logs as [string, string, number, 'phone'?][]).map(([kind, day, value, from], i) => ({ ...newHealthLog({ kind: kind as 'walk', day, value, note: '' }, at, `c${i}`), ...(from ? { from } : {}) }))
      const w = weekSummary(logs, at)
      expect({ name: c.name, steps: w.steps, sleep: w.sleepAverage }).toEqual({ name: c.name, steps: c.steps, sleep: c.sleep })
      expect(weeklySteps(logs, at).at(-1)!.stepsPerDay).toBe(Math.round(c.steps / 4))
    }
  })

  test('where a number came from is read back; anything else there is refused', () => {
    const l = { ...newHealthLog({ kind: 'heart', day: '2026-12-16', value: 71, note: '52 to 128' }, at, 'h1'), from: 'phone' }
    const read = (v: object) => decodeAny(new TextEncoder().encode(JSON.stringify(v)), 'h1', 1)
    expect(read(l)).toEqual(l)
    expect(read({ ...l, from: 'watch' })).toBeNull()
    expect(() => newHealthLog({ kind: 'heart', day: '2026-12-16', value: 20, note: '' }, at, 'h2')).toThrow('Heart rate: enter 30 to 230 beats a minute.')
  })
})
