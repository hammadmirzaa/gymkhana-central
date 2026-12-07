// Screens of states (errors, validation, empty, loading, confirm) for the presentation. Read-only: nothing is saved or deleted.
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, PASSWORD } = require('./db.cjs');
const OUT = path.resolve(__dirname, '../../docs/deck/shots');
const NEW = 'http://localhost:3100', OLD = 'http://localhost:3000';
const VP = { width: 1440, height: 900 };
const snap = async (p, f) => { await p.screenshot({ path: path.join(OUT, f + '.png') }); console.log('ok', f); };
const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); } };

async function newSignIn(p, email, pw = PASSWORD) {
  await p.goto(NEW + '/login');
  await p.getByLabel('Email').fill(email);
  await p.getByLabel('Password', { exact: true }).fill(pw);
  await p.getByRole('button', { name: 'Sign in' }).click();
}

(async () => {
  await cleanup();
  const su = await makeUser('deck', 1);
  const staff = await makeUser('staff', 1004);
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    // ---- NEW: sign-in states
    let c = await b.newContext({ viewport: VP }); let p = await c.newPage();
    await step('new-login-empty', async () => { await p.goto(NEW + '/login'); await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForTimeout(500); await snap(p, 'new-login-empty'); });
    await step('new-login-wrong', async () => { await newSignIn(p, su.email, 'wrong-password'); await p.waitForTimeout(1500); await snap(p, 'new-login-wrong'); });
    await step('new-login-offline', async () => {
      await p.route('**/api/Auth/dashboard-login', (r) => r.abort());
      await newSignIn(p, su.email); await p.waitForTimeout(1500); await snap(p, 'new-login-offline'); await p.unroute('**/api/Auth/dashboard-login');
    });
    await step('new-expired', async () => { await p.goto(NEW + '/login?expired=1'); await p.waitForTimeout(800); await snap(p, 'new-login-expired'); });
    await c.close();

    // ---- NEW: signed in as super admin
    c = await b.newContext({ viewport: VP }); p = await c.newPage();
    await newSignIn(p, su.email); await p.getByTestId('whoami').waitFor();
    await step('new-skeleton', async () => {
      await p.route('**/api/ManageBanks/**', async (r) => { await new Promise((x) => setTimeout(x, 4000)); await r.continue(); });
      await p.goto(NEW + '/setup/banks'); await p.waitForTimeout(900); await snap(p, 'new-banks-loading');
      await p.waitForTimeout(4500); await p.unroute('**/api/ManageBanks/**');
    });
    await step('new-error', async () => {
      await p.route('**/api/ManageBanks/**', (r) => r.abort());
      await p.goto(NEW + '/setup/banks'); await p.waitForTimeout(2500); await snap(p, 'new-banks-error'); await p.unroute('**/api/ManageBanks/**');
    });
    await p.goto(NEW + '/setup/banks'); await p.waitForTimeout(2000);
    await step('new-add-modal', async () => { await p.getByRole('button', { name: /^Add bank/i }).click(); await p.waitForTimeout(500); await snap(p, 'new-banks-add'); });
    await step('new-validation', async () => { await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(500); await snap(p, 'new-banks-validation'); await p.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); });
    await step('new-search-empty', async () => { await p.getByLabel('Search banks').fill('zzz-no-such-thing-zzz'); await p.waitForTimeout(500); await snap(p, 'new-banks-nomatch'); await p.getByLabel('Search banks').fill(''); });
    await step('new-delete-confirm', async () => { await p.getByRole('button', { name: /^Delete / }).first().click(); await p.waitForTimeout(500); await snap(p, 'new-banks-confirm'); await p.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); });
    await step('new-edit', async () => { await p.getByRole('button', { name: /^Edit / }).first().click(); await p.waitForTimeout(500); await snap(p, 'new-banks-edit'); await p.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); });
    await step('new-billing-nov', async () => { await p.goto(NEW + '/billing'); await p.waitForTimeout(1500); await p.getByLabel('Month').selectOption('11'); await p.waitForTimeout(1200); await snap(p, 'new-billing-nov'); });
    await step('new-billing-check', async () => { await p.getByRole('button', { name: /Check opening balances for November 2026/ }).click(); await p.waitForTimeout(3500); await snap(p, 'new-billing-check'); });
    await step('new-access', async () => { await p.goto(NEW + '/settings/access'); await p.waitForTimeout(2000); await snap(p, 'new-access'); });
    await step('new-menu-items-recipe', async () => {
      await p.goto(NEW + '/setup/menu-items'); await p.waitForTimeout(2500);
      const btn = p.getByRole('button', { name: /recipe/i }).first();
      if (await btn.count()) { await btn.click(); await p.waitForTimeout(2500); }
      await snap(p, 'new-menu-recipe');
    });
    await step('new-facility-rates', async () => { await p.goto(NEW + '/setup/facility-rates'); await p.waitForTimeout(2500); await snap(p, 'new-facility-rates-full'); });
    await c.close();

    // ---- NEW: staff with no rights
    c = await b.newContext({ viewport: VP }); p = await c.newPage();
    await newSignIn(p, staff.email); await p.getByTestId('whoami').waitFor();
    await step('new-staff-home', async () => { await p.waitForTimeout(800); await snap(p, 'new-staff-home'); });
    await step('new-staff-direct', async () => { await p.goto(NEW + '/setup/banks'); await p.waitForTimeout(2000); await snap(p, 'new-staff-direct'); });
    await c.close();

    // ---- OLD: same situations
    c = await b.newContext({ viewport: VP }); p = await c.newPage();
    await step('old-login-wrong', async () => {
      await p.goto(OLD + '/login', { timeout: 90000 }); await p.waitForTimeout(5000);
      await p.getByPlaceholder('Email').fill(su.email); await p.getByPlaceholder('Enter password').fill('wrong-password');
      await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForTimeout(3500); await snap(p, 'old-login-wrong');
    });
    await step('old-login-empty', async () => {
      await p.goto(OLD + '/login'); await p.waitForTimeout(3000);
      await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForTimeout(1200); await snap(p, 'old-login-empty');
    });
    await p.goto(OLD + '/login'); await p.waitForTimeout(3000);
    await p.getByPlaceholder('Email').fill(su.email); await p.getByPlaceholder('Enter password').fill(PASSWORD);
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL((x) => !x.pathname.includes('login'), { timeout: 40000 });
    await p.goto(OLD + '/define/bank', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('tbody tr', { timeout: 25000 }).catch(() => {}); await p.waitForTimeout(2000);
    await step('old-add-modal', async () => { await p.getByRole('button', { name: 'Add Bank' }).click(); await p.waitForTimeout(800); await snap(p, 'old-banks-add'); });
    await step('old-validation', async () => {
      const save = p.getByRole('dialog').getByRole('button', { name: /save|submit|add|create/i }).last();
      await save.click(); await p.waitForTimeout(1200); await snap(p, 'old-banks-validation');
      await p.keyboard.press('Escape');
    });
    await step('old-delete', async () => {
      await p.goto(OLD + '/define/bank', { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('tbody tr', { timeout: 25000 }).catch(() => {}); await p.waitForTimeout(1500);
      await p.locator('tbody tr').first().locator('button').last().click(); await p.waitForTimeout(800); await snap(p, 'old-banks-delete');
    });
    await c.close();
  } finally { await b.close(); await cleanup(); await close(); }
})();
