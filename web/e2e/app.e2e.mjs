// End to end in a real Chromium against the production build (npm run e2e).
// Part 1: the owner's first evening — set up, write, lock, reopen.
// Part 2: Rule of 3 — desktop 1440, tablet 820, phone 390 — on every screen.
// Part 3: sync with the real Rust server — needs PRFC_E2E_DATABASE_URL, an
//         empty Postgres database (never a real one); skipped without it.
// Screenshots go to PRFC_SHOTS (default D:/PRFC/local_only/screens, git-ignored), never committed.

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const PORT = Number(process.env.PRFC_E2E_WEB_PORT ?? 4317);
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = process.env.PRFC_SHOTS ?? 'D:/PRFC/local_only/screens';
const PASSWORD = 'evening review 2026';
const VIEWPORTS = { desktop: [1440, 900], tablet: [820, 1180], phone: [390, 844] };
const MIN_FONT_PX = 14;
const MIN_TARGET_PX = 44;
const API_PORT = process.env.PRFC_E2E_API_PORT ?? '8099';
const API = `http://127.0.0.1:${API_PORT}`;
const DB_URL = process.env.PRFC_E2E_DATABASE_URL;
const SETUP_TOKEN = 'e2e-only-setup-token-0123456789abcdef';

let server;
let apiServer;
let browser;
let page;
const problems = [];
let recoveryCode = '';
const NEW_PASSWORD = 'brand new password 2026';
const DECOY = 'harmless decoy words';

before(async () => {
  const web = fileURLToPath(new URL('..', import.meta.url));
  const root = join(web, '..');
  const node = (args, env = process.env) => execFileSync(process.execPath, args, { cwd: web, stdio: 'inherit', env });
  node(['scripts/build-wasm.mjs']);
  node(['node_modules/typescript/bin/tsc', '-b']);
  node(['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { ...process.env, VITE_PRFC_API: API });
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT)], { cwd: web, stdio: 'ignore' });
  await waitForServer(BASE);
  if (DB_URL) {
    execFileSync('cargo', ['build', '-q', '-p', 'prfc-server'], { cwd: root, stdio: 'inherit' });
    apiServer = spawn(join(root, 'target', 'debug', process.platform === 'win32' ? 'prfc-server.exe' : 'prfc-server'), [], {
      stdio: 'ignore',
      env: { ...process.env, PORT: API_PORT, DATABASE_URL: DB_URL, PRFC_SETUP_TOKEN: SETUP_TOKEN, PRFC_WEB_ORIGIN: BASE.slice(0, -1) },
    });
    await waitForServer(`${API}/health`);
  }
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  // Still pictures: each page asks for less motion, except where a test is about the motion.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = (o) => newContext({ reducedMotion: 'reduce', ...o });
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  mkdirSync(`${SHOTS}/w2`, { recursive: true });
});

after(async () => {
  await browser?.close();
  server?.kill();
  apiServer?.kill();
});

