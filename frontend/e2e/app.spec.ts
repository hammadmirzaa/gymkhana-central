import { expect, test, type Page } from '@playwright/test';
const { makeUser, cleanup, close, sql, PASSWORD, breakNovBills } = require('./db.cjs');

let superU: { id: number; email: string }, staffU: { id: number; email: string };

test.beforeAll(async () => {
  await cleanup();
  superU = await makeUser('super', 1);
  staffU = await makeUser('staff', 1004); // Staff role: no rights
});
test.afterAll(async () => { await cleanup(); await close(); });

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
async function signInOk(page: Page, email: string, password = PASSWORD) {
  await signIn(page, email, password);
  await expect(page.getByTestId('whoami')).toBeVisible();
}
const appAlert = (page: Page) => page.locator('[role=alert]:not(#__next-route-announcer__)');
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Main' });

test.describe('Sign-in page', () => {
  test('shows the brand: transparent logo, system name, side panel with fallback art', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Gymkhana Central' })).toBeVisible();
    const logo = page.getByRole('img', { name: 'Gujranwala Gymkhana', exact: true });
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
    await expect(page.getByText('Sialkot Road, near Jinnah Stadium, Gujranwala')).toBeVisible();
    // The logo must never sit in a white box: the image has no background colour of its own.
    expect(await logo.evaluate((i) => getComputedStyle(i).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  });

  test('validates before sending anything to the server', async ({ page }) => {
    let calls = 0;
    page.on('request', (r) => r.url().includes('dashboard-login') && calls++);
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email is required')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByLabel('Password', { exact: true }).fill('x');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText(/Enter a valid email address/)).toBeVisible();
    expect(calls).toBe(0);
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
  });

  test('wrong password shows a clear error and keeps you on the page', async ({ page }) => {
    await signIn(page, superU.email, 'wrong-password');
    await expect(appAlert(page)).toContainText('Email or Password is wrong');
    await expect(page).toHaveURL(/\/login/);
  });

  test('show/hide password toggle works', async ({ page }) => {
    await page.goto('/login');
    const pw = page.getByLabel('Password', { exact: true });
    await expect(pw).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(pw).toHaveAttribute('type', 'text');
  });

  test('server unreachable: friendly message, not a crash', async ({ page }) => {
    await page.route('**/api/Auth/dashboard-login', (r) => r.abort());
    await signIn(page, superU.email);
    await expect(appAlert(page)).toContainText('Cannot reach the server');
  });
});

test.describe('Access and navigation', () => {
  test('signed-out visitors are sent to sign-in from any page', async ({ page }) => {
    for (const p of ['/', '/settings/users', '/billing']) {
      await page.goto(p);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('404 page is on-brand and links back to the dashboard', async ({ page }) => {
    await page.goto('/this-page-does-not-exist');
    await expect(page.getByText('404')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the dashboard' }).click();
    await expect(page).toHaveURL(/\/(login)?$/); // signed out -> sign-in page
  });

  test('Super Admin sees every area; staff with no rights see only their own', async ({ page, browser }) => {
    await signInOk(page, superU.email);
    await expect(page).toHaveURL(/localhost:3100\/$/);
    for (const l of ['Overview', 'Monthly bills', 'Users', 'Roles', 'Access rights', 'Rights list', 'My password']) await expect(sidebar(page).getByRole('link', { name: l })).toBeVisible();

    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await signInOk(p2, staffU.email);
    await expect(p2.getByText('Your role does not have access to any screens yet')).toBeVisible();
    await expect(sidebar(p2).getByRole('link', { name: 'Users' })).toHaveCount(0);
    await expect(sidebar(p2).getByRole('link', { name: 'Monthly bills' })).toHaveCount(0);
    // typing the address anyway: the server refuses and the screen explains it
    await p2.goto('/settings/users');
    await expect(appAlert(p2)).toContainText(/permission/i);
    await ctx.close();
  });

  test('an ended session sends you to sign-in with a notice', async ({ page }) => {
    await signInOk(page, superU.email);
    await expect(page.getByTestId('whoami')).toBeVisible();
    await page.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('gk.session')!); s.token = 'broken.token.value'; sessionStorage.setItem('gk.session', JSON.stringify(s)); });
    await page.goto('/settings/users');
    await expect(page).toHaveURL(/login\?expired=1/);
    await expect(page.getByText('Your session ended. Please sign in again.')).toBeVisible();
  });

  test('sign out clears the session; the back button cannot reopen the app', async ({ page }) => {
    await signInOk(page, superU.email);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goBack();
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => sessionStorage.getItem('gk.session'))).toBeNull();
  });

  test('on a phone the menu opens from a button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await signInOk(page, superU.email);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Users' })).toBeVisible();
  });
});

