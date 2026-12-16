// Many boards, end to end in a real Chromium: the real Rust server serves the production website
// and the API on http://localhost:<port> and http://<name>.localhost:<port>.
// Needs PRFC_E2E_CONTROL_URL: an empty Postgres database (never a real one); skipped without it.
// Screenshots go to PRFC_SHOTS (default D:/PRFC/local_only/screens/w1, git-ignored).

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const PORT = process.env.PRFC_E2E_BOARDS_PORT ?? '8199';
const CONTROL_URL = process.env.PRFC_E2E_CONTROL_URL;
const SHOTS = process.env.PRFC_SHOTS ?? 'D:/PRFC/local_only/screens/w1';
const SETUP_TOKEN = 'e2e-only-setup-token-0123456789abcdef';
const PASSWORD = 'evening review 2026';
const ROOT = `http://localhost:${PORT}`;
const at = (name) => `http://${name}.localhost:${PORT}`;
const VIEWPORTS = { desktop: [1440, 900], tablet: [820, 1180], phone: [390, 844] };
const MIN_FONT_PX = 14;
const MIN_TARGET_PX = 44;
const skip = !CONTROL_URL && 'PRFC_E2E_CONTROL_URL not set';

let server;
let browser;
let owner;
let invite;
const problems = [];

before(async () => {
  if (skip) return;
  const web = fileURLToPath(new URL('..', import.meta.url));
  const root = join(web, '..');
  const node = (args, env = process.env) => execFileSync(process.execPath, args, { cwd: web, stdio: 'inherit', env });
  node(['scripts/build-wasm.mjs']);
  node(['node_modules/typescript/bin/tsc', '-b']);
  node(['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-boards', '--logLevel', 'warn'], { ...process.env, VITE_PRFC_API: '', VITE_PRFC_ROOT: 'localhost' });
  execFileSync('cargo', ['build', '-q', '-p', 'prfc-server'], { cwd: root, stdio: 'inherit' });
  server = spawn(join(root, 'target', 'debug', process.platform === 'win32' ? 'prfc-server.exe' : 'prfc-server'), [], {
    stdio: 'ignore',
    env: { ...process.env, PORT, PRFC_ROOT_DOMAIN: 'localhost', PRFC_CONTROL_DATABASE_URL: CONTROL_URL, PRFC_SETUP_TOKEN: SETUP_TOKEN, PRFC_WEB_DIR: join(web, 'dist-boards') },
  });
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) break;
    if (i > 150) throw new Error('the server did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch();
  mkdirSync(SHOTS, { recursive: true });
});

after(async () => {
  await browser?.close();
  server?.kill();
});

/** A separate browser (own storage), as a different person would have. */
async function person(who, [width, height] = VIEWPORTS.desktop) {
  const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
  p.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && problems.push(`${who}: ${m.text()}`));
  return p;
}

/** The browser logs every refused request; take the expected one off the list. */
function expectRefused(status) {
  const i = problems.findIndex((m) => m.includes(`status of ${status}`));
  assert.ok(i >= 0, `expected a ${status}`);
  problems.splice(i, 1);
}

const nameBox = (p) => p.getByLabel('Board name');
const ideas = (p) => p.getByRole('group', { name: 'Free addresses' }).getByRole('button');

/** Chooses the password on the board's own address and opens the board. */
async function startBoard(p, name) {
  await p.waitForURL(`${at(name)}/`);
  assert.equal(await p.evaluate(() => location.hash), '', 'the start code is taken out of the address');
  await p.getByRole('heading', { name: 'Set up your board' }).waitFor();
  assert.equal(await p.getByRole('heading', { name: 'Bring my board here' }).count(), 0);
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByLabel('Type it again').fill(PASSWORD);
  await p.getByRole('button', { name: 'Create my board' }).click();
  await p.getByLabel('I have written this code down and kept it safe.').check();
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByRole('button', { name: 'Open' }).click();
  await p.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await p.getByRole('button', { name: /^Synced \d\d:\d\d$/ }).waitFor();
}

test('the owner makes the first board with the same name picker', { skip }, async () => {
  owner = await person('owner');
  await owner.goto(ROOT);
  await owner.getByRole('heading', { name: 'Go to your board' }).waitFor();
  assert.deepEqual(await check('root', owner), []);
  await owner.getByRole('button', { name: 'Set up the first board' }).click();

  await owner.getByText('This will be your address').waitFor();
  await owner.getByText('your-name.localhost', { exact: true }).waitFor();
  await owner.getByLabel('Setup token', { exact: true }).fill('not-the-setup-token-at-all-000000');
  await nameBox(owner).fill('Prashant');
  await owner.getByText('prashant.localhost', { exact: true }).waitFor(); // at once, in lower case
  await owner.getByText('✓ Free', { exact: true }).waitFor();
  await owner.getByRole('button', { name: 'Make my board' }).click();
  await owner.getByText('That setup token is not right.').waitFor();
  expectRefused(403);
  await owner.getByLabel('Setup token', { exact: true }).fill(SETUP_TOKEN);
  await owner.getByRole('button', { name: 'Make my board' }).click();
  await startBoard(owner, 'prashant');
  assert.deepEqual(problems, []);
});