async function waitForServer(url) {
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} did not start`);
}

async function add({ text, area, kind, time, amount, category, necessary }, p = page) {
  await p.getByLabel('What happened, or what is next').fill(text);
  await p.getByLabel('Area', { exact: true }).selectOption(area);
  await p.getByLabel('Type', { exact: true }).selectOption(kind);
  if (time) await p.getByLabel('Time', { exact: true }).fill(time);
  if (amount) await p.getByLabel('Amount (₹)').fill(amount);
  if (category) await p.getByLabel('For', { exact: true }).selectOption(category);
  if (necessary) await p.getByLabel('Necessary?').selectOption(necessary);
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.locator('.columns').getByText(text, { exact: true }).first().waitFor();
}

/** A new browser with a new board, opened. */
async function freshBoard(ctx) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`fresh board: ${e.message}`));
  await p.goto(BASE);
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByLabel('Type it again').fill(PASSWORD);
  await p.getByRole('button', { name: 'Create my board' }).click();
  await p.getByLabel('I have written this code down and kept it safe.').check();
  await p.getByRole('button', { name: 'Continue' }).click();
  await unlock(p);
  return p;
}

test('first evening: set up, keep the code, write, lock, reopen', async () => {
  await page.goto(BASE);

  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByLabel('Type it again').fill('short');
  await page.getByRole('button', { name: 'Create my board' }).click();
  await page.getByText('Use at least 10 characters.').waitFor();

  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Type it again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create my board' }).click();
  const code = (await page.getByLabel('Recovery code', { exact: true }).textContent()).trim();
  assert.match(code, /^([0-9A-Z]{4}[- ]){13}[0-9A-Z]{3}$/);
  recoveryCode = code;
  await shoot('recovery-code');

  const next = page.getByRole('button', { name: 'Continue' });
  assert.equal(await next.isDisabled(), true, 'cannot continue before confirming the code is kept');
  await page.getByLabel('I have written this code down and kept it safe.').check();
  await next.click();

  await page.getByLabel('Password', { exact: true }).fill('not my password');
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByText('That password did not open the board.').waitFor();
  await shoot('unlock');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();

  await page.getByLabel('Monthly budget (₹)').fill('20,000');
  await page.getByRole('button', { name: 'Set budget' }).click();
  await add({ text: 'Team standup', area: 'professional', kind: 'schedule', time: '09:30' });
  await add({ text: 'Evening walk', area: 'personal', kind: 'schedule', time: '19:00' });
  await add({ text: 'Lunch with client', area: 'both', kind: 'spend', amount: '1250.50', category: 'food', necessary: 'yes' });
  await add({ text: 'Call the accountant about advance tax', area: 'professional', kind: 'task' });

  assert.equal(await page.locator('.money .big').textContent(), '₹18,749.50');
  assert.deepEqual(await page.locator('.schedule li .text').allTextContents(), ['Team standup', 'Evening walk']);

  // What the browser stores holds no readable entry.
  const stored = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('prfc');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const rows = await new Promise((res) => {
      const q = db.transaction('records').objectStore('records').getAll();
      q.onsuccess = () => res(q.result);
    });
    db.close();
    const bytes = rows.map((r) => String.fromCharCode(...r.envelope)).join('');
    return { count: rows.length, all: bytes + JSON.stringify({ ...localStorage }) };
  });
  assert.equal(stored.count, 6); // 5 records and the locked header copy (option C)
  for (const secret of ['standup', 'Evening walk', 'client', 'accountant', '20000', PASSWORD]) {
    assert.ok(!stored.all.includes(secret), `"${secret}" must not be stored readable`);
  }

  // Reload: locked; the same password brings everything back.
  await page.reload();
  await page.getByRole('heading', { name: 'Open your board' }).waitFor();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByText('Team standup').first().waitFor();
  assert.equal(await page.locator('.money .big').textContent(), '₹18,749.50');

  // Lock time (owner, 2026-12-17): 5 minutes by default, so a hidden page (other window, tab)
  // stays open; with "At once when I leave" chosen in Profile, hiding closes the board.
  const setVisibility = (state) => page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await setVisibility('hidden');
  await setVisibility('visible');
  await page.getByText('Team standup').first().waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Open your board' }).count(), 0, 'default 5 minutes: switching away does not lock');
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  const lockAfter = page.getByLabel('Lock this device after');
  assert.equal(await lockAfter.inputValue(), '5');
  assert.deepEqual(await lockAfter.locator('option').allTextContents(),
    ['At once when I leave', '3 minutes', '5 minutes', '10 minutes', '15 minutes', '30 minutes', '1 hour', 'Never']);
  await lockAfter.selectOption({ label: 'At once when I leave' });
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await page.getByText('Team standup').first().waitFor();
  await setVisibility('hidden');
  await page.getByRole('heading', { name: 'Open your board' }).waitFor();
  assert.equal(await page.getByText('Team standup').count(), 0, 'nothing of the board stays on screen');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });
  await page.evaluate(() => localStorage.setItem('prfc.lockMinutes', '5')); // back to the default for the tests below

  assert.deepEqual(problems, []);
});

test('Rule of 3: desktop, tablet and phone', async () => {
  const report = [];
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: 'Open your board' }).waitFor();
    report.push(...(await check(`${name} unlock`)));
    await shoot(`${name}-unlock`);

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Open' }).click();
    await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
    report.push(...(await check(`${name} home`)));
    await shoot(`${name}-home`, true);

    // The input box and its switches must be in sight and on top once scrolled to.
    const box = page.getByLabel('What happened, or what is next');
    await box.scrollIntoViewIfNeeded();
    assert.ok(await onTop(box), `${name}: input box covered`);

    await page.getByRole('button', { name: 'Lock', exact: true }).click();
  }
  assert.deepEqual(report, []);
  assert.deepEqual(problems, []);
});

test('show password: the eye sits inside every password box, at all three sizes', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`show password: ${e.message}`));
  /** Every visible password box: its eye inside it, on top, big enough, and it works. */
  const eyes = async (where, boxes) => {
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      const found = p.locator('.password-box:visible');
      assert.equal(await found.count(), boxes, `${name} ${where}: password boxes`);
      for (let i = 0; i < boxes; i++) {
        const input = found.nth(i).locator('input');
        const eye = found.nth(i).getByRole('button');
        await eye.scrollIntoViewIfNeeded();
        const [b, e] = [await input.boundingBox(), await eye.boundingBox()];
        assert.ok(e.x >= b.x && e.y >= b.y - 0.5 && e.x + e.width <= b.x + b.width + 0.5 && e.y + e.height <= b.y + b.height + 0.5, `${name} ${where}: eye outside its box`);
        assert.ok(e.width >= MIN_TARGET_PX && e.height >= MIN_TARGET_PX, `${name} ${where}: eye too small`);
        assert.ok(await onTop(eye), `${name} ${where}: eye covered`);
        assert.equal(await input.getAttribute('type'), 'password', `${name} ${where}: starts hidden`);
        await eye.click();
        assert.equal(await input.getAttribute('type'), 'text', `${name} ${where}: shows`);
        if (i === 0) await p.screenshot({ path: `${SHOTS}/w2/${name}-${where}.png` });
        await eye.click();
      }
      assert.deepEqual(await check(`${name} ${where}`, p), []);
    }
  };
  await p.goto(BASE);
  const first = p.getByLabel('Password', { exact: true });
  await first.fill(PASSWORD);
  await eyes('setup', 2);

  // Typing goes on where it was, and the keyboard reaches the eye.
  await first.press('ArrowLeft');
  await first.press('ArrowLeft');
  await p.getByRole('button', { name: 'Show password' }).first().click();
  await p.keyboard.type('x');
  assert.equal(await first.inputValue(), `${PASSWORD.slice(0, -2)}x${PASSWORD.slice(-2)}`);
  await p.keyboard.press('Tab');
  await p.keyboard.press('Space');
  assert.equal(await first.getAttribute('type'), 'password');

  await first.fill(PASSWORD);
  await p.getByLabel('Type it again').fill(PASSWORD);
  await p.getByRole('button', { name: 'Create my board' }).click();
  await p.getByLabel('I have written this code down and kept it safe.').check();
  await p.getByRole('button', { name: 'Continue' }).click();
  await first.fill('not my password');
  await eyes('unlock', 1);
  // Shown, then sent: hidden again, and hidden after locking.
  await p.getByRole('button', { name: 'Show password' }).click();
  await p.getByRole('button', { name: 'Open' }).click();
  await p.getByText('That password did not open the board.').waitFor();
  assert.equal(await first.getAttribute('type'), 'password');
  await p.getByRole('button', { name: 'Show password' }).click();
  await unlock(p);
  await p.getByRole('button', { name: 'Not connected' }).click();
  await p.getByLabel('Setup token').fill('not-a-real-token');
  await eyes('connect', 1);
  await p.getByRole('button', { name: 'Cancel' }).click();
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await p.getByRole('heading', { name: 'Open your board' }).waitFor();
  assert.equal(await first.getAttribute('type'), 'password');
  await unlock(p);

  await p.getByRole('button', { name: 'Your profile', exact: true }).click();
  await p.getByRole('button', { name: 'Change password' }).click();
  await p.getByLabel('Current password').fill(PASSWORD);
  await eyes('change-password', 3);
  // Left showing when the dialog closes: hidden when it opens again.
  await p.getByRole('button', { name: 'Show password' }).first().click();
  await p.getByRole('button', { name: 'Cancel' }).click();
  await p.getByRole('button', { name: 'Change password' }).click();
  assert.equal(await p.getByLabel('Current password').getAttribute('type'), 'password');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('sync: connect, send, a second device reads it, a removed device is told', { skip: !DB_URL && 'PRFC_E2E_DATABASE_URL not set' }, async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlock(page);

  await page.getByRole('button', { name: 'Not connected' }).click();
  await page.getByLabel('Setup token').fill('not-the-setup-token-at-all-000000');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByText('That setup token is not right.').waitFor();
  const expected403 = problems.findIndex((m) => m.includes('status of 403'));
  if (expected403 >= 0) problems.splice(expected403, 1); // the browser logs the refused wrong token
  await page.getByLabel('Setup token').fill(SETUP_TOKEN);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByRole('button', { name: /^Synced \d\d:\d\d$/ }).waitFor();

  // Everything written before connecting went up, locked.
  const link = await page.evaluate(() => JSON.parse(localStorage.getItem('prfc.server.v1')));
  assert.equal((await serverRecords(link.token)).length, 6); // 5 records and the locked header copy (option C)
  await add({ text: 'Written after connecting', area: 'both', kind: 'note' });
  await waitUntil(async () => (await serverRecords(link.token)).length === 7);
  const raw = (await serverRecords(link.token)).map((r) => Buffer.from(r.envelope, 'base64').toString('latin1')).join('');
  for (const secret of ['standup', 'Written after', 'client', PASSWORD]) assert.ok(!raw.includes(secret), `server holds "${secret}" readable`);

  // A second device, paired through the server, reads it all.
  const { code } = await apiCall('/pair/start', link.token);
  const second = await apiCall('/pair/complete', null, { code, name: 'Second browser' });
  const header = await page.evaluate(() => localStorage.getItem('prfc.vault.header.v1'));
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(([h, l]) => {
    if (!localStorage.getItem('prfc.vault.header.v1')) {
      localStorage.setItem('prfc.vault.header.v1', h);
      localStorage.setItem('prfc.server.v1', l);
    }
  }, [header, JSON.stringify({ base: API, token: second.token, deviceId: second.device_id })]);
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => problems.push(`second device: ${e.message}`));
  await p2.goto(BASE);
  await unlock(p2);
  await p2.getByText('Written after connecting').waitFor();
  await p2.getByText('Team standup').first().waitFor();
  assert.equal(await p2.locator('.money .big').textContent(), '₹18,749.50');
  await p2.screenshot({ path: `${SHOTS}/phone-second-device.png`, fullPage: true });

  // Removed on the server: the second device is told, not left guessing.
  await apiCall(`/devices/${second.device_id}/revoke`, link.token);
  await p2.getByRole('button', { name: /^Synced/ }).click();
  await p2.getByRole('button', { name: 'Removed from server' }).waitFor();
  await ctx2.close();
  assert.deepEqual(problems, []);
});

test('recovery code, new password, and the decoy board', async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const lockBtn = page.getByRole('button', { name: 'Lock', exact: true });
  if (await lockBtn.count()) await lockBtn.click();
  await page.getByRole('heading', { name: 'Open your board' }).waitFor();

  // Recovery: a wrong code is refused; the right one forces a new password.
  await page.getByRole('button', { name: 'Forgot it? Use your recovery code' }).click();
  await page.getByLabel('Recovery code', { exact: true }).fill('AAAA-BBBB-CCCC');
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByText('That recovery code did not open the board.').waitFor();
  await page.getByLabel('Recovery code', { exact: true }).fill(recoveryCode);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('heading', { name: 'Choose a new password' }).waitFor();
  assert.equal(await page.getByText('Team standup').count(), 0, 'board stays hidden until a new password is set');
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Type it again').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Save and open' }).click();
  await page.getByText('Team standup').first().waitFor();

  // The old password is gone; the new one works.
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByText('That password did not open the board.').waitFor();
  await openWith(NEW_PASSWORD);
  await page.getByText('Team standup').first().waitFor();

  // Decoy: the current password must be right, then a separate empty board.
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  await page.getByRole('button', { name: 'Decoy password' }).click();
  await page.getByLabel('Current password').fill('not the password');
  await page.getByLabel('New decoy password').fill(DECOY);
  await page.getByLabel('Type it again').fill(DECOY);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Your current password is not right.').waitFor();
  await page.getByLabel('Current password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Decoy password set.').waitFor();

  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await openWith(DECOY);
  assert.equal(await page.getByText('Team standup').count(), 0, 'the decoy shows none of the real board');
  await page.getByLabel('Monthly budget (₹)').waitFor();
  await add({ text: 'Buy milk', area: 'personal', kind: 'task' });
  await shoot('decoy-home');

  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await openWith(NEW_PASSWORD);
  await page.getByText('Team standup').first().waitFor();
  assert.equal(await page.getByText('Buy milk').count(), 0, 'the real board shows none of the decoy');

  // The security dialog on a phone: nothing off screen, targets big enough.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  await page.getByRole('button', { name: 'Change password' }).click();
  assert.deepEqual(await check('phone security dialog'), []);
  assert.ok(await onTop(page.getByLabel('Current password')), 'dialog is on top');
  await shoot('phone-security-dialog');
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.deepEqual(problems, []);
});

test('decisions cool then bind; bylaws close after the founding day (fake clock)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-15T20:00:00') });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`decisions page: ${e.message}`));
  await p.goto(BASE);
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByLabel('Type it again').fill(PASSWORD);
  await p.getByRole('button', { name: 'Create my board' }).click();
  await p.getByLabel('I have written this code down and kept it safe.').check();
  await p.getByRole('button', { name: 'Continue' }).click();
  await unlock(p);

  // Record, change (the appeal), add a point, withdraw another.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Decisions' }).click();
  await p.getByRole('button', { name: 'Record a decision' }).click();
  await p.getByLabel('What was decided').fill('No lending money this month');
  await p.getByLabel('Why').fill('Savings goal');
  await p.getByRole('button', { name: 'Record decision' }).click();
  const lending = p.getByRole('article', { name: 'No lending money this month' });
  await lending.getByText('Binding from').waitFor();
  await lending.getByRole('button', { name: 'Change' }).click();
  await lending.getByLabel('What was decided').fill('Lend at most ₹2,000 this month');
  await lending.getByRole('button', { name: 'Save change' }).click();
  const capped = p.getByRole('article', { name: 'Lend at most ₹2,000 this month' });
  await capped.getByText('Cooling', { exact: true }).waitFor();
  await capped.getByLabel('Add a point for the evening discussion').fill('Cousin asked again today');
  await capped.getByRole('button', { name: 'Add point' }).click();
  await capped.getByText('Cousin asked again today').waitFor();

  await p.getByRole('button', { name: 'Record a decision' }).click();
  await p.getByLabel('What was decided').fill('Skip sweets on weekdays');
  await p.getByRole('button', { name: 'Record decision' }).click();
  const sweets = p.getByRole('article', { name: 'Skip sweets on weekdays' });
  await sweets.getByRole('button', { name: 'Withdraw' }).click();
  await sweets.getByRole('button', { name: 'Confirm withdraw' }).click();
  await p.getByText('Closed decisions (1)').waitFor();

  // Founding bylaws.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Bylaws' }).click();
  await p.getByLabel('Bylaw 1 — title').fill('Savings first');
  await p.getByLabel('Text').fill('Save 20% of income before any spending.');
  await p.getByRole('button', { name: 'Adopt bylaw 1' }).click();
  await p.getByLabel('Bylaw 2 — title').fill('Sleep');
  await p.getByLabel('Text').fill('Lights out by 23:30.');
  await p.getByRole('button', { name: 'Adopt bylaw 2' }).click();
  await p.getByRole('heading', { name: 'Sleep' }).waitFor();

  // Rule of 3 on both new sections.
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    for (const tab of ['Decisions', 'Bylaws']) {
      await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: tab }).click();
      assert.deepEqual(await check(`${name} ${tab}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-${tab.toLowerCase()}.png`, fullPage: true });
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 });

  // A day and a half later: the decision binds; the founding window has closed.
  await p.clock.setSystemTime(new Date('2026-12-17T08:00:00'));
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlock(p);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Decisions' }).click();
  const bound = p.getByRole('article', { name: 'Lend at most ₹2,000 this month' });
  await bound.getByText('Binding', { exact: true }).waitFor();
  assert.equal(await bound.getByRole('button', { name: 'Change' }).count(), 0, 'binding cannot be changed');
  assert.equal(await bound.getByRole('button', { name: 'Withdraw' }).count(), 0, 'binding cannot be withdrawn');
  await bound.getByText('Only the evening review can overturn it, after a discussion.').waitFor();
  await bound.getByText('Cousin asked again today').waitFor();
  await p.screenshot({ path: `${SHOTS}/desktop-decisions-binding.png`, fullPage: true });

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Bylaws' }).click();
  await p.getByText('Bylaws change only in the monthly review.').waitFor();
  assert.equal(await p.getByRole('button', { name: /Adopt bylaw/ }).count(), 0);

  await bound.page().getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Decisions' }).click();
  await bound.getByRole('button', { name: 'Mark completed' }).click();
  await p.getByText('Closed decisions (2)').waitFor();
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('money: limits, the board objects to a broken limit, a reason is recorded', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await freshBoard(ctx);

  await p.getByLabel('Monthly budget (₹)').fill('5000');
  await p.getByRole('button', { name: 'Set budget' }).click();
  await add({ text: 'Groceries', area: 'personal', kind: 'spend', amount: '300', category: 'food', necessary: 'yes' }, p);

  // A spend must say what it was for and whether it was necessary.
  await p.getByLabel('What happened, or what is next').fill('Snacks');
  await p.getByLabel('Amount (₹)').fill('40');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByText('Choose what the money was for.').waitFor();
  await p.getByLabel('For', { exact: true }).selectOption('food');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByText('Was it necessary? Choose yes or no.').waitFor();
  await p.getByLabel('Necessary?').selectOption('no');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.locator('.columns').getByText('Snacks', { exact: true }).waitFor();

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  await p.getByLabel('Limit for').selectOption('food');
  await p.getByLabel('Per month (₹)').fill('500');
  await p.getByRole('button', { name: 'Set limit' }).click();
  await p.getByRole('cell', { name: '₹500', exact: true }).waitFor();

  // Breaking the limit: the board objects; nothing is saved without a reason.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await p.getByLabel('What happened, or what is next').fill('Dinner out');
  await p.getByLabel('Type', { exact: true }).selectOption('spend');
  await p.getByLabel('Amount (₹)').fill('250');
  await p.getByLabel('For', { exact: true }).selectOption('food');
  await p.getByLabel('Necessary?').selectOption('no');
  await p.getByLabel('Important').check();
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByText('Over the Food limit by ₹90.').waitFor();
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  assert.equal(await p.locator('.columns').getByText('Dinner out', { exact: true }).count(), 0, 'not saved without a reason');
  await p.screenshot({ path: `${SHOTS}/desktop-pushback.png` });
  await p.getByLabel('Why is this spend needed?').fill('Friend’s birthday');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.locator('.columns').getByText('Dinner out', { exact: true }).waitFor();

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  assert.equal(await p.locator('.money .big').textContent(), '₹4,410');
  await p.getByText('Over a limit — reason: Friend’s birthday').waitFor();
  assert.equal(await p.getByRole('region', { name: 'By category' }).locator('td.over').textContent(), '−₹90');

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} money`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-money.png`, fullPage: true });
    await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
    await p.getByLabel('Type', { exact: true }).selectOption('spend');
    assert.deepEqual(await check(`${name} spend input`, p), []);
    await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  }
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('finance: a spend opens its details, the reason and how it was paid are kept, at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await freshBoard(ctx);
  await add({ text: 'Rent help for Ravi', area: 'Personal', kind: 'Spend', amount: '15000', category: 'Family', necessary: 'Yes' }, p);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  const row = p.getByRole('button', { name: 'Open Rent help for Ravi' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} finance`, p), []);
    await row.click();
    const d = p.getByRole('dialog', { name: 'Rent help for Ravi' });
    await d.getByRole('button', { name: 'Edit' }).waitFor();
    assert.ok(await onTop(d.getByRole('button', { name: 'Edit' })), `${name}: Edit is covered`);
    assert.deepEqual(await check(`${name} finance detail`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-finance-detail.png` });
    await d.getByRole('button', { name: 'Edit' }).click();
    assert.deepEqual(await check(`${name} finance edit`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-finance-edit.png` });
    await d.getByLabel('Reason').fill(`Late rent, ${name}`);
    await d.getByLabel('Paid by').selectOption('upi');
    await d.getByRole('button', { name: 'Save' }).click();
    await d.getByText(`Late rent, ${name}`).waitFor();
    await d.getByText('UPI').waitFor();
    await d.getByRole('button', { name: 'Back' }).click();
    await d.waitFor({ state: 'hidden' });
  }
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('pending: money owed with proof, a part payment reaches Finance, at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await freshBoard(ctx);
  const nav = p.getByRole('navigation', { name: 'Sections' });
  await nav.getByRole('button', { name: 'Pending' }).click();
  await p.getByRole('button', { name: 'Add to pending' }).click();
  const form = p.getByRole('form', { name: 'New pending item' });
  await form.getByLabel('In short').fill('Deposit for the shop');
  await form.getByLabel('Amount (₹)').fill('15000');
  await form.getByLabel('Whose turn?').selectOption('mine');
  await form.getByLabel('Due (optional)').fill('2026-01-05');
  await form.getByLabel('Reason').fill('Agreed on the phone');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} pending form`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-pending-form.png`, fullPage: true });
  }
  await form.getByRole('button', { name: 'Save' }).click();
  const row = p.getByRole('button', { name: 'Open Deposit for the shop', exact: true });
  // Late money stands first on Finance too, and opens its details (D28).
  await nav.getByRole('button', { name: 'Finance' }).click();
  const first = p.getByRole('region', { name: 'Needs you first' });
  const d = p.getByRole('dialog', { name: 'Deposit for the shop' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.ok(await onTop(first.getByRole('button', { name: /^Open Deposit/ })), `${name}: Needs you first is covered`);
    assert.deepEqual(await check(`${name} needs you first`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-on-top.png` });
  }
  await first.getByRole('button', { name: /^Open Deposit/ }).click();
  await d.getByText('Agreed on the phone').waitFor();
  await d.getByRole('button', { name: 'Back' }).click();
  await d.waitFor({ state: 'hidden' });
  await row.click();
  await d.getByRole('button', { name: 'Add proof' }).click();
  const up = p.getByRole('dialog', { name: /bills/i });
  await up.getByText('kept as proof').waitFor();
  await up.getByLabel('Choose bills').setInputFiles([{ name: 'upi-deposit.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 proof') }]);
  await up.getByText('All bills saved').waitFor();
  await p.keyboard.press('Escape');
  await up.waitFor({ state: 'hidden' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} pending`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-pending.png`, fullPage: true });
    await row.click();
    await d.getByRole('button', { name: 'Open upi-deposit.pdf' }).waitFor();
    assert.ok(await onTop(d.getByRole('button', { name: 'Record a payment' })), `${name}: Record a payment is covered`);
    assert.deepEqual(await check(`${name} pending detail`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-pending-detail.png` });
    await d.getByRole('button', { name: 'Record a payment' }).click();
    await d.getByLabel('Amount (₹)').fill('5000');
    assert.deepEqual(await check(`${name} pending payment`, p), []);
    await d.getByRole('button', { name: 'Save payment' }).click();
    if (name === Object.keys(VIEWPORTS).at(-1)) await d.getByText('Settled').waitFor();
    else await d.getByRole('button', { name: 'Record a payment' }).waitFor();
    await d.getByRole('button', { name: 'Back' }).click();
    await d.waitFor({ state: 'hidden' });
  }
  await p.getByRole('button', { name: 'Settled 1' }).click();
  await row.waitFor();
  await nav.getByRole('button', { name: 'Finance' }).click();
  assert.equal(await p.getByRole('button', { name: 'Open Deposit for the shop' }).count(), 3, 'each part is one spend');
  assert.equal(await p.getByRole('button', { name: 'Open upi-deposit.pdf' }).count(), 0, 'proof is not a Finance bill');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('the brief: a late return opens the person, who can be asked, paid off or decided about; the week opens its tabs', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  const nav = p.getByRole('navigation', { name: 'Sections' });
  await nav.getByRole('button', { name: 'People' }).click();
  await p.getByLabel('Name', { exact: true }).fill('Ravi');
  await p.getByRole('button', { name: 'Add person' }).click();
  await p.getByRole('article', { name: 'Ravi' }).waitFor();
  await nav.getByRole('button', { name: 'Pending' }).click();
  await p.getByRole('button', { name: 'Add to pending' }).click();
  const form = p.getByRole('form', { name: 'New pending item' });
  await form.getByLabel('In short').fill('Rent help');
  await form.getByLabel('Amount (₹)').fill('15000');
  await form.getByLabel(/^Person(?!al)/).selectOption({ label: 'Ravi' });
  await form.getByLabel('Due (optional)').fill('2026-12-15');
  await form.getByRole('button', { name: 'Save' }).click();
  await p.getByRole('button', { name: 'Open Rent help', exact: true }).waitFor();

  const late = p.getByRole('button', { name: /Late: Ravi owes ₹15,000/ });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width: 1440, height: 900 }); // the side menu is hidden on a small window
    await nav.getByRole('button', { name: 'Today' }).click();
    await p.setViewportSize({ width, height });
    await late.getByText('Open Ravi').waitFor();
    assert.deepEqual(await check(`${name} brief`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-brief.png`, fullPage: true });
    await late.click();
    await p.getByRole('heading', { name: 'Ravi', level: 1 }).waitFor();
    assert.deepEqual(await check(`${name} person actions`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-person-act.png` });
  }
  await p.getByRole('button', { name: 'Ask about Rent help' }).click();
  await p.getByText(/^Copied: Hi Ravi/).waitFor();
  assert.match(await p.evaluate(() => navigator.clipboard.readText()), /₹15,000 \(Rent help\), due 15 Dec/);
  await p.getByRole('button', { name: 'New decision about Ravi' }).click();
  assert.equal(await p.getByLabel('About a person (optional)').locator('option:checked').textContent(), 'Ravi');

  await p.setViewportSize({ width: 1440, height: 900 });
  await nav.getByRole('button', { name: 'Reviews' }).click();
  await p.getByRole('button', { name: 'Weekly sit-down' }).click();
  const week = p.getByRole('region', { name: 'Do this week' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await week.waitFor();
    assert.deepEqual(await check(`${name} week actions`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-week-act.png`, fullPage: true });
  }
  await week.getByRole('button', { name: /^Open Ravi · Rent help/ }).click();
  await p.getByRole('dialog', { name: 'Rent help' }).getByRole('button', { name: 'Record a payment' }).waitFor();
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('numbers on top of every tab, the spend table, and the mark that slides between tabs', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  await add({ text: 'Groceries for the week', area: 'Personal', kind: 'Spend', amount: '1800', category: 'Food', necessary: 'Yes' }, p);
  await add({ text: 'Bus', area: 'Personal', kind: 'Spend', amount: '40', category: 'Transport', necessary: 'Yes' }, p);
  const tabs = p.getByRole('navigation', { name: 'Sections' });
  const nums = p.getByLabel('This tab in numbers');
  for (const tab of ['Today', 'Tasks', 'Finance', 'Projects', 'People', 'Health', 'Reports']) {
    await p.setViewportSize({ width: 1440, height: 900 });
    await tabs.getByRole('button', { name: tab, exact: true }).click();
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      await nums.waitFor();
      assert.equal(await nums.locator('dt').count(), 4, tab);
      assert.deepEqual(await check(`${name} ${tab} numbers`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-nums-${tab.toLowerCase()}.png` });
    }
    // The mark follows a resize a moment later.
    await p.waitForFunction(() => {
      const [m, i] = ['.tabs .slide', '.tabs [aria-current="page"]'].map((q) => document.querySelector(q).getBoundingClientRect());
      return Math.abs(m.left - i.left) < 1.5 && Math.abs(m.right - i.right) < 1.5 && Math.abs(m.bottom - i.bottom) < 1.5;
    }, null, { timeout: 5000 });
  }
  await p.setViewportSize({ width: 1440, height: 900 }); // the table is for a laptop
  await tabs.getByRole('button', { name: 'Finance', exact: true }).click();
  assert.equal(await nums.getByLabel('₹1,840').textContent(), '₹1,840');
  // The columns of the spend table line up.
  const right = await p.locator('.spends.table .amount').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
  assert.equal(new Set(right).size, 1);
  await p.screenshot({ path: `${SHOTS}/desktop-finance-table.png`, fullPage: true });

  // With motion on, the number counts up and ends right.
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await tabs.getByRole('button', { name: 'Today', exact: true }).click();
  await tabs.getByRole('button', { name: 'Finance', exact: true }).click();
  await p.waitForFunction(() => document.querySelector('.num-v')?.textContent === '₹1,840');
  assert.deepEqual(await check('after the motion', p), []);
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('screen size: follows the window, or the size picked in Profile, kept on this device', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  const drawn = () => p.evaluate(() => document.documentElement.dataset.screen);
  const until = (v) => p.waitForFunction((x) => document.documentElement.dataset.screen === x, v);
  for (const [width, height, want] of [[1280, 800, '13'], [1512, 900, '14'], [1728, 1000, '16'], [820, 1180, 'tablet'], [390, 844, 'phone']]) {
    await p.setViewportSize({ width, height });
    await until(want);
    assert.deepEqual(await check(`${want} today`, p), []);
    if (width > 1100) {
      const rows = await p.locator('.tabs .tab').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
      assert.equal(rows, 1, `${want}: the tabs fit on one row`);
    }
    await p.screenshot({ path: `${SHOTS}/size-${want}.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  const open = async () => {
    await p.getByRole('button', { name: /Your profile/ }).first().click();
    await p.getByRole('button', { name: 'Change size' }).click();
  };
  await open();
  const box = p.getByRole('dialog', { name: 'Screen size' });
  await box.getByLabel(/^Tablet/).check();
  await until('tablet');
  await p.screenshot({ path: `${SHOTS}/size-pick.png` });
  await p.keyboard.press('Escape');
  await until('14');
  await p.getByRole('button', { name: 'Change size' }).click();
  await box.getByLabel(/^Tablet/).check();
  await box.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Screen size saved on this device.').waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  assert.deepEqual(await check('picked tablet', p), []);
  const small = await p.evaluate(() => [...document.querySelectorAll('main button, main select')].filter((b) => b.getBoundingClientRect().height > 1 && b.getBoundingClientRect().height < 47.5).map((b) => b.outerHTML.slice(0, 80)));
  assert.deepEqual(small, []);
  await p.screenshot({ path: `${SHOTS}/size-picked-tablet.png` });
  await p.reload();
  await unlock(p);
  assert.equal(await drawn(), 'tablet');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('finance by period: any day, week, month or year, income against expense, on Finance and on Today, at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  await add({ text: 'Groceries for the week', area: 'Personal', kind: 'Spend', amount: '1800', category: 'Food', necessary: 'Yes' }, p);
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    const flow = p.getByRole('article', { name: 'Income and expense' });
    await flow.getByText('₹1,800 more spent than came in').waitFor();
    await flow.scrollIntoViewIfNeeded();
    assert.deepEqual(await check(`${name} today flow`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-flow-today.png` });
    await flow.getByRole('button', { name: 'Open Finance' }).click();
    for (const [span, title] of [['Day', 'Spends today'], ['Week', 'Spends this week'], ['Year', 'Spends this year']]) {
      await flow.getByRole('button', { name: span, exact: true }).click();
      await p.getByRole('region', { name: title }).getByRole('button', { name: 'Open Groceries for the week' }).waitFor();
      assert.deepEqual(await check(`${name} finance ${span}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-finance-${span}.png`, fullPage: span === 'Year' });
    }
    await flow.getByText('Every year (1)').click();
    await flow.getByRole('button', { name: 'Show 2026' }).waitFor();
    await flow.getByRole('button', { name: 'Month', exact: true }).click();
    await flow.getByRole('button', { name: 'The month before' }).click();
    await p.getByRole('region', { name: 'Spends · November 2026' }).getByText('Nothing spent in this time.').waitFor();
    await flow.getByLabel('Go to a date').fill('2026-12-16');
    await p.getByRole('region', { name: 'Spends this month' }).waitFor();
    await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  }
  await ctx.close();
});

