// One of every record the website can save, made by the real factories (tests only).
// Nothing in the app imports this file.

import { amendBylaw, change, newBylaw, newDecision, newPoint, type BoardRecord } from './decisions'
import { newFile } from './files'
import { newLimit } from './finance'
import { newHealthLog, newHealthTarget } from './health'
import { newContact, newPerson, updatePerson } from './people'
import { currentProfile, updateProfile } from './profile'
import { newProject, setProgress } from './projects'
import { newEntry } from './records'
import { newReview, start } from './reviews'
import { updateTask } from './tasks'

export async function oneOfEveryKind(now: Date, id: () => string = () => crypto.randomUUID()): Promise<BoardRecord[]> {
  const entry = (f: Parameters<typeof newEntry>[0]) => newEntry(f, now, id())
  const task = entry({ area: 'professional', kind: 'task', text: 'Send the invoice' })
  const person = newPerson({ name: 'Ravi', relation: 'Cousin', notes: '', keepInTouchDays: 14 }, now, id())
  const decision = newDecision({ area: 'personal', title: 'No lending this month', reason: 'Savings goal', coolingHours: 24 }, now, id())
  const bylaw = newBylaw(1, 'Savings first', 'Save 20% before any spending.', now, id())
  const project = newProject({ name: 'New kitchen', area: 'both', start: '2026-12-13', due: '2026-12-23' }, now, id())
  const review = newReview('evening', now, id())
  const { meta, chunks } = await newFile({ kind: 'bill', name: 'bill.jpg', mime: 'image/jpeg', bytes: new Uint8Array([1, 2, 3]), day: '2026-12-17' }, now, id)
  return [
    entry({ area: 'both', kind: 'note', text: 'A thought' }),
    task,
    updateTask(task, { status: 'progress' }, now),
    entry({ area: 'professional', kind: 'schedule', text: 'Standup', time: '09:30' }),
    entry({ area: 'personal', kind: 'spend', text: 'Lunch', amount: 25000, category: 'food', necessary: true }),
    entry({ area: 'personal', kind: 'received', text: 'Paid back', amount: 5000, personId: person.id }),
    entry({ area: 'personal', kind: 'budget', text: 'Monthly budget', amount: 2000000 }),
    newLimit('food', 500000, now, id()),
    person,
    updatePerson(person, { colour: 'green' }, now),
    newContact({ personId: person.id, day: '2026-12-17', how: 'call', note: '' }, now, id()),
    decision,
    change(decision, { title: 'Lend at most 2,000' }, now),
    newPoint(decision.id, 'Asked again today', now, id()),
    bylaw,
    amendBylaw(bylaw, 'Savings first', 'Save 25% before any spending.', now),
    project,
    setProgress(project, 60, now),
    newHealthLog({ kind: 'sleep', day: '2026-12-17', value: 7.5, note: '' }, now, id()),
    newHealthTarget('sleepHours', 7, now, id()),
    review,
    start(review, now),
    updateProfile(currentProfile([]), { name: 'Prashant' }, now),
    meta,
    ...chunks,
  ]
}
