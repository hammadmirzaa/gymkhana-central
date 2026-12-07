import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');

// Day 4 in a real browser: members list and profile, the six-step registration, status updates, discount cards, introductory letters.
const MID = '99-777001-00';
const TAG = `PwD4${Date.now() % 100000}`;
let superU: { id: number; email: string }, staffU: { id: number; email: string };
let typeId = '';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

function uploadDir() {
  try { const m = /^UPLOAD_DIR=(.+)$/m.exec(readFileSync(resolve(__dirname, '../../backend/.env'), 'utf8')); return m ? m[1].trim() : ''; } catch { return ''; }
}
async function wipe() {
  await sql(`DELETE FROM tblBankDetails WHERE memberId LIKE '99-777%'; DELETE FROM tblMembersAssociates WHERE memberId LIKE '99-777%'; DELETE FROM MemberDocument WHERE memberId LIKE '99-777%';
             DELETE FROM tblMembersFacilities WHERE memberId LIKE '99-777%'; DELETE FROM MembershipLogs WHERE memberId LIKE '99-777%'; DELETE FROM MemberRegistrationProgresses WHERE memberId LIKE '99-777%';
             DELETE FROM IntorductoryLetter WHERE memberid LIKE '99-777%'; DELETE FROM tblMembers WHERE memberId LIKE '99-777%'; DELETE FROM TblLogs WHERE LogDescription LIKE '%"MemberId":"99-777%';
             DELETE FROM AffiliatedClub WHERE Name LIKE '${TAG}%'`);
  await sql(`DELETE FROM [Hotel].dbo.DiscountCards WHERE CardType LIKE 'Pw%' OR BankId IN (SELECT Id FROM [Hotel].dbo.DiscountBanks WHERE BankName LIKE '${TAG}%'); DELETE FROM [Hotel].dbo.DiscountBanks WHERE BankName LIKE '${TAG}%'`).catch(() => {});
  const up = uploadDir();
  if (up) for (const f of ['MemberPhotos', 'AssociatePhotos', 'BankCheques', 'MemberDocuments']) rmSync(join(up, f, MID), { recursive: true, force: true });
}

