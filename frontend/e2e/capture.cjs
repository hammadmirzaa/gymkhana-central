// Takes the before (old software :3000) and after (new software :3100) screenshots for the presentation.
// Uses a throw-away super-admin login that is deleted at the end. Run: node e2e/capture.cjs
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, PASSWORD } = require('./db.cjs');

const OUT = path.resolve(__dirname, '../../docs/deck/shots');
fs.mkdirSync(OUT, { recursive: true });
const OLD = 'http://localhost:3000', NEW = 'http://localhost:3100';
const VP = { width: 1440, height: 900 };

// [file name, old path, new path]
const PAIRS = [
  ['home', '/', '/'],
  ['bank', '/define/bank', '/setup/banks'],
  ['profession', '/define/profession', '/setup/professions'],
  ['membertype', '/transaction/membertype', '/setup/member-types'],
  ['facility', '/define/facility', '/setup/facilities'],
  ['facility-details', '/define/facility-details', '/setup/facility-rates'],
  ['affiliated', '/define/affiliated-clubs', '/setup/affiliated-clubs'],
  ['menu-category', '/define/menu-category', '/setup/menu-categories'],
  ['menu-item', '/define/menu-item', '/setup/menu-items'],
  ['hall', '/define/hall', '/setup/halls'],
  ['table', '/define/table', '/setup/tables'],
  ['department', '/define/department', '/setup/departments'],
  ['cancel-reason', '/define/cancel-reason', '/setup/cancel-reasons'],
  ['appsettings', '/settings/app-setting-group', '/setup/application-types'],
  ['users', '/settings/user', '/settings/users'],
  ['roles', '/settings/roles', '/settings/roles'],
  ['rights', '/settings/rights', '/settings/rights'],
  ['password', '/settings/change-password', '/settings/password'],
  ['final-bill', '/transaction/final-bill', '/billing'],
];

async function shot(page, url, file, { wait = 1800, full = false } = {}) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(OUT, file + '.png'), fullPage: full });
    console.log('ok  ', file, '->', page.url());
  } catch (e) { console.log('FAIL', file, e.message.split('\n')[0]); }
}

(async () => {
  await cleanup();
  const u = await makeUser('deck', 1);
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    // ---------- OLD ----------
    const oc = await browser.newContext({ viewport: VP });
    const op = await oc.newPage();
    await shot(op, OLD + '/login', 'old-login');
    await op.goto(OLD + '/login');
    await op.getByPlaceholder('Email').fill(u.email);
    await op.getByPlaceholder('Enter password').fill(PASSWORD);
    await op.screenshot({ path: path.join(OUT, 'old-login-filled.png') });
    await op.getByRole('button', { name: 'Continue' }).click();
    await op.waitForURL((x) => !x.pathname.includes('login'), { timeout: 40000 }).catch(() => {}); await op.waitForTimeout(2000);
    console.log('old after login ->', op.url());
    for (const [n, o] of PAIRS) await shot(op, OLD + o, 'old-' + n, { wait: 6000 });
    await shot(op, OLD + '/this-page-does-not-exist', 'old-404');
    await oc.close();

    // ---------- NEW ----------
    const nc = await browser.newContext({ viewport: VP });
    const np = await nc.newPage();
    await shot(np, NEW + '/login', 'new-login');
    await np.getByLabel('Email').fill(u.email);
    await np.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await np.screenshot({ path: path.join(OUT, 'new-login-filled.png') });
    await np.getByRole('button', { name: 'Sign in' }).click();
    await np.getByTestId('whoami').waitFor();
    for (const [n, , nw] of PAIRS) await shot(np, NEW + nw, 'new-' + n);
    await shot(np, NEW + '/this-page-does-not-exist', 'new-404');
    await nc.close();
  } finally {
    await browser.close();
    await cleanup();
    await close();
  }
})();