test("start and colours: what's new, the setup list, an accent with a background, and a saved task view, at all three sizes", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  const sizes = Object.entries(VIEWPORTS);
  const atAll = async (what) => {
    for (const [name, [width, height]] of sizes) {
      await p.setViewportSize({ width, height });
      assert.deepEqual(await check(`${name} ${what}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-${what}.png` });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  await atAll('start-buttons');
  await p.getByRole('button', { name: 'Set up: 2 of 6' }).or(p.getByRole('button', { name: /^Set up: / })).first().click();
  await atAll('setup');
  await p.getByRole('dialog', { name: 'Set up your board' }).getByRole('button', { name: 'Close' }).click();
  await p.getByRole('button', { name: "What's new" }).click();
  const tour = p.getByRole('dialog', { name: "What's new" });
  await atAll('tour');
  for (let i = 0; i < 3; i++) await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByText('4 of 4').waitFor();
  await tour.getByRole('button', { name: 'Done' }).click();
  assert.equal(await p.getByRole('button', { name: "What's new" }).count(), 0);

  await p.getByRole('button', { name: /Your profile/ }).first().click();
  await p.getByRole('button', { name: 'Change look' }).click();
  const look = p.getByRole('dialog', { name: 'Look' });
  const primary = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim());
  const before = await primary();
  await look.getByRole('group', { name: /Accent colour/ }).getByText('Green').click();
  assert.equal(await primary(), '#1f6f48');
  await look.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await primary(), before, 'Cancel gives the old colour back');
  await p.getByRole('button', { name: 'Change look' }).click();
  await look.getByRole('group', { name: /Accent colour/ }).getByText('Violet').click();
  await look.getByRole('group', { name: /Background/ }).getByText('Sky').click();
  await atAll('look-accent');
  await look.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Look saved.').waitFor();
  assert.equal(await primary(), '#6a3fb5');

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Tasks' }).click();
  await p.getByRole('group', { name: 'Filter' }).getByRole('combobox').nth(1).selectOption('high');
  await p.getByRole('button', { name: 'Save this view' }).click();
  await p.getByLabel('Name of the view').fill('High first');
  const views = p.getByRole('group', { name: 'Saved views' });
  await views.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByRole('button', { name: 'Show everything' }).click();
  await atAll('saved-views');
  await views.getByRole('button', { name: 'High first', exact: true }).click();
  assert.equal(await p.getByRole('group', { name: 'Filter' }).getByRole('combobox').nth(1).inputValue(), 'high');
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await atAll('today-violet');
  await ctx.close();
});

test('private things: hidden on every page and after a reload, shown again only with the password, at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  const form = p.getByRole('form', { name: 'Add to the board' });
  const write = async (text, area) => {
    await form.locator('textarea').first().fill(text);
    await form.getByLabel('Type').selectOption('note');
    await form.getByLabel('Area').selectOption(area);
    await form.getByRole('button', { name: 'Add', exact: true }).click();
  };
  await write('Own secret note', 'personal');
  await write('Office note', 'professional');
  const nav = p.getByRole('navigation', { name: 'Sections' });
  await p.getByRole('button', { name: 'Hide private things' }).click();
  const bar = p.getByRole('note').filter({ hasText: 'Private things are hidden.' });
  await bar.waitFor();
  const find = async (words) => {
    await p.keyboard.press('Control+k');
    const box = p.getByRole('dialog', { name: 'Search the board' }).getByRole('textbox');
    await box.fill(words);
    await p.waitForTimeout(400);
    const said = await p.getByRole('dialog', { name: 'Search the board' }).innerText();
    await box.fill(''); // Escape empties the box first, then closes
    await p.keyboard.press('Escape');
    await p.locator('dialog.sdialog').waitFor({ state: 'detached' }); // by role, a closed one counts as gone too early
    return said;
  };
  assert.match(await find('Office note'), /Office note/);
  assert.doesNotMatch(await find('secret'), /Own secret note/);
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} private hidden`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-private-today.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  for (const [tab, word] of [['People', 'People'], ['Health', 'Health'], ['Reviews', 'Reviews']]) {
    await nav.getByRole('button', { name: tab }).click();
    await p.getByRole('heading', { name: `${word}: private` }).waitFor();
    assert.equal(await p.getByRole('searchbox', { name: `Search ${word}` }).count() + await p.getByPlaceholder(`Search ${word}`).count(), 0);
  }
  await p.screenshot({ path: `${SHOTS}/desktop-private-page.png` });

  await p.reload();
  await unlock(p);
  await bar.waitFor();
  await bar.getByRole('button', { name: 'Show' }).click();
  const ask = p.getByRole('dialog', { name: 'Show private things' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} private password`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-private-ask.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await ask.getByLabel('Board password').fill('not the password');
  await ask.getByRole('button', { name: 'Show', exact: true }).click();
  await ask.getByText("That password doesn't open this board.").waitFor();
  assert.equal(await bar.count(), 1);
  await ask.getByLabel('Board password').fill(PASSWORD);
  await ask.getByRole('button', { name: 'Show', exact: true }).click();
  await bar.waitFor({ state: 'detached' });
  assert.match(await find('secret'), /Own secret note/);
  await ctx.close();
});

test('income: a salary without a person, with a comment, from Quick add; counted, opened and changed, at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('n');
  await p.getByRole('dialog', { name: 'Quick add' }).getByRole('button', { name: /Got money/ }).click();
  const form = p.getByRole('form', { name: 'Add to the board' });
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await form.getByText('Write what it was, like Salary.').waitFor();
  await form.getByRole('button', { name: 'Salary' }).click();
  assert.equal(await form.getByRole('alert').count(), 0, 'the message goes once it is answered');
  await form.getByLabel('Amount (₹)').fill('50000');
  await form.getByLabel('Comment').fill('December, with the bonus');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await form.scrollIntoViewIfNeeded();
    assert.deepEqual(await check(`${name} income form`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-income-form.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await form.getByRole('button', { name: 'Add', exact: true }).dblclick(); // a double click saves it once
  await p.waitForTimeout(400);
  await p.getByRole('article', { name: 'Income and expense' }).getByText('₹50,000 left over').waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  const list = p.getByRole('region', { name: 'Money got this month' });
  await list.getByText('December, with the bonus').waitFor();
  await list.getByRole('button', { name: 'Open Salary' }).click();
  const detail = p.getByRole('dialog', { name: 'Salary' });
  await detail.getByText('Nobody').waitFor();
  await detail.getByRole('button', { name: 'Edit' }).click();
  await detail.getByLabel('Comment').fill('December only');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} income edit`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-income-edit.png` });
  }
  await detail.getByRole('button', { name: 'Save' }).click();
  await detail.getByText('December only').waitFor();
  await ctx.close();
});