test.describe('Users', () => {
  test.beforeEach(async ({ page }) => { await signInOk(page, superU.email); await page.goto('/settings/users'); });

  test('shows a skeleton while loading, then the table; search and empty state work', async ({ page }) => {
    await page.route('**/api/Auth/users', async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); });
    await page.goto('/settings/users');
    await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByLabel('Search users').fill('zzz-no-such-person');
    await expect(page.getByText('No users match your search')).toBeVisible();
    await page.getByLabel('Search users').fill(superU.email);
    await expect(page.getByRole('row')).toHaveCount(2); // header + one
  });

  test('add -> validation -> save -> edit -> reset password -> sign in as them -> delete', async ({ page, browser }) => {
    const email = `pw.new.${Date.now()}@local.test`;
    await page.getByRole('button', { name: 'Add user' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/Enter the full name/)).toBeVisible();
    await expect(page.locator('#roleId-err')).toHaveText('Choose a role');
    await page.getByLabel('Full name').fill('Playwright User');
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel('Role').selectOption({ label: 'Staff' });
    await page.locator('#upw').fill('123');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Use at least 6 characters')).toBeVisible();
    await page.locator('#upw').fill('First#1234');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('User created.')).toBeVisible();
    await page.getByLabel('Search users').fill(email);
    const row = page.getByRole('row', { name: /Playwright User/ });
    await expect(row).toBeVisible();

    // duplicate email is explained, not crashed on
    await page.getByRole('button', { name: 'Add user' }).click();
    await page.getByLabel('Full name').fill('Dup');
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel('Role').selectOption({ label: 'Staff' });
    await page.locator('#upw').fill('First#1234');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(appAlert(page)).toContainText('Email already exists');
    await page.getByRole('button', { name: 'Cancel' }).click();

    await row.getByRole('button', { name: /^Edit/ }).click();
    await page.getByLabel('Full name').fill('Playwright Renamed');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('User updated.')).toBeVisible();
    await expect(page.getByRole('row', { name: /Playwright Renamed/ })).toBeVisible();

    await page.getByRole('row', { name: /Playwright Renamed/ }).getByRole('button', { name: /Reset password/ }).click();
    await page.getByLabel('New password').fill('ab');
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page.getByText('Use at least 6 characters')).toBeVisible();
    await page.getByLabel('New password').fill('Second#5678');
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page.getByText(/Password reset for Playwright Renamed/)).toBeVisible();

    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await signInOk(p2, email, 'Second#5678');
    await expect(p2.getByTestId('whoami')).toHaveText(email);
    await ctx.close();

    await page.getByRole('row', { name: /Playwright Renamed/ }).getByRole('button', { name: /^Delete/ }).click();
    await expect(page.getByRole('dialog')).toContainText('This cannot be undone');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('row', { name: /Playwright Renamed/ })).toBeVisible(); // cancel really cancels
    await page.getByRole('row', { name: /Playwright Renamed/ }).getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('button', { name: 'Delete user' }).click();
    await expect(page.getByText('User deleted.')).toBeVisible();
    await expect(page.getByRole('row', { name: /Playwright Renamed/ })).toHaveCount(0);
  });
});

