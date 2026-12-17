import { expect, test } from 'vitest'
import { change, newBylaw, newDecision, newPoint, type BoardRecord } from './decisions'
import { oneOfEveryKind } from './every-kind.test-data'
import { newLimit } from './finance'
import { newHealthTarget } from './health'
import { newContact, newPerson } from './people'
import { newEntry, type NewEntry } from './records'
import { markAbsent, newReview } from './reviews'
import { buildIndex, search } from './search'
import { searchDocs } from './search-docs'
import { updateTask } from './tasks'

const now = new Date('2026-12-17T20:00:00')
let n = 0
const id = () => `id-${++n}`
const entry = (f: NewEntry) => newEntry(f, now, id())
const titles = (records: BoardRecord[], q: string, tab?: string) => search(buildIndex(searchDocs(records, now)), q, { tab }).hits.map((d) => d.title)

test('every kind of record can be found, each on its own tab', async () => {
  const records = await oneOfEveryKind(now, id)
  const docs = searchDocs(records, now)
  expect(docs.map((d) => `${d.tab}: ${d.type}: ${d.title}`).sort()).toEqual([
    'bylaws: Bylaw: Savings first',
    'decisions: Decision: Lend at most 2,000',
    'decisions: Decision: Savings first',
    'decisions: Point: Asked again today',
    'health: Food: Dal and rice',
    'health: Grocery: Milk',
    'health: Habit: In bed by 11',
    'health: Health: Mood 4 of 5',
    'health: Health: Sleep 7.5 hours',
    'health: Meal plan: Khichdi',
    'health: Screen-time limit: Social media',
    'health: Target: Protein a day (g): 60',
    'health: Target: Sleep a night (hours): 7',
    'home: Note: A thought',
    'home: Schedule: Standup',
    'home: Sticky: Gas cylinder: book on Monday',
    'inbox: Inbox: Balcony garden reel',
    'money: Bill: bill.jpg',
    'money: Budget: Monthly budget',
    'money: Got money: Paid back',
    'money: Limit: Food limit',
    'money: Spend: Lunch',
    'pending: I promised: Send the plan',
    'pending: Owed to me: Rent help',
    'people: Contact: Call with Ravi',
    'people: Person: Ravi',
    'projects: Project: New kitchen',
    'reviews: Review: Evening review',
    'tasks: Task: Send the invoice',
    'tasks: Task: Sort the papers',
  ])
  // Pieces of files and the profile are never in the search.
  const all = JSON.stringify(docs)
  expect(all).not.toContain('Prashant')
  for (const r of records) if ('type' in r && r.type === 'fileChunk') expect(all).not.toContain(r.data)
})

test('only the newest version counts', () => {
  const task = entry({ area: 'both', kind: 'task', text: 'Old words' })
  const later = updateTask(task, { text: 'Fresh words', status: 'done' }, now)
  expect(titles([task, later], 'old')).toEqual([])
  expect(titles([later, task], 'fresh done')).toEqual(['Fresh words'])
  const d = newDecision({ area: 'both', title: 'First title', reason: 'Because', coolingHours: 24 }, now, id())
  expect(titles([d, change(d, { title: 'Second title' }, now)], 'title')).toEqual(['Second title'])
  const food = [newLimit('food', 100, new Date('2026-12-01T10:00:00'), id()), newLimit('food', 900, now, id())]
  expect(searchDocs(food, now).map((x) => x.amount)).toEqual([900])
  const steps = [newHealthTarget('stepsPerDay', 5000, new Date('2026-12-01T10:00:00'), id()), newHealthTarget('stepsPerDay', 8000, now, id())]
  expect(searchDocs(steps, now).map((x) => x.title)).toEqual(['Steps a day: 8,000'])
})

test('what is written around a record finds it: person, reason, category, label, amount', () => {
  const ravi = newPerson({ name: 'Ravi', relation: 'Cousin', notes: 'Owes for the fridge' }, now, id())
  const spend = entry({ area: 'personal', kind: 'spend', text: 'Petrol', amount: 1250000, category: 'transport', overReason: 'Highway', personId: ravi.id })
  const task = entry({ area: 'professional', kind: 'task', text: 'Send papers', label: 'Bank', priority: 'urgent' })
  const d = newDecision({ area: 'both', title: 'No lending', reason: 'Savings goal', coolingHours: 24, personId: ravi.id }, now, id())
  const review = markAbsent(newReview('weekly', now, id()), 'Travelling to Pune', now)
  const all: BoardRecord[] = [ravi, spend, task, d, newPoint(d.id, 'He asked again', now, id()), review, newBylaw(1, 'Calm', 'No big spends at night', now, id()), newContact({ personId: ravi.id, day: '2026-12-16', how: 'met', note: 'Tea at home' }, now, id())]
  expect(titles(all, 'ravi', 'money')).toEqual(['Petrol'])
  expect(titles(all, 'highway')).toEqual(['Petrol'])
  expect(titles(all, '12500')).toEqual(['Petrol'])
  expect(titles(all, '12.5k')).toEqual(['Petrol'])
  expect(titles(all, 'urgent bank')).toEqual(['Send papers'])
  expect(titles(all, 'fridge')).toEqual(['Ravi'])
  expect(titles(all, 'savings')).toEqual(['No lending'])
  expect(titles(all, 'pune')).toEqual(['Weekly review'])
  expect(titles(all, 'night')).toEqual(['Calm'])
  expect(titles(all, 'tea')).toEqual(['Met with Ravi'])
  expect(titles(all, 'lending')).toEqual(['No lending', 'He asked again'])
})

test('the detail names the facts; dates are shown but not searched', () => {
  const d = searchDocs([entry({ area: 'personal', kind: 'spend', text: 'Lunch', amount: 25000, category: 'food', necessary: true })], now)[0]
  expect(d.rows.map((r) => [r.label, r.value])).toEqual([
    ['Type', 'Spend'],
    ['Day', '17 Dec 2026'],
    ['Amount', '₹250'],
    ['Category', 'Food'],
    ['Necessary?', 'Necessary'],
    ['Area', 'Personal'],
  ])
  expect(d.when).toBe('17 Dec 2026')
  expect(titles([entry({ area: 'both', kind: 'note', text: 'Hello' })], 'dec')).toEqual([])
})

test('newest first, also within one day', () => {
  const at = (h: string, text: string) => newEntry({ area: 'both', kind: 'note', text }, new Date(`2026-12-17T${h}:00:00`), id())
  expect(titles([at('09', 'Tea early'), at('18', 'Tea late'), at('12', 'Tea noon')], 'tea')).toEqual(['Tea late', 'Tea noon', 'Tea early'])
})

test('a person who is gone leaves no "undefined" behind', () => {
  const docs = searchDocs([entry({ area: 'both', kind: 'received', text: 'Back', amount: 100, personId: 'nobody' }), newContact({ personId: 'nobody', day: '2026-12-16', how: 'call', note: '' }, now, id()), newPoint('nothing', 'Alone', now, id())], now)
  expect(docs.map((d) => d.title)).toEqual(['Back', 'Call', 'Alone'])
  expect(JSON.stringify(docs)).not.toMatch(/undefined|null/)
})

test('10,000 records are made ready quickly', () => {
  const many = Array.from({ length: 10_000 }, (_, i) => entry({ area: 'personal', kind: i % 2 ? 'spend' : 'note', text: `Words ${i} tea milk`, amount: i % 2 ? i * 100 : undefined, category: i % 2 ? 'food' : undefined }))
  const t = performance.now()
  buildIndex(searchDocs(many, now))
  expect(performance.now() - t).toBeLessThan(1500)
})
