import { expect, test, type Page } from '@playwright/test';
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');

const TAG = `Pw${Date.now() % 1000000}`;
let superU: { id: number; email: string }, staffU: { id: number; email: string };

test.beforeAll(async () => {
  await cleanup();
  superU = await makeUser('setupsuper', 1);
  staffU = await makeUser('setupstaff', 1004);
});
test.afterAll(async () => {
  const like = `${TAG}%`;
  for (const q of [
    'DELETE FROM banks WHERE bank_name LIKE @l', 'DELETE FROM member_types WHERE member_description LIKE @l', 'DELETE FROM Professions WHERE Name LIKE @l',
    'DELETE FROM AffiliatedClub WHERE Name LIKE @l', 'DELETE FROM ApplicationTypes WHERE ApplicationName LIKE @l', 'DELETE FROM facilities WHERE facility_description LIKE @l',
    'DELETE FROM tblFacilitySegmentDetails WHERE FacilityCode IN (SELECT FacilityCode FROM tblFacilitySegmentMasters WHERE FacilityDescription LIKE @l)',
    'DELETE FROM tblFacilitySegmentMasters WHERE FacilityDescription LIKE @l',
    'DELETE FROM [Hotel].dbo.CancelReasons WHERE ReasonDescription LIKE @l', 'DELETE FROM [Hotel].dbo.Hall WHERE Hall LIKE @l', 'DELETE FROM [Hotel].dbo.TableNo WHERE TableNo LIKE @l',
    'DELETE FROM [Hotel].dbo.MCate WHERE MCate LIKE @l', 'DELETE FROM [GeneralStore].dbo.Department WHERE DName LIKE @l',
    'DELETE FROM [Hotel].dbo.ItemDetail1 WHERE Code IN (SELECT Code FROM [Hotel].dbo.Item WHERE Name LIKE @l)', 'DELETE FROM [Hotel].dbo.Item WHERE Name LIKE @l',
    "DELETE FROM TblLogs WHERE TableId IN (9,10,11,12) AND LogDescription LIKE '%\"By\":%'",
  ]) await sql(q, { l: like }).catch(() => {});
  await cleanup(); await close();
});

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('whoami')).toBeVisible();
}
const dialog = (page: Page) => page.getByRole('dialog');
const dlgAlert = (page: Page) => dialog(page).locator('[role=alert]');

test.describe('Setup menu', () => {
  test('Super Admin sees every setup screen in the sidebar; a role with no rights sees none', async ({ page, browser }) => {
    await signIn(page, superU.email);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const l of ['Member types', 'Professions', 'Banks', 'Facilities', 'Facility rates', 'Affiliated clubs', 'Menu categories', 'Menu items', 'Halls', 'Tables', 'Departments', 'Cancel reasons', 'Application types'])
      await expect(nav.getByRole('link', { name: l, exact: true }), l).toBeVisible();
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await signIn(p2, staffU.email);
    await expect(p2.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Banks' })).toHaveCount(0);
    await p2.goto('/setup/banks');
    await expect(p2.locator('[role=alert]:not(#__next-route-announcer__)')).toContainText(/permission/i);
    await ctx.close();
  });

  test('unknown setup page shows the on-brand 404', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/setup/not-a-real-list');
    await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  });
});

// One cycle per simple master: validation -> create -> prefilled edit -> cancelled delete -> real delete.
const KINDS: { kind: string; title: string; singular: string; fill: (p: Page) => Promise<void>; badFirst?: (p: Page) => Promise<string> }[] = [
  { kind: 'banks', title: 'Banks', singular: 'bank', fill: async (p) => { await p.getByLabel('Bank name').fill(TAG + 'B'); await p.getByLabel('GL code').fill('99-99-9999'); } },
  { kind: 'member-types', title: 'Member types', singular: 'member type', fill: async (p) => { await p.getByLabel('Description').fill(TAG + 'M'); } },
  { kind: 'professions', title: 'Professions', singular: 'profession', fill: async (p) => { await p.getByLabel('Profession', { exact: true }).fill(TAG + 'P'); } },
  { kind: 'cancel-reasons', title: 'Cancel reasons', singular: 'cancel reason', fill: async (p) => { await p.getByLabel('Reason', { exact: true }).fill(TAG + 'R'); } },
  { kind: 'affiliated-clubs', title: 'Affiliated clubs', singular: 'club', fill: async (p) => { await p.getByLabel('Club name').fill(TAG + 'C'); await p.getByLabel('City').fill('Lahore'); } },
  { kind: 'halls', title: 'Halls', singular: 'hall', fill: async (p) => { await p.getByLabel('Hall name').fill(TAG + 'H'); await p.getByLabel('Display order').fill('90'); } },
  { kind: 'tables', title: 'Tables', singular: 'table', fill: async (p) => { await p.getByLabel('Table name').fill(TAG + 'T'); await p.getByLabel('Hall').selectOption({ index: 1 }); await p.getByLabel('Seats').fill('4'); } },
  { kind: 'departments', title: 'Departments', singular: 'department', fill: async (p) => { await p.getByLabel('Department name').fill(TAG + 'D'); } },
  { kind: 'facilities', title: 'Facilities', singular: 'facility', fill: async (p) => { await p.getByLabel('Facility name').fill(TAG + 'F'); await p.getByLabel('Category').selectOption({ label: 'Gym' }); } },
  { kind: 'menu-categories', title: 'Menu categories', singular: 'category', fill: async (p) => { await p.getByLabel('Category name').fill(TAG + 'K'); } },
  { kind: 'application-types', title: 'Application types', singular: 'application type', fill: async (p) => { await p.getByLabel('Name').fill(TAG + 'A'); } },
];