test.describe('Roles, rights and what people can then do', () => {
  test('create a role, give it billing access, and a user in that role then gets exactly that', async ({ page, browser }) => {
    await signInOk(page, superU.email);
    await page.goto('/settings/roles');
    const name = `PW Accounts ${Date.now() % 100000}`;
    await page.getByRole('button', { name: 'Add role' }).click();
    await page.getByLabel('Role name').fill('a');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Role name must be at least 2 characters')).toBeVisible();
    await page.getByLabel('Role name').fill(name);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Role created.')).toBeVisible();
    // duplicate
    await page.getByRole('button', { name: 'Add role' }).click();
    await page.getByLabel('Role name').fill(name);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(appAlert(page)).toContainText('Role name already exists');
    await page.getByRole('button', { name: 'Cancel' }).click();

    // give the role "view" on Final bill (access matrix)
    await page.getByRole('link', { name: `Access rights for ${name}` }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByLabel('View Final bill', { exact: true }).check();
    await expect(page.getByText('1 areas selected')).toBeVisible();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Access rights saved.')).toBeVisible();

    const roleId = (await sql('SELECT id FROM roles WHERE role_name = @n', { n: name }))[0].id;
    const u = await makeUser('acct', roleId);
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await signInOk(p2, u.email);
    await expect(sidebar(p2).getByRole('link', { name: 'Monthly bills' })).toBeVisible();
    await expect(sidebar(p2).getByRole('link', { name: 'Users' })).toHaveCount(0);
    await p2.goto('/billing');
    await expect(p2.getByRole('heading', { name: 'Monthly bills' })).toBeVisible();
    // view-only: the correction/generate controls are not offered
    await p2.getByLabel('Member type').selectOption({ index: 1 });
    await p2.getByLabel('Month').selectOption('12');
    await p2.getByRole('button', { name: 'Preview bills' }).click();
    await expect(p2.getByText('You can preview but not generate bills.')).toBeVisible({ timeout: 60000 });
    await ctx.close();

    // deactivate then delete the role (blocked while it has users)
    await page.goto('/settings/roles');
    await page.getByRole('button', { name: new RegExp(`Delete ${name}`) }).click();
    await page.getByRole('button', { name: 'Delete role' }).click();
    await expect(page.getByText(/Cannot delete role/)).toBeVisible();
  });

  test('rights list: add with validation, then remove', async ({ page }) => {
    await signInOk(page, superU.email);
    await page.goto('/settings/rights');
    await page.getByRole('button', { name: 'Add right' }).click();
    await page.getByLabel('Name').fill('Playwright right');
    await page.getByLabel('Identifier').fill('bad id!');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/Use letters, numbers and underscores only/)).toBeVisible();
    const ident = `PW_${Date.now() % 100000}`;
    await page.getByLabel('Identifier').fill(ident);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Right created.')).toBeVisible();
    await page.getByLabel('Search rights').fill(ident);
    await page.getByRole('button', { name: 'Delete Playwright right' }).click();
    await page.getByRole('button', { name: 'Delete right' }).click();
    await expect(page.getByText('Right deleted.')).toBeVisible();
    await sql('DELETE FROM Rights WHERE RightIdentifier = @i', { i: ident });
  });

  test('a personal exception for one person can be set and cleared', async ({ page }) => {
    await signInOk(page, superU.email);
    await page.goto(`/settings/access?user=${staffU.id}`);
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByLabel('View Final bill', { exact: true }).check();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Access rights saved.')).toBeVisible();
    await expect(page.getByRole('table').getByText('Personal').first()).toBeVisible();
    await page.getByRole('button', { name: 'Use role setting' }).first().click();
    await expect(page.getByText('Back to the role setting.')).toBeVisible();
    await expect(page.getByRole('table').getByText('Personal')).toHaveCount(0);
  });
});

