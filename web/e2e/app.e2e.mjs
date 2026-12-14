// End to end in a real Chromium against the production build (npm run e2e).
// Part 1: the owner's first evening — set up, write, lock, reopen.
// Part 2: Rule of 3 — desktop 1440, tablet 820, phone 390 — on every screen.
// Screenshots go to PRFC_SHOTS (default D:/new_pc/e/misc_prfc/screens), never into the repo.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const PORT = 4317;
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = process.env.PRFC_SHOTS ?? 'D:/new_pc/e/misc_prfc/screens';
const PASSWORD = 'evening review 2026';
const VIEWPORTS = { desktop: [1440, 900], tablet: [820, 1180], phone: [390, 844] };
const MIN_FONT_PX = 14;
const MIN_TARGET_PX = 44;

let server;
let browser;
let page;
const problems = [];

before(async () => {
  const web = fileURLToPath(new URL('..', import.meta.url));
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1'], { cwd: web, stdio: 'ignore' });
  await waitForServer();
  browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  mkdirSync(SHOTS, { recursive: true });
});

after(async () => {
  await browser?.close();
  server?.kill();
});

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('vite preview did not start');
}

async function add({ text, area, kind, time, amount }) {
  await page.getByLabel('What happened, or what is next').fill(text);
  await page.getByLabel('Area', { exact: true }).selectOption(area);
  await page.getByLabel('Type', { exact: true }).selectOption(kind);
  if (time) await page.getByLabel('Time', { exact: true }).fill(time);
  if (amount) await page.getByLabel('Amount (₹)').fill(amount);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(text, { exact: true }).first().waitFor();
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
  await shoot('recovery-code');

  const next = page.getByRole('button', { name: 'Continue' });
  assert.equal(await next.isDisabled(), true, 'cannot continue before confirming the code is kept');
  await page.getByLabel('I have written this code down and kept it safe.').check();
  await next.click();

  await page.getByLabel('Password').fill('not my password');
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByText('That password did not open the board.').waitFor();
  await shoot('unlock');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('heading', { name: 'Today' }).waitFor();

  await page.getByLabel('Monthly budget (₹)').fill('20,000');
  await page.getByRole('button', { name: 'Set budget' }).click();
  await add({ text: 'Team standup', area: 'professional', kind: 'schedule', time: '09:30' });
  await add({ text: 'Evening walk', area: 'personal', kind: 'schedule', time: '19:00' });
  await add({ text: 'Lunch with client', area: 'both', kind: 'spend', amount: '1250.50' });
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
  assert.equal(stored.count, 5);
  for (const secret of ['standup', 'Evening walk', 'client', 'accountant', '20000', PASSWORD]) {
    assert.ok(!stored.all.includes(secret), `"${secret}" must not be stored readable`);
  }

  // Reload: locked; the same password brings everything back.
  await page.reload();
  await page.getByRole('heading', { name: 'Open your board' }).waitFor();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open' }).click();
  await page.getByText('Team standup').first().waitFor();
  assert.equal(await page.locator('.money .big').textContent(), '₹18,749.50');

  // Hidden page (screen lock, minimise, other tab) closes the board.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.getByRole('heading', { name: 'Open your board' }).waitFor();
  assert.equal(await page.getByText('Team standup').count(), 0, 'nothing of the board stays on screen');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  assert.deepEqual(problems, []);
});

test('Rule of 3: desktop, tablet and phone', async () => {
  const report = [];
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: 'Open your board' }).waitFor();
    report.push(...(await check(`${name} unlock`)));
    await shoot(`${name}-unlock`);

    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Open' }).click();
    await page.getByRole('heading', { name: 'Today' }).waitFor();
    report.push(...(await check(`${name} home`)));
    await shoot(`${name}-home`, true);

    // The input box and its switches must be in sight and on top once scrolled to.
    const box = page.getByLabel('What happened, or what is next');
    await box.scrollIntoViewIfNeeded();
    assert.ok(await onTop(box), `${name}: input box covered`);

    await page.getByRole('button', { name: 'Lock' }).click();
  }
  assert.deepEqual(report, []);
  assert.deepEqual(problems, []);
});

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
async function check(where) {
  return page.evaluate(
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
        const target = el.type === 'checkbox' ? el.closest('label') : el;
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
