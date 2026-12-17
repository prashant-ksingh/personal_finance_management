// Saved views of the task board (owner 2026-12-17, D8): a name for a set of filters. Kept per device.
// The phone has the same in app/lib/src/views.dart.

import { PRIORITIES, TASK_STATUSES } from './records'

export const MAX_VIEWS = 8
export const MAX_VIEW_NAME = 30
export interface TaskView { name: string; area: string; label: string; priority: string; status: string }

const AREAS = ['all', 'professional', 'personal']
export function readViews(text: string | null): TaskView[] {
  try {
    const all = JSON.parse(text ?? '[]') as unknown
    if (!Array.isArray(all)) return []
    return all.filter((v): v is TaskView => !!v && typeof v.name === 'string' && v.name.length >= 1 && v.name.length <= MAX_VIEW_NAME && AREAS.includes(v.area) && typeof v.label === 'string'
      && (v.priority === '' || (PRIORITIES as readonly string[]).includes(v.priority)) && (v.status === 'all' || (TASK_STATUSES as readonly string[]).includes(v.status))).slice(0, MAX_VIEWS)
  } catch {
    return []
  }
}
/** The same name again replaces the old one. */
export function addView(all: TaskView[], v: TaskView): TaskView[] {
  const name = v.name.trim().slice(0, MAX_VIEW_NAME)
  if (!name) throw new Error('Give the view a name.')
  const rest = all.filter((x) => x.name.toLowerCase() !== name.toLowerCase())
  if (rest.length >= MAX_VIEWS) throw new Error(`At most ${MAX_VIEWS} views. Take one away first.`)
  return [...rest, { ...v, name }]
}
export const sameView = (a: Omit<TaskView, 'name'>, b: Omit<TaskView, 'name'>) => a.area === b.area && a.label === b.label && a.priority === b.priority && a.status === b.status

const KEY = 'prfc.views'
export const keptViews = {
  get: () => readViews(localStorage.getItem(KEY)),
  set: (v: TaskView[]) => localStorage.setItem(KEY, JSON.stringify(v)),
}
