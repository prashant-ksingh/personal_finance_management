// The greeting on Today and the line under it, fitting the hour (owner, 2026-12-17). The phone
// carries the same lists and the same choice (app/lib/src/greetings.dart); a test there compares.

import { localDay } from './records'
import list from './greetings-list.json'

export interface Band {
  band: string
  /** First hour of the band; it lasts until the next one starts. */
  from: number
  /** `{name}` becomes ", Prashant" on some days and nothing on others. */
  greetings: string[]
  lines: string[]
}

export const GREETINGS: Band[] = list

/**
 * Turns over by the number of the day, not by chance: the same all through a band, another one the
 * next day. The lists are 7 and 9 long, so a greeting comes back with another line, and the name
 * comes and goes.
 */
export function greet(now: Date, name: string): { title: string; line: string } {
  const at = GREETINGS.filter((b) => b.from <= now.getHours()).length - 1
  const band = GREETINGS[at]
  const turn = Math.round(Date.parse(`${localDay(now)}T00:00:00Z`) / 86_400_000) + at
  const first = name.trim().split(/\s+/)[0]
  const shown = first && turn % 2 === 0 ? `, ${first}` : ''
  return {
    title: band.greetings[turn % band.greetings.length].replace('{name}', () => shown),
    line: band.lines[turn % band.lines.length],
  }
}
