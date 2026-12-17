// Tasks as a work board: status columns, priority, due day, label, short
// numbers (T-1, T-2…). Pure functions. A change is always a new version.

import { MAX_BLOCKED, MAX_LABEL, MAX_TASK_LABELS, MAX_TEXT, PRIORITIES, TASK_STATUSES, type Entry, type Priority, type TaskStatus } from './records'

export const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'Todo',
  progress: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
  cancelled: 'Cancelled',
}
export const PRIORITY_LABEL: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low', none: 'None' }
/** Labels offered first; any short word is allowed. */
export const SUGGESTED_LABELS = ['Bank', 'Health', 'Home', 'Clients', 'Papers', 'Family']

/** Not finished and not cancelled. */
export const OPEN_STATUSES: readonly TaskStatus[] = ['backlog', 'todo', 'progress', 'blocked']
export const labelsOf = (e: Entry): string[] => e.labels ?? (e.label ? [e.label] : [])
export const taskStatus = (e: Entry): TaskStatus => e.status ?? 'todo'
const rank = (e: Entry) => PRIORITIES.indexOf(e.priority ?? 'none')

export interface TaskPatch {
  text?: string
  status?: TaskStatus
  priority?: Priority
  /** null clears it */
  due?: string | null
  label?: string | null
  /** All of its labels; an empty list clears them. */
  labels?: string[]
  /** Needed to set Blocked; it goes when the task moves on. */
  blockedReason?: string
  /** null takes it out of its project */
  projectId?: string | null
  /** Empty clears them. */
  notes?: string
}

/** What happened to a task, newest first, from its kept versions. */
export function taskHistory(entries: Entry[], id: string): { at: string; words: string }[] {
  const all = entries.filter((e) => e.id === id).sort((a, b) => a.version - b.version)
  const out: { at: string; words: string }[] = []
  all.forEach((e, i) => {
    const was = all[i - 1]
    if (!was) return out.push({ at: e.created, words: e.version === 1 ? 'Written' : 'Changed' })
    const said: string[] = []
    if (taskStatus(e) !== taskStatus(was)) said.push(`${STATUS_LABEL[taskStatus(e)]}${e.blockedReason ? `: ${e.blockedReason}` : ''}`)
    if ((e.priority ?? 'none') !== (was.priority ?? 'none')) said.push(`Priority: ${PRIORITY_LABEL[e.priority ?? 'none']}`)
    if (e.due !== was.due) said.push(e.due ? `Due ${e.due.split('-').reverse().join('/')}` : 'No due day')
    if (labelsOf(e).join() !== labelsOf(was).join()) said.push(labelsOf(e).length ? `Labels: ${labelsOf(e).join(', ')}` : 'No labels')
    if (e.projectId !== was.projectId) said.push(e.projectId ? 'Moved to a project' : 'Out of its project')
    if (e.text !== was.text) said.push('New words')
    if (e.notes !== was.notes) said.push('Notes changed')
    if (said.length) out.push({ at: e.created, words: said.join(' · ') })
  })
  return out.reverse()
}

