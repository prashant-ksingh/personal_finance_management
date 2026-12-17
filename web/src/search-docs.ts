// Every record of the board as something to search: one Doc per record, newest version only.
// Made from the opened records in memory; nothing is stored or sent. The phone has the same
// in app/lib/src/search_docs.dart.

import { bindingAt, latest, statusOf, type BoardRecord, type Status } from './decisions'
import { HEALTH_LABEL, HEALTH_UNIT, TARGET_LABEL } from './health'
import { spent as timeWords, usageLimits } from './usage'
import { IDEA_LABEL, INBOX_STATUS_LABEL, inboxList, sourceOf } from './inbox'
import { HABIT_MODE_LABEL, HABIT_WHEN_LABEL, MEAL_LABEL, measure } from './life'
import { HOW_LABEL, PERSON_COLOURS } from './people'
import { PERIOD_LABEL, type Review } from './reviews'
import { AREA_LABEL, CATEGORY_LABEL, METHOD_LABEL, formatRupees, KIND_LABEL, localDay, type Entry } from './records'
import type { Doc } from './search'
import { labelsOf, PRIORITY_LABEL, STATUS_LABEL, taskStatus } from './tasks'
import { kindOf } from './pending'
import { PROJECT_STATUS_LABEL } from './projects'

export interface Row {
  label: string
  value: string
  /** Shown in the detail, but its words do not find the record (dates, counts). */
  quiet?: true
}
export interface BoardDoc extends Doc {
  type: string
  /** The day, in words. */
  when: string
  rows: Row[]
  /** The card to scroll to on its tab. */
  card: string
  /** Open its details too, not only its place in the list. */
  open?: boolean
}

const DECISION_STATUS: Record<Status, string> = { cooling: 'Cooling', binding: 'Binding', withdrawn: 'Withdrawn', overturned: 'Overturned', completed: 'Completed', expired: 'Expired' }
const REVIEW_STATUS: Record<Review['status'], string> = { scheduled: 'Scheduled', open: 'Open', done: 'Done', absent: 'Absent' }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function dayWords(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}
const dayOf = (iso: string) => localDay(new Date(iso))

const say = (label: string, value: string | undefined): Row[] => (value ? [{ label, value }] : [])
const show = (label: string, value: string | undefined): Row[] => (value ? [{ label, value, quiet: true }] : [])

