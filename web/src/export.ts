// Export: everything is built on this device from decrypted records and never
// sent anywhere. Per export: date range, sections, columns, hidden names, and an
// optional password lock. Formats: JSON and Markdown (for an AI), CSV tables in
// a ZIP (for an auditor); the printed report gives the PDF.

import type { Sticky } from './stickies'
import { latest, statusOf, type BoardRecord, type Bylaw, type Decision } from './decisions'
import type { Limit } from './finance'
import { currentLogs, HEALTH_LABEL, HEALTH_UNIT, type HealthLog } from './health'
import { IDEA_LABEL, INBOX_STATUS_LABEL, inboxList, type InboxItem } from './inbox'
import { usageDays, type Usage } from './usage'
import { groceryList, HABIT_MODE_LABEL, MEAL_LABEL, MEALS, measure, planFor, type Grocery, type Habit, type HabitTick, type Meal, type MealPlan } from './life'
import { HOW_LABEL, type Contact, type Person } from './people'
import { kindOf, type Pending } from './pending'
import type { Project } from './projects'
import { CATEGORY_LABEL, METHOD_LABEL, latestVersions, localDay, type Area, type Entry } from './records'
import { PERIOD_LABEL, periodBounds, type Review } from './reviews'

export const SECTIONS = ['diary', 'money', 'projects', 'people', 'health', 'decisions', 'bylaws', 'reviews', 'inbox'] as const
export type Section = (typeof SECTIONS)[number]
export const SECTION_LABEL: Record<Section, string> = {
  diary: 'Diary and schedule',
  money: 'Finance',
  projects: 'Projects',
  people: 'People',
  health: 'Health',
  decisions: 'Decisions',
  bylaws: 'Bylaws',
  reviews: 'Reviews',
  inbox: 'Inbox',
}

export interface ExportOptions {
  /** YYYY-MM-DD, inclusive */
  from: string
  to: string
  sections: Section[]
  columns: Area[]
  hideNames: boolean
}

/** The periods people ask for. The money year starts in April. */
export function exportRanges(now: Date): { label: string; from: string; to: string }[] {
  const y = now.getFullYear(), m = now.getMonth(), today = localDay(now)
  const monday = new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7))
  return [
    { label: 'This week', from: localDay(monday), to: today },
    { label: 'This month', from: localDay(new Date(y, m, 1)), to: today },
    { label: 'Last month', from: localDay(new Date(y, m - 1, 1)), to: localDay(new Date(y, m, 0)) },
    { label: 'Money year (from April)', from: localDay(new Date(m >= 3 ? y : y - 1, 3, 1)), to: today },
  ]
}

export interface Table {
  name: string
  title: string
  columns: string[]
  rows: string[][]
}

const isEntry = (r: BoardRecord): r is Entry => !('type' in r)
const of = <T extends BoardRecord>(records: BoardRecord[], type: string) => records.filter((r) => 'type' in r && r.type === type) as T[]
const rupees = (paise: number) => (paise / 100).toFixed(2)
const yesNo = (v: boolean | undefined) => (v === true ? 'Yes' : v === false ? 'No' : '')

/** Replace each whole name (any case) with its alias. Longest names first. */
export function hideNames(text: string, aliases: Map<string, string>): string {
  let out = text
  const names = [...aliases.keys()].sort((a, b) => b.length - a.length)
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'), aliases.get(name)!)
  }
  return out
}

function alias(i: number): string {
  return i < 26 ? `Person ${String.fromCharCode(65 + i)}` : `Person ${i + 1}`
}

/** Person A, Person B… by when each was last written. */
export const aliases = (people: Person[]): Map<string, string> =>
  new Map(latest(people).sort((a, b) => a.created.localeCompare(b.created)).map((p, i) => [p.name, alias(i)]))