test('charts: a tile opens the large chart, a bar says what happened, a line opens the spend', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T10:00:00') });
  const p = await freshBoard(ctx);
  await add({ text: 'Groceries for the week', area: 'Personal', kind: 'Spend', amount: '1800', category: 'Food', necessary: 'Yes' }, p);
  const nav = p.getByRole('navigation', { name: 'Sections' });
  const big = p.getByRole('dialog', { name: 'Spending by day, this month' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.getByRole('button', { name: 'See each day' }).click();
    await big.getByText('17 Dec: ₹1,800', { exact: true }).first().waitFor();
    assert.deepEqual(await check(`${name} large chart`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-chart-large.png` });
    await big.getByRole('button', { name: '‹ Previous' }).click();
    await big.getByText('Nothing written down.').waitFor();
    await big.getByRole('button', { name: 'Close' }).click();
    await big.waitFor({ state: 'hidden' });
  }
  await p.getByRole('button', { name: 'What was it spent on?' }).click();
  await big.getByRole('button', { name: 'Open Groceries for the week' }).click();
  const detail = p.getByRole('dialog', { name: 'Groceries for the week' });
  await detail.getByRole('button', { name: 'Back' }).click();
  await detail.waitFor({ state: 'hidden' });
  await p.getByRole('button', { name: 'See every spend on Food' }).click();
  const food = p.getByRole('dialog', { name: 'Food, this month' });
  await food.getByText('Every one (1)').waitFor();
  await p.keyboard.press('Escape');
  await food.waitFor({ state: 'hidden' });
  await nav.getByRole('button', { name: 'Reports' }).click();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.getByRole('listitem', { name: 'Dec: ₹1,800' }).first().click(); // the mouse may rest on another month
    await p.getByRole('button', { name: 'Larger: Spending by month' }).click();
    const month = p.getByRole('dialog', { name: 'Spending by month' });
    await month.getByRole('button', { name: 'Open Groceries for the week' }).waitFor();
    assert.deepEqual(await check(`${name} report chart`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-chart-report.png` });
    await month.getByRole('button', { name: 'Close' }).click();
    await month.waitFor({ state: 'hidden' });
  }
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('projects: behind is named, an update that stays behind needs a reason', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-15T10:00:00') });
  const p = await freshBoard(ctx);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Projects' }).click();

  const addProject = async (name, start, due) => {
    await p.getByLabel('Name', { exact: true }).fill(name);
    await p.getByLabel('Start', { exact: true }).fill(start);
    await p.getByLabel('Due', { exact: true }).fill(due);
    await p.getByRole('button', { name: 'Add project' }).click();
    await p.getByRole('article', { name }).waitFor();
  };
  await addProject('PRFC v1.0', '2026-12-13', '2026-12-23');
  const prfc = p.getByRole('article', { name: 'PRFC v1.0' });
  await prfc.getByText('At 0%; should be about 20%.').waitFor();

  await prfc.getByLabel('Progress (%)').fill('5');
  await prfc.getByRole('button', { name: 'Update' }).click();
  await prfc.getByText('It is still behind. Say why before saving.').waitFor();
  await prfc.getByLabel('Why is it behind?').fill('The interview took two days');
  await prfc.getByRole('button', { name: 'Update' }).click();
  await prfc.getByText('Reason given: The interview took two days').waitFor();

  await prfc.getByLabel('Progress (%)').fill('30');
  await prfc.getByRole('button', { name: 'Update' }).click();
  await prfc.getByText('On track', { exact: true }).waitFor();

  await addProject('Gym three times a week', '2026-12-01', '2026-12-31');
  await p.getByText('Behind: 1.').waitFor();

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} projects`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-projects.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  // D21: a project opens its work; a blocked item says why; list, board and tabs fit every size.
  await p.getByRole('button', { name: 'Work items of PRFC v1.0' }).click();
  await p.getByLabel('New task in Todo').fill('Write the release notes');
  await p.getByLabel('New task in Todo').press('Enter');
  await p.getByLabel('Status of T-1').selectOption('blocked');
  await p.getByRole('button', { name: 'Save as blocked' }).click();
  await p.getByText('Say what is blocking it.').waitFor();
  await p.getByLabel('What is blocking it?').fill('The domain is not bought yet');
  await p.getByRole('button', { name: 'Save as blocked' }).click();
  await p.getByText('Blocked: The domain is not bought yet').waitFor();
  for (const mode of ['List', 'Board']) {
    await p.getByRole('button', { name: mode, exact: true }).click();
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      assert.deepEqual(await check(`${name} work items ${mode}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-work-${mode.toLowerCase()}.png`, fullPage: true });
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole('button', { name: '‹ Projects' }).click();
  await p.getByRole('button', { name: 'Work items of PRFC v1.0' }).getByText('0 of 1').waitFor();
  await prfc.getByRole('button', { name: 'Pause' }).click();
  await p.getByText('Paused, done and cancelled (1)').waitFor();
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('people: last contact, keep in touch, helping against a binding decision needs a reason', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-15T10:00:00') });
  const p = await freshBoard(ctx);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'People' }).click();

  await p.getByLabel('Name', { exact: true }).fill('Ravi');
  await p.getByLabel('Who they are').fill('Cousin');
  await p.getByLabel('Keep in touch every (days)').fill('7');
  await p.getByRole('button', { name: 'Add person' }).click();
  const card = p.getByRole('article', { name: 'Ravi' });
  await card.getByText(/no contact yet/).waitFor();
  // One tap logs a call; the colour chip and the money line sit on the card.
  await card.getByRole('button', { name: '📞 Called' }).click();
  await card.getByText(/contacted today/).waitFor();
  await card.getByLabel('Colour for Ravi').selectOption('orange');
  await p.getByRole('button', { name: /Careful 1/ }).click();
  await card.waitFor();
  await p.getByRole('button', { name: /^All 1/ }).click();
  await card.getByRole('button', { name: 'Open the full record ›' }).click();
  // D25, D26: the record, and a rating that says in words what is being set.
  const about = p.getByRole('region', { name: 'About' });
  await about.getByRole('button', { name: 'Edit Ravi' }).click();
  await about.getByLabel('How you know them').fill("Mother's side, since school");
  await about.getByRole('button', { name: 'Save' }).click();
  await about.getByText("Mother's side, since school").waitFor();
  const rating = p.getByRole('region', { name: 'Rating' });
  await rating.getByText(/5 · Careful: helpful sometimes, watch money/).waitFor();
  await rating.getByRole('button', { name: /^7,/ }).click();
  await rating.getByText(/7 · Risky: say no to money/).waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} rating`, p), []);
    const small = await rating.locator('.rate button').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().width < 44 || el.getBoundingClientRect().height < 44).length);
    assert.equal(small, 0, `${name}: a rating button is under 44 px`);
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await rating.getByRole('button', { name: 'Cancel' }).click();
  await rating.getByText(/5 · Careful/).waitFor();
  await rating.getByRole('button', { name: /^7,/ }).click();
  await rating.getByLabel('Why? (optional)').fill('Paid back late twice');
  await rating.getByRole('button', { name: 'Save rating' }).click();
  await rating.getByText('Rating history (1)').click();
  await rating.getByText(/Paid back late twice/).waitFor();
  // His page: a monthly limit, money given and got, every transaction.
  await p.getByLabel('Most you spend on Ravi in a month').fill('2000');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText('At most ₹2,000 a month.').waitFor();
  await p.getByRole('button', { name: '− I gave' }).click();
  await p.getByLabel('Amount (₹)').fill('1500');
  await p.getByLabel('What for').fill('Bike repair');
  await p.getByRole('button', { name: 'Save', exact: true }).last().click();
  await p.getByText('Gave ₹1,500 · saved').waitFor();
  await p.getByRole('button', { name: '＋ I got' }).click();
  await p.getByLabel('Amount (₹)').fill('400');
  await p.getByLabel('What for').fill('Paid back part');
  await p.getByRole('button', { name: 'Save', exact: true }).last().click();
  await p.getByRole('button', { name: '− I gave' }).click();
  await p.getByLabel('Amount (₹)').fill('1000');
  await p.getByText("Over Ravi's monthly limit by ₹500.").waitFor();
  await p.getByRole('button', { name: 'Save', exact: true }).last().click();
  await p.getByText('This goes over the limit. Say why first.').waitFor();
  await p.getByLabel('Why is it worth it?').fill('Petrol, stuck on the highway');
  await p.getByRole('button', { name: 'Save', exact: true }).last().click();
  await p.getByText('Gave ₹1,000 · saved').waitFor();
  await p.getByText('Over by ₹500').first().waitFor();
  const tx = p.getByRole('region', { name: 'All transactions' });
  assert.equal(await tx.locator('.txlist li').count(), 3);
  await tx.getByText('−₹2,500 · +₹400').waitFor();
  await tx.getByText(/over the limit: Petrol, stuck on the highway/).waitFor();
  await tx.getByRole('button', { name: 'Got', exact: true }).click();
  assert.equal(await tx.locator('.txlist li').count(), 1);
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} person page`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-person.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  const ravi = p.getByRole('region', { name: 'Contact' });
  await ravi.getByText(/Last contact .* \(today\)/).waitFor();
  await p.getByRole('button', { name: '‹ People' }).click();

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Decisions' }).click();
  await p.getByRole('button', { name: 'Record a decision' }).click();
  await p.getByLabel('What was decided').fill('Do not lend Ravi money again');
  await p.getByLabel('About a person (optional)').selectOption({ label: 'Ravi' });
  await p.getByRole('button', { name: 'Record decision' }).click();
  await p.getByRole('article', { name: 'Do not lend Ravi money again' }).waitFor();

  // Nine days later: the decision binds and he is due a call.
  await p.clock.setSystemTime(new Date('2026-12-24T10:00:00'));
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlock(p);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'People' }).click();
  await p.getByText('1 due for a call: Ravi').waitFor();
  await card.getByRole('button', { name: 'Open the full record ›' }).click();
  await ravi.getByText('Do not lend Ravi money again').waitFor();

  await ravi.getByLabel('What happened').selectOption('helped');
  await ravi.getByText('You decided: “Do not lend Ravi money again”.').waitFor();
  await ravi.getByLabel('Note', { exact: true }).fill('Paid his hospital bill');
  await ravi.getByRole('button', { name: 'Log contact' }).click();
  await ravi.getByText('This goes against a binding decision. Say why before saving.').waitFor();
  await p.screenshot({ path: `${SHOTS}/desktop-people-objection.png`, fullPage: true });
  await ravi.getByLabel('Why are you going against it?').fill('Medical emergency');
  await ravi.getByRole('button', { name: 'Log contact' }).click();
  await ravi.getByText(/Last contact .* \(today\)/).waitFor();
  await ravi.getByText('Contact history (2)').click();
  await ravi.getByText('Against a decision — reason: Medical emergency').waitFor();
  assert.equal(await ravi.getByText('The board objects.').count(), 0, 'objection closes once logged');
  await p.getByRole('button', { name: '‹ People' }).click();
  await p.getByText('Everyone in touch').waitFor();

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} people`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-people.png`, fullPage: true });
  }
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('health: logs, weekly summary, targets and where the week falls short', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T21:00:00') }); // a Thursday
  const p = await freshBoard(ctx);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Health' }).click();

  const logIt = async (what, amount, day) => {
    await p.getByLabel(/^What/).selectOption(what);
    await p.getByLabel(/^Amount \(/).fill(amount);
    await p.getByLabel('Day', { exact: true }).fill(day);
    await p.getByRole('button', { name: 'Log it' }).click();
  };
  await logIt('workout', '0', '2026-12-15');
  await p.getByText('Workout: enter 1 to 600 minutes.').waitFor();
  await logIt('workout', '45', '2026-12-15');
  await logIt('walk', '6000', '2026-12-16');
  await logIt('sleep', '6.5', '2026-12-16');
  await logIt('weight', '78.4', '2026-12-17');
  await p.locator('.big', { hasText: '78.4 kg' }).waitFor();
  await p.locator('.spends').getByText('78.4 kg', { exact: true }).waitFor();

  await p.getByLabel(/^Target/).selectOption('workouts');
  await p.getByLabel('Amount', { exact: true }).fill('3');
  await p.getByRole('button', { name: 'Set target' }).click();
  await p.getByText('Workouts: 1 of 3 this week.').waitFor();
  await p.getByLabel(/^Target/).selectOption('sleepHours');
  await p.getByLabel('Amount', { exact: true }).fill('7');
  await p.getByRole('button', { name: 'Set target' }).click();
  await p.getByText('Sleep: 6.5 hours a night; target 7.').waitFor();
  await p.getByLabel('This week').getByText('1,500', { exact: true }).waitFor(); // 6,000 steps over 4 days

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} health`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-health.png`, fullPage: true });
  }
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('life: water, habits, food with a photo and its cost, groceries, the planner', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T13:00:00') }); // a Thursday, lunch time
  const p = await freshBoard(ctx);
  const section = (name) => p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name, exact: true }).click();
  const part = (name) => p.getByRole('navigation', { name: 'Parts of Health' }).getByRole('button', { name }).click();
  const threeSizes = async (what) => {
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => window.scrollTo(0, 0));
      assert.deepEqual(await check(`${name} ${what}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-${what}.png`, fullPage: true });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  await section('Health');
  // Generic at first; then the owner's own bottle.
  const water = p.getByRole('region', { name: 'Water today' });
  await water.getByRole('button', { name: '+250 ml' }).click();
  await water.getByText('250 ml of 2 L').waitFor();
  await water.getByRole('button', { name: 'Customise water' }).click();
  const mine = p.getByRole('dialog', { name: 'My bottles and mugs' });
  await mine.getByLabel('Name').fill('Green tin bottle');
  await mine.getByLabel('Holds (ml)').fill('750');
  await mine.getByLabel('Icon').selectOption('🟢');
  await mine.getByRole('button', { name: 'Add it' }).click();
  await mine.getByRole('button', { name: 'Edit Green tin bottle' }).waitFor();
  await threeSizes('life-portions');
  await mine.getByRole('button', { name: 'Close' }).click();
  await water.getByRole('button', { name: 'Green tin bottle · 750 ml' }).click();
  await water.getByText('1 L of 2 L').waitFor();
  await p.getByRole('button', { name: 'Good', exact: true }).click();
  await p.getByText('Last today: Good').waitFor();
  await threeSizes('life-health');

  await part('Habits');
  for (const idea of ['Make the bed', 'Read 10 pages', 'Early to bed', 'No sugar']) {
    await p.getByRole('button', { name: idea, exact: true }).click();
    if (idea === 'No sugar') await p.getByLabel('Since').fill('2026-12-05');
    await p.getByRole('button', { name: 'Add habit' }).click();
    await p.locator('.habit-name', { hasText: idea }).waitFor();
  }
  await p.getByRole('checkbox', { name: 'Make the bed' }).click();
  await p.getByRole('checkbox', { name: 'Early to bed' }).click();
  await p.getByText('Level 1 · day 1 of 7 · 1 done').waitFor();
  await p.getByText('12 days without · next goal 14 days').waitFor();
  await threeSizes('life-habits');

  await part('Food');
  await p.getByText('Common foods (rough guides)').click();
  await p.locator('.life-foods .chip').first().click();
  await p.getByLabel('What', { exact: true }).fill('Thali at the corner');
  await p.getByLabel('Where').selectOption('outside');
  await p.getByLabel('Cost, ₹ (optional)').fill('250');
  await p.getByLabel('Necessary?').selectOption('yes');
  // A picture from a camera, 3000 px wide.
  const picture = await p.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2000;
    const g = c.getContext('2d');
    g.fillStyle = '#c96';
    g.fillRect(0, 0, 3000, 2000);
    g.fillStyle = '#4a4';
    g.fillRect(900, 600, 1200, 800);
    return c.toDataURL('image/png').split(',')[1];
  });
  await p.getByLabel('Photo (optional)').setInputFiles({ name: 'IMG_1.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') });
  await p.getByRole('button', { name: 'Add food' }).click();
  const today = p.getByRole('region', { name: 'Food today' });
  await today.getByText('Thali at the corner').waitFor();
  await today.getByText(/₹250/).waitFor();
  await today.getByRole('button', { name: 'See the photo of Thali at the corner' }).click();
  const big = p.getByRole('dialog', { name: 'Thali at the corner.jpg' }).locator('img');
  await big.waitFor();
  await p.waitForFunction((el) => el.naturalWidth > 0, await big.elementHandle());
  assert.deepEqual(await big.evaluate((el) => [el.naturalWidth, el.naturalHeight]), [1280, 853], 'the photo was made smaller');
  await p.keyboard.press('Escape');
  await threeSizes('life-food');

  await part('Groceries & meals');
  for (const [what, much] of [['Milk', '2 L'], ['Rice', '5 kg']]) {
    await p.getByLabel('What to buy').fill(what);
    await p.getByLabel('How much (optional)').fill(much);
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.getByRole('checkbox', { name: new RegExp(what) }).waitFor();
  }
  await p.getByRole('checkbox', { name: /Milk/ }).click();
  await p.getByText('1 to buy').waitFor();
  await p.getByLabel(/^Dinner, Fri/).fill('Khichdi');
  await p.getByLabel(/^Dinner, Fri/).press('Enter');
  await threeSizes('life-groceries');

  await p.getByRole('button', { name: 'Customise your planner' }).click();
  const planner = p.getByRole('dialog', { name: 'Customise your planner' });
  await planner.getByRole('checkbox', { name: 'Groceries' }).uncheck();
  await planner.getByLabel('A new part').fill('Gym log');
  await planner.getByRole('button', { name: 'Add part' }).click();
  await planner.getByRole('button', { name: 'Remove the part Gym log' }).waitFor();
  await threeSizes('life-planner');
  await planner.getByRole('button', { name: 'Save' }).click();
  await p.getByRole('region', { name: 'Groceries' }).waitFor({ state: 'detached' });
  await p.getByRole('region', { name: 'Meals for the week' }).waitFor();

  // One entry, both views; and everything is still there after a reload.
  await section('Finance');
  await p.locator('.spends').getByText('Thali at the corner').waitFor();
  await p.reload();
  await unlock(p);
  await p.keyboard.press('Control+k');
  await p.getByRole('dialog', { name: 'Search the board' }).getByRole('textbox').fill('khichdi');
  await p.getByRole('dialog', { name: 'Search the board' }).getByRole('button', { name: /Khichdi/ }).click();
  await p.getByRole('button', { name: 'Open Health', exact: true }).click();
  assert.equal(await p.getByLabel(/^Dinner, Fri/).inputValue(), 'Khichdi');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('screen time: says where to turn it on, a limit is set, and the week draws at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T13:00:00') });
  const p = await freshBoard(ctx);
  const threeSizes = async (what) => {
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => window.scrollTo(0, 0));
      assert.deepEqual(await check(`${name} ${what}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-${what}.png`, fullPage: true });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Health', exact: true }).click();
  await p.getByRole('navigation', { name: 'Parts of Health' }).getByRole('button', { name: 'Screen time' }).click();
  await p.getByText('Profile › What PRFC may read › Screen time').waitFor();
  await p.getByRole('button', { name: 'Add a limit' }).click();
  const box = p.getByRole('dialog', { name: 'A screen-time limit' });
  await box.getByLabel('Name').fill('Whole phone');
  await box.getByLabel('Minutes a day').fill('180');
  await box.getByRole('button', { name: 'Save' }).click();
  await p.getByText('3 h a day').waitFor();
  await threeSizes('screen-none');

  // Only a phone can count, so the same part is drawn here with made-up days beside the real one.
  const { outputFiles } = await build({
    stdin: { resolveDir: fileURLToPath(new URL('..', import.meta.url)), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client'
      import { useState } from 'react'
      import { UsagePart } from './src/screens/Usage'
      const apps = (k) => [['Instagram', 70], ['YouTube', 45], ['A very long app name that somebody chose: maps, trains and offline guides', 25], ['WhatsApp', 20], ['Chrome', 9]].map(([name, m]) => ({ app: name, name, minutes: m * k }))
      const days = [3, 1, 2, 0, 4, 2, 1, 3, 2, 1, 0, 2, 3, 2].map((k, i) => ({ type: 'usage', id: 'u' + i, version: 1, created: '2026-12-17T00:00:00Z', phone: 'a', day: '2026-12-' + String(16 - i).padStart(2, '0'), minutes: 169 * k + 6, pickups: 30 + i, apps: k ? apps(k) : [] }))
      const limit = (id, name, minutes, list) => ({ type: 'usageLimit', id, version: 1, created: '2026-12-01T00:00:00Z', name, minutes, status: 'active', apps: list.map((n) => ({ app: n, name: n })) })
      function Fake() {
        const [limits, set] = useState([limit('a', 'Social media', 60, ['Instagram', 'WhatsApp']), limit('b', 'Videos', 160, ['YouTube']), limit('c', 'Whole phone', 900, [])])
        return <UsagePart usage={days} limits={limits} now={new Date()} onSave={async (r) => set((xs) => [...xs, r])} />
      }
      document.querySelectorAll('main.home > *:not(.life-head)').forEach((e) => { e.style.display = 'none' })
      const at = document.createElement('div')
      at.style.display = 'contents'
      document.querySelector('main.home').append(at)
      createRoot(at).render(<Fake />)` },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  });
  await p.evaluate(outputFiles[0].text);
  await p.getByRole('heading', { name: 'Most used, 7 days' }).waitFor();
  await p.getByText('3 h 30 min over').waitFor();
  await threeSizes('screen-time');
  await p.getByRole('button', { name: 'Change Social media' }).click();
  await p.getByRole('dialog', { name: 'Change the limit' }).waitFor();
  await threeSizes('screen-limit');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('weekly sit-down: the week against its plan, and a summary that only the owner copies', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.clock.install({ time: new Date('2026-12-17T13:00:00') });
  const p = await freshBoard(ctx);
  const asked = [];
  const threeSizes = async (what) => {
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => window.scrollTo(0, 0));
      assert.deepEqual(await check(`${name} ${what}`, p), []);
      await p.screenshot({ path: `${SHOTS}/${name}-${what}.png`, fullPage: true });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reviews' }).click();
  await p.getByRole('button', { name: 'Start weekly review' }).waitFor();
  await threeSizes('reviews-parts');
  await p.getByRole('button', { name: 'Weekly sit-down' }).click();
  await p.getByText('Mon 14 Dec to Thu 17 Dec 2026, 4 of 7 days so far').waitFor();
  await threeSizes('sitdown-empty');
  p.on('request', (r) => { if (!/^(data|blob):/.test(r.url())) asked.push(r.url()); });
  await p.getByRole('button', { name: 'Summary for an AI' }).click();
  await p.getByRole('button', { name: 'Copy summary' }).click();
  await p.getByText('Copied. Paste it where you want it.').waitFor();
  const text = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(text.replace(/\r/g, ''), /^This week: Mon 14 Dec to Thu 17 Dec 2026, 4 days of 7 so far\n\nMoney\n- Nothing spent\./);
  assert.deepEqual(asked, []);
  await p.getByRole('button', { name: 'Close', exact: true }).click();

  // A full week needs a phone for the screen time, so the same part is drawn here with the shared made-up week.
  const { outputFiles } = await build({
    stdin: { resolveDir: fileURLToPath(new URL('..', import.meta.url)), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client'
      import { SitdownPart } from './src/screens/Sitdown'
      import cases from './src/weekly-cases.json'
      const long = { type: 'usageLimit', id: 'x9', version: 1, created: '2026-12-01T10:00:00', name: 'Every video app on this phone and on the old one', apps: [], minutes: 60, status: 'active' }
      document.querySelectorAll('main.home > *:not(nav)').forEach((e) => { e.style.display = 'none' })
      const at = document.createElement('div')
      at.style.display = 'contents'
      document.querySelector('main.home').append(at)
      createRoot(at).render(<SitdownPart data={{ ...cases.data, usageLimits: [...cases.data.usageLimits, long] }} now={new Date(cases.now)} />)` },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  });
  await p.evaluate(outputFiles[0].text);
  await p.getByRole('heading', { name: 'Limits to stay under, % of the limit' }).waitFor();
  await p.getByText('Not used yet: 2, the oldest from 3 Dec.').waitFor();
  await threeSizes('sitdown');
  await p.getByRole('button', { name: 'Summary for an AI' }).last().click();
  assert.doesNotMatch(await p.getByLabel('The summary (you can change it)').inputValue(), /Ravi|Meera|secret/);
  await threeSizes('sitdown-summary');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('inbox: a link is pasted, cleaned, never fetched, and becomes a task, a plan, a note or part of a project', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T20:00:00') });
  const p = await freshBoard(ctx);
  const outside = [];
  p.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  const section = (name) => p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name, exact: true }).click();
  await section('Projects');
  await p.getByLabel('Name', { exact: true }).fill('Balcony');
  await p.getByLabel('Due', { exact: true }).fill('2027-01-20');
  await p.getByRole('button', { name: /Add project/ }).click();
  await p.getByRole('article', { name: 'Balcony' }).waitFor();

  await section('Inbox');
  const box = p.getByLabel('Paste a link, or write anything');
  const keep = async (text) => { await box.fill(text); await p.getByRole('button', { name: 'Keep it' }).click(); };
  await keep('');
  await p.getByText('Paste a link or write something first.').waitFor();
  await box.fill('Garden on a small balcony\nhttps://www.instagram.com/reel/DAbc123/?igsh=MTc4\nTry before March');
  await p.getByText('Instagram · Garden on a small balcony').waitFor();
  await p.getByRole('group', { name: 'Idea for' }).getByRole('button', { name: 'Plan' }).click();
  await p.getByLabel('Tags (optional)').fill('#garden diy');
  await p.getByRole('button', { name: 'Keep it' }).click();
  const garden = p.getByRole('article', { name: 'Garden on a small balcony' });
  assert.equal(await garden.getByRole('link').getAttribute('href'), 'https://www.instagram.com/reel/DAbc123/');
  assert.equal(await garden.getByRole('link').getAttribute('rel'), 'noopener noreferrer');
  await garden.getByText('#garden #diy').waitFor();
  await box.fill('https://www.instagram.com/reel/DAbc123/?igsh=other');
  await p.getByText('Already in the Inbox (New)').waitFor();
  await keep('Meal prep https://youtu.be/xYz?si=abc');
  await keep('Read about SIP https://example.com/sip');
  await keep('A very long title that somebody wrote without stopping about curtains, colours, plants and where to buy them at a fair price https://example.com/' + 'long-address-'.repeat(12));
  await p.getByRole('button', { name: 'New 4' }).waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} inbox`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-inbox.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });

  await p.getByRole('article', { name: 'Meal prep' }).getByRole('button', { name: 'Make a task' }).click();
  await p.getByRole('button', { name: 'New 3' }).waitFor();
  const sip = p.getByRole('article', { name: 'Read about SIP' });
  await sip.getByRole('button', { name: 'Plan a time' }).click();
  await sip.getByLabel('Time').fill('21:30');
  await sip.getByRole('button', { name: 'Plan it' }).click();
  await garden.getByRole('button', { name: 'File under a project' }).click();
  await garden.getByLabel('Project').selectOption('Balcony');
  await garden.getByRole('button', { name: 'File it' }).click();
  await p.getByRole('button', { name: 'Used 3' }).click();
  await garden.getByText('Project: Balcony').waitFor();
  await garden.getByRole('button', { name: 'Edit' }).click();
  await p.getByRole('dialog').getByLabel('Note').fill('Try in February');
  await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await garden.getByText('Try in February').waitFor();

  await section('Tasks');
  await p.getByRole('article', { name: /Meal prep https:\/\/youtu.be\/xYz/ }).waitFor();
  await section('Today');
  await p.getByText('Read about SIP https://example.com/sip').first().waitFor();
  await section('Projects');
  await p.getByRole('article', { name: 'Balcony' }).getByRole('link', { name: /Garden on a small balcony/ }).waitFor();
  await p.keyboard.press('Control+k');
  await p.getByRole('dialog', { name: 'Search the board' }).getByRole('textbox').fill('february');
  await p.getByRole('dialog', { name: 'Search the board' }).getByRole('button', { name: /Garden on a small/ }).click();
  await p.getByRole('button', { name: 'Open Inbox', exact: true }).click();
  await garden.getByText('Try in February').waitFor();
  assert.deepEqual(outside, [], 'nothing is asked from the links');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('reviews: periods hold, absent needs a reason, overturn and bylaw edits only inside their review', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T20:00:00') }); // Thursday evening
  const p = await freshBoard(ctx);
  const reviewCard = (name) => p.getByRole('article', { name });

  // Day 1: a bylaw, a decision, and tonight's review moved to 20:30.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Bylaws' }).click();
  await p.getByLabel('Bylaw 1 — title').fill('Sleep by eleven');
  await p.getByLabel('Text', { exact: true }).fill('Lights out by 23:00 on weekdays.');
  await p.getByRole('button', { name: 'Adopt bylaw 1' }).click();
  await p.getByRole('heading', { name: 'Sleep by eleven' }).waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Decisions' }).click();
  await p.getByRole('button', { name: 'Record a decision' }).click();
  await p.getByLabel('What was decided').fill('No sweets this month');
  await p.getByRole('button', { name: 'Record decision' }).click();
  await p.getByRole('article', { name: 'No sweets this month' }).waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reviews' }).click();
  await reviewCard('Evening review').getByRole('button', { name: 'Move' }).click();
  await p.getByLabel(/^New time/).fill('2026-12-17T20:30');
  await p.getByRole('button', { name: 'Move it' }).click();
  await reviewCard('Evening review').getByText('Moved 1 time').waitFor();

  // Day 2, 9 pm: yesterday's review was missed; the decision is binding.
  await p.clock.setSystemTime(new Date('2026-12-18T21:00:00'));
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlock(p);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Decisions' }).click();
  const sweets = p.getByRole('article', { name: 'No sweets this month' });
  await sweets.getByText('Binding', { exact: true }).waitFor();
  assert.equal(await sweets.getByRole('button', { name: 'Overturn' }).count(), 0, 'no overturn outside the evening review');
  // D24: tabs, put in place from a day, marked for review.
  const tabs = p.getByRole('group', { name: 'Show decisions' });
  await tabs.getByRole('button', { name: 'Locked 1' }).click();
  await sweets.getByRole('button', { name: 'Put in place' }).click();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} decision tabs`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-decision-tabs.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await sweets.getByLabel('How').selectOption('bylaw');
  await sweets.getByLabel('In effect from').fill('2027-01-01');
  await sweets.getByRole('button', { name: 'Save' }).click();
  await tabs.getByRole('button', { name: 'In place 1' }).click();
  await sweets.getByText(/Sent to the bylaws, in effect from 1 Jan 2027/).waitFor();
  await sweets.getByRole('button', { name: 'Mark for review' }).click();
  await tabs.getByRole('button', { name: 'For review 1' }).click();
  await sweets.getByRole('button', { name: 'Review done' }).waitFor();
  await tabs.getByRole('button', { name: /^All/ }).click();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Bylaws' }).click();
  assert.equal(await p.getByRole('button', { name: 'Amend' }).count(), 0, 'no bylaw edits outside the monthly review');

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reviews' }).click();
  const missed = p.getByRole('form', { name: 'Missed Evening review' });
  await missed.getByText('(2026-12-17)').waitFor();
  await missed.getByRole('button', { name: 'Mark absent' }).click();
  await missed.getByText('Say why the review could not happen.').waitFor();
  await missed.getByLabel('Why did it not happen?').fill('Late flight home');
  await missed.getByRole('button', { name: 'Mark absent' }).click();
  await p.getByText('Absent (1)').waitFor();

  // Tonight's review cannot move into tomorrow.
  const evening = reviewCard('Evening review');
  await evening.getByRole('button', { name: 'Move' }).click();
  await p.getByLabel(/^New time/).fill('2026-12-19T00:30');
  await p.getByRole('button', { name: 'Move it' }).click();
  await evening.getByText('It cannot move out of its own period. Mark it Absent with the reason instead.').waitFor();
  await evening.getByRole('button', { name: 'Cancel' }).click();

  await evening.getByRole('button', { name: 'Start evening review' }).click();
  await evening.getByText('Open now').waitFor();
  await p.evaluate(() => window.scrollTo(0, 0));
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} evening review`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-review.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });

  // Overturn, only now, and only with a conclusion.
  await evening.getByRole('button', { name: 'Open decisions' }).click();
  await sweets.getByRole('button', { name: 'Overturn' }).click();
  await sweets.getByText('Write the conclusion of the discussion first.').waitFor();
  await sweets.getByLabel('Evening review: conclusion of the discussion').fill('Sister’s wedding week; resume on the 1st.');
  await sweets.getByRole('button', { name: 'Overturn' }).click();
  await p.getByText('Closed decisions (1)').click();
  await p.getByText('Overturned in the evening review: Sister’s wedding week; resume on the 1st.').waitFor();

  // Tomorrow's plan must be approved before the review ends.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reviews' }).click();
  await evening.getByLabel('Add to tomorrow').fill('Gym');
  await evening.getByLabel('At', { exact: true }).fill('06:30');
  await evening.getByRole('button', { name: 'Add', exact: true }).click();
  await evening.getByText('06:30').waitFor();
  await evening.getByRole('button', { name: 'Finish review' }).click();
  await evening.getByText("Approve tomorrow's plan first (it may be empty).").waitFor();
  await evening.getByLabel("I approve tomorrow's plan").check();
  await evening.getByLabel('Conclusion').fill('Good day.');
  await evening.getByRole('button', { name: 'Finish review' }).click();
  await evening.getByText('Conclusion: Good day.').waitFor();

  // The monthly review opens the bylaws; finishing it closes them again.
  const monthly = reviewCard('Monthly review');
  await monthly.getByRole('button', { name: 'Start monthly review' }).click();
  await monthly.getByRole('button', { name: 'Open bylaws' }).click();
  await p.getByText('The monthly review is open').waitFor();
  await p.getByRole('button', { name: 'Amend' }).click();
  await p.getByRole('form', { name: 'Amend bylaw 1' }).getByLabel(/^Text/).fill('Lights out by 23:30 on weekdays.');
  await p.getByRole('button', { name: 'Save amendment' }).click();
  await p.getByText('Lights out by 23:30 on weekdays.').waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reviews' }).click();
  await monthly.getByRole('button', { name: 'Finish review' }).click();
  await monthly.getByText(/^Done/).waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Bylaws' }).click();
  await p.getByText('Lights out by 23:30 on weekdays.').waitFor();
  assert.equal(await p.getByRole('button', { name: 'Amend' }).count(), 0, 'closed again after the monthly review');

  await ctx.close();
  assert.deepEqual(problems, []);
});

