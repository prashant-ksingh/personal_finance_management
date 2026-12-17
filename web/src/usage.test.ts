import { expect, test } from 'vitest'
import { decodeAny } from './decisions'
import cases from './usage-cases.json'
import { changeUsageLimit, changeWords, limitDay, limitWeek, newUsageLimit, spent, usageDays, usageLimits, usageWeek, type Usage } from './usage'

const T = new Date('2026-12-17T10:00:00Z')
const all = cases.usage.map((u, i) => ({
  type: 'usage', id: `u${i}`, version: 1, created: u.later ? '2026-12-18T00:00:00Z' : '2026-12-17T00:00:00Z', phone: u.phone, day: u.day, minutes: u.minutes,
  ...(u.pickups === undefined ? {} : { pickups: u.pickups }), apps: (u.apps as [string, string, number][]).map(([app, name, minutes]) => ({ app, name, minutes })),
})) as Usage[]
const limit = (apps: string[], minutes: number) => newUsageLimit({ name: 'x', apps: apps.map((a) => ({ app: a, name: a })), minutes }, T, 'l')

test('the week: the shared cases', () => {
  const w = usageWeek(usageDays(all), cases.today)
  expect(w.days.map((d) => [d.day, d.minutes])).toEqual(cases.week.days)
  expect({ average: w.average, before: w.before, change: w.change, pickups: w.pickups }).toEqual({ average: cases.week.average, before: cases.week.before, change: cases.week.change, pickups: cases.week.pickups })
  expect(w.apps.map((a) => [a.app, a.minutes])).toEqual(cases.week.apps)
  expect(usageWeek([], cases.today)).toMatchObject({ average: null, before: null, change: null, pickups: null, apps: [] })
})

test('limits: the shared cases', () => {
  const days = usageDays(all)
  const day = days.find((d) => d.day === '2026-12-16')!
  for (const c of cases.limits) {
    const l = limit(c.apps, c.minutes)
    expect({ name: c.name, apps: c.apps, minutes: c.minutes, ...limitDay(l, day), ...limitWeek(l, days, cases.today) }).toEqual(c)
  }
})

test('time and change in words', () => {
  for (const [m, words] of cases.spent as [number, string][]) expect(spent(m)).toBe(words)
  expect([changeWords(-48), changeWords(5), changeWords(0), changeWords(null)]).toEqual(['48% less than the week before', '5% more than the week before', 'The same as the week before', ''])
})

test('a limit is checked, changed and taken off', () => {
  expect(() => newUsageLimit({ name: ' ', apps: [], minutes: 60 }, T, 'l')).toThrow('Name the limit')
  for (const minutes of [0, 1441, 1.5, NaN]) expect(() => limit([], minutes)).toThrow('1 to 1,440')
  const l = limit(['insta'], 60)
  const more = changeUsageLimit(l, { minutes: 90 }, T)
  expect(usageLimits([l, more])).toMatchObject([{ version: 2, minutes: 90 }])
  expect(usageLimits([l, more, changeUsageLimit(more, { status: 'removed' }, T)])).toEqual([])
})

test('only sound records are read back', () => {
  const read = (r: object, version = 1) => decodeAny(new TextEncoder().encode(JSON.stringify(r)), (r as { id: string }).id, version)
  const good = all[1]
  const l = limit(['insta'], 60)
  const phone = { type: 'phone', id: 'p', version: 1, created: T.toISOString(), phone: 'a', screenTime: true, health: ['steps'] }
  for (const r of [good, l, phone]) expect(read(r)).toEqual(r)
  for (const bad of [{ minutes: -1 }, { minutes: 1501 }, { day: 'x' }, { apps: 'x' }, { apps: [{ app: 'a', name: 'A', minutes: 0 }] }, { apps: [null] }, { pickups: 1.5 }, { phone: '' }]) expect(read({ ...good, ...bad }), JSON.stringify(bad)).toBeNull()
  for (const bad of [{ minutes: 0 }, { name: '' }, { status: 'x' }, { apps: [{ app: '' }] }]) expect(read({ ...l, ...bad })).toBeNull()
  for (const bad of [{ screenTime: 'yes' }, { health: ['sms'] }]) expect(read({ ...phone, ...bad })).toBeNull()
})