export function buildTables(records: BoardRecord[], o: ExportOptions, now: Date): Table[] {
  const inRange = (day: string) => day >= o.from && day <= o.to
  const inCols = (a: Area) => o.columns.includes(a)
  const people = latest(of<Person>(records, 'person')).sort((a, b) => a.created.localeCompare(b.created))
  const names = new Map(people.map((p, i) => [p.name, alias(i)]))
  const nameOf = (id?: string) => {
    if (!id) return ''
    const p = people.find((x) => x.id === id)
    return p ? (o.hideNames ? names.get(p.name)! : p.name) : ''
  }
  const tables: Table[] = []
  const add = (name: Section | string, title: string, columns: string[], rows: string[][]) => tables.push({ name, title, columns, rows })
  const want = (s: Section) => o.sections.includes(s)

  const allEntries = latestVersions(records.filter(isEntry))
  const entries = allEntries.filter((e) => inRange(e.day) && inCols(e.area))
  const byDay = (a: { day: string; time?: string }, b: { day: string; time?: string }) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '')

  if (want('diary'))
    add('diary', 'Diary and schedule', ['Day', 'Time', 'Column', 'What', 'Kind'],
      entries.filter((e) => e.kind === 'note' || e.kind === 'task' || e.kind === 'schedule').sort(byDay).map((e) => [e.day, e.time ?? '', e.area, e.text, e.kind]))

  if (want('diary'))
    add('stickies', 'Stickies', ['Changed on', 'Column', 'What', 'Status'],
      latest(of<Sticky>(records, 'sticky')).filter((s) => inRange(localDay(new Date(s.created))) && inCols(s.area)).map((s) => [localDay(new Date(s.created)), s.area, s.text, s.down ? 'Taken down' : 'Up']))

  if (want('money')) {
    add('money', 'Money spent', ['Day', 'Column', 'What', 'Category', 'Necessary', 'Important', 'Amount (₹)', 'Over-limit reason', 'Paid by', 'Reason', 'Comment'],
      entries.filter((e) => e.kind === 'spend').sort(byDay).map((e) => [
        e.day, e.area, e.text, e.category ? CATEGORY_LABEL[e.category] : '', yesNo(e.necessary), e.important ? 'Yes' : '', rupees(e.amount ?? 0), e.overReason ?? '', e.method ? METHOD_LABEL[e.method] : '', e.why ?? '', e.notes ?? '',
      ]))
    add('income', 'Money got', ['Day', 'Column', 'What', 'Amount (₹)', 'From', 'Paid by', 'Reason', 'Comment'],
      entries.filter((e) => e.kind === 'received').sort(byDay).map((e) => [e.day, e.area, e.text, rupees(e.amount ?? 0), nameOf(e.personId), e.method ? METHOD_LABEL[e.method] : '', e.why ?? '', e.notes ?? '']))
    add('budgets', 'Budgets and limits', ['Set on', 'For', 'Amount (₹)'], [
      ...entries.filter((e) => e.kind === 'budget').map((e) => [e.day, 'Monthly budget', rupees(e.amount ?? 0)]),
      ...of<Limit>(records, 'limit').filter((l) => inRange(l.created.slice(0, 10))).map((l) => [l.created.slice(0, 10), `${CATEGORY_LABEL[l.category]} limit`, rupees(l.amount)]),
    ].sort((a, b) => a[0].localeCompare(b[0])))
  }

  if (want('money'))
    add('pending', 'Pending', ['Given or promised on', 'Kind', 'What', 'Person', 'Amount (₹)', 'Paid (₹)', 'Due', 'Status', 'Reason', 'Notes'],
      latest(of<Pending>(records, 'pending')).filter((p) => inRange(p.day) && inCols(p.area)).sort(byDay).map((p) => [
        p.day, kindOf(p), p.title, nameOf(p.personId), p.amount === undefined ? '' : rupees(p.amount), p.paid ? rupees(p.paid) : '', p.due ?? '', p.status === 'open' ? 'Open' : p.status === 'done' ? 'Settled' : 'Dropped', p.why ?? '', p.notes ?? '',
      ]))

  if (want('projects'))
    add('projects', 'Projects', ['Name', 'Column', 'Start', 'Due', 'Progress (%)', 'Status', 'Why behind', 'Blocked by'],
      latest(of<Project>(records, 'project')).filter((p) => p.start <= o.to && p.due >= o.from && inCols(p.area)).map((p) => [
        p.name, p.area, p.start, p.due, String(p.progress), p.status, p.behindReason ?? '', p.blockedReason ?? '',
      ]))

  if (want('people')) {
    add('people', 'People', ['Name', 'Who they are', 'Keep in touch (days)', 'Notes', 'How you know them', 'Rating (0 best, 10 harmful)'],
      people.filter((p) => p.status === 'active').map((p) => [nameOf(p.id), p.relation, p.keepInTouchDays ? String(p.keepInTouchDays) : '', p.notes, p.known ?? '', p.rating === undefined ? '' : String(p.rating)]))
    add('contacts', 'Contacts', ['Day', 'Person', 'What happened', 'Note', 'Against a decision — reason'],
      of<Contact>(records, 'contact').filter((c) => inRange(c.day)).sort(byDay).map((c) => [c.day, nameOf(c.personId), HOW_LABEL[c.how], c.note, c.reason ?? '']))
  }

  if (want('health')) {
    add('health', 'Health', ['Day', 'What', 'Amount', 'Unit', 'Note'],
      currentLogs(of<HealthLog>(records, 'health')).filter((h) => inRange(h.day)).sort(byDay).map((h) => [h.day, HEALTH_LABEL[h.kind], String(h.value), HEALTH_UNIT[h.kind], h.note]))
    add('food', 'Food', ['Day', 'Meal', 'Column', 'What', 'Where', 'Amount', 'Protein (g)', 'kcal', 'Cost (₹)', 'Note'],
      latest(of<Meal>(records, 'meal')).filter((m) => !m.removed && inRange(m.day) && inCols(m.area))
        .sort((a, b) => a.day.localeCompare(b.day) || MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal)).map((m) => {
          const cost = m.spendId ? allEntries.find((e) => e.id === m.spendId)?.amount : undefined
          return [m.day, MEAL_LABEL[m.meal], m.area, m.text, m.place, m.amount === undefined ? '' : measure(m.amount, m.unit), String(m.protein ?? ''), String(m.kcal ?? ''), cost === undefined ? '' : rupees(cost), m.note ?? '']
        }))
    add('screen_time', 'Screen time', ['Day', 'App', 'Minutes'],
      usageDays(of<Usage>(records, 'usage')).filter((d) => inRange(d.day)).flatMap((d) => [[d.day, 'All apps', String(d.minutes)], ...d.apps.map((a) => [d.day, a.name, String(a.minutes)])]))
    const habits = latest(of<Habit>(records, 'habit')).filter((h) => inCols(h.area))
    const lastTick = new Map<string, HabitTick>()
    for (const t of of<HabitTick>(records, 'habitTick')) {
      const k = `${t.habitId} ${t.day}`
      if ((lastTick.get(k)?.created ?? '') <= t.created) lastTick.set(k, t)
    }
    add('habits', 'Habits', ['Day', 'Habit', 'Kind', 'Column', 'Done'],
      [...lastTick.values()].filter((t) => inRange(t.day)).sort(byDay).flatMap((t) => {
        const h = habits.find((x) => x.id === t.habitId)
        // For "days without", only a slip is an event.
        if (!h || (h.mode === 'without' && t.done)) return []
        return [[t.day, h.name, HABIT_MODE_LABEL[h.mode], h.area, h.mode === 'without' ? 'Slipped' : yesNo(t.done)]]
      }))
    add('groceries', 'Groceries', ['Added', 'What', 'How much', 'Got it'],
      groceryList(of<Grocery>(records, 'grocery')).filter((g) => inRange(localDay(new Date(g.created)))).map((g) => [localDay(new Date(g.created)), g.text, g.qty, yesNo(g.got)]))
    const plans = of<MealPlan>(records, 'mealPlan')
    add('meal_plan', 'Meals planned', ['Day', 'Meal', 'What'],
      [...new Set(plans.map((p) => p.day))].filter(inRange).sort().flatMap((d) => MEALS.map((m) => [d, MEAL_LABEL[m], planFor(plans, d, m)]).filter((r) => r[2])))
  }

  if (want('decisions'))
    add('decisions', 'Decisions', ['Recorded', 'Column', 'Decision', 'Why', 'Status', 'Cooling (h)', 'Ends', 'About', 'Overturn conclusion', 'Put in place', 'In effect from', 'Marked for review'],
      latest(of<Decision>(records, 'decision')).filter((d) => inRange(d.startedAt.slice(0, 10)) && inCols(d.area)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map((d) => [
        d.startedAt.slice(0, 10), d.area, d.title, d.reason, statusOf(d, now), String(d.coolingHours), d.endDate ?? '', nameOf(d.personId), d.note ?? '', d.placed ? (d.placed === 'bylaw' ? 'Bylaws' : 'Implemented') : '', d.effective ?? '', d.review ? 'Yes' : '',
      ]))

  if (want('bylaws'))
    add('bylaws', 'Bylaws', ['Number', 'Title', 'Text', 'Status'],
      latest(of<Bylaw>(records, 'bylaw')).sort((a, b) => a.number - b.number).map((b) => [String(b.number), b.title, b.text, b.status]))

  if (want('reviews'))
    add('reviews', 'Reviews', ['Review', 'Period', 'Status', 'Scheduled', 'Moves', 'Conclusion', 'Absent — reason'],
      latest(of<Review>(records, 'review')).filter((r) => {
        const { start, end } = periodBounds(r.period, r.key)
        const s = start.toISOString().slice(0, 10)
        return s <= o.to && new Date(end.getTime() - 1).toISOString().slice(0, 10) >= o.from
      }).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).map((r) => [
        PERIOD_LABEL[r.period], r.key, r.status, r.scheduledAt, String(r.moves.length), r.conclusion ?? '', r.absentReason ?? '',
      ]))

  if (want('inbox'))
    add('inbox', 'Inbox', ['Kept on', 'Title', 'Link', 'Note', 'Idea for', 'Tags', 'Column', 'Status'],
      inboxList(of<InboxItem>(records, 'inbox')).filter((i) => inRange(localDay(new Date(i.since))) && inCols(i.area)).reverse().map((i) => [
        localDay(new Date(i.since)), i.title, i.url ?? '', i.note, i.idea ? IDEA_LABEL[i.idea] : '', i.tags.join(', '), i.area, INBOX_STATUS_LABEL[i.status],
      ]))

  if (!o.hideNames) return tables
  return tables.map((t) => ({ ...t, rows: t.rows.map((row) => row.map((cell) => hideNames(cell, names))) }))
}