test('export: every file is locked and the board asks first; CSV zip with names hidden; print asks too', async () => {
  const EXPORTS = join(SHOTS, '..', 'exports');
  mkdirSync(EXPORTS, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await freshBoard(ctx);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'People' }).click();
  await p.getByLabel('Name', { exact: true }).fill('Ravi');
  await p.getByRole('button', { name: 'Add person' }).click();
  await p.getByRole('article', { name: 'Ravi' }).waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await add({ text: 'Called Ravi about the loan', area: 'personal', kind: 'note' }, p);
  await add({ text: '=1+1 tea', area: 'both', kind: 'spend', amount: '20', category: 'food', necessary: 'yes' }, p);

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reports' }).click();
  await p.getByLabel('CSV tables in a ZIP (for an auditor or Excel)').check();
  await p.getByLabel("Hide people's names (Person A, Person B…)").check();
  // No password, no file.
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  await p.getByText('The export password needs at least 10 characters.').waitFor();
  await p.getByLabel('Export password').fill('auditor-zip-2026');
  await p.getByLabel('Type it again').fill('auditor-zip-2026');
  // The board asks first, and says what is going out; Cancel makes nothing.
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  const ask = p.getByRole('dialog', { name: 'Export this file?' });
  await ask.getByText("People's names hidden (Person A, Person B…)").waitFor();
  await ask.getByText('Locked with the export password you typed').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.ok(await onTop(ask.getByRole('button', { name: 'Export locked file' })), `${name}: export question on top`);
    assert.deepEqual(await check(`${name} export question`, p), []);
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'hidden' });
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  const [zipLockedDl] = await Promise.all([p.waitForEvent('download'), ask.getByRole('button', { name: 'Export locked file' }).click()]);
  assert.match(zipLockedDl.suggestedFilename(), /^prfc-export-\d{4}-\d{2}-01-to-\d{4}-\d{2}-\d{2}\.zip\.locked\.html$/);
  await p.getByText(/^Exported \d+ tables, \d+ rows, names hidden, locked\.$/).waitFor();
  const zipLockedPath = join(EXPORTS, zipLockedDl.suggestedFilename());
  await zipLockedDl.saveAs(zipLockedPath);
  const zipOpener = await ctx.newPage();
  await zipOpener.goto(`file:///${zipLockedPath.replace(/\\/g, '/')}`);
  await zipOpener.getByLabel('Password', { exact: true }).fill('auditor-zip-2026');
  await zipOpener.getByRole('button', { name: 'Open' }).click();
  const zipLink = zipOpener.getByRole('link', { name: /^Download prfc-export-.*\.zip$/ });
  await zipLink.waitFor({ timeout: 20_000 });
  const [zipDl] = await Promise.all([zipOpener.waitForEvent('download'), zipLink.click()]);
  const zipPath = join(EXPORTS, zipDl.suggestedFilename());
  await zipDl.saveAs(zipPath);
  await zipOpener.close();
  // An independent reader: Python's zipfile checks every CRC and reads the tables back.
  const out = execFileSync('py', ['-I', '-c', [
    'import sys, zipfile',
    'sys.stdout.reconfigure(encoding="utf-8")',
    'z = zipfile.ZipFile(sys.argv[1])',
    'print(z.testzip())',
    'print(",".join(z.namelist()))',
    'print(z.read("diary.csv").decode("utf-8-sig"))',
    'print(z.read("money.csv").decode("utf-8-sig"))',
  ].join('\n'), zipPath], { encoding: 'utf8' });
  assert.match(out, /^None\r?\n/, 'every CRC is right');
  assert.match(out, /diary\.csv,stickies\.csv,money\.csv,income\.csv,budgets\.csv/);
  assert.match(out, /Called Person A about the loan/);
  assert.doesNotMatch(out, /Ravi/);
  assert.match(out, /'=1\+1 tea/, 'formulas are defused');

  // Locked Markdown: a single HTML file that opens in any browser with the password.
  await p.getByLabel('Markdown (for an AI or to read)').check();
  await p.getByLabel("Hide people's names (Person A, Person B…)").uncheck();
  await p.getByLabel('Export password').fill('short');
  await p.getByLabel('Type it again').fill('short');
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  await p.getByText('The export password needs at least 10 characters.').waitFor();
  await p.getByLabel('Export password').fill('auditor-only-2026');
  await p.getByLabel('Type it again').fill('auditor-only-2026');
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  const [lockedDl] = await Promise.all([p.waitForEvent('download'), ask.getByRole('button', { name: 'Export locked file' }).click()]);
  assert.match(lockedDl.suggestedFilename(), /\.md\.locked\.html$/);
  const lockedPath = join(EXPORTS, lockedDl.suggestedFilename());
  await lockedDl.saveAs(lockedPath);

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} reports`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-reports.png`, fullPage: true });
  }

  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole('button', { name: 'Print or save as PDF' }).click();
  const pq = p.getByRole('dialog', { name: 'Print without a password?' });
  await pq.getByText(/has no password/).waitFor();
  await pq.getByRole('button', { name: 'Make a locked file instead' }).click();
  await pq.waitFor({ state: 'hidden' });
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'export-password');
  await p.getByRole('button', { name: 'Print or save as PDF' }).click();
  await pq.getByRole('button', { name: 'Cancel' }).click();
  await pq.waitFor({ state: 'hidden' });

  const opener = await ctx.newPage();
  opener.on('pageerror', (e) => problems.push(`locked file: ${e.message}`));
  await opener.goto(`file:///${lockedPath.replace(/\\/g, '/')}`);
  assert.equal(await opener.getByText('Called', { exact: false }).count(), 0, 'nothing readable before the password');
  // The eye, as on every password box: inside the box at all three sizes, hidden again once sent.
  const pw = opener.getByLabel('Password', { exact: true });
  await pw.fill('wrong password here');
  await pw.evaluate((el) => el.setSelectionRange(5, 5));
  await opener.getByRole('button', { name: 'Show password' }).click();
  assert.deepEqual(await pw.evaluate((el) => [el.type, el.selectionStart, el === document.activeElement]), ['text', 5, true]);
  mkdirSync(`${SHOTS}/w3`, { recursive: true });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await opener.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} locked file`, opener), []);
    const [box, eye] = await Promise.all([pw.boundingBox(), opener.getByRole('button', { name: 'Hide password' }).boundingBox()]);
    assert.ok(eye.width >= 44 && eye.height >= 44 && eye.x >= box.x && eye.x + eye.width <= box.x + box.width + 0.5 && eye.y >= box.y - 0.5 && eye.y + eye.height <= box.y + box.height + 0.5, `${name}: the eye sits inside the box`);
    await opener.screenshot({ path: `${SHOTS}/w3/${name}-locked-file.png` });
  }
  await opener.getByRole('button', { name: 'Open' }).click();
  assert.equal(await pw.getAttribute('type'), 'password', 'hidden again once sent');
  await opener.getByText('That password does not open this file.').waitFor({ timeout: 20_000 });
  await opener.getByLabel('Password', { exact: true }).fill('auditor-only-2026');
  await opener.getByRole('button', { name: 'Open' }).click();
  const link = opener.getByRole('link', { name: /^Download prfc-export-.*\.md$/ });
  await link.waitFor({ timeout: 20_000 });
  const [mdDl] = await Promise.all([opener.waitForEvent('download'), link.click()]);
  const mdPath = join(EXPORTS, mdDl.suggestedFilename());
  await mdDl.saveAs(mdPath);
  const md = readFileSync(mdPath, 'utf8');
  assert.match(md, /^# PRFC export, /);
  assert.match(md, /Called Ravi about the loan/);
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('reports: graphs with readouts and tables, over-limit in words, print view makes a PDF', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T20:00:00') });
  const p = await freshBoard(ctx);
  await add({ text: 'Groceries', area: 'personal', kind: 'spend', amount: '400', category: 'food', necessary: 'yes' }, p);
  await add({ text: 'Cab', area: 'professional', kind: 'spend', amount: '250', category: 'transport', necessary: 'no' }, p);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  await p.getByLabel('Limit for').selectOption('food');
  await p.getByLabel('Per month (₹)').fill('300');
  await p.getByRole('button', { name: 'Set limit' }).click();
  await p.getByRole('cell', { name: '₹300', exact: true }).waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Health' }).click();
  for (const [what, amount, day] of [['walk', '7000', '2026-12-15'], ['weight', '80.2', '2026-12-01'], ['weight', '79.4', '2026-12-16']]) {
    await p.getByLabel(/^What/).selectOption(what);
    await p.getByLabel(/^Amount \(/).fill(amount);
    await p.getByLabel('Day', { exact: true }).fill(day);
    await p.getByRole('button', { name: 'Log it' }).click();
    await p.locator('.spends').getByText(day === '2026-12-15' ? '7,000 steps' : `${amount} kg`, { exact: true }).waitFor();
  }

  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reports' }).click();
  const spendChart = p.getByRole('figure').filter({ hasText: 'Spending by month' });
  await spendChart.locator('.readout').getByText('Dec: ₹650').waitFor();
  await spendChart.getByRole('listitem', { name: 'Nov: ₹0' }).hover();
  await spendChart.locator('.readout').getByText('Nov: ₹0').waitFor();
  const cats = p.getByRole('figure').filter({ hasText: 'By category' });
  await cats.getByText('Over by ₹100').waitFor();
  await cats.getByText('Table').click();
  await cats.getByRole('cell', { name: 'Food: ₹400 of ₹300 limit' }).waitFor();
  const weight = p.getByRole('figure').filter({ hasText: 'Weight, last 90 days' });
  await weight.locator('.line-ends').getByText('1 Dec: 80.2 kg').waitFor();
  await weight.locator('.line-ends').getByText('16 Dec: 79.4 kg').waitFor();
  await p.getByRole('figure').filter({ hasText: 'Steps a day, by week' }).locator('.readout').getByText('14 Dec: 1,750').waitFor();

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} report`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-report.png`, fullPage: true });
  }

  // The print view: only the report, and it makes a real PDF.
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await p.waitForFunction(() => document.documentElement.dataset.mode === 'dark');
  assert.equal(await p.locator('.topbar').isVisible(), false);
  assert.equal(await p.getByRole('heading', { name: 'Export' }).isVisible(), false);
  assert.equal(await p.getByRole('button', { name: 'Print or save as PDF' }).isVisible(), false);
  const EXPORTS = join(SHOTS, '..', 'exports');
  mkdirSync(EXPORTS, { recursive: true });
  await p.evaluate(() => addEventListener('beforeprint', () => { window.printed = document.documentElement.dataset.mode + getComputedStyle(document.querySelector('main h1, main h2')).color }, { once: true }));
  const pdf = await p.pdf({ path: join(EXPORTS, 'report-e2e.pdf'), format: 'A4', printBackground: true });
  assert.ok(pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 10_000, `a real PDF (${pdf.length} bytes)`);
  const [, red] = (await p.evaluate(() => window.printed)).match(/^lightrgb\((\d+),/) ?? [];
  assert.ok(red !== undefined && +red < 90, 'dark words on white paper, also from a dark device');
  await p.waitForFunction(() => document.documentElement.dataset.mode === 'dark');
  await p.emulateMedia({ media: 'screen' });
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('today says when the evening review is due, and stops once it is done', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T20:58:00') });
  const p = await freshBoard(ctx);
  assert.equal(await p.getByText('The evening review is due.').count(), 0, 'not before 9 pm');

  await p.clock.setSystemTime(new Date('2026-12-17T21:01:00'));
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlock(p);
  await p.getByText('The evening review is due.').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} review due`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-review-due.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });

  await p.getByRole('button', { name: 'Go to the evening review' }).click();
  const evening = p.getByRole('article', { name: 'Evening review' });
  await evening.getByRole('button', { name: 'Start evening review' }).click();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await p.getByText('The evening review is due.').waitFor(); // still open
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Reviews' }).click();
  await evening.getByLabel("I approve tomorrow's plan").check();
  await evening.getByRole('button', { name: 'Finish review' }).click();
  await evening.getByText(/^Done/).waitFor();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await p.getByLabel('What happened, or what is next').waitFor();
  assert.equal(await p.getByText('The evening review is due.').count(), 0, 'gone once done');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('dashboard: left menu folds, drawer on tablet, needs-you opens its screen, profile name and theme', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-15T10:00:00') });
  const p = await freshBoard(ctx);
  const menu = p.getByRole('navigation', { name: 'Main menu' });

  // Something waiting: a project behind its timeline.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Projects' }).click();
  await p.getByLabel('Name', { exact: true }).fill('Home renovation');
  await p.getByLabel('Start', { exact: true }).fill('2026-11-01');
  await p.getByLabel('Due', { exact: true }).fill('2026-12-20');
  await p.getByRole('button', { name: 'Add project' }).click();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  const needs = p.getByRole('article', { name: 'Needs you' });
  await needs.getByRole('button', { name: /Home renovation/ }).waitFor();
  assert.equal(await menu.getByRole('button', { name: /^Projects/ }).locator('.badge').textContent(), '1');
  await greeted(p, 'morning', '');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} dashboard`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-dashboard.png`, fullPage: true });
  }

  // A needs-you item opens the screen where it is dealt with.
  await p.setViewportSize({ width: 1440, height: 900 });
  await needs.getByRole('button', { name: /Home renovation/ }).click();
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Projects', exact: true }).and(p.locator('[aria-current="page"]')).waitFor();

  // Notifications: the same item, put off until tomorrow, then shown again.
  await menu.getByRole('button', { name: 'Notifications' }).click();
  const notes = p.getByRole('dialog', { name: 'Notifications' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} notifications`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-notifications.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  const before = Number(await menu.getByRole('button', { name: 'Notifications', includeHidden: true }).locator('.badge').textContent());
  await notes.getByLabel('Later: Home renovation').selectOption({ label: 'Tomorrow' });
  await notes.getByRole('button', { name: 'Put off: 1' }).click();
  await p.screenshot({ path: `${SHOTS}/notifications-put-off.png` });
  await notes.getByRole('button', { name: 'Show now: Home renovation' }).click();
  await notes.getByRole('button', { name: /Home renovation/ }).first().click();
  await notes.waitFor({ state: 'hidden' });
  assert.equal(Number(await menu.getByRole('button', { name: 'Notifications' }).locator('.badge').textContent()), before);

  // Export: pick the days and the kind; the form is filled and asks for the password.
  await menu.getByRole('button', { name: /^.?Export/ }).click();
  const exp = p.getByRole('dialog', { name: 'Export', exact: true });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} export panel`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-export-panel.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await exp.getByRole('button', { name: /For an auditor/ }).click();
  await p.waitForFunction(() => document.activeElement?.id === 'export-password');

  // Today's cards: a sticky is pinned, a card is hidden, and both are so after a reload.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  const stickies = p.getByRole('article', { name: 'Stickies' });
  await stickies.getByLabel('New sticky').fill('Book the gas cylinder');
  await stickies.getByRole('button', { name: 'Pin' }).click();
  await stickies.getByText('Book the gas cylinder').waitFor();
  await p.getByRole('button', { name: 'Cards', exact: true }).click();
  const cards = p.getByRole('dialog', { name: 'Cards on Today' });
  await cards.getByRole('checkbox', { name: 'Spending line' }).uncheck();
  await cards.getByRole('button', { name: 'Move Stickies up' }).click();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} cards`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-cards.png` });
  }
  await cards.getByRole('button', { name: 'Done' }).click();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} today arranged`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-today-arranged.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });

  // Quick add: N opens it anywhere; a decision goes to its form, a task to the input box.
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('n');
  const quick = p.getByRole('dialog', { name: 'Quick add' });
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} quick add`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-quick-add.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await quick.getByRole('button', { name: /Decision/ }).click();
  await p.waitForFunction(() => !!document.activeElement?.closest('[aria-labelledby="new-decision-title"]'));
  await menu.getByRole('button', { name: 'Quick add' }).click();
  await quick.getByRole('button', { name: /Task/ }).click();
  assert.equal(await p.getByLabel('Type', { exact: true }).inputValue(), 'task');

  // Quick action: the input box opens as a spend, focused.
  await menu.getByRole('button', { name: 'Add a spend' }).click();
  assert.equal(await p.getByLabel('Type', { exact: true }).inputValue(), 'spend');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'entry-text');

  // The menu folds to icons and stays folded after a reload.
  await menu.getByRole('button', { name: 'Fold the menu' }).click();
  await p.waitForFunction(() => document.querySelector('nav.side').getBoundingClientRect().width < 90); // folded to icons
  assert.deepEqual(await check('desktop folded', p), []);
  await p.reload();
  await unlockAgain(p);
  assert.ok((await p.getByRole('navigation', { name: 'Main menu' }).boundingBox()).width < 90, 'still folded');
  await p.getByRole('button', { name: 'Open the menu' }).first().click();

  // Tablet: the menu hides; the ☰ button opens it as a drawer that Escape closes.
  await p.setViewportSize({ width: 820, height: 1180 });
  assert.equal(await menu.isVisible(), false);
  await p.getByRole('button', { name: 'Open the menu' }).click();
  await menu.getByRole('button', { name: 'Evening review' }).waitFor();
  assert.ok(await onTop(menu.getByRole('button', { name: 'Evening review' }), p), 'drawer on top');
  assert.deepEqual(await check('tablet drawer', p), []);
  await p.screenshot({ path: `${SHOTS}/tablet-drawer.png` });
  await p.keyboard.press('Escape');
  assert.equal(await menu.isVisible(), false);

  // Profile: name in the greeting and avatar; theme choice applied and kept.
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole('button', { name: 'Your profile', exact: true }).click();
  await p.getByLabel('Name on the board').fill('Prashant K Singh');
  await p.getByRole('button', { name: 'Save name' }).click();
  await p.getByText('Name saved.').waitFor();
  assert.equal(await p.getByRole('button', { name: 'Your profile', exact: true }).textContent(), 'PK');
  // Looks (owner 2026-12-17, D37): the device setting is the default — Light on a light device, Black on a dark one.
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'light' && document.documentElement.dataset.mode === 'light');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark' && document.documentElement.dataset.mode === 'dark');
  await p.screenshot({ path: `${SHOTS}/desktop-device-dark.png` });
  await p.emulateMedia({ colorScheme: 'light' });
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await p.getByRole('button', { name: 'Change look' }).click();
  const look = p.getByRole('dialog', { name: 'Look' });
  await look.waitFor();
  await look.getByLabel(/^Plum/).check();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'plum' && document.documentElement.dataset.mode === 'dark');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} look dialog`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-look-plum.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await look.getByRole('button', { name: 'Cancel' }).click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await p.getByRole('button', { name: 'Change look' }).click();
  await look.getByLabel(/^Peach/).check();
  await look.getByRole('button', { name: 'Save' }).click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'peach' && document.documentElement.dataset.mode === 'light');
  // The cards with a fixed colour follow the look too.
  assert.match(await p.locator('.pband').evaluate((el) => getComputedStyle(el).backgroundImage), /176, 74, 36/, 'the profile band is warm in Peach');
  await p.getByRole('button', { name: 'Change look' }).click();
  await look.getByLabel(/^Black/).check();
  await look.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Look saved.').waitFor();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => window.scrollTo(0, 0));
    assert.deepEqual(await check(`${name} profile dark`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-profile-dark.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  await greeted(p, 'morning', 'Prashant');
  await p.screenshot({ path: `${SHOTS}/desktop-dashboard-dark.png`, fullPage: true });
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlockAgain(p);
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('uploads: bill photos, camera, a bill on a spend, a bank statement read on the device, opened on a second device', { skip: !DB_URL && 'PRFC_E2E_DATABASE_URL not set' }, async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.context().grantPermissions(['camera'], { origin: BASE });
  await page.goto(BASE);
  await openWith(NEW_PASSWORD);
  const sections = page.getByRole('navigation', { name: 'Sections' });
  const link = await page.evaluate(() => JSON.parse(localStorage.getItem('prfc.server.v1')));
  const before = (await serverRecords(link.token)).length;
  await add({ text: 'DMart groceries', area: 'personal', kind: 'spend', amount: '1200', category: 'food', necessary: 'yes' });

  // A bill for that spend: a large photo, made smaller and locked in pieces on this device.
  await sections.getByRole('button', { name: 'Finance' }).click();
  await page.getByRole('button', { name: 'Add a bill for DMart groceries' }).click();
  const up = page.getByRole('dialog', { name: 'Upload bills' });
  await up.waitFor();
  assert.match(await up.getByLabel('Link to a spend (optional)').locator('option:checked').textContent(), /DMart groceries/);
  const photo = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 2600;
    c.height = 2600;
    const g = c.getContext('2d');
    const d = g.createImageData(2600, 2600);
    for (let i = 0; i < d.data.length; i++) d.data[i] = (i * 2654435761) >>> 24;
    g.putImageData(d, 0, 0);
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
    const bytes = new Uint8Array(await b.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  await up.getByLabel('Choose bills').setInputFiles([{ name: 'dmart-bill.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') }]);
  await up.getByText('All bills saved').waitFor();
  await up.getByText(/locked and saved/).waitFor();

  // Too big: refused with the reason, and a Retry.
  await up.getByLabel('Choose bills').setInputFiles([{ name: 'huge.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(16 * 1024 * 1024, 1) }]);
  await up.getByText('Files can be up to 15 MB.').waitFor();
  await up.getByRole('button', { name: 'Retry huge.pdf' }).waitFor();
  await up.getByText('1 of 2 saved').waitFor();

  // The camera inside the page.
  await up.getByRole('button', { name: '📷 Open camera' }).click();
  const cam = page.getByRole('dialog', { name: 'Photograph the bill' });
  await cam.waitFor();
  await cam.getByRole('button', { name: 'Take the photo' }).and(page.locator(':enabled')).waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize({ width, height });
    assert.ok(await onTop(cam.getByRole('button', { name: 'Take the photo' })), `${name}: capture on top`);
    assert.deepEqual(await check(`${name} camera`), []);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await cam.getByRole('button', { name: 'Take the photo' }).click();
  await up.getByLabel('Upload progress').getByText(/^photo-\d{6}\.jpg$/).waitFor();
  await up.getByText('2 of 3 saved').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize({ width, height });
    await up.evaluate((d) => d.scrollTo(0, 0));
    assert.ok(await onTop(up.getByRole('button', { name: 'Browse files' })), `${name}: upload screen on top`);
    assert.deepEqual(await check(`${name} upload`), []);
    await page.screenshot({ path: `${SHOTS}/${name}-upload-bills.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await up.getByRole('button', { name: 'Done' }).click();
  await up.waitFor({ state: 'hidden' });

  // The bill opens from the spend: put back together and checked.
  await page.getByRole('button', { name: 'See the bill for DMart groceries' }).click();
  const view = page.getByRole('dialog', { name: 'dmart-bill.jpg' });
  await view.getByRole('img', { name: 'dmart-bill.jpg' }).waitFor();
  await view.getByRole('img').evaluate((i) => (i.complete ? null : new Promise((r) => (i.onload = r))));
  assert.equal(await view.getByRole('img').evaluate((i) => i.naturalWidth), 2000, 'made smaller to 2000 px');
  await view.getByRole('button', { name: 'Close' }).click();
  assert.equal(await page.getByRole('list', { name: 'Latest bills' }).getByRole('listitem').count(), 2);

  // A bank statement: read on this device, one line already a spend, one to check.
  const t = new Date();
  const dd = `${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')}/${String(t.getFullYear()).slice(2)}`;
  const csv = `Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n${dd},UPI-DMART,"1,200.00",,9000\n${dd},TATA POWER BILL,4200.00,,4800\n${dd},SALARY,,"85,000.00",89800\n`;
  await page.getByRole('button', { name: 'Upload statement' }).click();
  const st = page.getByRole('dialog', { name: 'Upload bank statement' });
  await st.getByLabel('Bank account').fill('HDFC savings');
  await st.getByLabel('Choose statements').setInputFiles([{ name: 'hdfc-dec.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }]);
  await st.getByText('Statement saved').waitFor();
  await st.getByText('2 money-out lines · 1 already spends · 1 to check in Finance').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.deepEqual(await check('phone statement'), []);
  await page.screenshot({ path: `${SHOTS}/phone-upload-statement.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await st.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Check lines' }).click();
  await page.getByRole('button', { name: 'Add TATA POWER BILL as a spend' }).click();
  await page.getByText('Every line is dealt with: 1 already spends, 1 checked.').waitFor();
  await page.locator('.spends').getByText('TATA POWER BILL').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} money with bills`), []);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/${name}-money-bills.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Synced: the server holds only locked pieces; a second device opens the bill.
  // At least: 2 spends, 2 bills and their pieces, the statement (2 versions) and its piece.
  await page.locator('.sync').click();
  await waitUntil(async () => (await serverRecords(link.token)).length >= before + 9);
  const raw = (await serverRecords(link.token)).map((r) => Buffer.from(r.envelope, 'base64').toString('latin1')).join('');
  for (const secret of ['dmart-bill', 'TATA POWER', 'HDFC savings', 'JFIF']) assert.ok(!raw.includes(secret), `server holds "${secret}" readable`);
  const { code } = await apiCall('/pair/start', link.token);
  const second = await apiCall('/pair/complete', null, { code, name: 'Bills browser' });
  const header = await page.evaluate(() => localStorage.getItem('prfc.vault.header.v1'));
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(([h, l]) => {
    if (!localStorage.getItem('prfc.vault.header.v1')) {
      localStorage.setItem('prfc.vault.header.v1', h);
      localStorage.setItem('prfc.server.v1', l);
    }
  }, [header, JSON.stringify({ base: API, token: second.token, deviceId: second.device_id })]);
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => problems.push(`bills device: ${e.message}`));
  await p2.goto(BASE);
  await p2.getByLabel('Password', { exact: true }).fill(NEW_PASSWORD);
  await p2.getByRole('button', { name: 'Open' }).click();
  await p2.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await p2.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Finance' }).click();
  await p2.getByRole('button', { name: 'See the bill for DMart groceries' }).click();
  await p2.getByRole('dialog', { name: 'dmart-bill.jpg' }).getByRole('img', { name: 'dmart-bill.jpg' }).waitFor();
  await ctx2.close();
  assert.deepEqual(problems, []);
});