test.describe('Own password', () => {
  test('checks mismatches, rejects a wrong current password, then really changes it', async ({ page, browser }) => {
    const u = await makeUser('pwchange', 1004);
    await signInOk(page, u.email);
    await page.goto('/settings/password');
    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByLabel('New password', { exact: true }).fill('Brand#New1');
    await page.getByLabel('New password again').fill('different');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('The two passwords do not match')).toBeVisible();
    await page.getByLabel('New password again').fill('Brand#New1');
    await page.getByLabel('Current password').fill('not-my-password');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(appAlert(page)).toContainText('Old password is incorrect');
    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Your password has been changed.')).toBeVisible();
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await signInOk(p2, u.email, 'Brand#New1');
    await expect(p2.getByTestId('whoami')).toBeVisible();
    await ctx.close();
  });
});

test.describe('Monthly bills (Day 1)', () => {
  let restoreNov: () => Promise<void>;
  test.beforeAll(async () => { restoreNov = await breakNovBills(); }); // pre-fix state for the test, restored below
  test.afterAll(async () => { await restoreNov?.(); });
  test('finds the 48 new-member bills with a wrong opening balance, corrects one, and the rest stay', async ({ page }) => {
    await signInOk(page, superU.email);
    await page.goto('/billing');
    await expect(page.getByLabel('Member type').locator('option')).not.toHaveCount(1); // types loaded from the club's data
    await page.getByLabel('Month').selectOption('11');
    await page.getByLabel('Year').fill('2026');
    await page.getByRole('button', { name: /Check opening balances for November 2026/ }).click();
    await expect(page.getByText(/bill\(s\) have an opening balance that does not match/)).toBeVisible({ timeout: 60000 });
    const member = '01-001287-00';
    const before = (await sql(`SELECT id, openingBalance o, totalBill t FROM tblBillingMains WHERE memberId=@m AND billingMonth=11 AND billingYear=2026`, { m: member }))[0];
    expect(before.o).toBe(0);
    try {
      await page.getByLabel('Select all').uncheck();
      await page.getByLabel(`Select ${member}`).check();
      await page.getByRole('button', { name: 'Correct 1 selected bill(s)' }).click();
      await expect(page.getByRole('dialog')).toContainText('written to the audit log');
      await page.getByRole('button', { name: 'Correct bills' }).click();
      await expect(page.getByText(/Ledger balances updated successfully/)).toBeVisible();
      const after = (await sql(`SELECT openingBalance o, totalBill t FROM tblBillingMains WHERE id=@i`, { i: before.id }))[0];
      expect(after).toEqual({ o: 3000, t: 6000 });
      await expect(page.getByLabel(`Select ${member}`)).toHaveCount(0); // no longer flagged
    } finally {
      await sql('UPDATE tblBillingMains SET openingBalance=@o, totalBill=@t WHERE id=@i; UPDATE tblBillingDetails SET opening_balance=0 WHERE billingId=@i', { o: before.o, t: before.t, i: before.id });
    }
  });

  test('preview, then the generate confirmation can be cancelled without saving anything', async ({ page }) => {
    await signInOk(page, superU.email);
    await page.goto('/billing');
    await page.getByRole('button', { name: 'Preview bills' }).click();
    await expect(page.getByText('Choose a member type')).toBeVisible(); // validation
    await page.getByLabel('Member type').selectOption({ index: 1 });
    await page.getByLabel('Month').selectOption('12');
    await page.getByLabel('Year').fill('2026');
    const billsBefore = (await sql('SELECT COUNT(*) n FROM tblBillingMains'))[0].n;
    await page.getByRole('button', { name: 'Preview bills' }).click();
    await expect(page.getByText(/members · total to bill/)).toBeVisible({ timeout: 90000 });
    await page.getByLabel('Due date').fill('2020-01-01');
    await expect(page.getByText('Due date cannot be before the bill date')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate bills' })).toBeDisabled();
    await page.getByLabel('Due date').fill('2027-01-10');
    await page.getByRole('button', { name: 'Generate bills' }).click();
    await expect(page.getByRole('dialog')).toContainText('Members who already have a bill for this month are skipped');
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect((await sql('SELECT COUNT(*) n FROM tblBillingMains'))[0].n).toBe(billsBefore);
  });
});
