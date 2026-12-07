import { expect, test, type Page } from '@playwright/test';
const { makeUser, cleanup, close, sql, hsql, PASSWORD } = require('./db.cjs');

// Day 6 in a real browser: update, reopen and delete a restaurant bill; delete unfinalised registration-fee bills.
const MID = '99-D6W01-00';
let superU: { id: number; email: string }, staffU: { id: number; email: string };
const today = () => new Date().toISOString().slice(0, 10);

async function wipe() {
  await hsql(`DELETE FROM BillDetail WHERE BillID LIKE 'ZZ96%'; DELETE FROM BillMain WHERE BillID LIKE 'ZZ96%';
              DELETE FROM KotDetail WHERE KotID IN (SELECT KotID FROM KotMain WHERE TableNo LIKE 'ZZ96-%'); DELETE FROM KotMain WHERE TableNo LIKE 'ZZ96-%';
              DELETE FROM ReopenBillDetails WHERE ReopenBillMainId IN (SELECT Id FROM ReopenBillMains WHERE OriginalBillId LIKE 'ZZ96%'); DELETE FROM ReopenBillMains WHERE OriginalBillId LIKE 'ZZ96%';
              DELETE FROM DeletedBillDetails WHERE DeletedBillMainId IN (SELECT Id FROM DeletedBillMains WHERE OriginalBillId LIKE 'ZZ96%'); DELETE FROM DeletedBillMains WHERE OriginalBillId LIKE 'ZZ96%';
              DELETE FROM TableNo WHERE TableNo LIKE 'ZZ96-%'`);
  await sql(`DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId = @m); DELETE FROM tblBillingMains WHERE memberId = @m; DELETE FROM tblMembers WHERE memberId = @m`, { m: MID });
}
async function seedBill(billId: string, table: string, rtype = 'Credit') {
  await hsql(`INSERT INTO BillMain (BillID, CDate, TableNo, Kot, Guest, NOGuest, Total, Service, Discount, GTotal, Advance, Net, UserName, Status, Type, Remarks, Monthof, Timing, Post, RType, RDate, GST, ResID, Name, Address, CustomerType, CustomerId, PStatus, created_at, updated_at, PackingCharges, GuestCharges)
              VALUES (@b, @d, @t, '1', 'E2E', 1, 500, 0, 0, 500, 0, 500, 'e2e', 'Close', 1, '', 'Dec', '01:00:00', 0, @r, GETDATE(), 0, 1, '', '', 'Member', '00-000000-00', 0, GETDATE(), GETDATE(), 0, 0)`, { b: billId, d: today(), t: table, r: rtype });
  await hsql(`INSERT INTO BillDetail (BillID, Code, Qty, ISize, Price, Amount, ResID, MenuId, created_at, updated_at) VALUES (@b, 1, 1, 'F', 500, 500, 1, 1, GETDATE(), GETDATE())`, { b: billId });
}
async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('whoami')).toBeVisible();
}
test.beforeAll(async () => { await cleanup(); await wipe(); superU = await makeUser('d6wsuper', 1); staffU = await makeUser('d6wstaff', 1004); });
test.afterAll(async () => { await wipe(); await cleanup(); await close(); });
test.describe.configure({ mode: 'serial' });

test('the restaurant bill screens are in the menu for the right people only', async ({ page, browser }) => {
  await signIn(page, superU.email);
  const nav = page.getByRole('navigation');
  for (const l of ['Update a bill', 'Reopen a bill', 'Delete a bill', 'Delete registration fee bills']) await expect(nav.getByRole('link', { name: l, exact: true }), l).toBeVisible();
  const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await signIn(p2, staffU.email);
  for (const l of ['Update a bill', 'Reopen a bill', 'Delete a bill']) await expect(p2.getByRole('navigation').getByRole('link', { name: l, exact: true }), l).toHaveCount(0);
  await ctx.close();
});