// ------------------------------------------------------------------ formats

/** One CSV cell. Cells that a spreadsheet would run as a formula get a leading apostrophe. */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(t: Table): string {
  return [t.columns, ...t.rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

const md = (v: string) => v.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')

export function toMarkdown(tables: Table[], title: string): string {
  const parts = [`# ${title}`, '']
  for (const t of tables) {
    parts.push(`## ${t.title}`, '')
    if (!t.rows.length) {
      parts.push('_Nothing in this period._', '')
      continue
    }
    parts.push(`| ${t.columns.map(md).join(' | ')} |`, `| ${t.columns.map(() => '---').join(' | ')} |`)
    for (const r of t.rows) parts.push(`| ${r.map(md).join(' | ')} |`)
    parts.push('')
  }
  return parts.join('\n')
}

export function toJson(tables: Table[], range: { from: string; to: string }, now: Date): string {
  const out: Record<string, Record<string, string>[]> = {}
  for (const t of tables) out[t.name] = t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])))
  return JSON.stringify({ exportedAt: now.toISOString(), from: range.from, to: range.to, tables: out }, null, 2)
}

// ------------------------------------------------------------------ zip (stored, no compression)

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (const b of data) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zip(files: { name: string; data: Uint8Array }[], now: Date): Uint8Array {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const enc = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    const head = new DataView(new ArrayBuffer(30))
    head.setUint32(0, 0x04034b50, true)
    head.setUint16(4, 20, true)
    head.setUint16(6, 0x0800, true) // UTF-8 names
    head.setUint16(8, 0, true) // stored
    head.setUint16(10, time, true)
    head.setUint16(12, date, true)
    head.setUint32(14, crc, true)
    head.setUint32(18, f.data.length, true)
    head.setUint32(22, f.data.length, true)
    head.setUint16(26, name.length, true)
    locals.push(new Uint8Array(head.buffer), name, f.data)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint16(8, 0x0800, true)
    cen.setUint16(10, 0, true)
    cen.setUint16(12, time, true)
    cen.setUint16(14, date, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, f.data.length, true)
    cen.setUint32(24, f.data.length, true)
    cen.setUint16(28, name.length, true)
    cen.setUint32(42, offset, true)
    centrals.push(new Uint8Array(cen.buffer), name)
    offset += 30 + name.length + f.data.length
  }
  const cenSize = centrals.reduce((s, p) => s + p.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, cenSize, true)
  end.setUint32(16, offset, true)
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)]
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

