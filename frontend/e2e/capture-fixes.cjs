// Re-takes two screenshots: the old sign-in page once its animation has settled, and the new Access rights screen with a role chosen.
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, PASSWORD } = require('./db.cjs');
const OUT = path.resolve(__dirname, '../../docs/deck/shots');
(async () => {
  await cleanup();
  const u = await makeUser('deck', 1);
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    let p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.goto('http://localhost:3000/login', { timeout: 90000 });
    await p.waitForTimeout(9000);
    await p.getByPlaceholder('Email').fill(u.email);
    await p.getByPlaceholder('Enter password').fill(PASSWORD);
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(OUT, 'old-login-filled.png') });
    console.log('ok old-login-filled');

    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.goto('http://localhost:3100/login');
    await p.getByLabel('Email').fill(u.email);
    await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByTestId('whoami').waitFor();
    await p.goto('http://localhost:3100/settings/access');
    await p.waitForTimeout(2000);
    const sel = p.locator('select').first();
    const opts = await sel.locator('option').allTextContents();
    console.log('options:', opts.slice(0, 6));
    await sel.selectOption({ index: 1 });
    await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(OUT, 'new-access.png') });
    console.log('ok new-access');
  } finally { await b.close(); await cleanup(); await close(); }
})();