for (const k of KINDS) {
  test(`${k.title}: loads, validates, adds, edits, deletes`, async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto(`/setup/${k.kind}`);
    await expect(page.getByRole('heading', { name: k.title, exact: true })).toBeVisible();
    // the list loads (table or the empty state), never an error
    await expect(page.getByRole('table').or(page.getByText(/yet$/))).toBeVisible();
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toHaveCount(0);
    // search with no match -> friendly empty state
    await page.getByLabel(`Search ${k.title.toLowerCase()}`).fill('zzz-no-such-thing-zzz');
    await expect(page.getByText('Nothing matches your search')).toBeVisible();
    await page.getByLabel(`Search ${k.title.toLowerCase()}`).fill('');

    // empty form is refused with messages, nothing is sent
    let posts = 0;
    page.on('request', (r) => r.method() !== 'GET' && r.url().includes('/api/') && posts++);
    await page.getByRole('button', { name: new RegExp(`^Add ${k.singular}`, 'i') }).click();
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(dlgAlert(page).first()).toBeVisible();
    expect(posts).toBe(0);

    await k.fill(page);
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/ saved\.$/)).toBeVisible();
    await page.getByLabel(`Search ${k.title.toLowerCase()}`).fill(TAG);
    const row = page.getByRole('row', { name: new RegExp(TAG) });
    await expect(row).toBeVisible();

    // edit opens pre-filled, then cancel
    await row.getByRole('button', { name: new RegExp(`^Edit ${TAG}`) }).click();
    await expect(dialog(page).locator('input[type=text], input:not([type])').first()).toHaveValue(new RegExp(TAG));
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    // delete: cancel keeps it, confirm removes it
    await row.getByRole('button', { name: new RegExp(`^Delete ${TAG}`) }).click();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: new RegExp(`^Delete ${TAG}`) }).click();
    await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText(/ deleted\.$/)).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(TAG) })).toHaveCount(0);
  });
}

test.describe('Field checks', () => {
  test('affiliated club: bad email is refused; bank and hall numbers are checked', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/setup/affiliated-clubs');
    await page.getByRole('button', { name: /^Add club/i }).click();
    await page.getByLabel('Club name').fill(TAG + 'Z');
    await page.getByLabel('Email').fill('not-an-email');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Enter a valid email address')).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    await page.goto('/setup/halls');
    await page.getByRole('button', { name: /^Add hall/i }).click();
    await page.getByLabel('Hall name').fill(TAG + 'Y');
    await page.getByLabel('Display order').fill('0');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Display order cannot be below 1')).toBeVisible();
  });

  test('duplicate names are explained', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/setup/professions');
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: /^Add profession/i }).click();
      await page.getByLabel('Profession', { exact: true }).fill(TAG + 'Dup');
      await dialog(page).getByRole('button', { name: 'Save' }).click();
      if (i === 0) await expect(page.getByText('Profession saved.')).toBeVisible();
    }
    await expect(dlgAlert(page)).toContainText('already exists');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await sql('DELETE FROM Professions WHERE Name LIKE @l', { l: TAG + 'Dup%' });
  });
});

