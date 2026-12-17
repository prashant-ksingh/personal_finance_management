import { describe, expect, test, vi } from 'vitest'
import { ApiError, completePairing, httpApi, setupFirstDevice, startPairing, type Api, type PulledRecord } from './api'
import { MemoryStore, type StoredRecord } from './store'
import { PULL_BATCH, PUSH_BATCH, PUSH_BYTES, syncOnce, syncProblem } from './sync'

const rec = (id: string, version = 1, fill = 1): StoredRecord => ({ id, version, envelope: new Uint8Array(41).fill(fill) })

/** A stand-in for the server: append-only rows with a sequence number. */
class FakeServer implements Api {
  rows: PulledRecord[] = []
  pushes = 0
  failNextPush = false
  /** Like the real server: one bad record refuses the whole push. */
  refuse: (r: StoredRecord) => boolean = () => false
  refuseWith = 422

  async push(records: StoredRecord[]) {
    this.pushes++
    if (records.some(this.refuse)) throw new ApiError(this.refuseWith, 'refused')
    if (this.failNextPush) {
      this.failNextPush = false
      throw new Error('offline')
    }
    let accepted = 0
    const duplicates: { id: string; version: number }[] = []
    for (const r of records) {
      if (this.rows.some((x) => x.id === r.id && x.version === r.version)) duplicates.push({ id: r.id, version: r.version })
      else {
        this.rows.push({ ...r, seq: this.rows.length + 1 })
        accepted++
      }
    }
    return { accepted, duplicates }
  }

  async pull(after: number, limit: number) {
    const records = this.rows.filter((r) => r.seq > after).slice(0, limit)
    return { records, next: records.at(-1)?.seq ?? after }
  }
}

