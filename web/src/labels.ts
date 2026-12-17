// Labels on tasks (owner 2026-12-17, D20): several on one task, each with a colour the owner picks.
// Pure; the phone has the same in app/lib/src/labels.dart.

import { MAX_LABEL, type Entry } from './records'
import { labelsOf, updateTask } from './tasks'

export const LABEL_COLOURS = ['grey', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'] as const
export type LabelColour = (typeof LABEL_COLOURS)[number]
export const LABEL_COLOUR_NAME: Record<LabelColour, string> = { grey: 'Grey', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', teal: 'Teal', blue: 'Blue', purple: 'Purple' }

/** One record, like the planner: the same fixed UUID on every device. */
export const LABELS_ID = '70f11e00-0000-4000-8000-000000000003'
export const MAX_LABELS_KEPT = 50

export interface Label {
  name: string
  colour: LabelColour
}
export interface LabelBook {
  type: 'labels'
  id: typeof LABELS_ID
  version: number
  created: string
  list: Label[]
}
/** Offered until the owner changes the list. */
export const BASIC_LABELS: LabelBook = {
  type: 'labels', id: LABELS_ID, version: 0, created: '',
  list: [{ name: 'Bank', colour: 'blue' }, { name: 'Health', colour: 'green' }, { name: 'Home', colour: 'orange' }, { name: 'Clients', colour: 'purple' }, { name: 'Papers', colour: 'grey' }, { name: 'Family', colour: 'red' }],
}
export const currentLabels = (all: LabelBook[]): LabelBook => all.reduce((best, b) => (b.version > best.version ? b : best), BASIC_LABELS)
export const bookOf = (all?: LabelBook[]) => currentLabels(all ?? [])
export const colourOf = (book: LabelBook, name: string): LabelColour => book.list.find((l) => l.name === name)?.colour ?? 'grey'

/** The whole list at once: added, renamed, recoloured or taken out. */
export function changeLabels(book: LabelBook, list: Label[], now: Date): LabelBook {
  const clean = list.map((l) => ({ name: l.name.trim(), colour: l.colour }))
  if (clean.some((l) => !l.name || l.name.length > MAX_LABEL)) throw new Error(`A label is 1 to ${MAX_LABEL} letters.`)
  if (new Set(clean.map((l) => l.name.toLowerCase())).size < clean.length) throw new Error('That label is there already.')
  if (clean.length > MAX_LABELS_KEPT) throw new Error(`Up to ${MAX_LABELS_KEPT} labels.`)
  return { ...book, list: clean, version: book.version + 1, created: now.toISOString() }
}

/** The tasks that carry a renamed label, with its new name. */
export function renamedTasks(latest: Entry[], renames: ReadonlyMap<string, string>, now: Date): Entry[] {
  return latest
    .filter((e) => e.kind === 'task' && labelsOf(e).some((l) => renames.has(l)))
    .map((e) => updateTask(e, { labels: [...new Set(labelsOf(e).map((l) => renames.get(l) ?? l))] }, now))
}

export function decodeLabels(v: Record<string, unknown>): LabelBook | null {
  const ok =
    v.id === LABELS_ID && Array.isArray(v.list) && v.list.length <= MAX_LABELS_KEPT &&
    v.list.every((l: unknown) => typeof l === 'object' && l !== null && 'name' in l && typeof l.name === 'string' && l.name.length >= 1 && l.name.length <= MAX_LABEL && 'colour' in l && LABEL_COLOURS.includes(l.colour as LabelColour))
  return ok ? (v as unknown as LabelBook) : null
}