test.describe('Facility rates', () => {
  test('add with member-type rates, validations, reopen shows the rates, edit, delete', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/setup/facility-rates');
    await expect(page.getByRole('heading', { name: 'Facility rates' })).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByRole('button', { name: /^Add facility rate/ }).click();
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Choose the facility this rate belongs to')).toBeVisible();
    await page.getByLabel('Facility', { exact: true }).selectOption({ index: 1 });
    await page.getByLabel('Rate name').fill(TAG + 'Rate');
    await page.getByLabel('Default rate (Rs.)').fill('-5');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Rate must be a number, 0 or more')).toBeVisible();
    await page.getByLabel('Default rate (Rs.)').fill('500');
    await page.getByRole('button', { name: 'Add a member type rate' }).click();
    await page.getByRole('button', { name: 'Add a member type rate' }).click();
    await page.getByLabel('Member type 1').selectOption({ index: 1 });
    await page.getByLabel('Member rate 1').fill('400');
    await page.getByLabel('Member type 2').selectOption({ index: 1 });
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('This member type is already in the list')).toBeVisible();
    await page.getByLabel('Member type 2').selectOption({ index: 2 });
    await page.getByLabel('Guest rate 2').fill('900');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Facility rate saved.')).toBeVisible();

    await page.getByLabel('Search facility rates').fill(TAG);
    const row = page.getByRole('row', { name: new RegExp(TAG) });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /^Edit/ }).click();
    await expect(page.getByLabel('Member rate 1')).toHaveValue('400'); // lines were loaded
    await expect(page.getByLabel('Guest rate 2')).toHaveValue('900');
    await page.getByRole('button', { name: 'Remove rate 2' }).click();
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Facility rate saved.')).toBeVisible();
    const code = (await sql('SELECT FacilityCode c FROM tblFacilitySegmentMasters WHERE FacilityDescription LIKE @l', { l: TAG + '%' }))[0].c;
    expect((await sql('SELECT COUNT(*) n FROM tblFacilitySegmentDetails WHERE FacilityCode=@c AND is_deleted=0', { c: code }))[0].n).toBe(1);

    await page.getByRole('row', { name: new RegExp(TAG) }).getByRole('button', { name: /^Delete/ }).click();
    await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Facility rate deleted.')).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(TAG) })).toHaveCount(0);
  });
});

test.describe('Menu items and recipes', () => {
  test('add an item, build its recipe, then remove both', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/setup/menu-items');
    await expect(page.getByRole('heading', { name: 'Menu items' })).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible({ timeout: 30000 });
    await page.getByRole('button', { name: /^Add menu item/ }).click();
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Item name is required')).toBeVisible();
    await expect(page.getByText('Menu must be 1 or more')).toBeVisible();
    const code = 98000 + (Date.now() % 900);
    await page.getByLabel('Menu no.').fill('4');
    await page.getByLabel('Item code').fill(String(code));
    await page.getByLabel('Item name').fill(TAG + ' Dish');
    await page.getByLabel('Category').selectOption({ index: 1 });
    await page.getByLabel('Full price (Rs.)').fill('-1');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Full price cannot be negative')).toBeVisible();
    await page.getByLabel('Full price (Rs.)').fill('650');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Menu item saved.')).toBeVisible();

    await page.getByLabel('Search menu items').fill(TAG);
    const row = page.getByRole('row', { name: new RegExp(TAG) });
    await expect(row).toContainText('650');
    await row.getByRole('button', { name: /^Recipe for/ }).click();
    await expect(dialog(page).getByText('No ingredients yet.')).toBeVisible({ timeout: 30000 });
    await dialog(page).getByRole('button', { name: 'Add ingredient' }).click();
    await dialog(page).getByRole('button', { name: 'Save recipe' }).click();
    await expect(dialog(page).getByText('Choose the ingredient')).toBeVisible();
    await page.getByLabel('Ingredient 1', { exact: true }).selectOption({ index: 1 });
    await page.getByLabel('Full amount 1').fill('-2');
    await dialog(page).getByRole('button', { name: 'Save recipe' }).click();
    await expect(dialog(page).getByText('Amounts must be numbers, 0 or more')).toBeVisible();
    await page.getByLabel('Full amount 1').fill('2.5');
    await dialog(page).getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByText('Recipe saved.')).toBeVisible();
    expect((await sql('SELECT COUNT(*) n FROM [Hotel].dbo.ItemDetail1 WHERE Code=@c AND Menuid=4', { c: code }))[0].n).toBe(1);

    // reopening shows the saved ingredient and amount
    await page.getByRole('row', { name: new RegExp(TAG) }).getByRole('button', { name: /^Recipe for/ }).click();
    await expect(page.getByLabel('Full amount 1')).toHaveValue('2.5', { timeout: 30000 });
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('row', { name: new RegExp(TAG) }).getByRole('button', { name: /^Delete/ }).click();
    await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Menu item deleted.')).toBeVisible();
    await sql('DELETE FROM [Hotel].dbo.ItemDetail1 WHERE Code=@c AND Menuid=4', { c: code });
  });
});