test('tasks: a work board with status, priority, due day and label; today ticks and moves to tomorrow', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-16T09:00:00') });
  const p = await freshBoard(ctx);
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Tasks' }).click();
  await p.getByRole('heading', { name: 'Tasks', exact: true }).waitFor();
  await p.getByLabel('New task in Todo').fill('Call the bank about the card');
  await p.getByLabel('New task in Todo').press('Enter');
  await p.getByLabel('New task in Todo').fill('Buy medicine for Maa');
  await p.getByLabel('New task in Todo').press('Enter');
  await p.getByLabel('New task in Backlog').fill('Renew the car insurance');
  await p.getByLabel('New task in Backlog').press('Enter');
  const todo = p.getByRole('region', { name: 'Todo' });
  await todo.getByRole('article', { name: 'T-1 Call the bank about the card' }).waitFor();
  assert.equal(await todo.getByRole('article').count(), 2);
  // Chips change a task: urgent goes to the top of its column.
  await p.getByLabel('Priority of T-2').selectOption('urgent');
  await p.getByText('T-2 · Urgent priority').waitFor();
  assert.match(await todo.getByRole('article').first().getAttribute('aria-label'), /^T-2 /);
  await p.getByRole('button', { name: 'Labels of T-2: none' }).click();
  const labels = p.getByRole('dialog', { name: 'Labels of T-2' });
  await labels.getByRole('checkbox', { name: 'Health' }).check();
  await labels.getByRole('checkbox', { name: 'Family' }).check();
  await labels.getByRole('button', { name: 'Save' }).click();
  await p.getByRole('button', { name: 'Labels of T-2: Health, Family' }).waitFor();
  await p.getByRole('button', { name: 'Manage labels' }).click();
  const manager = p.getByRole('dialog', { name: 'Labels', exact: true });
  await manager.getByLabel('Colour of Family').selectOption('purple');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} labels`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-labels.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await manager.getByRole('button', { name: 'Save' }).click();
  await manager.waitFor({ state: 'hidden' });
  await p.getByRole('group', { name: 'Filter' }).getByLabel('Label').selectOption('Family');
  assert.equal(await p.locator('main article').count(), 1);
  await p.getByRole('button', { name: 'Show everything' }).click();
  // A task opens: notes, a paper, and what happened to it.
  await p.getByRole('button', { name: 'Open T-2' }).click();
  const task = p.getByRole('dialog', { name: 'T-2' });
  await task.getByLabel('Notes').fill('The green strip, not the blue one');
  await task.getByRole('button', { name: 'Save' }).click();
  await task.waitFor({ state: 'hidden' });
  await p.getByRole('button', { name: 'Open T-2' }).click();
  await task.getByRole('button', { name: 'Add papers' }).click();
  const up = p.getByRole('dialog', { name: /bills/i });
  await up.getByText('kept with the record').waitFor();
  await up.getByLabel('Choose bills').setInputFiles([{ name: 'prescription.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 paper') }]);
  await up.getByText('All bills saved').waitFor();
  await p.keyboard.press('Escape');
  await up.waitFor({ state: 'hidden' });
  await task.getByRole('button', { name: 'Open prescription.pdf' }).waitFor();
  await task.getByText('Notes changed').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} task window`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-task-window.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await task.getByRole('button', { name: 'Close' }).click();
  await p.getByLabel('Status of T-3').selectOption('progress');
  await p.getByRole('region', { name: 'In progress' }).getByRole('article', { name: 'T-3 Renew the car insurance' }).waitFor();
  assert.equal(await p.getByRole('region', { name: 'Backlog' }).getByRole('article').count(), 0);
  await p.getByRole('button', { name: /^●?\s*Done\s*0$/ }).waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} tasks board`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-tasks.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  // Today: tick to finish, or move to tomorrow; the board follows.
  await p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).click();
  const card = p.getByRole('article', { name: "Today's tasks" });
  await card.getByText('0 of 3 done').waitFor();
  await card.getByRole('button', { name: 'Done: Buy medicine for Maa' }).click();
  await card.getByText('1 of 3 done').waitFor();
  await card.getByRole('button', { name: 'Move to tomorrow: Call the bank about the card' }).click();
  await card.getByText('Moved to tomorrow').waitFor();
  await card.getByText('1 of 2 done').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} today tasks`, p), []);
    // The switch: tasks and the count follow the area, and it is remembered (owner 2026-12-17).
    const sw = p.getByRole('group', { name: 'Show on Today' });
    for (const b of await sw.getByRole('button').all()) assert.ok(await onTop(b), `${name}: an area button is covered`);
    await sw.getByRole('button', { name: 'Work' }).click();
    await p.getByText('Money, people and health show everything.').waitFor();
    assert.equal(await p.locator('#entry-area').inputValue(), 'professional');
    assert.deepEqual(await check(`${name} today, work only`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-today-work.png`, fullPage: true });
    await sw.getByRole('button', { name: 'Both' }).click();
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await card.getByRole('button', { name: 'Board ›' }).click();
  const done = p.getByRole('region', { name: 'Done' });
  await done.getByRole('article', { name: 'T-2 Buy medicine for Maa' }).waitFor();
  assert.equal(await p.getByLabel('Due day of T-1').inputValue(), '2026-12-17');
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('ask the board: points from the records, AI not connected yet, adopt puts a task on tomorrow', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-15T10:00:00') });
  const p = await freshBoard(ctx);
  await p.getByRole('button', { name: 'Ask the board' }).first().click();
  const ask = p.getByRole('dialog', { name: 'Ask the board' });
  await ask.getByText('AI advisers: not connected yet.').waitFor();
  await ask.getByText('Set a monthly budget').waitFor();
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.ok(await onTop(ask.getByRole('button', { name: 'Adopt: Set a monthly budget' }), p), `${name}: ask on top`);
    assert.deepEqual(await check(`${name} ask`, p), []);
    await p.screenshot({ path: `${SHOTS}/${name}-ask.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await ask.getByRole('radio', { name: 'People' }).click();
  await ask.getByText('People: nothing to raise today.').waitFor();
  await ask.getByRole('radio', { name: 'Finance' }).click();
  await ask.getByRole('button', { name: 'Adopt: Set a monthly budget' }).click();
  // exact: the line at the foot of the box also says "on tomorrow's list".
  await ask.getByText("On tomorrow's list", { exact: true }).waitFor();
  await ask.getByRole('button', { name: 'Close' }).click();
  // Tomorrow, the task is on the list.
  await ctx.clock.setSystemTime(new Date('2026-12-16T09:00:00'));
  await p.getByRole('button', { name: 'Lock', exact: true }).click();
  await unlockAgain(p);
  await p.locator('.columns').getByText('Set a monthly budget').waitFor();
  // From the menu on a phone too.
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByRole('button', { name: 'Open the menu' }).click();
  await p.getByRole('navigation', { name: 'Main menu' }).getByRole('button', { name: 'Ask the board' }).click();
  await ask.getByText('AI advisers: not connected yet.').waitFor();
  assert.deepEqual(await check('phone ask from menu', p), []);
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('recovery backup: a new browser brings the board back with a pairing code and the recovery code', { skip: !DB_URL && 'PRFC_E2E_DATABASE_URL not set' }, async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE);
  await openWith(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  await page.getByText('Recovery backup').waitFor();
  await page.locator('.tag-pill.green', { hasText: 'Made' }).waitFor();
  const link = await page.evaluate(() => JSON.parse(localStorage.getItem('prfc.server.v1')));
  const pairOnce = async () => {
    await page.reload();
    await openWith(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Your profile', exact: true }).click();
    await page.getByRole('button', { name: 'Pair a new device' }).click();
    return (await page.getByLabel('Pairing code').textContent()).trim();
  };
  let pairCode = await pairOnce();
  assert.match(pairCode, /^\S{6,}$/);
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} profile pairing`), []);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`restored browser: ${e.message}`));
  await p.goto(BASE);
  await p.getByRole('heading', { name: 'Bring my board here' }).waitFor();
  assert.deepEqual(await check('phone setup with restore', p), []);
  await p.screenshot({ path: `${SHOTS}/phone-restore.png`, fullPage: true });
  // A code with a typo is refused before the pairing code is used up.
  await p.getByLabel('Pairing code').fill(pairCode);
  await p.getByLabel('Recovery code from the paper').fill('NOT-A-REAL-CODE');
  await p.getByRole('button', { name: 'Bring my board here' }).click();
  await p.getByText('That recovery code is not right. Check it against the paper.').waitFor();
  await p.getByLabel('Recovery code from the paper').fill(recoveryCode);
  await p.getByRole('button', { name: 'Bring my board here' }).click();
  await p.getByRole('heading', { name: 'Choose a new password' }).waitFor({ timeout: 30_000 });
  await p.getByLabel('New password', { exact: true }).fill('restored browser 2026');
  await p.getByLabel('Type it again').fill('restored browser 2026');
  await p.getByRole('button', { name: 'Save and open' }).click();
  await p.getByText('Written after connecting').waitFor();
  // The pairing code worked once only.
  const again = await fetch(`${API}/pair/complete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: pairCode, name: 'x' }) });
  assert.equal(again.status, 403);
  // The server holds the header copy only locked: none of the header's bytes in the clear.
  const header = Buffer.from(await page.evaluate(() => localStorage.getItem('prfc.vault.header.v1')), 'base64');
  const raw = Buffer.concat((await serverRecords(link.token)).map((r) => Buffer.from(r.envelope, 'base64')));
  // The recovery slot (bytes 102–175) is the same in the backup and on this device.
  assert.equal(raw.indexOf(header.subarray(102, 175)), -1, 'header bytes readable on the server');
  await ctx.close();
  pairCode = '';
  assert.deepEqual(problems, []);
});

