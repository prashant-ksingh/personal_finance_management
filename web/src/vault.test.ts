// Uses the real WebAssembly build (npm run wasm), not a stand-in.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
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

describe('recovery, password change and decoy', () => {
  const note = (text: string, id: string) => newEntry({ area: 'personal', kind: 'note', text }, new Date(), id)

  test('the recovery code opens the vault; a new password then replaces the old one', () => {
    const { header, code } = createVault('first password', FAST)
    const before = OpenVault.unlock(header, 'first password')
    const rec = before.seal(note('kept', 'k-1'))

    const viaCode = OpenVault.unlockWithRecovery(header, code)
    expect(viaCode.open(rec)?.text).toBe('kept')
    const changed = viaCode.changePassword(header, 'second password', FAST)

    expect(changed.length).toBe(header.length)
    expect(OpenVault.unlock(changed, 'second password').open(rec)?.text).toBe('kept')
    expect(() => OpenVault.unlock(changed, 'first password')).toThrow()
    expect(OpenVault.unlockWithRecovery(changed, code).open(rec)?.text).toBe('kept')
  })

  test('a wrong recovery code is refused', () => {
    const { header } = createVault('pw pw pw pw', FAST)
    const other = createVault('pw pw pw pw', FAST).code
    expect(() => OpenVault.unlockWithRecovery(header, other)).toThrow()
    expect(() => OpenVault.unlockWithRecovery(header, 'not a code')).toThrow()
  })

  test('the decoy password opens a separate, empty board that cannot read the real one', () => {
    const { header } = createVault('real password', FAST)
    const real = OpenVault.unlock(header, 'real password')
    const secret = real.seal(note('real secret', 's-1'))
    const withDecoy = real.setDecoy(header, 'decoy password', FAST)

    expect(withDecoy.length).toBe(header.length)
    const decoy = OpenVault.unlock(withDecoy, 'decoy password')
    expect(decoy.open(secret)).toBeNull()
    const decoyNote = decoy.seal(note('harmless', 'd-1'))
    expect(real.open(decoyNote)).toBeNull()
    expect(OpenVault.unlock(withDecoy, 'real password').open(secret)?.text).toBe('real secret')
  })

  test('the decoy cannot be the real password', () => {
    const { header } = createVault('same password', FAST)
    const real = OpenVault.unlock(header, 'same password')
    expect(() => real.setDecoy(header, 'same password', FAST)).toThrow()
  })

  test('setting a decoy from inside the decoy appears to work and changes nothing', () => {
    const { header } = createVault('real password', FAST)
    const withDecoy = OpenVault.unlock(header, 'real password').setDecoy(header, 'decoy password', FAST)
    const decoy = OpenVault.unlock(withDecoy, 'decoy password')

    const after = decoy.setDecoy(withDecoy, 'another password', FAST)
    expect(after).toEqual(withDecoy)
    expect(() => OpenVault.unlock(after, 'another password')).toThrow()
  })
})
