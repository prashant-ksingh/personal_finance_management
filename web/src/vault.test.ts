// Uses the real WebAssembly build (npm run wasm), not a stand-in.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { newEntry } from './records';
import { MemoryStore } from './store';
import { createVault, loadCryptoSync, OpenVault } from './vault';

const FAST = { m: 19456, t: 1, p: 1 };

beforeAll(() => {
  loadCryptoSync(readFileSync(new URL('./wasm/prfc_crypto_wasm_bg.wasm', import.meta.url)));
});

test('an entry sealed with the vault opens again, and the stored bytes hide it', async () => {
  const { header, code } = createVault('correct horse', FAST);
  expect(code).toMatch(/^([0-9A-Z]{4}[- ]){13}[0-9A-Z]{3}$/);
  const vault = OpenVault.unlock(header, 'correct horse');
  const store = new MemoryStore();
  const e = newEntry({ area: 'personal', kind: 'note', text: 'private thought' }, new Date(), 'r-1');
  await store.add(vault.seal(e));

  const [row] = await store.all();
  expect(new TextDecoder().decode(row.envelope)).not.toContain('private thought');
  expect(vault.open(row)).toEqual(e);
});

test('the wrong password does not open the vault', () => {
  const { header } = createVault('correct horse', FAST);
  expect(() => OpenVault.unlock(header, 'wrong horse')).toThrow();
});

test('a record from another vault is skipped, not shown', () => {
  const a = OpenVault.unlock(createVault('vault a', FAST).header, 'vault a');
  const b = OpenVault.unlock(createVault('vault b', FAST).header, 'vault b');
  const rec = a.seal(newEntry({ area: 'both', kind: 'note', text: 'a only' }, new Date(), 'r-2'));
  expect(b.open(rec)).toBeNull();
});

test('a record moved to another id is refused', () => {
  const v = OpenVault.unlock(createVault('pw pw pw', FAST).header, 'pw pw pw');
  const rec = v.seal(newEntry({ area: 'both', kind: 'note', text: 'x' }, new Date(), 'r-3'));
  expect(v.open({ ...rec, id: 'r-4' })).toBeNull();
});

test('a closed vault can no longer seal or open', () => {
  const v = OpenVault.unlock(createVault('pw pw pw', FAST).header, 'pw pw pw');
  const rec = v.seal(newEntry({ area: 'both', kind: 'note', text: 'x' }, new Date(), 'r-5'));
  v.close();
  expect(v.open(rec)).toBeNull();
  expect(() => v.seal(newEntry({ area: 'both', kind: 'note', text: 'y' }, new Date(), 'r-6'))).toThrow();
});

test('the store never overwrites a saved version', async () => {
  const store = new MemoryStore();
  const row = { id: 'r', version: 1, envelope: new Uint8Array([1, 2, 3]) };
  await store.add(row);
  await expect(store.add({ ...row, envelope: new Uint8Array([9]) })).rejects.toThrow();
  expect((await store.all())[0].envelope).toEqual(new Uint8Array([1, 2, 3]));
});
