import { describe, expect, test } from 'vitest'
import { newHealthLog } from './health'
import { newEntry } from './records'
import { monthlySpend, weeklySteps, weightSeries } from './reports'

const T = new Date('2026-12-17T10:00:00') // Thursday
const spend = (day: string, rupees: number, id: string) => newEntry({ area: 'personal', kind: 'spend', text: 'x', amount: rupees * 100, category: 'food', necessary: true, day }, T, id)
let n = 0
const h = (kind: 'walk' | 'weight', day: string, value: number) => newHealthLog({ kind, day, value, note: '' }, T, `h${++n}`)

describe('report series', () => {
  test('spending per month, last six months, empty months as zero', () => {
    const s = monthlySpend([spend('2026-12-02', 100, 'a'), spend('2026-12-10', 50, 'b'), spend('2026-10-05', 30, 'c'), spend('2026-05-01', 999, 'old')], T)
    expect(s.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(s.map((m) => m.paise)).toEqual([0, 0, 0, 3000, 0, 15000])
    expect(s[5].label).toBe('Dec')
  })

  test('steps a day per week: past weeks over 7 days, this week over the days so far', () => {
    const s = weeklySteps([h('walk', '2026-12-08', 14000), h('walk', '2026-12-15', 8000), h('walk', '2026-12-16', 8000)], T, 3)
    expect(s.map((w) => w.week)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14'])
    expect(s.map((w) => w.stepsPerDay)).toEqual([0, 2000, 4000])
  })

  test('weight: one point per day (the last logged), last 90 days, in order', () => {
    const s = weightSeries([h('weight', '2026-12-10', 79), h('weight', '2026-12-01', 80), h('weight', '2026-12-10', 78.8), h('weight', '2026-08-01', 85)], T)
    expect(s).toEqual([{ day: '2026-12-01', kg: 80 }, { day: '2026-12-10', kg: 78.8 }])
  })
})