test('a bill is found and its payment type is changed', async ({ page }) => {
  await seedBill('ZZ9601', 'ZZ96-T1');
  await signIn(page, superU.email);
  await page.goto('/restaurant/update-bill');
  await page.getByRole('button', { name: 'Get bill details' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Choose the restaurant' })).toBeVisible();
  await page.getByLabel('Restaurant').selectOption('1'); await page.getByLabel('Bill number').fill('ZZ9601');
  await page.getByRole('button', { name: 'Get bill details' }).click();
  await expect(page.getByText('ZZ96-T1')).toBeVisible();
  await page.getByLabel('Payment type').selectOption('Cash'); await page.getByLabel('Remarks').fill('paid at counter');
  await page.getByRole('button', { name: 'Update bill' }).click();
  await expect(page.getByText('Bill updated successfully.')).toBeVisible();
  const b = (await hsql(`SELECT RType r, Advance a, Net n, Remarks m FROM BillMain WHERE BillID='ZZ9601'`))[0];
  expect(b.r.trim()).toBe('Cash'); expect(Number(b.a)).toBe(500); expect(Number(b.n)).toBe(0); expect(b.m).toContain('paid at counter');
  await page.getByLabel('Bill number').fill('NOSUCH'); await page.getByRole('button', { name: 'Get bill details' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Bill not found.' })).toBeVisible();
});

test('a bill of today is reopened and shows in the history', async ({ page }) => {
  await seedBill('ZZ9602', 'ZZ96-T2');
  await hsql(`INSERT INTO TableNo (TableNo, Seats, ResID, Status, typeID, Hall, OrderBy) VALUES ('ZZ96-T2', 4, 1, 0, 1, 'Cafe Gym', 99)`);
  await signIn(page, superU.email);
  await page.goto('/restaurant/reopen-bill');
  await page.getByLabel('Restaurant').selectOption('1'); await page.getByLabel('Bill number').fill('ZZ9602'); await page.getByLabel('Reason').fill('wrong amount');
  await page.getByRole('button', { name: 'Reopen bill' }).click();
  await expect(page.getByText(/Bill reopened/)).toBeVisible();
  expect((await hsql(`SELECT COUNT(*) n FROM BillMain WHERE BillID='ZZ9602'`))[0].n).toBe(0);
  expect((await hsql(`SELECT Status s FROM TableNo WHERE TableNo='ZZ96-T2'`))[0].s).toBe(true);
  await expect(page.getByRole('row', { name: /ZZ9602/ })).toContainText('wrong amount');
  await page.getByLabel('Bill number').fill('ZZ9602'); await page.getByRole('button', { name: 'Reopen bill' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Bill not found.' })).toBeVisible();
});

test('a bill is deleted after a confirmation and kept in the history', async ({ page }) => {
  await seedBill('ZZ9603', 'ZZ96-T3');
  await signIn(page, superU.email);
  await page.goto('/restaurant/delete-bill');
  await page.getByLabel('Restaurant').selectOption('1'); await page.getByLabel('Bill number').fill('ZZ9603');
  await page.getByRole('button', { name: 'Delete bill' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'reason' })).toBeVisible();
  await page.getByLabel('Reason').fill('entered twice');
  await page.getByRole('button', { name: 'Delete bill' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete bill' }).click();
  await expect(page.getByText(/ZZ9603 deleted/)).toBeVisible();
  const b = (await hsql(`SELECT GTotal g, Status s, Remarks r FROM BillMain WHERE BillID='ZZ9603'`))[0];
  expect(Number(b.g)).toBe(0); expect(b.s.trim()).toBe('close'); expect(b.r).toBe('entered twice');
  expect((await hsql(`SELECT COUNT(*) n FROM BillDetail WHERE BillID='ZZ9603'`))[0].n).toBe(0);
  expect((await hsql(`SELECT COUNT(*) n FROM DeletedBillMains WHERE OriginalBillId='ZZ9603'`))[0].n).toBe(1);
});

test('unfinalised bills are listed and deleted together; a finalised one is not listed', async ({ page }) => {
  await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit]) VALUES (@m, '01', 'E2E Registration Fee', 1, 0, 1000)`, { m: MID });
  for (const fin of [0, 0, 1]) { await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (3, 1999, '1999-03-01', @m, 0, 0, 100, 100, 0, 0, 0, @f)`, { m: MID, f: fin }); const id = (await sql('SELECT TOP 1 id FROM tblBillingMains WHERE memberId=@m ORDER BY id DESC', { m: MID }))[0].id; await sql(`INSERT INTO tblBillingDetails (billingId, facilityId, facilityRate, quantity, amount, opening_balance, paid_amount) VALUES (@b, '02001', 100, 1, 100, 0, 0)`, { b: id }); }
  await signIn(page, superU.email);
  await page.goto('/billing/delete-registration-fee');
  await page.getByLabel('Member ID').fill(MID);
  await expect(page.getByRole('row', { name: /E2E Registration Fee/ })).toHaveCount(2);
  await page.getByLabel('Select all').check();
  await page.getByRole('button', { name: /Delete 2 selected/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Successfully deleted 2 bill(s) and 2 detail record(s).')).toBeVisible();
  expect((await sql('SELECT COUNT(*) n FROM tblBillingMains WHERE memberId=@m', { m: MID }))[0].n).toBe(1);
});
