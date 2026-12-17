// Private things (owner 2026-12-17, D11): "my personal things: personal relations, my food, health,
// all the personal things; the same for finance, my personal spendings". One switch per device hides
// them everywhere, and the board password shows them again. Nothing is deleted or changed, and sync
// goes on. The phone has the same rules in app/lib/src/private.dart.

import type { BoardRecord } from './decisions'

/** Hidden whole: the people of his life, his body and his days. */
const WHOLE: ReadonlySet<string> = new Set(['person', 'contact', 'health', 'healthTarget', 'habit', 'habitTick', 'portion', 'meal', 'grocery', 'mealPlan', 'planner', 'usage', 'usageLimit', 'review'])
/** Pages with nothing but private things; they ask for the password. */
export const PRIVATE_PAGES: ReadonlySet<string> = new Set(['people', 'health', 'reviews'])

const typeOf = (r: BoardRecord) => ('type' in r ? r.type : 'entry')
const keyOf = (r: BoardRecord) => `${typeOf(r)}:${r.id}`

/** What may be seen while private things are hidden, and how many are not. */
export function withoutPrivate(all: BoardRecord[]): { shown: BoardRecord[]; hidden: number } {
  // The newest version says where a thing belongs now; its older versions follow it.
  const newest = new Map<string, BoardRecord>()
  for (const r of all) {
    const had = newest.get(keyOf(r))
    if (!had || r.version > had.version) newest.set(keyOf(r), r)
  }
  const gone = new Set<string>()
  const ids = new Set<string>()
  for (const [key, r] of newest) {
    if (WHOLE.has(typeOf(r)) || ('area' in r && r.area === 'personal')) gone.add(key)
    else ids.add(r.id)
  }
  for (const [key, r] of newest) {
    if (!('type' in r)) continue
    if (r.type === 'point' && !ids.has(r.decisionId)) gone.add(key)
    if (r.type === 'file') {
      // A bill or paper shows only with the thing it belongs to; photos of food and statements never.
      const of = r.spendId ?? r.pendingId ?? r.recordId
      if (r.kind === 'photo' || r.kind === 'statement' || !of || !ids.has(of)) gone.add(key)
    }
  }
  const files = new Set([...gone].filter((k) => k.startsWith('file:')).map((k) => k.slice(5)))
  return {
    shown: all.filter((r) => !gone.has(keyOf(r)) && !('type' in r && r.type === 'fileChunk' && files.has(r.fileId))),
    hidden: gone.size,
  }
}

const KEY = 'prfc.private'
export const keptPrivate = {
  hidden: () => localStorage.getItem(KEY) === 'hidden',
  set: (hidden: boolean) => localStorage.setItem(KEY, hidden ? 'hidden' : 'shown'),
}
