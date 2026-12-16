// Every record the website can save must be one the server takes (2026-12-17: a profile with the
// id "profile" was refused and stopped every sync). The real server gets them in e2e as well.
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { httpApi } from './api'
import { oneOfEveryKind } from './every-kind.test-data'
import { KINDS } from './records'
import type { StoredRecord } from './store'
import { createVault, headerBackup, loadCryptoSync, OpenVault } from './vault'

const now = new Date('2026-12-17T21:30:00')
const FAST = { m: 19456, t: 1, p: 1 }
let header: Uint8Array
let code: string

beforeAll(() => {
  loadCryptoSync(readFileSync(new URL('./wasm/prfc_crypto_wasm_bg.wasm', import.meta.url)))
  ;({ header, code } = createVault('correct horse', FAST))
})

/** The server's rules: PushBody in backend/src/routes.rs and check_envelope_format in prfc-crypto. */
function serverTakes(r: { id: string; version: number; envelope: string }) {
  expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  expect(Number.isInteger(r.version) && r.version >= 1).toBe(true)
  const bytes = Buffer.from(r.envelope, 'base64')
  expect(bytes.toString('base64')).toBe(r.envelope)
  expect(bytes.length).toBeGreaterThanOrEqual(41)
  expect(bytes[0]).toBe(1)
}

async function pushed(rows: StoredRecord[]) {
  let body = ''
  await httpApi('https://api.example', 't', async (_url, init) => {
    body = init.body as string
    return new Response('{"accepted":0,"duplicates":[]}')
  }).push(rows)
  return (JSON.parse(body) as { records: { id: string; version: number; envelope: string }[] }).records
}

test('one of every kind: the server takes it, and it opens again unchanged', async () => {
  const vault = OpenVault.unlock(header, 'correct horse')
  const all = await oneOfEveryKind(now)
  const rows = all.map((r) => vault.seal(r))
  const sent = await pushed([...rows, headerBackup(code, header)])
  expect(sent).toHaveLength(all.length + 1)
  sent.forEach(serverTakes)
  expect(rows.map((r) => vault.open(r))).toEqual(all)
})

test('the list is complete: a new kind of record must be added to it', async () => {
  const all = await oneOfEveryKind(now)
  const dir = new URL('./', import.meta.url)
  const declared = readdirSync(dir)
    .filter((f) => f.endsWith('.ts') && !f.includes('.test'))
    .flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/^ {2}type: '(\w+)';?\r?$/gm)].map((m) => m[1]))
  expect(declared.length).toBeGreaterThan(10)
  expect(new Set(all.flatMap((r) => ('type' in r ? [r.type] : [])))).toEqual(new Set(declared))
  expect(new Set(all.flatMap((r) => ('kind' in r && !('type' in r) ? [r.kind] : [])))).toEqual(new Set([...KINDS, 'budget', 'received']))
})