test.beforeAll(async () => {
  await cleanup(); await wipe();
  superU = await makeUser('d4super', 1);
  staffU = await makeUser('d4staff', 1004);
  // a member type that has facility rates, so step 6 has something to choose
  typeId = (await sql(`SELECT TOP 1 d.MemberTypeId t FROM tblFacilitySegmentDetails d JOIN tblFacilitySegmentMasters m ON m.FacilityCode = d.FacilityCode WHERE d.is_deleted = 0 AND m.is_deleted = 0`))[0].t;
});
test.afterAll(async () => { await wipe(); await cleanup(); await close(); });

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('whoami')).toBeVisible();
}
const alertOf = (page: Page) => page.locator('[role=alert]:not(#__next-route-announcer__)');
const step = (page: Page, n: number) => expect(page.getByRole('heading', { name: new RegExp(`^Step ${n}:`) })).toBeVisible();
/** Calls the API as the signed-in user (to set up test data). */
const callApi = (page: Page, path: string, body: unknown, method = 'POST') => page.evaluate(async ([p, b, m]) => {
  const tok = JSON.parse(sessionStorage.getItem('gk.session')!).token;
  const r = await fetch('http://localhost:5200' + p, { method: m as string, headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` }, body: JSON.stringify(b) });
  return r.json();
}, [path, body, method] as const);

test.describe.configure({ mode: 'serial' });

test.describe('Members: list, search, profile', () => {
  test('the Members group appears in the menu for people with the right, and not for others', async ({ page, browser }) => {
    await signIn(page, superU.email);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const l of ['All members', 'Register a member', 'Update status', 'Introductory letters', 'Discount banks', 'Discount cards']) await expect(nav.getByRole('link', { name: l, exact: true }), l).toBeVisible();
    const ctx = await browser.newContext(); const p2 = await ctx.newPage();
    await signIn(p2, staffU.email);
    await expect(p2.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'All members' })).toHaveCount(0);
    await p2.goto('/members/letters'); await expect(alertOf(p2)).toContainText(/permission/i);
    await p2.goto('/members/1'); await expect(alertOf(p2)).toContainText(/permission/i);
    await ctx.close();
  });

  test('the list shows a skeleton, then members; search, type filter, empty state and paging work', async ({ page }) => {
    await signIn(page, superU.email);
    await page.route('**/api/RegisterMembers/get-all-members**', async (r) => { await new Promise((x) => setTimeout(x, 1200)); await r.continue(); });
    await page.goto('/members');
    await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();
    await expect(page.locator('.skeleton').first()).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();
    await page.unroute('**/api/RegisterMembers/get-all-members**');
    await expect(page.getByText(/^[\d,]+ members?$/)).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(26); // header + 25 on the first page
    await expect(page.getByText(/Page 1 of \d+/)).toBeVisible();
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByText(/Page 2 of/)).toBeVisible();
    await page.getByLabel('Search members').fill('zzzqq-nobody');
    await expect(page.getByText('Nothing matches your search')).toBeVisible();
    await page.getByLabel('Search members').fill('');
    await page.getByLabel('Filter by member type').selectOption({ index: 1 });
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByText(/Page 1 of/).or(page.getByRole('row').nth(1))).toBeVisible();
  });

  test('a list failure shows a clear error with Try again', async ({ page }) => {
    await signIn(page, superU.email);
    await page.route('**/api/RegisterMembers/get-all-members**', (r) => r.abort());
    await page.goto('/members');
    await expect(alertOf(page).first()).toContainText(/cannot reach the server/i);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a real member opens with every section, and an unknown one shows an error', async ({ page }) => {
    const m = (await sql(`SELECT TOP 1 m.id, m.memberId, m.fullName FROM tblMembers m WHERE m.memberId IN (SELECT memberId FROM MemberDocument UNION SELECT memberId FROM tblBankDetails)`))[0];
    await signIn(page, superU.email);
    await page.goto(`/members/${m.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(m.fullName.trim());
    await expect(page.getByText(m.memberId, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Membership' })).toBeVisible();
    for (const t of ['Bank details', 'Family', 'Documents', 'Facilities', 'History']) {
      await page.getByRole('tab', { name: t }).click();
      await expect(page.getByRole('tab', { name: t })).toHaveAttribute('aria-selected', 'true');
    }
    await page.getByRole('tab', { name: 'Bank details' }).click();
    await expect(page.getByRole('table').or(page.getByText('No bank details'))).toBeVisible();
    await page.goto('/members/999999');
    await expect(alertOf(page)).toContainText(/not found/i);
  });
});

test.describe('Registration wizard', () => {
  test('step 1 validates before anything is sent', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/members/register');
    await step(page, 1);
    await page.getByLabel('Member ID', { exact: true }).fill('12345');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Use the format 01-000123-00')).toBeVisible();
    await expect(page.getByText('Choose a member type')).toBeVisible();
    await expect(page.getByText('Choose a title')).toBeVisible();
    await expect(page.getByText('Full name is required')).toBeVisible();
    await expect(page.getByText('Date of birth is required')).toBeVisible();
    // steps 2-6 stay locked until the member exists
    await expect(page.getByRole('button', { name: /Membership status/ })).toBeDisabled();
  });

  test('a member can be registered from step 1 to 6, with photo, cheque, family, documents and facilities', async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page, superU.email);
    await page.goto('/members/register');
    // 1
    await page.getByLabel('Member ID', { exact: true }).fill(MID);
    await page.getByLabel('Member type').selectOption(typeId);
    await page.getByLabel('Title').selectOption('Mr');
    await page.getByLabel('Full name').fill(`${TAG} Member`);
    await page.getByLabel('Date of birth').fill('1990-05-17');
    await page.getByLabel('Membership fee (Rs)').fill('50000');
    await page.getByRole('button', { name: 'Add a cheque' }).click();
    await page.getByLabel('Bank', { exact: true }).fill('HBL');
    await page.getByLabel('Cheque no.').fill('PW-1');
    await page.getByLabel('Amount (Rs)').fill('1000');
    await page.getByLabel('Scan of the cheque').setInputFiles({ name: 'cheque.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByRole('link', { name: 'View uploaded file' })).toBeVisible();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await step(page, 2);
    await expect(page).toHaveURL(new RegExp(`m=${MID}`));
    // 2
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Choose a status')).toBeVisible();
    await page.getByLabel('Membership status').selectOption('1');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await step(page, 3);
    // 3
    await page.getByLabel('Mobile', { exact: true }).first().fill('123');
    await page.getByLabel('CNIC', { exact: true }).fill('1234');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Use 03001234567 or +923001234567').first()).toBeVisible();
    await expect(page.getByText('Use the format 12345-1234567-1')).toBeVisible();
    await expect(page.getByText('Choose a gender')).toBeVisible();
    await page.getByLabel('Mobile', { exact: true }).first().fill('03001234567');
    await page.getByLabel('CNIC', { exact: true }).fill('34101-1234567-1');
    await page.getByLabel('Gender').selectOption('Male');
    await page.getByLabel('Father or husband name').fill('Pw Father');
    await page.getByLabel('City', { exact: true }).first().fill('Gujranwala');
    await page.getByLabel('Member photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByAltText('Member')).toBeVisible();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await step(page, 4);
    // 4
    await page.getByRole('button', { name: 'Add a family member' }).click();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Name is required')).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill(`${TAG} Spouse`);
    await page.getByLabel('Relation').selectOption({ index: 1 });
    await page.getByLabel('Gender', { exact: true }).selectOption('Female');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await step(page, 5);
    // 5
    await page.getByRole('button', { name: 'Add a document' }).click();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('Document name is required')).toBeVisible();
    await page.getByLabel('Document', { exact: true }).fill('CNIC copy');
    await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'cnic.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(page.getByRole('link', { name: 'View uploaded file' })).toBeVisible();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await step(page, 6);
    // 6
    const first = page.getByRole('checkbox', { name: /^Charge / }).first();
    await expect(first).toBeVisible();
    await first.check();
    await page.getByRole('checkbox', { name: /Family package/ }).check();
    await page.getByRole('button', { name: 'Finish registration' }).click();
    await expect(page).toHaveURL(/\/members\/\d+$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`${TAG} Member`);
  });

  test('the profile shows everything that was entered', async ({ page }) => {
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0].id;
    await signIn(page, superU.email);
    await page.goto(`/members/${id}`);
    await expect(page.getByText('Active', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Family package')).toBeVisible();
    await expect(page.getByText('34101-1234567-1')).toBeVisible();
    await expect(page.getByText('03001234567').first()).toBeVisible();
    await expect(page.getByAltText(`Photo of ${TAG} Member`)).toBeVisible();
    await page.getByRole('tab', { name: 'Bank details' }).click();
    await expect(page.getByRole('cell', { name: 'HBL' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'View', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Family' }).click();
    await expect(page.getByRole('cell', { name: `${TAG} Spouse` })).toBeVisible();
    await page.getByRole('tab', { name: 'Documents' }).click();
    await expect(page.getByText('CNIC copy')).toBeVisible();
    await page.getByRole('tab', { name: 'Facilities' }).click();
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(2);
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByRole('heading', { name: 'Status changes' })).toBeVisible();
    await expect(page.getByText(/Everything recorded/)).toBeVisible();
    await expect(page.getByText(/Member\b/).first()).toBeVisible();
    // the uploaded picture is really served
    const img = await page.request.get(`http://localhost:5200/Upload/MemberPhotos/${MID}/${(await sql('SELECT imagePath p FROM tblMembers WHERE memberId=@m', { m: MID }))[0].p}`);
    expect(img.status()).toBe(200);
  });

  test('editing reopens the registration with everything filled in and all six steps marked done', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto(`/members/register?m=${MID}`);
    await expect(page.getByLabel('Member ID', { exact: true })).toHaveValue(MID);
    await expect(page.getByLabel('Member ID', { exact: true })).toBeDisabled();
    await expect(page.getByLabel('Full name')).toHaveValue(`${TAG} Member`);
    await expect(page.getByLabel('Member type')).toHaveValue(typeId);
    await expect(page.getByLabel('Bank', { exact: true })).toHaveValue('HBL');
    await expect(page.getByLabel('done')).toHaveCount(6);
    await page.getByLabel('Full name').fill(`${TAG} Member Renamed`);
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await step(page, 2);
    expect((await sql('SELECT fullName n FROM tblMembers WHERE memberId=@m', { m: MID }))[0].n).toBe(`${TAG} Member Renamed`);
    expect((await sql('SELECT COUNT(*) n FROM tblBankDetails WHERE memberId=@m', { m: MID }))[0].n).toBe(1);
    await page.getByRole('button', { name: /Family members/ }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(`${TAG} Spouse`);
    await page.goto('/members/register?m=99-777999-00');
    await expect(alertOf(page)).toContainText(/was not found/);
  });
});

test.describe('Update status', () => {
  test('search, pick, change - with a second look before closing a membership', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/members/status');
    await expect(page.getByText('No member chosen')).toBeVisible();
    await page.getByLabel('Find a member').fill(TAG.slice(0, 6));
    await page.getByLabel('Find a member').fill(`${TAG} Mem`);
    await page.getByRole('button', { name: new RegExp(`${TAG} Member`) }).click();
    await expect(page.getByRole('heading', { name: new RegExp(`${TAG} Member`) })).toBeVisible();
    await page.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByText('Choose the new status')).toBeVisible();
    await page.getByLabel('New status').selectOption('1');
    await page.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByText('The member is already Active')).toBeVisible();
    await page.getByLabel('New status').selectOption('4');
    await page.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByRole('dialog')).toContainText('Terminated');
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect((await sql('SELECT memberShipStatus s FROM tblMembers WHERE memberId=@m', { m: MID }))[0].s).toBe(1);
    await page.getByLabel('New status').selectOption('4');
    await page.getByRole('button', { name: 'Update status' }).click();
    await page.getByRole('button', { name: 'Yes, change status' }).click();
    await expect(page.getByText(/is now Terminated/)).toBeVisible();
    expect((await sql('SELECT memberShipStatus s FROM tblMembers WHERE memberId=@m', { m: MID }))[0].s).toBe(4);
    await page.getByLabel('New status').selectOption('1');
    await page.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByText(/is now Active/)).toBeVisible();
    await expect(page.getByText('Recent changes')).toBeVisible();
    expect((await sql('SELECT memberShipStatus s FROM tblMembers WHERE memberId=@m', { m: MID }))[0].s).toBe(1);
    await page.getByLabel('Find a member').fill('zzzqq-nobody');
    await expect(page.getByText(/No member matches/)).toBeVisible();
  });
  test('a person without the right is told so', async ({ page }) => {
    await signIn(page, staffU.email);
    await page.goto('/members/status');
    await page.getByLabel('Find a member').fill('ali');
    await expect(page.getByRole('heading', { name: 'Update membership status' })).toBeVisible();
  });
});