export function updateTask(e: Entry, patch: TaskPatch, now: Date): Entry {
  if (e.kind !== 'task') throw new Error('Only tasks change this way.')
  const next: Entry = { ...e, version: e.version + 1, created: now.toISOString() }
  if (patch.text !== undefined) {
    const t = patch.text.trim()
    if (!t || t.length > MAX_TEXT) throw new Error('Write the task.')
    next.text = t
  }
  if (patch.status !== undefined) {
    if (!TASK_STATUSES.includes(patch.status)) throw new Error('Pick a status.')
    next.status = patch.status
  }
  if (patch.priority !== undefined) {
    if (!PRIORITIES.includes(patch.priority)) throw new Error('Pick a priority.')
    next.priority = patch.priority
  }
  if (patch.due === null) delete next.due
  else if (patch.due !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.due)) throw new Error('A due day is YYYY-MM-DD.')
    next.due = patch.due
  }
  if (patch.notes !== undefined) {
    const n = patch.notes.trim()
    if (n.length > MAX_TEXT) throw new Error(`Notes are up to ${MAX_TEXT} letters.`)
    if (n) next.notes = n
    else delete next.notes
  }
  const labels = patch.labels?.map((l) => l.trim())
  if (labels) {
    if (labels.some((l) => !l || l.length > MAX_LABEL)) throw new Error('A label is 1 to 40 letters.')
    if (labels.length > MAX_TASK_LABELS) throw new Error(`Up to ${MAX_TASK_LABELS} labels on one task.`)
    if (new Set(labels).size < labels.length) throw new Error('That label is there already.')
    delete next.label
    delete next.labels
    if (labels.length) next.label = labels[0]
    if (labels.length > 1) next.labels = labels
  } else if (patch.label !== undefined) delete next.labels
  if (patch.label === null) delete next.label
  else if (patch.label !== undefined) {
    const l = patch.label.trim()
    if (!l || l.length > MAX_LABEL) throw new Error('A label is 1 to 40 letters.')
    next.label = l
  }
  if (next.status === 'blocked') {
    const r = (patch.blockedReason ?? next.blockedReason)?.trim()
    if (!r || r.length > MAX_BLOCKED) throw new Error('Say what is blocking it.')
    next.blockedReason = r
  } else delete next.blockedReason
  if (patch.projectId === null) delete next.projectId
  else if (patch.projectId !== undefined) {
    if (!patch.projectId || patch.projectId.length > 100) throw new Error('Pick a project.')
    next.projectId = patch.projectId
  }
  return next
}

export function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + 1))
  return t.toISOString().slice(0, 10)
}

/** T-1, T-2… by when each task was first written (all versions given), then id. */
export function taskRefs(all: Entry[]): Map<string, string> {
  const first = new Map<string, string>()
  for (const e of all) {
    if (e.kind !== 'task') continue
    const f = first.get(e.id)
    if (f === undefined || e.created < f) first.set(e.id, e.created)
  }
  const order = [...first.entries()].sort((a, b) => (a[1] === b[1] ? (a[0] < b[0] ? -1 : 1) : a[1] < b[1] ? -1 : 1))
  return new Map(order.map(([id], i) => [id, `T-${i + 1}`]))
}

const dueOf = (e: Entry) => e.due ?? e.day

/** Latest versions in, one column for each status out. Open columns: most urgent first, then soonest due.
 *  Done and Cancelled: most recently changed first. */
export function board(latest: Entry[]): Record<TaskStatus, Entry[]> {
  const out = Object.fromEntries(TASK_STATUSES.map((s) => [s, [] as Entry[]])) as Record<TaskStatus, Entry[]>
  for (const e of latest) if (e.kind === 'task') out[taskStatus(e)].push(e)
  const open = (a: Entry, b: Entry) => rank(a) - rank(b) || dueOf(a).localeCompare(dueOf(b)) || a.created.localeCompare(b.created)
  const closed = (a: Entry, b: Entry) => dueOf(b).localeCompare(dueOf(a)) || b.created.localeCompare(a.created)
  for (const s of TASK_STATUSES) out[s].sort(s === 'done' || s === 'cancelled' ? closed : open)
  return out
}

/** Today's list: open tasks due today or late, and tasks done today. */
export function todayTasks(latest: Entry[], day: string): Entry[] {
  const b = board(latest)
  return b.todo.concat(b.progress, b.blocked).filter((e) => dueOf(e) <= day).concat(b.done.filter((e) => dueOf(e) === day))
}

/** A project's work items, and how many are done. Cancelled ones do not count. */
export function projectWork(latest: Entry[], projectId: string): { items: Entry[]; done: number; total: number } {
  const items = latest.filter((e) => e.kind === 'task' && e.projectId === projectId)
  return { items, done: items.filter((e) => taskStatus(e) === 'done').length, total: items.filter((e) => taskStatus(e) !== 'cancelled').length }
}