export function searchDocs(records: BoardRecord[], now: Date): BoardDoc[] {
  // Ids are unique within one kind, so the newest version is picked per kind.
  const kinds = new Map<string, BoardRecord[]>()
  for (const r of records) {
    const k = 'type' in r ? r.type : 'entry'
    const list = kinds.get(k)
    if (list) list.push(r)
    else kinds.set(k, [r])
  }
  const of = <T extends BoardRecord>(k: string) => latest((kinds.get(k) ?? []) as (BoardRecord & T)[])
  /** Limits and targets: each set is a new record, and the newest one counts. */
  const newest = <T extends { created: string }>(rows: T[], key: (r: T) => string) => {
    const m = new Map<string, T>()
    for (const r of rows) if (!m.has(key(r)) || r.created > m.get(key(r))!.created) m.set(key(r), r)
    return [...m.values()]
  }

  type Of<K extends string> = Extract<BoardRecord, { type: K }>
  const people = of<Of<'person'>>('person')
  const names = new Map(people.map((p) => [p.id, p.name]))
  const decisions = of<Of<'decision'>>('decision')
  const decided = new Map(decisions.map((d) => [d.id, d.title]))
  const entries = of<Entry>('entry') as Entry[]
  const projects = new Map(of<Of<'project'>>('project').map((p) => [p.id, p.name]))
  const spent = new Map(entries.filter((e) => e.kind === 'spend').map((e) => [e.id, e.text]))

  const out: BoardDoc[] = []
  const put = (r: { id: string; created: string }, tab: string, type: string, title: string, day: string, rows: Row[], more: { amount?: number; card?: string } = {}) => {
    const all = [...say('Type', type), ...show('Day', dayWords(day)), ...show('Amount', more.amount === undefined ? undefined : formatRupees(more.amount)), ...rows]
    out.push({
      id: r.id,
      tab,
      type,
      title,
      text: all.filter((x) => !x.quiet).map((x) => x.value).join(' '),
      at: `${day} ${r.created}`,
      when: dayWords(day),
      rows: all,
      card: more.card ?? r.id,
      ...(more.amount === undefined ? {} : { amount: more.amount }),
    })
  }

  for (const e of entries) {
    const area = say('Area', AREA_LABEL[e.area])
    const person = say('Person', e.personId && names.get(e.personId))
    if (e.kind === 'task') {
      put(e, 'tasks', KIND_LABEL.task, e.text, e.day, [
        ...say('Status', STATUS_LABEL[taskStatus(e)]),
        ...(e.priority && e.priority !== 'none' ? say('Priority', PRIORITY_LABEL[e.priority]) : []),
        ...show('Due', e.due && dayWords(e.due)),
        ...say('Label', labelsOf(e).join(', ') || undefined), ...say('Notes', e.notes),
        ...say('Blocked by', e.blockedReason),
        ...say('Project', e.projectId && projects.get(e.projectId)),
        ...area,
      ])
    } else if (e.kind === 'note' || e.kind === 'schedule') {
      put(e, 'home', KIND_LABEL[e.kind], e.text, e.day, [...show('Time', e.time), ...area])
    } else {
      put(
        e,
        'money',
        KIND_LABEL[e.kind],
        e.text,
        e.day,
        [
          ...say('Category', e.category && CATEGORY_LABEL[e.category]),
          ...person,
          ...show('Necessary?', e.necessary === undefined ? undefined : e.necessary ? 'Necessary' : 'Not necessary'),
          ...(e.important ? say('Marked', 'Important') : []),
          ...say('Over a limit because', e.overReason),
          ...say('Reason', e.why),
          ...say('Comment', e.notes),
          ...show('Paid by', e.method && METHOD_LABEL[e.method]),
          ...area,
        ],
        { amount: e.amount },
      )
    }
  }
  for (const l of newest(of<Of<'limit'>>('limit'), (x) => x.category)) {
    put(l, 'money', 'Limit', `${CATEGORY_LABEL[l.category]} limit`, dayOf(l.created), show('For', 'Each month'), { amount: l.amount })
  }
  for (const s of of<Of<'sticky'>>('sticky')) {
    if (!s.down) put(s, 'home', 'Sticky', s.text, dayOf(s.created), [])
  }
  for (const f of of<Of<'file'>>('file')) {
    if (f.kind === 'photo') continue // found through its meal
    if (f.pendingId) {
      put(f, 'pending', 'Proof', f.name, f.day, [], { card: f.pendingId })
      continue
    }
    const on = f.recordId && (entries.some((e) => e.id === f.recordId) ? 'tasks' : of<Of<'project'>>('project').some((p) => p.id === f.recordId) ? 'projects' : 'decisions')
    if (on) {
      put(f, on, 'Paper', f.name, f.day, [], { card: f.recordId })
      continue
    }
    put(f, 'money', f.kind === 'bill' ? 'Bill' : 'Bank statement', f.name, f.day, [...say('Account', f.account), ...say('For the spend', f.spendId && spent.get(f.spendId))])
  }
  for (const p of people) {
    put(p, 'people', 'Person', p.name, dayOf(p.created), [
      ...say('Who they are', p.relation),
      ...say('How you know them', p.known),
      ...show('Rating', p.rating === undefined ? undefined : `${p.rating} of 10`),
      ...say('Colour', p.colour && PERSON_COLOURS[p.colour].label),
      ...say('Notes', p.notes),
      ...show('Keep in touch', p.keepInTouchDays ? `Every ${p.keepInTouchDays} days` : undefined),
      ...show('Limit each month', p.monthlyLimit === undefined ? undefined : formatRupees(p.monthlyLimit)),
      ...(p.status === 'archived' ? say('Status', 'Archived') : []),
    ])
  }
  for (const c of of<Of<'contact'>>('contact')) {
    const name = names.get(c.personId)
    put(c, 'people', 'Contact', name ? `${HOW_LABEL[c.how]} with ${name}` : HOW_LABEL[c.how], c.day, [...say('Note', c.note), ...say('Against the decision', c.againstDecision && decided.get(c.againstDecision)), ...say('Reason', c.reason)], { card: c.personId })
  }
  for (const d of decisions) {
    put(d, 'decisions', 'Decision', d.title, dayOf(d.startedAt), [
      ...say('Status', DECISION_STATUS[statusOf(d, now)]),
      ...say('Reason', d.reason),
      ...say('Person', d.personId && names.get(d.personId)),
      ...show('Binding from', dayWords(localDay(bindingAt(d)))),
      ...show('Until', d.endDate && dayWords(d.endDate)),
      ...say('Put in place', d.placed && (d.placed === 'bylaw' ? 'Bylaws' : 'Implemented')),
      ...show('In effect from', d.effective && dayWords(d.effective)),
      ...say('Review', d.review && 'Marked for review'),
      ...say('Conclusion', d.note),
      ...say('Area', AREA_LABEL[d.area]),
    ])
  }
  for (const p of of<Of<'point'>>('point')) {
    put(p, 'decisions', 'Point', p.text, dayOf(p.created), say('On the decision', decided.get(p.decisionId)), { card: p.decisionId })
  }
  for (const b of of<Of<'bylaw'>>('bylaw')) {
    put(b, 'bylaws', 'Bylaw', b.title, dayOf(b.created), [...show('Number', `${b.number}`), ...say('Text', b.text), ...say('Status', b.status === 'repealed' ? 'Repealed' : 'In force')])
  }
  for (const p of of<Of<'project'>>('project')) {
    put(p, 'projects', 'Project', p.name, p.start, [
      ...say('Status', PROJECT_STATUS_LABEL[p.status]),
      ...show('Progress', `${p.progress}%`),
      ...show('Due', dayWords(p.due)),
      ...say('Why it is behind', p.behindReason),
      ...say('Blocked by', p.blockedReason),
      ...say('Area', AREA_LABEL[p.area]),
    ])
  }
  for (const h of of<Of<'health'>>('health')) {
    if (h.removed) continue
    put(h, 'health', 'Health', `${HEALTH_LABEL[h.kind]} ${h.value.toLocaleString('en-IN')} ${HEALTH_UNIT[h.kind]}`, h.day, say('Note', h.note))
  }
  for (const t of newest(of<Of<'healthTarget'>>('healthTarget'), (x) => x.target)) {
    put(t, 'health', 'Target', `${TARGET_LABEL[t.target]}: ${t.amount.toLocaleString('en-IN')}`, dayOf(t.created), [])
  }
  const habits = of<Of<'habit'>>('habit')
  for (const h of habits) {
    put(h, 'health', 'Habit', h.name, h.start, [
      ...say('Kind', h.days ? `${HABIT_MODE_LABEL[h.mode]}, ${h.days} days` : HABIT_MODE_LABEL[h.mode]),
      ...(h.when === 'any' ? [] : say('When', HABIT_WHEN_LABEL[h.when])),
      ...(h.status === 'archived' ? say('Status', 'Archived') : []),
      ...say('Area', AREA_LABEL[h.area]),
    ])
  }
  for (const m of of<Of<'meal'>>('meal')) {
    if (m.removed) continue
    put(m, 'health', 'Food', m.text, m.day, [
      ...say('Meal', MEAL_LABEL[m.meal]),
      ...say('Where', m.place === 'home' ? 'Home' : 'Outside'),
      ...show('How much', m.amount === undefined ? undefined : measure(m.amount, m.unit)),
      ...show('Protein', m.protein === undefined ? undefined : `${m.protein} g`),
      ...show('Energy', m.kcal === undefined ? undefined : `${m.kcal} kcal`),
      ...say('Note', m.note),
      ...say('Area', AREA_LABEL[m.area]),
    ])
  }
  for (const g of of<Of<'grocery'>>('grocery')) {
    if (g.removed) continue
    put(g, 'health', 'Grocery', g.text, dayOf(g.created), [...say('How much', g.qty), ...say('Status', g.got ? 'Got it' : 'To buy')])
  }
  for (const p of newest(of<Of<'mealPlan'>>('mealPlan'), (x) => `${x.day} ${x.meal}`)) {
    if (p.text) put(p, 'health', 'Meal plan', p.text, p.day, say('Meal', MEAL_LABEL[p.meal]), { card: `plan-${p.day}-${p.meal}` })
  }
  for (const l of usageLimits((kinds.get('usageLimit') ?? []) as Of<'usageLimit'>[])) {
    put(l, 'health', 'Screen-time limit', l.name, dayOf(l.created), [...show('Each day', timeWords(l.minutes)), ...say('Apps', l.apps.map((a) => a.name).join(', ') || 'The whole phone')])
  }
  for (const p of of<Of<'pending'>>('pending')) {
    put(p, 'pending', kindOf(p), p.title, p.day, [
      ...say('Person', p.personId && names.get(p.personId)),
      ...show('Due', p.due && dayWords(p.due)),
      ...say('Reason', p.why),
      ...say('Paid by', p.method && METHOD_LABEL[p.method]),
      ...say('Decision', p.decisionId && decided.get(p.decisionId)),
      ...say('Notes', p.notes),
      ...say('Status', p.status === 'open' ? 'Open' : p.status === 'done' ? 'Settled' : 'Dropped'),
      ...say('Area', AREA_LABEL[p.area]),
    ], p.amount === undefined ? {} : { amount: p.amount })
  }
  for (const i of inboxList((kinds.get('inbox') ?? []) as Of<'inbox'>[])) {
    put(i, 'inbox', 'Inbox', i.title, dayOf(i.since), [
      ...say('From', i.url && sourceOf(i.url)),
      ...show('Link', i.url),
      ...say('Note', i.note),
      ...say('Idea for', i.idea && IDEA_LABEL[i.idea]),
      ...say('Tags', i.tags.join(', ')),
      ...say('Project', projects.get(i.projectId ?? '')),
      ...say('Status', INBOX_STATUS_LABEL[i.status]),
      ...say('Area', AREA_LABEL[i.area]),
    ])
  }
  for (const r of of<Of<'review'>>('review')) {
    put(r, 'reviews', 'Review', PERIOD_LABEL[r.period], dayOf(r.scheduledAt), [...show('For', r.key), ...say('Status', REVIEW_STATUS[r.status]), ...say('Conclusion', r.conclusion), ...say('Absent because', r.absentReason)])
  }
  return out
}
