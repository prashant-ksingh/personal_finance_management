// Stickies (owner 2026-12-17, D4): short coloured notes pinned to Today, sealed and synced like
// everything else. The phone has the same in app/lib/src/stickies.dart.

import { latest } from './decisions'
import { AREAS, type Area } from './records'

export const STICKY_COLOURS = ['yellow', 'orange', 'green', 'blue', 'purple', 'grey'] as const
export type StickyColour = (typeof STICKY_COLOURS)[number]
export const STICKY_COLOUR_NAME: Record<StickyColour, string> = { yellow: 'Yellow', orange: 'Orange', green: 'Green', blue: 'Blue', purple: 'Purple', grey: 'Grey' }
export const MAX_STICKY = 280

export interface Sticky {
  type: 'sticky'
  id: string
  version: number
  created: string
  text: string
  colour: StickyColour
  area: Area
  /** Taken down; kept in the record. */
  down?: true
}
const clean = (text: string) => {
  const t = text.trim()
  if (!t || t.length > MAX_STICKY) throw new Error(`A sticky is 1 to ${MAX_STICKY} letters.`)
  return t
}
export const newSticky = (text: string, colour: StickyColour, area: Area, now: Date, id: string): Sticky => ({ type: 'sticky', id, version: 1, created: now.toISOString(), text: clean(text), colour, area })
export function changeSticky(s: Sticky, p: { text?: string; colour?: StickyColour; down?: boolean }, now: Date): Sticky {
  const next: Sticky = { ...s, version: s.version + 1, created: now.toISOString(), text: p.text === undefined ? s.text : clean(p.text), colour: p.colour ?? s.colour }
  if (p.down === true) next.down = true
  if (p.down === false) delete next.down
  return next
}
/** The ones still up, newest first. */
export const pinned = (all: Sticky[]): Sticky[] => latest(all).filter((s) => !s.down).sort((a, b) => b.created.localeCompare(a.created) || a.id.localeCompare(b.id))

export function decodeSticky(v: Record<string, unknown>): Sticky | null {
  const ok = typeof v.text === 'string' && v.text.length >= 1 && v.text.length <= MAX_STICKY && STICKY_COLOURS.includes(v.colour as StickyColour) && AREAS.includes(v.area as Area) && (v.down === undefined || v.down === true)
  return ok ? (v as unknown as Sticky) : null
}
