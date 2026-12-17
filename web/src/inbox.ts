// The Inbox (owner, 2026-12-17): links, reels and thoughts shared or pasted in, kept as sealed
// records until they are used. Only the link and the owner's own words are kept; nothing is
// fetched from the link. Pure functions; the phone has the same in app/lib/src/inbox.dart.

import { latest } from './decisions'
import { AREAS, type Area } from './records'

export const IDEAS = ['plan', 'health', 'money', 'people', 'learn'] as const
export type Idea = (typeof IDEAS)[number]
export const IDEA_LABEL: Record<Idea, string> = { plan: 'Plan', health: 'Health', money: 'Money', people: 'People', learn: 'Learn' }
export const INBOX_STATUSES = ['new', 'used', 'away'] as const
export type InboxStatus = (typeof INBOX_STATUSES)[number]
export const INBOX_STATUS_LABEL: Record<InboxStatus, string> = { new: 'New', used: 'Used', away: 'Put away' }
const MAX_TITLE = 200
const MAX_URL = 2000
const MAX_NOTE = 5000
const MAX_TAGS = 10
const MAX_TAG = 30

export interface InboxItem {
  type: 'inbox'
  id: string
  version: number
  created: string
  title: string
  url?: string
  note: string
  idea?: Idea
  tags: string[]
  area: Area
  status: InboxStatus
  /** The task, plan or note it became. */
  madeId?: string
  /** The project it is filed under. */
  projectId?: string
}

// ------------------------------------------------------------------ what was shared

const LINK = /https?:\/\/[^\s<>"']+/i
const SITES: [string, string[]][] = [
  ['Instagram', ['instagram.com']],
  ['YouTube', ['youtube.com', 'youtu.be']],
  ['WhatsApp', ['whatsapp.com', 'wa.me']],
  ['Facebook', ['facebook.com', 'fb.watch']],
  ['X', ['x.com', 'twitter.com']],
  ['LinkedIn', ['linkedin.com']],
  ['Reddit', ['reddit.com']],
  ['Telegram', ['t.me']],
]

/** "Instagram" for a site we know, otherwise its address. */
export function sourceOf(url: string): string {
  const host = (url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].split('@').pop() ?? '').replace(/^www\./i, '')
  const h = host.toLowerCase()
  return SITES.find(([, ends]) => ends.some((e) => h === e || h.endsWith(`.${e}`)))?.[0] ?? host
}

/** Without the marks that say who shared it (igsh, si, utm_…). Everything else stays as it was. */
function cleanUrl(url: string): string {
  const hash = url.indexOf('#')
  const head = hash < 0 ? url : url.slice(0, hash)
  const q = head.indexOf('?')
  if (q < 0) return url
  const keep = head.slice(q + 1).split('&').filter((p) => {
    const k = p.split('=')[0].toLowerCase()
    return p && !k.startsWith('utm_') && !['igsh', 'igshid', 'fbclid', 'gclid'].includes(k) && !(k === 'si' && sourceOf(url) === 'YouTube')
  })
  return head.slice(0, q) + (keep.length ? `?${keep.join('&')}` : '') + (hash < 0 ? '' : url.slice(hash))
}

/** Splits shared text into a title, the first link and the rest. */
export function readShared(text: string, subject = ''): { title: string; url?: string; note: string } {
  const found = LINK.exec(text)?.[0].replace(/[.,;:!?)\]]+$/, '')
  const url = found && cleanUrl(found)
  const lines = (found ? text.replace(found, '') : text).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => /[^\s.,;:!?()[\]]/.test(l))
  let title = subject.replace(/\s+/g, ' ').trim()
  if (lines.length && (!title || lines[0] === title)) title = lines.shift()!
  if (title.length > MAX_TITLE) {
    lines.unshift(title)
    title = `${title.slice(0, MAX_TITLE - 1)}…`
  }
  return { title: title || (url ? `${sourceOf(url)} link` : ''), ...(url ? { url } : {}), note: lines.join('\n') }
}

/** "#Garden, home home" → garden, home. */
export function readTags(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((t) => t.replace(/^#+/, '').toLowerCase().slice(0, MAX_TAG)).filter(Boolean))].slice(0, MAX_TAGS)
}

// ------------------------------------------------------------------ records

type Fields = Pick<InboxItem, 'title' | 'url' | 'note' | 'idea' | 'tags' | 'area'>

function checked(i: InboxItem): InboxItem {
  const title = i.title.trim()
  const url = i.url?.trim()
  if (!title) throw new Error('Paste a link or write something first.')
  if (title.length > MAX_TITLE) throw new Error(`Keep the title under ${MAX_TITLE} letters.`)
  if (url && (!isLink(url) || url.length > MAX_URL)) throw new Error('A link starts with https:// or http://.')
  if (i.note.length > MAX_NOTE) throw new Error(`Keep the note under ${MAX_NOTE.toLocaleString('en-IN')} letters.`)
  const out: InboxItem = { ...i, title, note: i.note.trim() }
  if (url) out.url = url
  else delete out.url
  for (const k of ['idea', 'madeId', 'projectId'] as const) if (!out[k]) delete out[k]
  return out
}
/** Only web links are ever opened. */
export const isLink = (v: string) => /^https?:\/\/[^\s<>"']+$/i.test(v)

export const newInbox = (f: Fields, now: Date, id: string): InboxItem => checked({ type: 'inbox', id, version: 1, created: now.toISOString(), ...f, status: 'new' })
export const changeInbox = (i: InboxItem, patch: Partial<Fields & Pick<InboxItem, 'status' | 'madeId' | 'projectId'>>, now: Date): InboxItem =>
  checked({ ...i, ...patch, version: i.version + 1, created: now.toISOString() })

/** Newest first. A change does not move an item: the day it was first kept counts. */
export function inboxList(all: InboxItem[], status?: InboxStatus): (InboxItem & { since: string })[] {
  const first = new Map<string, string>()
  for (const i of all) if (!first.has(i.id) || i.created < first.get(i.id)!) first.set(i.id, i.created)
  return latest(all).filter((i) => !status || i.status === status).map((i) => ({ ...i, since: first.get(i.id)! })).sort((a, b) => b.since.localeCompare(a.since))
}
/** The same link, kept before. */
export const sameLink = (all: InboxItem[], url: string | undefined): InboxItem | undefined => (url ? latest(all).find((i) => i.url === url) : undefined)

/** The words a task, plan or note gets: the title and the link. */
export const wordsOf = (i: InboxItem) => (i.url ? `${i.title} ${i.url}` : i.title)

export function decodeInbox(v: Record<string, unknown>): InboxItem | null {
  const str = (x: unknown, max: number, min = 0) => typeof x === 'string' && x.length <= max && x.trim().length >= min
  const ok =
    str(v.title, MAX_TITLE, 1) && str(v.note, MAX_NOTE) && (v.url === undefined || (str(v.url, MAX_URL) && isLink(v.url as string))) &&
    (v.idea === undefined || IDEAS.includes(v.idea as Idea)) && AREAS.includes(v.area as Area) && INBOX_STATUSES.includes(v.status as InboxStatus) &&
    Array.isArray(v.tags) && v.tags.length <= MAX_TAGS && v.tags.every((t) => str(t, MAX_TAG, 1)) &&
    (v.madeId === undefined || str(v.madeId, 100, 1)) && (v.projectId === undefined || str(v.projectId, 100, 1))
  return ok ? (v as unknown as InboxItem) : null
}