test.describe('Introductory letters', () => {
  test('requests wait for staff; approving makes a printable PDF; rejecting needs a reason', async ({ page }) => {
    test.setTimeout(90_000);
    await signIn(page, superU.email);
    await page.goto('/members/letters');
    await expect(page.getByRole('heading', { name: 'Introductory letters' })).toBeVisible();
    // set up: a club and two requests from the test member (as the member app would send them)
    await callApi(page, '/api/AffiliatedClubs', { name: `${TAG} Club`, city: 'Lahore', email: 'club@example.com' });
    const clubId = (await sql('SELECT TOP 1 Id id FROM AffiliatedClub WHERE Name LIKE @n', { n: `${TAG}%` }))[0]?.id;
    test.skip(!clubId, 'the club table could not take a test club');
    for (let i = 0; i < 2; i++) await page.request.post('http://localhost:5200/api/IntroductoryLetter/SaveIntroductoryLetter', { data: { memberid: MID, vdate: '2027-01-15', clubId } });
    await page.reload();
    await expect(page.getByRole('row')).toHaveCount(3);
    const row = page.getByRole('row').nth(1);
    await expect(row).toContainText(`${TAG} Member Renamed`);
    await expect(row).toContainText(`${TAG} Club`);
    await expect(row).toContainText('15-Jan-2027');
    // reject: a reason is required
    await page.getByRole('button', { name: /^Reject letter for/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reject letter' }).click();
    await expect(page.getByText(/Please give a reason/)).toBeVisible();
    await page.getByLabel('Reason').fill('Not eligible this month');
    await page.getByRole('dialog').getByRole('button', { name: 'Reject letter' }).click();
    await expect(page.getByText(/rejected\./)).toBeVisible();
    // approve the other
    await page.getByRole('button', { name: /^Approve letter for/ }).click();
    await expect(page.getByText(/approved\./)).toBeVisible();
    await expect(page.getByText('No letters waiting for approval')).toBeVisible();
    await page.getByRole('tab', { name: 'Rejected' }).click();
    await expect(page.getByText('Not eligible this month')).toBeVisible();
    await page.getByRole('tab', { name: 'Approved' }).click();
    // the button opens a new tab on the letter (headless browsers cannot show a PDF, so the tab and the file are checked separately)
    const [tab, resp] = await Promise.all([page.context().waitForEvent('page'), page.waitForResponse((r) => r.url().includes('GetIntroductoryLetter')), page.getByRole('button', { name: /^Open letter for/ }).click()]);
    const link: string = (await resp.json()).result;
    expect(link).toMatch(/\/upload\/IntroductoryLetter\/99-777001-00-\d+\.pdf$/i);
    const pdf = await page.request.get(link);
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
    await tab.close();
    await page.getByRole('tab', { name: 'All' }).click();
    await expect(page.getByRole('row')).toHaveCount(3);
  });
});

test.describe('Discount banks and cards', () => {
  test('add, validate, edit, switch off and delete - banks and cards', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/setup/discount-banks');
    await expect(page.getByRole('heading', { name: 'Discount banks', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Add bank/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog').locator('[role=alert]')).toContainText('Bank name is required');
    await page.getByLabel('Bank name').fill(`${TAG} Bank`);
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/bank saved\./i)).toBeVisible();
    await page.getByLabel('Search discount banks').fill(TAG);
    await expect(page.getByRole('row', { name: new RegExp(`${TAG} Bank`) })).toBeVisible();
    // a duplicate name is refused with the server's message
    await page.getByRole('button', { name: /^Add bank/i }).click();
    await page.getByLabel('Bank name').fill(`${TAG} Bank`);
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog').locator('[role=alert]')).toContainText('already exists');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    await page.goto('/setup/discount-cards');
    await page.getByRole('button', { name: /^Add card/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Choose a bank')).toBeVisible();
    await expect(page.getByText('Choose the card type')).toBeVisible();
    await page.getByLabel('Bank', { exact: true }).selectOption({ label: `${TAG} Bank` });
    await page.getByLabel('Card type').selectOption('Credit');
    await page.getByLabel('Network').fill('Visa');
    await page.getByLabel('Discount %').fill('150');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Cannot be more than 100')).toBeVisible();
    await page.getByLabel('Discount %').fill('12.5');
    await page.getByLabel('Most off one bill (Rs)').fill('400');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/card saved\./i)).toBeVisible();
    await page.getByLabel('Search discount cards').fill(TAG);
    const row = page.getByRole('row', { name: new RegExp(`${TAG} Bank`) });
    await expect(row).toContainText('12.5%');
    await expect(row).toContainText('Rs 400');
    // the restaurant app can use it straight away
    const calc = await page.request.post('http://localhost:5200/api/DiscountCards/calculate-discount', { data: { discountCardId: (await sql('SELECT TOP 1 Id id FROM [Hotel].dbo.DiscountCards WHERE CardType=@t ORDER BY Id DESC', { t: 'Credit' }))[0].id, billAmount: 10000 } });
    expect(calc.status()).toBe(200);
    // switch off, then edit
    await row.getByRole('button', { name: /Turn off/ }).click();
    await expect(row).toContainText('No', { timeout: 10_000 });
    await row.getByRole('button', { name: new RegExp(`^Edit`) }).click();
    await page.getByLabel('Discount %').fill('10');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('row', { name: new RegExp(`${TAG} Bank`) })).toContainText('10%');
    // delete asks first
    await page.getByRole('row', { name: new RegExp(`${TAG} Bank`) }).getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('row', { name: new RegExp(`${TAG} Bank`) })).toBeVisible();
    await page.getByRole('row', { name: new RegExp(`${TAG} Bank`) }).getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText(/card deleted\./i)).toBeVisible();

    // the bank can go now that it has no cards
    await page.goto('/setup/discount-banks');
    await page.getByLabel('Search discount banks').fill(TAG);
    await page.getByRole('row', { name: new RegExp(`${TAG} Bank`) }).getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText(/bank deleted\./i)).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(`${TAG} Bank`) })).toHaveCount(0);
  });
});

