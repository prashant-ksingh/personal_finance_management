// One round of sync: send what this device wrote, then fetch what others wrote.
// Both sides are append-only, so there is nothing to merge or overwrite.

import type { Api } from './api'
import type { RecordStore, StoredRecord } from './store'

export const PUSH_BATCH = 500 // the server's limit per push
export const PULL_BATCH = 1000 // the server's limit per pull
/** Envelope bytes per push, as base64: well under the server's 2 MB request limit. */
export const PUSH_BYTES = 1200 * 1024

const sent = (r: StoredRecord) => Math.ceil(r.envelope.length / 3) * 4 + 80

export async function syncOnce(store: RecordStore, api: Api): Promise<{ pushed: number; pulled: StoredRecord[] }> {
  let pushed = 0
  for (;;) {
    const waiting = await store.pending(PUSH_BATCH)
    if (!waiting.length) break
    // Always at least one record, then as many as fit.
    let bytes = sent(waiting[0])
    let n = 1
    while (n < waiting.length && bytes + sent(waiting[n]) <= PUSH_BYTES) bytes += sent(waiting[n++])
    const batch = waiting.slice(0, n)
    const res = await api.push(batch)
    // Accepted or already there: either way the server has it.
    await store.markPushed(batch)
    pushed += res.accepted
    if (waiting.length < PUSH_BATCH && n === waiting.length) break
  }

  const pulled: StoredRecord[] = []
  let after = await store.getCursor()
  for (;;) {
    const res = await api.pull(after, PULL_BATCH)
    for (const r of res.records) {
      const row = { id: r.id, version: r.version, envelope: r.envelope }
      if (await store.addPulled(row)) pulled.push(row)
    }
    if (res.next > after) {
      after = res.next
      await store.setCursor(after)
    }
    // The server stops a page early when it holds big records (bill photos) and says so.
    if (res.records.length < PULL_BATCH && !(res.more && res.records.length)) break
  }
  return { pushed, pulled }
}
