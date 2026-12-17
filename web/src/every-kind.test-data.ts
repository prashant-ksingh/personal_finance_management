// One of every record the website can save, made by the real factories (tests only).
// Nothing in the app imports this file.

import { newSticky } from './stickies'
import { amendBylaw, change, markReview, newBylaw, newDecision, newPoint, place, type BoardRecord } from './decisions'
import { newFile } from './files'
import { newLimit } from './finance'
import { newHealthLog, newHealthTarget, removeLog } from './health'
import { changeInbox, newInbox } from './inbox'
import { changeGrocery, changeHabit, changeMeal, changePortion, newGrocery, newHabit, newMeal, newPlan, newPortion, newTick, BASIC_PLANNER, changePlanner } from './life'
import { newContact, newPerson, ratePerson, updatePerson } from './people'
import { BASIC_LABELS, changeLabels } from './labels'
import { currentProfile, updateProfile } from './profile'
import { newPending, payPending } from './pending'
import { newProject, setProgress } from './projects'
import { editMoney, newEntry } from './records'
import { newReview, start } from './reviews'
import { updateTask } from './tasks'
import { changeUsageLimit, newUsageLimit } from './usage'

export async function oneOfEveryKind(now: Date, id: () => string = () => crypto.randomUUID()): Promise<BoardRecord[]> {
  const entry = (f: Parameters<typeof newEntry>[0]) => newEntry(f, now, id())
  const task = entry({ area: 'professional', kind: 'task', text: 'Send the invoice' })
  const lunch = entry({ area: 'personal', kind: 'spend', text: 'Lunch', amount: 25000, category: 'food', necessary: true })
  const person = newPerson({ name: 'Ravi', relation: 'Cousin', notes: '', keepInTouchDays: 14 }, now, id())
  const settled = newDecision({ area: 'both', title: 'Savings first', reason: '', coolingHours: 24 }, new Date(now.getTime() - 3 * 86_400_000), id())
  const decision = newDecision({ area: 'personal', title: 'No lending this month', reason: 'Savings goal', coolingHours: 24 }, now, id())
  const bylaw = newBylaw(1, 'Savings first', 'Save 20% before any spending.', now, id())
  const project = newProject({ name: 'New kitchen', area: 'both', start: '2026-12-13', due: '2026-12-23' }, now, id())
  const review = newReview('evening', now, id())
  const water = newHealthLog({ kind: 'water', day: '2026-12-17', value: 750, note: '' }, now, id())
  const habit = newHabit({ name: 'Early to bed', mode: 'challenge', when: 'night', start: '2026-12-17', days: 7, area: 'personal' }, now, id())
  const bottle = newPortion({ use: 'water', name: 'Green tin bottle', amount: 750, unit: 'ml', icon: '🟢' }, now, id())
  const meal = newMeal({ day: '2026-12-17', meal: 'lunch', text: 'Dal and rice', place: 'home', area: 'personal', amount: 350, unit: 'g', protein: 14, kcal: 420, note: 'Felt good' }, now, id())
  const milk = newGrocery('Milk', '2 L', now, id())
  const reel = newInbox({ title: 'Balcony garden reel', url: 'https://www.instagram.com/reel/DAbc123/', note: 'Try in March', idea: 'plan', tags: ['garden'], area: 'personal' }, now, id())
  const { meta, chunks } = await newFile({ kind: 'bill', name: 'bill.jpg', mime: 'image/jpeg', bytes: new Uint8Array([1, 2, 3]), day: '2026-12-17' }, now, id)
  const social = newUsageLimit({ name: 'Social media', apps: [{ app: 'com.instagram.android', name: 'Instagram' }], minutes: 60 }, now, id())
  const loan = newPending({ area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: person.id, day: '2026-12-01', due: '2026-12-15', why: 'He set the date himself', method: 'upi', decisionId: settled.id, notes: 'Second time' }, now, id())
  return [
    loan,
    payPending(loan, 500000, now),
    newPending({ area: 'both', side: 'mine', title: 'Send the plan', day: '2026-12-16' }, now, id()),
    entry({ area: 'both', kind: 'note', text: 'A thought' }),
    task,
    updateTask(task, { status: 'progress' }, now),
    entry({ area: 'professional', kind: 'schedule', text: 'Standup', time: '09:30' }),
    lunch,
    editMoney(lunch, { why: 'With a client', method: 'upi' }, now),
    entry({ area: 'personal', kind: 'received', text: 'Paid back', amount: 5000, personId: person.id }),
    entry({ area: 'personal', kind: 'budget', text: 'Monthly budget', amount: 2000000 }),
    newLimit('food', 500000, now, id()),
    person,
    updatePerson(person, { colour: 'green' }, now),
    ratePerson(updatePerson(person, { colour: 'green', known: 'From school' }, now), 2, 'Always on time', now),
    newContact({ personId: person.id, day: '2026-12-17', how: 'call', note: '' }, now, id()),
    decision,
    change(decision, { title: 'Lend at most 2,000' }, now),
    newPoint(decision.id, 'Asked again today', now, id()),
    updateTask(updateTask(task, { status: 'progress' }, now), { status: 'blocked', blockedReason: 'Waiting for the bank', projectId: 'p-1' }, now),
    settled,
    markReview(place(settled, 'bylaw', '2027-01-01', now), true, now),
    bylaw,
    amendBylaw(bylaw, 'Savings first', 'Save 25% before any spending.', now),
    project,
    setProgress(project, 60, now),
    newHealthLog({ kind: 'sleep', day: '2026-12-17', value: 7.5, note: '' }, now, id()),
    newHealthTarget('sleepHours', 7, now, id()),
    water,
    removeLog(water, now),
    newHealthLog({ kind: 'mood', day: '2026-12-17', value: 4, note: 'Calm' }, now, id()),
    newHealthTarget('proteinG', 60, now, id()),
    habit,
    changeHabit(habit, { name: 'In bed by 11' }, now),
    newTick(habit.id, '2026-12-17', true, now, id()),
    bottle,
    changePortion(bottle, { hidden: true }, now),
    meal,
    changeMeal(meal, { place: 'outside' }, now),
    milk,
    changeGrocery(milk, { got: true }, now),
    newPlan('2026-12-18', 'dinner', 'Khichdi', now, id()),
    reel,
    changeInbox(reel, { status: 'used', projectId: project.id }, now),
    updateTask(entry({ area: 'personal', kind: 'task', text: 'Sort the papers' }), { labels: ['Bank', 'Clients'], notes: 'The blue folder' }, now),
    changeLabels(BASIC_LABELS, [{ name: 'Bank', colour: 'teal' }, { name: 'Garden', colour: 'green' }], now),
    newSticky('Gas cylinder: book on Monday', 'yellow', 'personal', now, crypto.randomUUID()),
    changePlanner(BASIC_PLANNER, { off: ['groceries'], own: ['Gym log'] }, now),
    // Made on the phone, only read here.
    { type: 'phone', id: id(), version: 1, created: now.toISOString(), phone: 'phone-1', screenTime: true, health: ['steps'] },
    { type: 'usage', id: id(), version: 1, created: now.toISOString(), phone: 'phone-1', day: '2026-12-16', minutes: 95, pickups: 40, apps: [{ app: 'com.instagram.android', name: 'Instagram', minutes: 61 }] },
    social,
    changeUsageLimit(social, { minutes: 45 }, now),
    review,
    start(review, now),
    updateProfile(currentProfile([]), { name: 'Prashant' }, now),
    meta,
    ...chunks,
  ]
}
