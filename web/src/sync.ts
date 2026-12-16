// One round of sync: send what this device wrote, then fetch what others wrote.
// Both sides are append-only, so there is nothing to merge or overwrite.

import { ApiError, NO_ANSWER, NOT_OUR_SERVER, type Api } from './api'
import { KIND_LABEL } from './records'
import type { BoardRecord } from './decisions'
import type { RecordStore, StoredRecord } from './store'
import { LEGACY_PROFILE_ID } from './profile'

export const PUSH_BATCH = 500 // the server's limit per push
export const PULL_BATCH = 1000 // the server's limit per pull
/** Envelope bytes per push, as base64: well under the server's 2 MB request limit. */
export const PUSH_BYTES = 1200 * 1024

/** The server's answers that mean "not this record, ever", unlike a busy or broken server. */
const REFUSED = [400, 413, 422]
const keyOf = (r: StoredRecord) => `${r.id} ${r.version}`

/** Why a sync failed, in plain words for the screen. Never the server's own text. */
export function syncProblem(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong on this device. Reload the page, then try again.'
  if (e.status === NO_ANSWER) return 'No connection to the server. Your changes are safe here and will go when it is back.'
  if (e.status === NOT_OUR_SERVER) return 'Something other than the PRFC server answered. If this Wi-Fi has a sign-in page, sign in first.'
  if (e.status === 401) return 'This browser was removed from the board. What is already here stays here, but nothing new is sent or received.'
  if (e.status === 429) return 'The server asked us to wait. Your changes are safe here and will go in a few minutes.'
  if (e.status >= 500) return 'The server has a problem. Your changes are safe here and will go when it is fixed.'
  return 'The server did not accept the request. Your changes are safe here.'
}

/** For records the server refused: they stay here and are tried again at every sync. */
export function refusedNote(n: number): string {
  return n === 0 ? '' : `${n} ${n === 1 ? 'item' : 'items'} could not be sent: the server did not accept ${n === 1 ? 'it' : 'them'}. ${n === 1 ? 'It is' : 'They are'} safe here; everything else was sent.`
}

/** Opens and seals with the board that is open now; throws once it is locked. */
export interface Keys {
  open(r: StoredRecord): BoardRecord | null
  seal(r: BoardRecord): StoredRecord
}

/** The record as it can be stored: a version already taken gets the next free one. */
export async function withFreeVersion<T extends BoardRecord>(store: RecordStore, r: T): Promise<T> {
  const rows = await store.versions(r.id)
  return rows.some((x) => x.version === r.version) ? { ...r, version: rows[0].version + 1 } : r
}

const NAMES: Record<string, string> = { limit: 'spending limit', review: 'review', file: 'bill or statement' }

/** What to say when a record was changed here and on another device before either synced. */
export function clashNote(kept: BoardRecord[]): string {
  const names = [...new Set(kept.map((r) => ('type' in r ? (NAMES[r.type] ?? r.type) : KIND_LABEL[r.kind].toLowerCase())))]
  return names.map((n) => `Your ${n} was also changed on another device. This device's version was kept.`).join(' ')
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])

const sent = (r: StoredRecord) => Math.ceil(r.envelope.length / 3) * 4 + 80

export async function syncOnce(
  store: RecordStore,
  api: Api,
  keys?: Keys,
): Promise<{ pushed: number; pulled: StoredRecord[]; refused: number; resaved: BoardRecord[]; clashes: BoardRecord[] }> {
  let pushed = 0
  const refused = new Set<string>()

  // One bad record refuses the whole push: halve it until the bad one stands alone, and set that one aside.
  async function send(batch: StoredRecord[]): Promise<void> {
    try {
      const res = await api.push(batch)
      // Accepted or already there: either way the server has it.
      await store.markPushed(batch)
      pushed += res.accepted
    } catch (e) {
      if (!(e instanceof ApiError && REFUSED.includes(e.status))) throw e
      if (batch.length === 1) {
        refused.add(keyOf(batch[0]))
        return
      }
      const half = Math.ceil(batch.length / 2)
      await send(batch.slice(0, half))
      await send(batch.slice(half))
    }
  }

  async function pushAll() {
    for (;;) {
      const queued = (await store.pending(PUSH_BATCH + refused.size)).filter((r) => !refused.has(keyOf(r)))
      if (!queued.length) break
      // The old "profile" id is refused by the server and would block every push after it:
      // keep it on this device (it still reads) but take it off the queue.
      const legacy = queued.filter((r) => r.id === LEGACY_PROFILE_ID)
      if (legacy.length) await store.markPushed(legacy)
      const waiting = queued.filter((r) => r.id !== LEGACY_PROFILE_ID)
      if (!waiting.length) continue
      // Always at least one record, then as many as fit.
      let bytes = sent(waiting[0])
      let n = 1
      while (n < waiting.length && bytes + sent(waiting[n]) <= PUSH_BYTES) bytes += sent(waiting[n++])
      await send(waiting.slice(0, n))
    }
  }
  await pushAll()

  const pulled: StoredRecord[] = []
  const arrived = new Set<string>()
  const resaved: BoardRecord[] = []
  const clashes: BoardRecord[] = []

  // The same version of a record was written here and on another device. Both stay in the history;
  // what this device shows is saved once more as the newest version, so every device ends the same.
  async function settle(id: string, theirs: StoredRecord[], k: Keys) {
    const rows = await store.versions(id)
    const own = rows.filter((r) => !arrived.has(keyOf(r)))
    const clashed = (r: StoredRecord) => theirs.some((t) => t.version === r.version)
    let keep: BoardRecord | null
    if (own.some((r) => clashed(r) && k.open(r))) {
      const mine = own.find((r) => k.open(r))!
      keep = k.open(mine)!
      if (theirs.some((t) => k.open(t))) clashes.push(keep)
      if (mine === rows[0] && !clashed(mine)) return // a newer version of ours already settles it
    } else {
      // Ours belongs to the other board on this device: take theirs, it is this board's.
      keep = [...theirs].sort((a, b) => b.version - a.version).map((t) => k.open(t)).find((r) => r) ?? null
      if (!keep) return
    }
    const next = { ...keep, version: rows[0].version + 1, created: new Date().toISOString() } as BoardRecord
    await store.add(k.seal(next))
    resaved.push(next)
  }

  let after = await store.getCursor()
  for (;;) {
    const res = await api.pull(after, PULL_BATCH)
    const theirs = new Map<string, StoredRecord[]>()
    for (const r of res.records) {
      const row = { id: r.id, version: r.version, envelope: r.envelope }
      if (await store.addPulled(row)) {
        pulled.push(row)
        arrived.add(keyOf(row))
      } else if (keys) {
        const ours = (await store.versions(r.id)).find((x) => x.version === r.version)
        if (ours && !same(ours.envelope, r.envelope)) theirs.set(r.id, [...(theirs.get(r.id) ?? []), row])
      }
    }
    // Before the cursor moves: if this stops half way, the next sync does it again.
    if (keys) for (const [id, rows] of theirs) await settle(id, rows, keys)
    if (res.next > after) {
      after = res.next
      await store.setCursor(after)
    }
    // The server stops a page early when it holds big records (bill photos) and says so.
    if (res.records.length < PULL_BATCH && !(res.more && res.records.length)) break
  }
  if (resaved.length) await pushAll()
  return { pushed, pulled, refused: refused.size, resaved, clashes }
}