// ------------------------------------------------------------------ password lock

export const LOCK_ITERATIONS = 600_000
export const MIN_EXPORT_PASSWORD = 10

const b64 = (u: Uint8Array) => btoa(Array.from(u, (b) => String.fromCharCode(b)).join(''))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function keyFrom(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** The script inside the locked file. Kept tiny and self-contained: standard WebCrypto only. */
const OPENER = `
const p = JSON.parse(document.getElementById('prfc-locked').textContent);
const pw = document.getElementById('pw');
const eye = document.getElementById('eye');
const show = (on) => {
  const at = [pw.selectionStart, pw.selectionEnd];
  pw.type = on ? 'text' : 'password';
  pw.getBoundingClientRect();
  if (pw === document.activeElement) pw.setSelectionRange(...at);
  eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password');
  eye.setAttribute('aria-pressed', String(on));
};
eye.addEventListener('mousedown', (e) => e.preventDefault());
eye.addEventListener('click', () => show(pw.type === 'password'));
const u = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  show(false);
  const msg = document.getElementById('m');
  msg.textContent = 'Opening…';
  try {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.value), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: u(p.salt), iterations: p.iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u(p.iv), additionalData: new TextEncoder().encode(p.name) }, key, u(p.ct));
    const a = document.getElementById('d');
    a.href = URL.createObjectURL(new Blob([data]));
    a.download = p.name;
    a.textContent = 'Download ' + p.name;
    a.hidden = false;
    msg.textContent = 'Opened.';
  } catch {
    msg.textContent = 'That password does not open this file.';
  }
});`

const fileName = (n: string) => n.replace(/[^\w.\- ]+/g, '_').slice(0, 100) || 'export'

export async function lockExport(data: Uint8Array, name: string, password: string, iterations = LOCK_ITERATIONS): Promise<string> {
  if (password.length < MIN_EXPORT_PASSWORD) throw new Error(`The export password needs at least ${MIN_EXPORT_PASSWORD} characters.`)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const safe = fileName(name)
  const key = await keyFrom(password, salt, iterations)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(safe) }, key, data as BufferSource))
  const payload = JSON.stringify({ v: 1, name: safe, iterations, salt: b64(salt), iv: b64(iv), ct: b64(ct) }).replace(/</g, '\\u003c')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>Locked export</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#1b2430}input,button{font:inherit;min-height:44px;padding:0 .75rem}input{width:100%;box-sizing:border-box;margin:.25rem 0 .75rem}.pw{position:relative}.pw input{padding-right:3rem}.pw input::-ms-reveal{display:none}#eye{position:absolute;top:.25rem;right:0;width:48px;height:44px;padding:0;display:grid;place-items:center;border:0;background:none;color:#5b6675;cursor:pointer}#eye[aria-pressed=false] .off{display:none}a{display:block;margin-top:1rem}</style>
