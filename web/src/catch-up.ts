// Catch up (owner 2026-12-17, D3): what changed since this device was last used. What came from the
// other devices, and what time itself changed: late, behind, binding, over a limit, due for a talk.
// Pure; the phone has the same in app/lib/src/catch_up.dart.

import { bindingAt, latest, statusOf, type BoardRecord, type Decision } from './decisions'
import { currentLimits, type Limit } from './finance'
import { dueForContact, type Contact, type Person } from './people'
import { isLate, openPending, type Pending } from './pending'
import { isBehind, type Project } from './projects'
import { CATEGORIES, CATEGORY_LABEL, latestVersions, localDay, type Entry } from './records'
import { searchDocs } from './search-docs'

export interface News { key: string; title: string; sub: string; tab: string; card?: string }
export const MAX_NEWS = 50

const of = <T extends BoardRecord>(records: BoardRecord[], type: string) => records.filter((r) => 'type' in r && r.type === type) as T[]

/** `since`: when this device was last used. `opened`: when it was opened now; later changes are his own. */
export function catchUp(records: BoardRecord[], since: Date, opened: Date, now: Date): News[] {
  const out: News[] = []
  const entries = records.filter((r): r is Entry => !('type' in r))

  const limits = currentLimits(of<Limit>(records, 'limit'))
  const month = localDay(now).slice(0, 7)
  const spent = (c: string, at?: Date) => latestVersions(at ? entries.filter((e) => new Date(e.created) <= at) : entries)
    .filter((e) => e.kind === 'spend' && e.category === c && e.day.startsWith(`${month}-`)).reduce((s, e) => s + (e.amount ?? 0), 0)
  for (const c of CATEGORIES) {
    const limit = limits[c]
    if (limit !== undefined && spent(c) > limit && spent(c, since) <= limit) out.push({ key: `limit-${c}`, title: `Over the ${CATEGORY_LABEL[c]} limit`, sub: 'This month', tab: 'money' })
  }
  for (const p of openPending(of<Pending>(records, 'pending')))
    if (isLate(p, now) && !isLate(p, since)) out.push({ key: `late-${p.id}`, title: p.title, sub: 'Its day has passed', tab: 'pending', card: p.id })
  for (const p of latest(of<Project>(records, 'project')))
    if (isBehind(p, now) && !isBehind(p, since)) out.push({ key: `behind-${p.id}`, title: p.name, sub: 'Now behind', tab: 'projects', card: p.id })
  for (const d of latest(of<Decision>(records, 'decision')))
    if (statusOf(d, now) === 'binding' && bindingAt(d) > since && bindingAt(d) <= now) out.push({ key: `binding-${d.id}`, title: d.title, sub: 'Now binding', tab: 'decisions', card: d.id })
  const contacts = of<Contact>(records, 'contact')
  for (const p of latest(of<Person>(records, 'person')))
    if (dueForContact(p, contacts, now) && !dueForContact(p, contacts, since)) out.push({ key: `talk-${p.id}`, title: `Get in touch with ${p.name}`, sub: 'Due now', tab: 'people', card: p.id })

  const fresh = new Set(records.filter((r) => { const at = new Date(r.created); return at > since && at < opened }).map((r) => r.id))
  if (fresh.size)
    for (const d of searchDocs(records, now)) if (fresh.has(d.id)) out.push({ key: `doc-${d.id}`, title: d.title, sub: `${d.type}, from another device`, tab: d.tab, card: d.card })
  return out.slice(0, MAX_NEWS)
}

const KEY = 'prfc.looked'
/** When this device was last used; null the first time. */
export const looked = {
  get: (): Date | null => {
    const d = new Date(localStorage.getItem(KEY) ?? '')
    return Number.isNaN(d.getTime()) ? null : d
  },
  set: (d: Date) => localStorage.setItem(KEY, d.toISOString()),
}