describe('sync', () => {
  test('what this device writes is sent once', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await store.add(rec('a'))
    await store.add(rec('b'))

    expect((await syncOnce(store, server)).pushed).toBe(2)
    expect(server.rows.map((r) => r.id)).toEqual(['a', 'b'])
    expect((await syncOnce(store, server)).pushed).toBe(0)
    expect(server.rows).toHaveLength(2)
  })

  test('an old "profile" record the server refuses is kept here but never sent, and sync goes on', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await store.add(rec('profile'))
    await store.add(rec('a'))
    expect((await syncOnce(store, server)).pushed).toBe(1)
    expect(server.rows.map((r) => r.id)).toEqual(['a'])
    expect(await store.pending(10)).toEqual([])
  })

  test('records from another device arrive once; this device’s own do not come back as new', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await store.add(rec('mine'))
    await server.push([rec('phone-1', 1, 7)])

    const first = await syncOnce(store, server)
    expect(first.pulled.map((r) => r.id)).toEqual(['phone-1'])
    expect((await store.all()).map((r) => r.id).sort()).toEqual(['mine', 'phone-1'])

    const second = await syncOnce(store, server)
    expect(second.pulled).toEqual([])
  })

  test('pulled records are not sent back', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await server.push([rec('phone-1')])
    const before = server.pushes
    await syncOnce(store, server)
    await syncOnce(store, server)
    expect(server.pushes).toBe(before)
  })

  test('if sending fails, the records wait and go next time', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await store.add(rec('a'))
    server.failNextPush = true

    await expect(syncOnce(store, server)).rejects.toThrow('offline')
    expect(server.rows).toHaveLength(0)
    expect((await syncOnce(store, server)).pushed).toBe(1)
  })

  test('a record the server already has counts as sent', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await server.push([rec('a')])
    await store.add(rec('a'))
    await syncOnce(store, server)
    expect(await store.pending(10)).toEqual([])
  })

  test.each([400, 413, 422])('a record the server refuses (%i) stays here, is counted, and everything else goes', async (status) => {
    const store = new MemoryStore()
    const server = new FakeServer()
    server.refuseWith = status
    server.refuse = (r) => r.id === 'bad-1' || r.id === 'bad-2'
    for (let i = 0; i < 20; i++) await store.add(rec(i === 3 ? 'bad-1' : i === 11 ? 'bad-2' : `r${i}`))
    await server.pull(0, 1)

    const first = await syncOnce(store, server)
    expect(first).toMatchObject({ pushed: 18, refused: 2 })
    expect(server.rows).toHaveLength(18)
    expect((await store.pending(50)).map((r) => r.id)).toEqual(['bad-1', 'bad-2'])
    // Later writes still go, and records from other devices still arrive.
    await store.add(rec('later'))
    server.rows.push({ ...rec('phone-1'), seq: 19 })
    const second = await syncOnce(store, server)
    expect(second).toMatchObject({ pushed: 1, refused: 2 })
    expect(second.pulled.map((r) => r.id)).toEqual(['phone-1'])
    // Once the server takes them, the count goes back to none.
    server.refuse = () => false
    expect(await syncOnce(store, server)).toMatchObject({ pushed: 2, refused: 0 })
  })

  test('more refused records than one push holds still do not block the rest', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    server.refuse = (r) => r.id.startsWith('bad')
    for (let i = 0; i < PUSH_BATCH + 5; i++) await store.add(rec(`bad${i}`))
    await store.add(rec('good'))
    expect(await syncOnce(store, server)).toMatchObject({ pushed: 1, refused: PUSH_BATCH + 5 })
  })

  test('other failures do not count as refused: the round stops and nothing is marked sent', async () => {
    for (const status of [401, 429, 500, 503]) {
      const store = new MemoryStore()
      const server = new FakeServer()
      server.refuse = () => true
      server.refuseWith = status
      await store.add(rec('a'))
      await expect(syncOnce(store, server)).rejects.toMatchObject({ status })
      expect(server.pushes).toBe(1)
      expect(await store.pending(10)).toHaveLength(1)
    }
  })

  test('big records go in several pushes, each under the server size limit', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    const big = (id: string) => ({ id, version: 1, envelope: new Uint8Array(400 * 1024).fill(3) })
    for (let i = 0; i < 6; i++) await store.add(big(`b${i}`))
    const sizes: number[] = []
    const push = server.push.bind(server)
    server.push = async (rs) => {
      sizes.push(rs.reduce((s, r) => s + Math.ceil(r.envelope.length / 3) * 4 + 80, 0))
      return push(rs)
    }
    expect((await syncOnce(store, server)).pushed).toBe(6)
    expect(sizes.length).toBeGreaterThan(1)
    for (const s of sizes) expect(s).toBeLessThan(PUSH_BYTES + 600 * 1024)
    expect(Math.max(...sizes)).toBeLessThan(2 * 1024 * 1024)
    expect(await store.pending(10)).toEqual([])
  })

  test('a page the server cut by size is followed by the next one', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await server.push([rec('a'), rec('b'), rec('c')])
    const pull = server.pull.bind(server)
    server.pull = async (after) => {
      const r = await pull(after, 1)
      return { ...r, more: r.records.length > 0 && r.next < 3 }
    }
    expect((await syncOnce(store, server)).pulled.map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })

  test('large backlogs come in pages', async () => {
    const store = new MemoryStore()
    const server = new FakeServer()
    await server.push(Array.from({ length: PULL_BATCH + 200 }, (_, i) => rec(`r${i}`)))
    const pullSpy = vi.spyOn(server, 'pull')

    expect((await syncOnce(store, server)).pulled).toHaveLength(PULL_BATCH + 200)
    expect(pullSpy).toHaveBeenCalledTimes(2)
    expect(await store.getCursor()).toBe(PULL_BATCH + 200)
  })
})

