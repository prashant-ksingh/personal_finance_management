// The cards on Today (owner 2026-12-17, D4): their order, and which are hidden. Kept per device.
// The phone has the same rules in app/lib/src/widgets.dart, with its own cards.

export const WIDGETS = ['review', 'tasks', 'schedule', 'money', 'flow', 'needs', 'focus', 'stickies', 'dots', 'health', 'projects', 'line'] as const
export type Widget = (typeof WIDGETS)[number]
export const WIDGET_LABEL: Record<Widget, string> = {
  review: 'Evening review', tasks: "Today's tasks", schedule: "Today's schedule", money: 'Money left this month', flow: 'Income and expense', needs: 'Needs you',
  focus: 'Focus', stickies: 'Stickies', dots: 'Spends this month', health: 'Health', projects: 'Projects', line: 'Spending line',
}
export interface WidgetPref { order: string[]; hidden: string[] }
export const NO_PREF: WidgetPref = { order: [], hidden: [] }

/** Every card in his order; one he never placed keeps its usual place at the end. */
export function arrange<T extends string>(all: readonly T[], pref: WidgetPref): T[] {
  const placed = pref.order.filter((k): k is T => all.includes(k as T))
  return [...new Set([...placed, ...all])]
}
export function move<T extends string>(order: T[], key: T, by: -1 | 1): T[] {
  const i = order.indexOf(key), j = i + by
  if (i < 0 || j < 0 || j >= order.length) return order
  const next = [...order]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}
export function readPref(text: string | null): WidgetPref {
  try {
    const v = JSON.parse(text ?? '') as Partial<WidgetPref> | null
    const words = (x: unknown) => (Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string') : [])
    return { order: words(v?.order), hidden: words(v?.hidden) }
  } catch {
    return NO_PREF
  }
}
const KEY = 'prfc.widgets'
export const keptWidgets = {
  get: () => readPref(localStorage.getItem(KEY)),
  set: (p: WidgetPref) => localStorage.setItem(KEY, JSON.stringify(p)),
}
