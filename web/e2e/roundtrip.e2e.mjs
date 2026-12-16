// Phone ↔ website through the real Rust server (npm run e2e:phone): the website's code saves one of
// every kind of record, the phone's code reads them and saves its own, the website reads those.
// Needs PRFC_E2E_DATABASE_URL, an empty Postgres database (never a real one), Flutter on the path,
// and the phone's encryption library: cargo build --release -p prfc_bridge.

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const DB_URL = process.env.PRFC_E2E_DATABASE_URL;
const PORT = process.env.PRFC_E2E_API_PORT ?? '8099';
const BASE = `http://127.0.0.1:${PORT}`;
const SETUP_TOKEN = 'e2e-only-setup-token-0123456789abcdef';
const web = fileURLToPath(new URL('..', import.meta.url));
const root = join(web, '..');
let server;
let dir;

after(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true }); // only test data, made below
});

async function post(path, headers, body) {
  const res = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) });
  assert.ok(res.ok, `${path}: ${res.status}`);
  return res.json();
}

test('one of every kind goes from the website to the phone and back', { skip: !DB_URL && 'PRFC_E2E_DATABASE_URL not set' }, async () => {
  const win = process.platform === 'win32';
  execFileSync('cargo', ['build', '-q', '-p', 'prfc-server'], { cwd: root, stdio: 'inherit' });
  server = spawn(join(root, 'target', 'debug', win ? 'prfc-server.exe' : 'prfc-server'), [], {
    stdio: 'ignore',
    env: { ...process.env, PORT, DATABASE_URL: DB_URL, PRFC_SETUP_TOKEN: SETUP_TOKEN },
  });
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/health`).then((r) => r.ok, () => false)) break;
    assert.ok(i < 150 && server.exitCode === null, 'the server did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
  const first = await post('/setup', { 'x-prfc-setup-token': SETUP_TOKEN }, { name: 'Website' });
  const { code } = await post('/pair/start', { authorization: `Bearer ${first.token}` });
  const phone = await post('/pair/complete', {}, { code, name: 'Phone' });
  dir = mkdtempSync(join(tmpdir(), 'prfc-roundtrip-'));
  writeFileSync(join(dir, 'link.json'), JSON.stringify({ base: BASE, website: first.token, phone: phone.token }));

  const env = { ...process.env, PRFC_ROUNDTRIP_DIR: dir };
  const website = (step) => execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'src/roundtrip.test.ts'], { cwd: web, stdio: 'inherit', env: { ...env, PRFC_ROUNDTRIP_STEP: step } });
  website('write');
  execFileSync(win ? 'flutter.bat' : 'flutter', ['test', 'test/roundtrip_test.dart'], { cwd: join(root, 'app'), stdio: 'inherit', env, shell: win });
  website('read');
  // Written by the last step only when everything matched: a skipped step cannot pass here.
  const count = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).length;
  assert.equal(JSON.parse(readFileSync(join(dir, 'read.json'), 'utf8')).records, count('website.json') + count('phone.json'));
});
