// The website's side of the phone ↔ website round trip through the real server. Runs only from
// e2e/roundtrip.e2e.mjs (npm run e2e:phone), which starts the server and the phone's side.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { httpApi } from './api'
import type { BoardRecord } from './decisions'
import { oneOfEveryKind } from './every-kind.test-data'
import { MemoryStore } from './store'
import { syncOnce } from './sync'
import { createVault, loadCryptoSync, OpenVault } from './vault'

const dir = process.env.PRFC_ROUNDTRIP_DIR ?? ''
const step = process.env.PRFC_ROUNDTRIP_STEP
const PASSWORD = 'correct horse'
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
const write = (f: string, v: unknown) => writeFileSync(join(dir, f), JSON.stringify(v))
const byKey = (rs: BoardRecord[]) => Object.fromEntries(rs.map((r) => [`${r.id}:${r.version}`, r]))

beforeAll(() => {
  loadCryptoSync(readFileSync(new URL('./wasm/prfc_crypto_wasm_bg.wasm', import.meta.url)))
})

test.skipIf(step !== 'write')('the website saves one of every kind and sends it', async () => {
  const { header } = createVault(PASSWORD, { m: 19456, t: 1, p: 1 })
  const vault = OpenVault.unlock(header, PASSWORD)
  const store = new MemoryStore()
  const all = await oneOfEveryKind(new Date())
  for (const r of all) await store.add(vault.seal(r))
  const { base, website } = read('link.json')
  expect(await syncOnce(store, httpApi(base, website))).toMatchObject({ pushed: all.length, refused: 0 })
  write('header.json', { header: Buffer.from(header).toString('base64'), password: PASSWORD })
  write('website.json', all)
})

test.skipIf(step !== 'read')('a new browser reads everything the website and the phone saved', async () => {
  const vault = OpenVault.unlock(new Uint8Array(Buffer.from(read('header.json').header, 'base64')), PASSWORD)
  const { base, website } = read('link.json')
  const { pulled } = await syncOnce(new MemoryStore(), httpApi(base, website))
  const opened = pulled.map((r) => vault.open(r))
  expect(opened.filter((r) => r === null)).toHaveLength(0)
  const phone: BoardRecord[] = read('phone.json')
  expect(phone.length).toBeGreaterThan(15)
  expect(byKey(opened as BoardRecord[])).toEqual({ ...byKey(read('website.json')), ...byKey(phone) })
  write('read.json', { records: opened.length })
})