const GREETINGS = JSON.parse(readFileSync(new URL('../src/greetings-list.json', import.meta.url), 'utf8'));

/** Today greets with the words of this time of day, with the first name or without. */
async function greeted(p, band, name) {
  const { greetings, lines } = GREETINGS.find((b) => b.band === band);
  const title = await p.locator('.home h1').textContent();
  const fits = greetings.flatMap((g) => [g.replace('{name}', ''), ...(name ? [g.replace('{name}', `, ${name}`)] : [])]);
  assert.ok(fits.includes(title), `"${title}" is not a greeting for ${band}`);
  assert.ok(lines.includes(await p.locator('.home .hello p').textContent()));
  return title;
}

test('greetings fit the hour; a long name wraps at all three sizes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T00:30:00') });
  const p = await freshBoard(ctx);
  await greeted(p, 'late night', '');
  const long = 'Venkatanarasimharajuvaripetasubrahmanyam'; // 40 letters, the most a name may have
  await p.getByRole('button', { name: 'Your profile', exact: true }).click();
  await p.getByLabel('Name on the board').fill(long);
  await p.getByRole('button', { name: 'Save name' }).click();
  await p.getByText('Name saved.').waitFor();
  await p.getByRole('button', { name: 'Today', exact: true }).first().click();
  assert.match(await greeted(p, 'late night', long), new RegExp(long), 'the name shows on this day');
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} greeting`, p), []);
    const inside = await p.locator('.home .hello').evaluate((el) => el.scrollWidth <= el.clientWidth);
    assert.ok(inside, `${name}: the greeting runs out of its place`);
    for (const chip of await p.locator('.home .headrow .chips > *').all()) assert.ok(await onTop(chip), `${name}: a button beside the greeting is covered`);
    mkdirSync(`${SHOTS}/w4`, { recursive: true });
    await p.screenshot({ path: `${SHOTS}/w4/${name}-greeting.png` });
  }
  await ctx.close();
  assert.deepEqual(problems, []);
});

test('every kind of record syncs; a second browser reads it; trouble is said in words', { skip: !DB_URL && 'PRFC_E2E_DATABASE_URL not set' }, async () => {
  const { token } = await page.evaluate(() => JSON.parse(localStorage.getItem('prfc.server.v1')));
  const pairNew = async (name) => {
    const { code } = await apiCall('/pair/start', token);
    const d = await apiCall('/pair/complete', null, { code, name });
    return JSON.stringify({ base: API, token: d.token, deviceId: d.device_id });
  };
  const section = (p, name) => p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name, exact: true }).click();
  const waiting = (p) => p.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('prfc');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const q = r.result.transaction('pending').objectStore('pending').count();
      q.onsuccess = () => { r.result.close(); res(q.result); };
    };
  }));
  const rename = async (p, name) => {
    await section(p, 'Today'); // the "Name saved." of an earlier change goes
    await p.getByRole('button', { name: 'Your profile', exact: true }).click();
    await p.getByLabel('Name on the board').fill(name);
    await p.getByRole('button', { name: 'Save name' }).click();
    await p.getByText('Name saved.').waitFor();
  };
  const threeSizes = async (p, what, note) => {
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => window.scrollTo(0, 0));
      assert.ok(await note.isVisible(), `${name}: ${what} shows`);
      assert.deepEqual(await check(`${name} ${what}`, p), []);
      await p.screenshot({ path: `${SHOTS}/w3/${name}-${what.replaceAll(' ', '-')}.png` });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  mkdirSync(`${SHOTS}/w3`, { recursive: true });

  // The first browser: one of every kind, through the screens.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T20:00:00') });
  const p = await freshBoard(ctx);
  await p.evaluate((l) => localStorage.setItem('prfc.server.v1', l), await pairNew('First'));
  await p.reload();
  await unlock(p);
  await p.getByLabel('Monthly budget (₹)').fill('20,000');
  await p.getByRole('button', { name: 'Set budget' }).click();
  await add({ text: 'A thought', area: 'both', kind: 'note' }, p);
  await add({ text: 'Send the invoice', area: 'professional', kind: 'task' }, p);
  await add({ text: 'Standup', area: 'professional', kind: 'schedule', time: '09:30' }, p);
  await add({ text: 'Lunch', area: 'personal', kind: 'spend', amount: '250', category: 'food', necessary: 'yes' }, p);
  await section(p, 'Finance');
  await p.getByLabel('Limit for').selectOption('food');
  await p.getByLabel('Per month (₹)').fill('500');
  await p.getByRole('button', { name: 'Set limit' }).click();
  await p.getByRole('cell', { name: '₹500', exact: true }).waitFor();
  await section(p, 'People');
  await p.getByLabel('Name', { exact: true }).fill('Ravi');
  await p.getByRole('button', { name: 'Add person' }).click();
  const ravi = p.getByRole('article', { name: 'Ravi' });
  await ravi.getByRole('button', { name: '📞 Called' }).click();
  await ravi.getByText(/contacted today/).waitFor();
  await ravi.getByRole('button', { name: 'Open the full record ›' }).click();
  await p.getByRole('button', { name: '＋ I got' }).click();
  await p.getByLabel('Amount (₹)').fill('400');
  await p.getByLabel('What for').fill('Paid back');
  await p.getByRole('button', { name: 'Save', exact: true }).last().click();
  await p.getByText('Got ₹400 · saved').waitFor();
  await section(p, 'Decisions');
  await p.getByRole('button', { name: 'Record a decision' }).click();
  await p.getByLabel('What was decided').fill('No lending this month');
  await p.getByRole('button', { name: 'Record decision' }).click();
  const lending = p.getByRole('article', { name: 'No lending this month' });
  await lending.getByLabel('Add a point for the evening discussion').fill('Asked again today');
  await lending.getByRole('button', { name: 'Add point' }).click();
  await lending.getByText('Asked again today').waitFor();
  await section(p, 'Bylaws');
  await p.getByLabel('Bylaw 1 — title').fill('Savings first');
  await p.getByLabel('Text', { exact: true }).fill('Save 20% of income first.');
  await p.getByRole('button', { name: 'Adopt bylaw 1' }).click();
  await p.getByRole('heading', { name: 'Savings first' }).waitFor();
  await section(p, 'Projects');
  await p.getByLabel('Name', { exact: true }).fill('New kitchen');
  await p.getByLabel('Start', { exact: true }).fill('2026-12-13');
  await p.getByLabel('Due', { exact: true }).fill('2026-12-23');
  await p.getByRole('button', { name: 'Add project' }).click();
  await p.getByRole('article', { name: 'New kitchen' }).waitFor();
  await section(p, 'Health');
  await p.getByLabel(/^What/).selectOption('weight');
  await p.getByLabel(/^Amount \(/).fill('78.4');
  await p.getByRole('button', { name: 'Log it' }).click();
  await p.locator('.spends').getByText('78.4 kg', { exact: true }).waitFor();
  await p.getByLabel(/^Target/).selectOption('workouts');
  await p.getByLabel('Amount', { exact: true }).fill('3');
  await p.getByRole('button', { name: 'Set target' }).click();
  await p.getByText('Workouts: 0 of 3 this week.').waitFor();
  await p.getByRole('button', { name: '+500 ml' }).click();
  await p.getByRole('region', { name: 'Water today' }).getByText('500 ml of 2 L').waitFor();
  const lifePart = (q, name) => q.getByRole('navigation', { name: 'Parts of Health' }).getByRole('button', { name }).click();
  await lifePart(p, 'Habits');
  await p.getByRole('button', { name: 'Walk 30 minutes' }).click();
  await p.getByRole('button', { name: 'Add habit' }).click();
  await p.getByRole('checkbox', { name: 'Walk 30 minutes' }).click();
  await p.getByText('1 day in a row').waitFor();
  await lifePart(p, 'Food');
  await p.getByLabel('What', { exact: true }).fill('Dal and rice');
  await p.getByRole('button', { name: 'Add food' }).click();
  await p.getByRole('region', { name: 'Food today' }).getByText('Dal and rice').waitFor();
  await lifePart(p, 'Groceries & meals');
  await p.getByLabel('What to buy').fill('Milk');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByRole('checkbox', { name: 'Milk' }).waitFor();
  await section(p, 'Inbox');
  await p.getByLabel('Paste a link, or write anything').fill('Balcony garden https://www.instagram.com/reel/DAbc123/?igsh=x');
  await p.getByRole('button', { name: 'Keep it' }).click();
  await p.getByRole('article', { name: 'Balcony garden' }).waitFor();
  await section(p, 'Reviews');
  await p.getByRole('article', { name: 'Evening review' }).getByRole('button', { name: 'Start evening review' }).click();
  await rename(p, 'Prashant');

  // All of it went up; the server refused nothing.
  await waitUntil(async () => (await waiting(p)) === 0);
  await p.getByRole('button', { name: /^Synced \d\d:\d\d$/ }).waitFor();
  assert.equal(await p.locator('.sync-note').count(), 0);

  // The second browser reads each of them.
  const header = await p.evaluate(() => localStorage.getItem('prfc.vault.header.v1'));
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx2.clock.install({ time: new Date('2026-12-17T20:10:00') });
  await ctx2.addInitScript(([h, l]) => {
    if (!localStorage.getItem('prfc.vault.header.v1')) {
      localStorage.setItem('prfc.vault.header.v1', h);
      localStorage.setItem('prfc.server.v1', l);
    }
  }, [header, await pairNew('Second')]);
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => problems.push(`every kind: ${e.message}`));
  await p2.goto(BASE);
  await unlock(p2);
  for (const t of ['A thought', 'Send the invoice', 'Standup', 'Lunch']) await p2.locator('.columns').getByText(t, { exact: true }).first().waitFor();
  assert.equal(await p2.locator('.money .big').textContent(), '₹19,750');
  await section(p2, 'Finance');
  await p2.getByRole('cell', { name: '₹500', exact: true }).waitFor();
  await section(p2, 'People');
  await p2.getByRole('article', { name: 'Ravi' }).getByText(/contacted today/).waitFor();
  await p2.getByRole('article', { name: 'Ravi' }).getByRole('button', { name: 'Open the full record ›' }).click();
  await p2.getByText('Paid back').first().waitFor();
  await section(p2, 'Decisions');
  await p2.getByRole('article', { name: 'No lending this month' }).getByText('Asked again today').waitFor();
  await section(p2, 'Bylaws');
  await p2.getByRole('heading', { name: 'Savings first' }).waitFor();
  await section(p2, 'Projects');
  await p2.getByRole('article', { name: 'New kitchen' }).waitFor();
  await section(p2, 'Health');
  await p2.locator('.spends').getByText('78.4 kg', { exact: true }).waitFor();
  await p2.getByText('Workouts: 0 of 3 this week.').waitFor();
  await section(p2, 'Reviews');
  await p2.getByRole('article', { name: 'Evening review' }).waitFor();
  assert.equal(await p2.getByRole('button', { name: 'Start evening review' }).count(), 0, 'the review is already open');
  await p2.getByRole('button', { name: 'Your profile', exact: true }).click();
  assert.equal(await p2.getByLabel('Name on the board').inputValue(), 'Prashant');

  // No connection: the reason stands under the bar, in words.
  await ctx2.route(`${API}/**`, (r) => r.abort());
  await rename(p2, 'Second name');
  const note = p2.locator('.sync-note:not(.clash)');
  await note.getByText('No connection to the server. Your changes are safe here and will go when it is back.').waitFor();
  await threeSizes(p2, 'offline note', note);

  // Meanwhile the first browser renamed too. The second keeps its own name, says so once, both end the same.
  await rename(p, 'First name');
  await waitUntil(async () => (await waiting(p)) === 0);
  await ctx2.unroute(`${API}/**`);
  await p2.getByRole('button', { name: 'Not synced — retry' }).click();
  const clash = p2.locator('.sync-note.clash');
  await clash.getByText("Your profile was also changed on another device. This device's version was kept.").waitFor();
  assert.equal(await note.count(), 0, 'the offline note is gone');
  await threeSizes(p2, 'two devices note', clash);
  await clash.getByRole('button', { name: 'OK' }).click();
  await p2.getByRole('button', { name: /^Synced/ }).click();
  await waitUntil(async () => (await waiting(p2)) === 0);
  assert.equal(await clash.count(), 0, 'said once');
  await p.getByRole('button', { name: /^Synced/ }).click();
  await waitUntil(async () => {
    await section(p, 'Today');
    await p.getByRole('button', { name: 'Your profile', exact: true }).click();
    return (await p.getByLabel('Name on the board').inputValue()) === 'Second name';
  });

  // A record the server refuses: named as one item, and what comes after it still goes.
  let bad = '';
  await ctx2.route(`${API}/records`, async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    const ids = r.request().postDataJSON().records.map((x) => x.id);
    bad ||= ids[0];
    return ids.includes(bad) ? r.fulfill({ status: 422, headers: { 'access-control-allow-origin': BASE.slice(0, -1) }, json: { error: 'refused' } }) : r.continue();
  });
  await section(p2, 'Today');
  await add({ text: 'The server refuses this', area: 'both', kind: 'note' }, p2);
  await note.getByText('1 item could not be sent: the server did not accept it. It is safe here; everything else was sent.').waitFor();
  await add({ text: 'This one goes', area: 'both', kind: 'note' }, p2);
  await waitUntil(async () => (await waiting(p2)) === 1);
  await threeSizes(p2, 'refused note', note);
  await ctx2.unroute(`${API}/records`);
  await p2.getByRole('button', { name: /^Synced/ }).click();
  await waitUntil(async () => (await waiting(p2)) === 0);
  await waitUntil(async () => (await note.count()) === 0);
  await ctx.close();
  await ctx2.close();
  assert.deepEqual(problems, []);
});

test('two boards on one browser: a name saved in the decoy is kept, and neither board shows the other', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await freshBoard(ctx);
  const openProfile = () => p.getByRole('button', { name: 'Your profile', exact: true }).click();
  const named = async (name) => {
    await p.getByLabel('Name on the board').fill(name);
    await p.getByRole('button', { name: 'Save name' }).click();
    await p.getByText('Name saved.').waitFor();
  };
  const reopen = async (password) => {
    await p.getByRole('button', { name: 'Lock', exact: true }).click();
    await p.getByLabel('Password', { exact: true }).fill(password);
    await p.getByRole('button', { name: 'Open' }).click();
    await p.getByRole('heading', { name: 'Today', exact: true }).waitFor();
    await openProfile();
  };
  await openProfile();
  await named('Prashant');
  await p.getByRole('button', { name: 'Decoy password' }).click();
  await p.getByLabel('Current password').fill(PASSWORD);
  await p.getByLabel('New decoy password').fill(DECOY);
  await p.getByLabel('Type it again').fill(DECOY);
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText('Decoy password set.').waitFor();
  await reopen(DECOY);
  assert.equal(await p.getByLabel('Name on the board').inputValue(), '');
  await named('Guest');
  await reopen(PASSWORD);
  assert.equal(await p.getByLabel('Name on the board').inputValue(), 'Prashant');
  await reopen(DECOY);
  assert.equal(await p.getByLabel('Name on the board').inputValue(), 'Guest');
  await ctx.close();
  assert.deepEqual(problems, []);
});

/** Opens an existing board again with the test password. */
test('search: everything with Ctrl+K, one tab with its box, spelling put right, the record opened, at all three sizes', async () => {
  mkdirSync(`${SHOTS}/w6`, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date('2026-12-17T20:00:00') });
  const p = await freshBoard(ctx);
  await add({ text: 'Ask about the salary slip', area: 'professional', kind: 'task' }, p);
  await add({ text: 'Salary lunch with the team', area: 'professional', kind: 'spend', amount: '1,250', category: 'food', necessary: 'yes' }, p);
  await add({ text: 'Walk by the river', area: 'personal', kind: 'note' }, p);
  await add({ text: 'Talk to the society office', area: 'personal', kind: 'task' }, p);
  const dialog = p.getByRole('dialog', { name: 'Search the board' });
  const section = (p, name) => p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name, exact: true }).click();
  const everything = dialog.getByRole('textbox', { name: 'Search everything' });
  const sizes = async (what) => {
    for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
      await p.setViewportSize({ width, height });
      assert.deepEqual(await check(`${name} ${what}`, p), []);
      await p.screenshot({ path: `${SHOTS}/w6/${name}-${what.replaceAll(' ', '-')}.png` });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };

  // Nothing typed may leave this device or stay on it.
  const sent = [];
  p.on('request', (r) => sent.push(r.url()));
  const kept = await p.evaluate(() => JSON.stringify(localStorage));

  // Ctrl+K opens it ready for typing; an empty box shows nothing.
  await p.keyboard.press('Control+k');
  await everything.waitFor();
  assert.ok(await everything.evaluate((el) => el === document.activeElement), 'ready for typing');
  assert.equal(await dialog.getByRole('region').count(), 0);
  await sizes('search empty');
  await p.keyboard.type('slry');
  await dialog.getByText('Showing results for').waitFor();
  await dialog.getByRole('region', { name: 'Tasks, 1 found' }).waitFor();
  await dialog.getByRole('region', { name: 'Finance, 1 found' }).waitFor();
  await sizes('search results');
  await dialog.getByRole('button', { name: 'Search for “slry” instead' }).click();
  await dialog.getByText('Nothing found for “slry”.').waitFor();

  // Two words are equally near: it asks, and a tap answers.
  await everything.fill('qalk');
  await dialog.getByText('Did you mean:').waitFor();
  await sizes('search did you mean');
  await dialog.getByRole('button', { name: 'walk', exact: true }).click();
  await dialog.getByRole('button', { name: /Walk by the river/ }).waitFor();

  // By amount; its detail; then its place on the Money tab.
  await everything.fill('1250');
  await dialog.getByRole('button', { name: /Salary lunch/ }).click();
  await dialog.getByRole('article').getByText('Food', { exact: true }).waitFor();
  await sizes('search detail');
  await dialog.getByRole('button', { name: 'Open Finance' }).click();
  await p.locator('.just-found').getByText('Salary lunch with the team').waitFor();
  assert.equal(await dialog.count(), 0);

  // First Escape empties the box, the second closes it. The button in the top bar does the same as Ctrl+K.
  await p.getByRole('banner').getByRole('button', { name: 'Search' }).click();
  await everything.fill('river');
  await p.keyboard.press('Escape');
  assert.equal(await everything.inputValue(), '');
  await p.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });

  // Every list tab has its own box; Today, Reports and the profile have none.
  for (const tab of ['Tasks', 'Reviews', 'Finance', 'Projects', 'People', 'Health', 'Decisions', 'Bylaws']) {
    await section(p, tab);
    await p.getByRole('textbox', { name: `Search ${tab}` }).waitFor();
  }
  await section(p, 'Reports');
  assert.equal(await p.getByRole('search').count(), 0);

  // On a tab: only that tab, what was half typed is still there afterwards, and the finding can be widened.
  await section(p, 'Tasks');
  await p.getByLabel('New task in Todo').fill('half typed');
  await sizes('tab search box');
  const box = p.getByRole('textbox', { name: 'Search Tasks' });
  await box.fill('salary');
  await p.getByRole('region', { name: 'Tasks, 1 found' }).waitFor();
  assert.equal(await p.getByRole('heading', { name: 'Tasks', exact: true }).isVisible(), false);
  await sizes('tab search results');
  await box.fill('river');
  await p.getByText('Nothing found for “river” in Tasks.').waitFor();
  await p.getByRole('button', { name: 'Search everywhere' }).click();
  await dialog.getByRole('button', { name: /Walk by the river/ }).waitFor();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await p.getByRole('button', { name: 'Clear the search' }).click();
  assert.equal(await p.getByLabel('New task in Todo').inputValue(), 'half typed');
  await box.fill('society');
  await p.getByRole('button', { name: /Talk to the society/ }).click();
  await p.getByRole('button', { name: 'Open Tasks' }).click();
  await p.locator('.just-found').getByText('Talk to the society office').waitFor();

  assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), kept, 'the words are not kept');
  assert.deepEqual(sent.filter((u) => /slry|salary|river|walk/i.test(u)), [], 'the words are not sent');
  // Locked: the search is gone with the board, also when it was open.
  await p.keyboard.press('Control+k');
  await everything.fill('salary');
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Lock').click());
  await p.getByRole('heading', { name: 'Open your board' }).waitFor();
  assert.equal(await p.getByText('salary').count(), 0);
  await p.keyboard.press('Control+k');
  assert.equal(await dialog.count(), 0);
  await unlock(p);
  assert.equal(await dialog.count(), 0);
  await ctx.close();
  assert.deepEqual(problems, []);
});