test('Profile makes an invite link, at all three sizes', { skip }, async () => {
  await owner.getByRole('button', { name: 'Your profile', exact: true }).click();
  await owner.getByRole('button', { name: 'Make an invite link' }).click();
  const box = owner.getByLabel('Invite link');
  await box.waitFor();
  invite = await box.inputValue();
  assert.match(invite, new RegExp(`^${ROOT}/join#[\\w-]{43}$`));
  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await owner.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} invite`, owner), []);
    await box.scrollIntoViewIfNeeded();
    assert.ok(await onTop(box), `${name}: invite link covered`);
    assert.ok(await onTop(owner.getByRole('button', { name: 'Copy', exact: true })), `${name}: copy button covered`);
    await owner.screenshot({ path: `${SHOTS}/${name}-invite.png` });
  }
  await owner.setViewportSize({ width: 1440, height: 900 });
  // The phone pairs with the board's own address.
  await owner.getByRole('button', { name: 'Pair a new device' }).click();
  await owner.getByAltText('Pairing QR code for the phone app').waitFor();
  const link = await owner.evaluate(() => JSON.parse(localStorage.getItem('prfc.server.v1')));
  assert.equal(link.base, at('prashant'));
  assert.deepEqual(problems, []);
});

test('join: the name is taken, a suggestion is tapped, the board opens at its own address', { skip }, async () => {
  const p = await person('guest');
  await p.goto(invite);
  await p.getByRole('heading', { name: 'You are invited' }).waitFor();

  // Reserved, wrong and taken names, in words; a reserved one looks just like a taken one.
  await nameBox(p).fill('admin');
  await p.getByText('That name is taken.').waitFor();
  await nameBox(p).fill('9lives');
  await p.getByText('Start with a letter.').waitFor();
  await nameBox(p).fill('prashant');
  await p.getByText('That name is taken.').waitFor();
  await ideas(p).first().waitFor();
  const offered = await ideas(p).allTextContents();
  assert.equal(offered.length, 5);
  for (const o of offered) assert.match(o, /^prashant[a-z0-9-]+\.localhost$/);
  assert.equal(await p.getByRole('button', { name: 'Make my board' }).isDisabled(), true);

  for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
    await p.setViewportSize({ width, height });
    assert.deepEqual(await check(`${name} join`, p), []);
    for (const el of [nameBox(p), ideas(p).first(), ideas(p).last(), p.getByRole('button', { name: 'Make my board' })]) {
      await el.scrollIntoViewIfNeeded();
      assert.ok(await onTop(el), `${name}: covered on the join page`);
    }
    await p.screenshot({ path: `${SHOTS}/${name}-join-taken.png`, fullPage: true });
  }

  await ideas(p).first().click();
  const name = offered[0].replace('.localhost', '');
  assert.equal(await nameBox(p).inputValue(), name, 'tapping an idea fills the box');
  await p.getByText('✓ Free', { exact: true }).waitFor();
  await p.screenshot({ path: `${SHOTS}/phone-join-free.png`, fullPage: true });
  await p.getByRole('button', { name: 'Make my board' }).click();
  await startBoard(p, name);
  await p.screenshot({ path: `${SHOTS}/phone-new-board.png` });

  // An invited board cannot invite, and shows nothing of the owner's.
  await p.getByRole('button', { name: 'Your profile', exact: true }).click();
  await p.getByRole('heading', { name: 'Devices' }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Make an invite link' }).count(), 0);

  // Its login is refused on the owner's board, also from a page there.
  const { token } = await p.evaluate(() => JSON.parse(localStorage.getItem('prfc.server.v1')));
  const status = await owner.evaluate((t) => fetch('/records', { headers: { authorization: `Bearer ${t}` } }).then((r) => r.status), token);
  assert.equal(status, 401);
  expectRefused(401);
  assert.deepEqual(problems, []);
});

test('a name that goes while the page is open is checked again; a used invite is refused in words', { skip }, async () => {
  const link = async () => {
    await owner.getByRole('button', { name: 'Make another' }).click();
    await owner.waitForFunction((old) => document.querySelector('.invite-link input').value !== old, invite);
    invite = await owner.getByLabel('Invite link').inputValue();
    return invite;
  };
  const [one, two] = [await link(), await link()];
  const [a, b] = [await person('first'), await person('second')];
  for (const [p, l] of [[a, one], [b, two]]) {
    await p.goto(l);
    await nameBox(p).fill('ravi');
    await p.getByText('✓ Free', { exact: true }).waitFor();
  }
  await a.getByRole('button', { name: 'Make my board' }).click();
  await a.waitForURL(`${at('ravi')}/`);
  await b.getByRole('button', { name: 'Make my board' }).click();
  await b.getByText('That name is taken.').waitFor();
  expectRefused(409);
  assert.equal(await ideas(b).count(), 5);

  // Half way through: closing and opening the address again loses nothing.
  await a.goto(at('ravi'));
  await startBoard(a, 'ravi');

  const late = await person('late');
  await late.goto(one);
  await nameBox(late).fill('someone-else');
  await late.getByRole('button', { name: 'Make my board' }).click();
  await late.getByText('This invite was already used or has run out. Ask for a new one.').waitFor();
  expectRefused(403);

  // A stranger at a board's address can only bring that board here, not set one up.
  const other = await person('stranger', VIEWPORTS.phone);
  await other.goto(at('ravi'));
  await other.getByRole('heading', { name: 'Bring my board here' }).waitFor();
  assert.equal(await other.getByRole('button', { name: 'Create my board' }).count(), 0);
  assert.deepEqual(await check('phone stranger', other), []);

  // An address nobody has: a plain page, not a board.
  const res = await other.goto(at('nobody-here'));
  assert.equal(res.status(), 404);
  await other.getByRole('heading', { name: 'Nothing here' }).waitFor();
  expectRefused(404);
  assert.deepEqual(problems, []);
});

async function onTop(locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit === el || el.contains(hit);
  });
}

/** No sideways scrolling, nothing past the edge, touch targets ≥ 44 px, text ≥ 14 px. */
async function check(where, p) {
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