</head><body>
<h1>Locked export</h1>
<p>This file holds <strong>${safe}</strong>, locked with a password. Enter the password to open it. Nothing leaves this computer.</p>
<form id="f"><label for="pw">Password</label><div class="pw"><input id="pw" type="password" autocomplete="off" required spellcheck="false" autocapitalize="none"><button id="eye" type="button" aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="off" d="M4 20 20 4"/></svg></button></div><button>Open</button></form>
<p id="m" role="status"></p><a id="d" hidden></a>
<script type="application/json" id="prfc-locked">${payload}</script>
<script>${OPENER}</script>
</body></html>
`
}

/** Opens a locked file in this app (and in tests). */
export async function openLocked(html: string, password: string): Promise<{ name: string; data: Uint8Array }> {
  const m = html.match(/<script type="application\/json" id="prfc-locked">([^<]*)<\/script>/)
  if (!m) throw new Error('Not a locked export.')
  const p = JSON.parse(m[1]) as { name: string; iterations: number; salt: string; iv: string; ct: string }
  const key = await keyFrom(password, unb64(p.salt), p.iterations)
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p.iv) as BufferSource, additionalData: new TextEncoder().encode(p.name) }, key, unb64(p.ct) as BufferSource)
  return { name: p.name, data: new Uint8Array(data) }
}
