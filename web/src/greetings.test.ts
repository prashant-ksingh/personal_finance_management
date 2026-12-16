import { describe, expect, test } from 'vitest'
import { GREETINGS, greet } from './greetings'

const at = (s: string) => new Date(`2026-12-${s}`)
const bandOf = (d: Date) => GREETINGS.find((b) => b.lines.includes(greet(d, '').line))?.band

describe('greetings that fit the hour', () => {
  test('half past midnight is late night, never morning', () => {
    for (let day = 10; day < 31; day++) {
      const g = greet(at(`${day}T00:30:00`), 'Prashant')
      expect(g.title).not.toMatch(/morning/i)
      expect(bandOf(at(`${day}T00:30:00`))).toBe('late night')
    }
  })
  test.each([
    ['00:00:00', 'late night'], ['04:59:59', 'late night'], ['05:00:00', 'early morning'], ['07:59:59', 'early morning'],
    ['08:00:00', 'morning'], ['11:59:59', 'morning'], ['12:00:00', 'afternoon'], ['16:59:59', 'afternoon'],
    ['17:00:00', 'evening'], ['20:59:59', 'evening'], ['21:00:00', 'night'], ['23:59:59', 'night'],
  ])('%s is %s', (time, band) => {
    expect(bandOf(at(`17T${time}`))).toBe(band)
  })
  test('the same all through a band, and different the next day', () => {
    const now = greet(at('17T08:00:00'), 'Prashant')
    expect(greet(at('17T11:59:59'), 'Prashant')).toEqual(now)
    const next = greet(at('18T08:00:00'), 'Prashant')
    expect(next.title).not.toBe(now.title)
    expect(next.line).not.toBe(now.line)
  })
  test('over two weeks every greeting comes, each with the name and without', () => {
    for (const b of GREETINGS) {
      const titles = new Set(Array.from({ length: 14 }, (_, i) => greet(new Date(2026, 11, 10 + i, b.from), 'Prashant').title))
      expect(titles.size, b.band).toBe(14)
      expect([...titles].filter((t) => t.includes(', Prashant'))).toHaveLength(7)
    }
  })
  test('no name saved: no gap, no loose comma, no "undefined"', () => {
    for (const b of GREETINGS) for (let i = 0; i < 14; i++) {
      for (const name of ['', '   ']) expect(greet(new Date(2026, 11, 10 + i, b.from), name).title).toMatch(/^[A-Z][A-Za-z', ]*[a-z]\??$/)
    }
  })
  test('only the first name is used', () => {
    const titles = Array.from({ length: 2 }, (_, i) => greet(new Date(2026, 11, 10 + i, 9), '  Prashant Singh ').title).join()
    expect(titles).toContain(', Prashant')
    expect(titles).not.toContain('Singh')
  })
  test('the lists: enough of each, short, no doubles, one place for the name', () => {
    for (const b of GREETINGS) {
      expect(b.greetings.length, b.band).toBeGreaterThanOrEqual(5)
      expect(b.lines.length, b.band).toBeGreaterThanOrEqual(8)
      for (const g of b.greetings) expect(g.split('{name}'), g).toHaveLength(2)
      for (const g of b.greetings) expect(g.length, g).toBeLessThanOrEqual(40)
      for (const l of b.lines) expect(l.length, l).toBeLessThanOrEqual(64)
      expect(new Set(b.greetings).size + new Set(b.lines).size).toBe(b.greetings.length + b.lines.length)
    }
  })
  // The phone's test (app/test/greetings_test.dart) has the same lines: both show the same words.
  test('the same choice as on the phone', () => {
    expect(greet(at('17T01:00:00'), 'Prashant')).toEqual({ title: 'Hi night owl, Prashant', line: "Nothing on this board is worth more than a good night's sleep." })
  })
})