async function unlockAgain(p) {
  await p.getByRole('heading', { name: 'Open your board' }).waitFor();
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByRole('button', { name: 'Open' }).click();
  await p.getByRole('heading', { name: 'Today', exact: true }).waitFor();
}

async function openWith(password) {
  await page.getByRole('heading', { name: 'Open your board' }).waitFor();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
}

async function unlock(p) {
  await p.getByRole('heading', { name: 'Open your board' }).waitFor();
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByRole('button', { name: 'Open' }).click();
  await p.getByRole('heading', { name: 'Today', exact: true }).waitFor();
}

async function apiCall(path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.ok(res.ok, `${path}: ${res.status}`);
  return res.json();
}

async function serverRecords(token) {
  // Pages are capped by size (bill photos), so follow `more`.
  const all = [];
  let after = 0;
  for (;;) {
    const res = await fetch(`${API}/records?after=${after}&limit=1000`, { headers: { authorization: `Bearer ${token}` } });
    const page = await res.json();
    all.push(...page.records);
    if (!page.more || !page.records.length) return all;
    after = page.next;
  }
}

async function waitUntil(check) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('waited too long');
}

async function shoot(name, fullPage = false) {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}

async function onTop(locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit === el || el.contains(hit);
  });
}

/** No sideways scrolling, nothing past the edge, touch targets ≥ 44 px, text ≥ 14 px. */
async function check(where, p = page) {
  return p.evaluate(
    ({ where, MIN_FONT_PX, MIN_TARGET_PX }) => {
      const out = [];
      const vw = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > vw) out.push(`${where}: page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
      const shown = (el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 1 && r.height > 1;
      };
      for (const el of document.querySelectorAll('button, input, select, textarea, a')) {
        if (!shown(el)) continue;
        const target = el.type === 'checkbox' || el.type === 'radio' ? el.closest('label') : el;
        const r = target.getBoundingClientRect();
        if (r.height < MIN_TARGET_PX - 0.5) out.push(`${where}: small target ${el.outerHTML.slice(0, 60)} h=${r.height.toFixed(0)}`);
        if (r.left < -0.5 || r.right > vw + 0.5) out.push(`${where}: off screen ${el.outerHTML.slice(0, 60)}`);
      }
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent.trim() || !shown(el) || el.closest('.visually-hidden')) continue;
        const px = parseFloat(getComputedStyle(el).fontSize);
        if (px < MIN_FONT_PX) out.push(`${where}: ${px}px text "${n.textContent.trim().slice(0, 30)}"`);
      }
      return out;
    },
    { where, MIN_FONT_PX, MIN_TARGET_PX },
  );
}
