// The WebAssembly build of prfc-crypto must match the Rust test vectors
// exactly, so the website encrypts the same way as the rest of PRFC.
// Run: node --test crates/prfc-crypto-wasm/tests/   (after building pkg/)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const w = require("../pkg/prfc_crypto_wasm.js");
const vectors = JSON.parse(readFileSync(new URL("../../prfc-crypto/tests/vectors/v1.json", import.meta.url), "utf8"));
const hex = (s) => Uint8Array.from(Buffer.from(s, "hex"));
const toHex = (b) => Buffer.from(b).toString("hex");
const FAST = [19456, 1, 1];

test("seal vectors match Rust byte for byte", () => {
  for (const c of vectors.seal) {
    const env = w.seal_with_nonce(hex(c.key), hex(c.nonce), hex(c.aad), hex(c.plaintext));
    assert.equal(toHex(env), c.envelope);
    assert.equal(toHex(w.open(hex(c.key), hex(c.aad), env)), c.plaintext);
  }
});

test("Argon2id vector matches Rust", () => {
  for (const c of vectors.kdf) {
    const k = w.derive_password_key(new TextEncoder().encode(c.password), hex(c.salt), c.m_kib, c.t, c.p);
    assert.equal(toHex(k), c.key);
  }
});

test("record binding matches Rust", () => {
  const a = vectors.record_aad;
  assert.equal(toHex(w.record_aad(a.id, BigInt(a.version))), a.aad);
});

test("tampered data is refused", () => {
  const c = vectors.seal[1];
  const env = hex(c.envelope);
  env[env.length - 1] ^= 1;
  assert.throws(() => w.open(hex(c.key), hex(c.aad), env));
});

test("vault: real and decoy passwords open separate vaults; keys never leave WebAssembly", () => {
  const created = w.Vault.create("real pw", ...FAST);
  const header = created.header();
  const code = created.recovery_code();
  const real = w.Vault.unlock(header, "real pw");
  const decoyHeader = real.set_decoy(header, "decoy pw", ...FAST);
  const decoy = w.Vault.unlock(decoyHeader, "decoy pw");

  const env = real.seal_record("rec-1", 1n, new TextEncoder().encode("bylaw 1"));
  assert.equal(new TextDecoder().decode(real.open_record("rec-1", 1n, env)), "bylaw 1");
  assert.throws(() => decoy.open_record("rec-1", 1n, env), "decoy cannot read real records");
  assert.throws(() => real.open_record("rec-2", 1n, env), "record moved to another id");

  assert.equal(header.length, decoyHeader.length, "decoy header looks the same size");
  assert.ok(w.Vault.unlock_with_recovery(decoyHeader, code));
  assert.throws(() => w.Vault.unlock(decoyHeader, "wrong"));
  assert.equal(Object.keys(real).includes("master"), false);
});

test("default unlock time in WebAssembly (V8, same engine as Chrome)", () => {
  const created = w.Vault.create("timing pw", 65536, 3, 1);
  const t = performance.now();
  w.Vault.unlock(created.header(), "timing pw");
  const ms = performance.now() - t;
  console.log(`default unlock in WebAssembly (both vault slots): ${ms.toFixed(0)} ms`);
  assert.ok(ms < 15000, "unlock must stay usable");
});