describe('http client', () => {
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

  test('push sends base64 envelopes with the device token', async () => {
    const fetchFn = vi.fn(async () => ok({ accepted: 1, duplicates: [] }))
    const api = httpApi('https://api.example', 'tok', fetchFn)
    await api.push([{ id: 'x', version: 2, envelope: new Uint8Array([1, 2, 255]) }])

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example/records')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toEqual({ records: [{ id: 'x', version: 2, envelope: 'AQL/' }] })
    expect(init.credentials).toBe('omit')
  })

  test('pull decodes envelopes and passes the cursor', async () => {
    const fetchFn = vi.fn(async () => ok({ records: [{ seq: 5, id: 'x', version: 1, envelope: 'AQL/' }], next: 5 }))
    const res = await httpApi('https://api.example/', 'tok', fetchFn).pull(4, 100)
    expect(fetchFn.mock.calls[0][0]).toBe('https://api.example/records?after=4&limit=100')
    expect(res).toEqual({ records: [{ seq: 5, id: 'x', version: 1, envelope: new Uint8Array([1, 2, 255]) }], next: 5 })
  })

  test('an answer that is not from our server (a Wi-Fi sign-in page) never counts as sent', async () => {
    const store = new MemoryStore()
    await store.add(rec('a'))
    const page = httpApi('https://api.example', 'tok', async () => new Response('<html>Sign in</html>', { status: 200 }))
    await expect(syncOnce(store, page)).rejects.toBeInstanceOf(ApiError)
    expect(await store.pending(10)).toHaveLength(1)
    await expect(page.pull(0, 10)).rejects.toBeInstanceOf(ApiError)
  })

  test('why a sync failed, in plain words; never what the record holds', async () => {
    const why = async (f: () => Promise<Response>) => syncProblem(await httpApi('https://api.example', 'tok', f).pull(0, 1).catch((e: unknown) => e))
    const said = (status: number) => why(async () => ok({ error: 'secret detail' }, status))
    expect(await why(async () => Promise.reject(new TypeError('Failed to fetch')))).toMatch(/^No connection to the server\./)
    expect(await said(401)).toMatch(/^This browser was removed from the board\./)
    expect(await said(429)).toMatch(/^The server asked us to wait\./)
    expect(await said(500)).toMatch(/^The server has a problem\./)
    expect(await said(503)).toMatch(/^The server has a problem\./)
    expect(await said(404)).toMatch(/^The server did not accept the request\./)
    expect(await why(async () => new Response('<html>', { status: 200 }))).toMatch(/^Something other than the PRFC server answered\./)
    expect(syncProblem(new Error('disk'))).toMatch(/^Something went wrong on this device\./)
    for (const s of [401, 429, 500, 404]) expect(await said(s)).not.toContain('secret detail')
  })

  test('server refusals become errors with the status', async () => {
    const api = httpApi('https://api.example', 'revoked', async () => ok({ error: 'not logged in' }, 401))
    await expect(api.pull(0, 10)).rejects.toMatchObject({ status: 401 })
    await expect(api.pull(0, 10)).rejects.toBeInstanceOf(ApiError)
  })

  test('first-device setup sends the setup token and the device name', async () => {
    const fetchFn = vi.fn(async () => ok({ device_id: 'd1', token: 'device-token' }, 201))
    expect(await setupFirstDevice('https://api.example', 'setup-secret', 'Website', fetchFn)).toEqual({ deviceId: 'd1', token: 'device-token' })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example/setup')
    expect(new Headers(init.headers).get('x-prfc-setup-token')).toBe('setup-secret')
    expect(JSON.parse(init.body as string)).toEqual({ name: 'Website' })
  })

  test('pairing: the linked device asks for a code with its token; the new device sends the code and its name', async () => {
    const start = vi.fn(async () => ok({ code: '123456', expires_in: 300 }))
    expect(await startPairing({ base: 'https://api.example/', token: 'tok', deviceId: 'd1' }, start)).toEqual({ code: '123456', seconds: 300 })
    const [url, init] = start.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example/pair/start')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok')
    const done = vi.fn(async () => ok({ device_id: 'd2', token: 'new-token' }, 201))
    expect(await completePairing('https://api.example', '123456', 'Laptop', done)).toEqual({ deviceId: 'd2', token: 'new-token' })
    const [url2, init2] = done.mock.calls[0] as unknown as [string, RequestInit]
    expect(url2).toBe('https://api.example/pair/complete')
    expect(new Headers(init2.headers).get('authorization')).toBeNull()
    expect(JSON.parse(init2.body as string)).toEqual({ code: '123456', name: 'Laptop' })
    await expect(completePairing('https://api.example', 'bad', 'Laptop', vi.fn(async () => ok({ error: 'forbidden' }, 403)))).rejects.toMatchObject({ status: 403 })
  })
})
