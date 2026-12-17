// "Later" on something that waits (owner 2026-12-17, D17 and D3): it leaves the lists until that day.
// Kept on this device only, as record ids and days; nothing that can be read. Phone: later.dart.

import { localDay } from './records'

/** Key of the item, and the day it comes back. */
export type Later = Record<string, string>
export const LATER_CHOICES = [[1, 'Tomorrow'], [3, 'In 3 days'], [7, 'In a week']] as const

const KEY = 'prfc.later'
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function readLater(text: string | null): Later {
  try {
    const v: unknown = JSON.parse(text ?? '{}')
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return {}
    return Object.fromEntries(Object.entries(v).filter(([, d]) => typeof d === 'string' && DAY.test(d)))
  } catch {
    return {}
  }
}

export const isLater = (later: Later, key: string, now: Date) => (later[key] ?? '') > localDay(now)

/** Put off for `days`; 0 brings it back. Days that have passed are dropped. */
export function putOff(later: Later, key: string, days: number, now: Date): Later {
  const next = Object.fromEntries(Object.entries(later).filter(([k]) => k !== key && isLater(later, k, now)))
  if (days > 0) next[key] = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
  return next
}

export const keptLater = {
  get: () => readLater(localStorage.getItem(KEY)),
  set: (l: Later) => localStorage.setItem(KEY, JSON.stringify(l)),
}
