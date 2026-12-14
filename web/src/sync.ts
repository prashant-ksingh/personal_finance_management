// One round of sync: send what this device wrote, then fetch what others wrote.
// Both sides are append-only, so there is nothing to merge or overwrite.

import type { Api } from './api'
import type { RecordStore, StoredRecord } from './store'

export const PUSH_BATCH = 500 // the server's limit per push
export const PULL_BATCH = 1000 // the server's limit per pull

export async function syncOnce(store: RecordStore, api: Api): Promise<{ pushed: number; pulled: StoredRecord[] }> {
  let pushed = 0
  for (;;) {
    const batch = await store.pending(PUSH_BATCH)
    if (!batch.length) break
    const res = await api.push(batch)
    // Accepted or already there: either way the server has it.
    await store.markPushed(batch)
    pushed += res.accepted
    if (batch.length < PUSH_BATCH) break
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
    if (res.records.length < PULL_BATCH) break
  }
  return { pushed, pulled }
}