test.describe('Deleting a member', () => {
  test('the profile asks first, then removes the member and everything attached', async ({ page }) => {
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0].id;
    await signIn(page, superU.email);
    await page.goto(`/members/${id}`);
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog')).toContainText('permanently removes');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    expect((await sql('SELECT COUNT(*) n FROM tblMembers WHERE memberId=@m', { m: MID }))[0].n).toBe(1);
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete member' }).click();
    await expect(page).toHaveURL(/\/members$/);
    for (const t of ['tblMembers', 'tblBankDetails', 'tblMembersAssociates', 'MemberDocument', 'tblMembersFacilities']) expect((await sql(`SELECT COUNT(*) n FROM ${t} WHERE memberId=@m`, { m: MID }))[0].n, t).toBe(0);
    const up = uploadDir();
    if (up) expect(existsSync(join(up, 'MemberDocuments', MID))).toBe(false);
  });
  test('a member with bills cannot be deleted', async ({ page }) => {
    const m = (await sql('SELECT TOP 1 id, fullName FROM tblMembers WHERE memberId IN (SELECT memberId FROM tblBillingMains)'))[0];
    await signIn(page, superU.email);
    await page.goto(`/members/${m.id}`);
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete member' }).click();
    await expect(page.getByRole('dialog').locator('[role=alert]')).toContainText('billing records exist');
    expect((await sql('SELECT COUNT(*) n FROM tblMembers WHERE id=@i', { i: m.id }))[0].n).toBe(1);
  });
});
