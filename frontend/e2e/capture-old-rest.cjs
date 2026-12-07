// Re-takes the OLD screens waiting until the table rows have actually loaded (the old dashboard is slow to fill its lists).
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, PASSWORD } = require('./db.cjs');
const OUT = path.resolve(__dirname, '../../docs/deck/shots');
const PAGES = [
  ['old-home', '/'], ['old-bank', '/define/bank'], ['old-profession', '/define/profession'], ['old-membertype', '/transaction/membertype'],
  ['old-facility', '/define/facility'], ['old-facility-details', '/define/facility-details'], ['old-affiliated', '/define/affiliated-clubs'],
  ['old-menu-category', '/define/menu-category'], ['old-menu-item', '/define/menu-item'], ['old-hall', '/define/hall'], ['old-table', '/define/table'],
  ['old-department', '/define/department'], ['old-cancel-reason', '/define/cancel-reason'], ['old-appsettings', '/settings/app-setting-group'],
  ['old-users', '/settings/user'], ['old-roles', '/settings/roles'], ['old-rights', '/settings/rights'], ['old-password', '/settings/change-password'],
  ['old-final-bill', '/transaction/final-bill'],
];
(async () => {
  await cleanup();
  const u = await makeUser('deck', 1);
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.goto('http://localhost:3000/login', { timeout: 90000 }); await p.waitForTimeout(6000);
    await p.getByPlaceholder('Email').fill(u.email);
    await p.getByPlaceholder('Enter password').fill(PASSWORD);
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL((x) => !x.pathname.includes('login'), { timeout: 40000 });
    for (const [f, url] of PAGES) {
      await p.goto('http://localhost:3000' + url, { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('tbody tr', { timeout: 25000 }).catch(() => {});
      await p.waitForTimeout(2500);
      await p.screenshot({ path: path.join(OUT, f + '.png') });
      console.log('ok', f, 'rows=' + (await p.locator('tbody tr').count()));
    }
  } finally { await b.close(); await cleanup(); await close(); }
})();
