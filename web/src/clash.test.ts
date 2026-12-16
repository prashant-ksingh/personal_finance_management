// The same record changed on two devices before either synced (W3 item 4): the device that syncs
// last keeps its version, says so once, and both devices end the same.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import type { Api, PulledRecord } from './api'
import type { BoardRecord } from './decisions'
import { currentProfile, updateProfile, type Profile } from './profile'
import { newEntry, type Entry } from './records'
import { MemoryStore, type StoredRecord } from './store'
import { clashNote, syncOnce, withFreeVersion } from './sync'
import { updateTask } from './tasks'
import { createVault, loadCryptoSync, OpenVault } from './vault'

const FAST = { m: 19456, t: 1, p: 1 }
const now = new Date('2026-12-17T10:00:00')
let header: Uint8Array

beforeAll(() => {
  loadCryptoSync(readFileSync(new URL('./wasm/prfc_crypto_wasm_bg.wasm', import.meta.url)))
  header = createVault('correct horse', FAST).header
  const v = OpenVault.unlock(header, 'correct horse')
  header = v.setDecoy(header, 'harmless words', FAST)
})

class Server implements Api {
  rows: PulledRecord[] = []
  async push(records: StoredRecord[]) {
    const fresh = records.filter((r) => !this.rows.some((x) => x.id === r.id && x.version === r.version))
    for (const r of fresh) this.rows.push({ ...r, seq: this.rows.length + 1 })
    return { accepted: fresh.length, duplicates: [] }
  }
  async pull(after: number, limit: number) {
    const records = this.rows.filter((r) => r.seq > after).slice(0, limit)
    return { records, next: records.at(-1)?.seq ?? after }
  }
}

class Device {
  store = new MemoryStore()
  keys: OpenVault
  server: Server
  constructor(server: Server, password = 'correct horse') {
    this.server = server
    this.keys = OpenVault.unlock(header, password)
  }
  async save(r: BoardRecord) {
    await this.store.add(this.keys.seal(await withFreeVersion(this.store, r)))
  }
  sync = () => syncOnce(this.store, this.server, this.keys)
  async newest(id: string) {
    for (const r of await this.store.versions(id)) {
      const open = this.keys.open(r)
      if (open) return open
    }
    return null
  }
}

describe('the same record changed on two devices', () => {
  const task = () => newEntry({ area: 'both', kind: 'task', text: 'Call the bank' }, now, crypto.randomUUID())

  async function pair() {
    const server = new Server()
    const [a, b] = [new Device(server), new Device(server)]
    const t = task()
    await a.save(t)
    await a.sync()
    await b.sync()
    return { server, a, b, t }
  }

  test('the last to sync keeps its version; both end the same; the note comes once', async () => {
    const { a, b, t } = await pair()
    await a.save(updateTask(t, { text: 'From A' }, now))
    await b.save(updateTask(t, { text: 'From B' }, now))
    expect((await a.sync()).clashes).toEqual([])
    const second = await b.sync()
    expect(clashNote(second.clashes)).toBe("Your task was also changed on another device. This device's version was kept.")
    expect(second.resaved).toMatchObject([{ id: t.id, version: 3, text: 'From B' }])
    expect((await a.sync()).clashes).toEqual([])
    const end = (await a.newest(t.id)) as Entry
    expect(end).toMatchObject({ version: 3, text: 'From B' })
    expect(await b.newest(t.id)).toEqual(end)
    for (const d of [a, b, a, b]) expect(await d.sync()).toMatchObject({ pushed: 0, pulled: [], clashes: [], resaved: [] })
  })

  test('several edits on each side: the newest of the last to sync is what stays', async () => {
    for (const [editsA, editsB] of [[1, 3], [3, 1], [2, 2]]) {
      const { a, b, t } = await pair()
      for (const [d, n, name] of [[a, editsA, 'A'], [b, editsB, 'B']] as const) {
        let e = t
        for (let i = 1; i <= n; i++) await d.save((e = updateTask(e, { text: `${name}${i}` }, now)))
      }
      await a.sync()
      const res = await b.sync()
      expect(res.clashes).toHaveLength(1)
      await a.sync()
      const end = (await a.newest(t.id)) as Entry
      expect(end.text, `${editsA}/${editsB}`).toBe(`B${editsB}`)
      expect(await b.newest(t.id)).toEqual(end)
    }
  })

  test('a push whose answer was lost is not a clash', async () => {
    const { server, a, t } = await pair()
    const e = updateTask(t, { text: 'Once' }, now)
    await a.save(e)
    await server.push(await a.store.pending(10))
    expect(await a.sync()).toMatchObject({ clashes: [], resaved: [] })
  })

  test('if it stops half way, the next sync settles it', async () => {
    const { a, b, t } = await pair()
    await a.save(updateTask(t, { text: 'From A' }, now))
    await b.save(updateTask(t, { text: 'From B' }, now))
    await a.sync()
    const locked = { open: (r: StoredRecord) => b.keys.open(r), seal: () => { throw new Error('the board is locked') } }
    await expect(syncOnce(b.store, b.server, locked)).rejects.toThrow('locked')
    expect((await b.sync()).clashes).toHaveLength(1)
    await a.sync()
    expect(await a.newest(t.id)).toMatchObject({ text: 'From B' })
  })
})

describe('the two boards of one device share the fixed profile id', () => {
  const name = (p: BoardRecord | null) => (p as Profile | null)?.name

  test('a name saved in one board does not collide with the other, and neither shows', async () => {
    const real = new Device(new Server())
    const decoy = new Device(real.server, 'harmless words')
    decoy.store = real.store
    const first = updateProfile(currentProfile([]), { name: 'Prashant' }, now)
    await real.save(first)
    await decoy.save(updateProfile(currentProfile([]), { name: 'Guest' }, now))
    expect(name(await real.newest(first.id))).toBe('Prashant')
    expect(name(await decoy.newest(first.id))).toBe('Guest')
    await real.sync()
    const other = new Device(real.server)
    await other.sync()
    expect(name(await other.newest(first.id))).toBe('Prashant')
  })

  test('two devices, different boards, same version: each board keeps its own name, without a note', async () => {
    const server = new Server()
    const real = new Device(server)
    const decoy = new Device(server, 'harmless words')
    const first = updateProfile(currentProfile([]), { name: 'Prashant' }, now)
    await decoy.save(updateProfile(currentProfile([]), { name: 'Guest' }, now))
    await real.save(first)
    await decoy.sync()
    expect((await real.sync()).clashes).toEqual([])
    await decoy.sync()
    expect(name(await real.newest(first.id))).toBe('Prashant')
    expect(name(await decoy.newest(first.id))).toBe('Guest')
    const other = new Device(server)
    await other.sync()
    expect(name(await other.newest(first.id))).toBe('Prashant')
  })
})
