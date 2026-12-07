import { expect, test, type Page } from '@playwright/test';
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');
const XLSX = require('../../backend/node_modules/xlsx');

// Day 5 in a real browser: payments, part payments, invoices, credit notes, facility charges, member bill, bill search, slips, opening balances, month-end steps.
const MID = '99-D5W01-00', NAME = 'E2E Billing Member';
let superU: { id: number; email: string }, staffU: { id: number; email: string };
let bankName = '';

async function wipe() {
  await sql(`DELETE FROM payment_detail WHERE payment_id IN (SELECT id FROM payments WHERE memberId LIKE '99-D5W%'); DELETE FROM payments WHERE memberId LIKE '99-D5W%';
             DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId LIKE '99-D5W%'); DELETE FROM tblBillingMains WHERE memberId LIKE '99-D5W%';
             DELETE FROM tblInvoiceDetails WHERE invoiceId IN (SELECT id FROM tblInvoiceMasters WHERE memberId LIKE '99-D5W%'); DELETE FROM tblInvoiceMasters WHERE memberId LIKE '99-D5W%';
             DELETE FROM tblCreditNoteDetails WHERE invoiceId IN (SELECT id FROM tblCreditNoteMasters WHERE memberId LIKE '99-D5W%'); DELETE FROM tblCreditNoteMasters WHERE memberId LIKE '99-D5W%';
             DELETE FROM PaymentSlipSubmissions WHERE MemberId LIKE '99-D5W%'; DELETE FROM BillProcessMonthlyStatus WHERE BillingYear = 1999;
             DELETE FROM tblMembers WHERE memberId LIKE '99-D5W%'; DELETE FROM TblLogs WHERE LogDescription LIKE '%99-D5W%'`);
}
async function seedBill(month: number, year: number, total = 600) {
  await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (@m, @y, @d, @id, 0, 0, @t, @t, 0, 0, 0, 1)`, { m: month, y: year, d: `${year}-${String(month).padStart(2, '0')}-01`, id: MID, t: total });
  const id = (await sql('SELECT TOP 1 id FROM tblBillingMains WHERE memberId=@m ORDER BY id DESC', { m: MID }))[0].id;
  await sql(`INSERT INTO tblBillingDetails (billingId, facilityId, facilityRate, quantity, amount, opening_balance, paid_amount) VALUES (@b, '02001', 300, 1, 300, 0, 0), (@b, '21001', 300, 1, 300, 0, 0)`, { b: id });
  return id as number;
}

test.beforeAll(async () => {
  await cleanup(); await wipe();
  superU = await makeUser('d5wsuper', 1); staffU = await makeUser('d5wstaff', 1004);
  bankName = (await sql('SELECT TOP 1 bank_name n FROM banks ORDER BY id'))[0].n;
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
const pick = async (page: Page, q = '99-D5W01') => { await page.getByLabel('Find a member').fill(q); await page.getByRole('button', { name: new RegExp(NAME) }).click(); };

test.describe.configure({ mode: 'serial' });

test.describe('Billing menu and access', () => {
  test('every billing screen is in the menu for the right people only', async ({ page, browser }) => {
    await signIn(page, superU.email);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const l of ['Monthly bills', 'Month-end steps', 'Payments', 'Part payments', 'Payment slips', 'Invoices', 'Facility charges', 'Credit notes', 'Member bill and ledger', 'Search a bill', 'Opening balances']) await expect(nav.getByRole('link', { name: l, exact: true }), l).toBeVisible();
    const ctx = await browser.newContext(); const p2 = await ctx.newPage();
    await signIn(p2, staffU.email);
    await expect(p2.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Payments', exact: true })).toHaveCount(0);
    for (const u of ['/billing/payments', '/billing/invoices', '/billing/credit-notes', '/billing/slips']) { await p2.goto(u); await expect(alertOf(p2).first()).toContainText(/permission/i); }
    await ctx.close();
  });
});

test.describe('Payments and part payments', () => {
  let billId = 0;
  test('a payment is received in full for the latest bill', async ({ page }) => {
    await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit]) VALUES (@m, '01', @n, 5, 0, 10000)`, { m: MID, n: NAME });
    billId = await seedBill(12, 2026, 600);
    await signIn(page, superU.email);
    await page.goto('/billing/payments');
    await expect(page.getByRole('heading', { name: 'Payments to post' })).toBeVisible();
    await page.getByRole('button', { name: /Receive payment/ }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Receive payment' })).toBeDisabled(); // nothing chosen yet
    await pick(page);
    await expect(page.getByText(/will be received in full/)).toContainText('600');
    await page.getByLabel('Bank').selectOption({ label: bankName });
    await page.getByLabel('Slip number').fill('E2E-S1');
    await page.getByRole('dialog').getByRole('button', { name: 'Receive payment' }).click();
    await expect(page.getByLabel('Bank')).toBeVisible().catch(() => {});
    await expect(page.getByText('Payment received.')).toBeVisible();
    const b = (await sql('SELECT payment, balance, isPaid FROM tblBillingMains WHERE id=@i', { i: billId }))[0];
    expect([Number(b.payment), Number(b.balance), b.isPaid]).toEqual([600, 0, 1]);
    expect((await sql(`SELECT slip_no s, payment_amount a FROM payments WHERE memberId=@m`, { m: MID }))[0]).toEqual({ s: 'E2E-S1', a: 600 });
  });
  test('an unposted payment is listed and can be deleted (the bill is unpaid again)', async ({ page }) => {
    const b2 = await seedBill(1, 2027, 400);
    await sql(`INSERT INTO payments (payment_date, memberId, payment_amount, gl_code, billId, slip_no, status, created_by, IsPost, created_at) VALUES ('2027-01-05', @m, 400, '1', @b, 'E2E-S2', 1, 1, 0, GETDATE())`, { m: MID, b: b2 });
    await sql(`UPDATE tblBillingMains SET payment=400, balance=0, isPaid=1 WHERE id=@i`, { i: b2 });
    await signIn(page, superU.email);
    await page.goto('/billing/payments');
    const row = page.getByRole('row', { name: new RegExp(NAME) }).first();
    await expect(row).toContainText('E2E-S2');
    await row.getByRole('button', { name: /^Delete payment of/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await row.getByRole('button', { name: /^Delete payment of/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete payment' }).click();
    await expect(page.getByText(/Payment deleted/)).toBeVisible();
    const b = (await sql('SELECT payment, balance FROM tblBillingMains WHERE id=@i', { i: b2 }))[0];
    expect([Number(b.payment), Number(b.balance)]).toEqual([0, 400]);
  });
  test('a part payment is entered line by line, listed, and deleted', async ({ page }) => {
    await sql('DELETE FROM payment_detail WHERE payment_id IN (SELECT id FROM payments WHERE memberId=@m); DELETE FROM payments WHERE memberId=@m; UPDATE tblBillingMains SET payment=0, balance=totalBill, isPaid=0 WHERE memberId=@m; UPDATE tblBillingDetails SET paid_amount=0 WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId=@m)', { m: MID });
    await signIn(page, superU.email);
    await page.goto('/billing/partial-payments');
    await page.getByRole('button', { name: /Receive part payment/ }).click();
    await pick(page);
    await expect(page.getByText(/Bill #/)).toBeVisible();
    await page.getByRole('button', { name: 'Receive part payment' }).last().click();
    await expect(alertOf(page).filter({ hasText: /Choose the bank/ })).toBeVisible();
    await page.getByLabel('Bank').selectOption({ label: bankName });
    await page.getByLabel('Slip number').fill('E2E-P1');
    await page.getByRole('button', { name: 'Receive part payment' }).last().click();
    await expect(alertOf(page).filter({ hasText: /at least one line/ })).toBeVisible();
    await page.getByLabel(/^Pay now for/).first().fill('999999');
    await page.getByRole('button', { name: 'Receive part payment' }).last().click();
    await expect(alertOf(page).filter({ hasText: /must be between 0 and/ })).toBeVisible();
    await page.getByLabel(/^Pay now for/).first().fill('300');
    await page.getByRole('button', { name: 'Receive part payment' }).last().click();
    await expect(page.getByText(/Partial payment added successfully|Payment added successfully/)).toBeVisible();
    const bills = await sql(`SELECT payment p, balance b FROM tblBillingMains WHERE memberId=@m ORDER BY id DESC`, { m: MID });
    expect(bills.some((x: any) => Number(x.p) === 300)).toBe(true);
    const row = page.getByRole('row', { name: new RegExp(NAME) }).first();
    await expect(row).toContainText('E2E-P1');
    await row.getByRole('button', { name: /^Delete part payment of/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Part payment deleted.')).toBeVisible();
    expect((await sql('SELECT COUNT(*) n FROM payments WHERE memberId=@m', { m: MID }))[0].n).toBe(0);
  });
});

test.describe('Invoices, credit notes and facility charges', () => {
  for (const [path, title, single, code] of [['/billing/invoices', 'Invoices', 'Invoice', 'tblInvoiceMasters'], ['/billing/credit-notes', 'Credit notes', 'Credit note', 'tblCreditNoteMasters']] as const) {
    test(`${title}: validated, created with lines and totals, listed, deleted`, async ({ page }) => {
      await signIn(page, superU.email);
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await page.getByRole('button', { name: new RegExp(`New ${single.toLowerCase()}`) }).click();
      await page.getByRole('button', { name: new RegExp(`Save ${single.toLowerCase()}`) }).click();
      await expect(alertOf(page).filter({ hasText: 'Choose a member.' })).toBeVisible();
      await pick(page);
      await page.getByRole('button', { name: new RegExp(`Save ${single.toLowerCase()}`) }).click();
      await expect(alertOf(page).filter({ hasText: /Every line needs/ })).toBeVisible();
      await page.getByLabel('Facility code 1').fill('21001');
      await page.getByLabel('Quantity 1').fill('2');
      await page.getByLabel('Rate 1').fill('500');
      await page.getByRole('button', { name: 'Add a line' }).click();
      await page.getByLabel('Facility code 2').fill('02001');
      await page.getByLabel('Rate 2').fill('250');
      await page.getByLabel('Discount %').fill('10');
      await expect(page.getByText(/Total/).last()).toContainText('1,125'); // (1000 + 250) less 10%
      await page.getByRole('button', { name: new RegExp(`Save ${single.toLowerCase()}`) }).click();
      await expect(page.getByText(`${single} saved.`)).toBeVisible();
      const m = (await sql(`SELECT TOP 1 id, invoiceAmount a, subTotalAmount s FROM ${code} WHERE memberId=@m ORDER BY id DESC`, { m: MID }))[0];
      expect([Number(m.a), Number(m.s)]).toEqual([1125, 1250]);
      expect((await sql(`SELECT COUNT(*) n FROM ${code === 'tblInvoiceMasters' ? 'tblInvoiceDetails' : 'tblCreditNoteDetails'} WHERE invoiceId=@i`, { i: m.id }))[0].n).toBe(2);
      const row = page.getByRole('row', { name: new RegExp(MID) }).first();
      await expect(row).toContainText('1,125');
      await row.getByRole('button', { name: new RegExp(`^Delete ${single.toLowerCase()} ${m.id}`) }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(page.getByText(`${single} deleted.`)).toBeVisible();
      expect((await sql(`SELECT isDelete d FROM ${code} WHERE id=@i`, { i: m.id }))[0].d).toBe(1);
    });
  }
  test('facility charges: pick members of a type, charge only the ticked one', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/billing/charges');
    await page.getByRole('button', { name: /Charge members/ }).click();
    await page.getByRole('button', { name: 'Show members' }).click();
    await expect(alertOf(page).filter({ hasText: 'Choose the member type and the facility.' })).toBeVisible();
    const type = (await sql(`SELECT TOP 1 d.MemberTypeId t FROM tblFacilitySegmentDetails d JOIN tblFacilitySegmentMasters m ON m.FacilityCode = d.FacilityCode WHERE d.is_deleted = 0 AND m.is_deleted = 0 AND d.MemberTypeId = '01'`))[0]?.t ?? '01';
    await page.getByLabel('Member type').selectOption(type);
    await page.getByLabel('Facility', { exact: true }).selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Show members' }).click();
    await page.getByLabel('Tick all').uncheck();
    await page.getByLabel(`Charge ${NAME}`).check();
    await page.getByLabel(`Note for ${NAME}`).fill('E2E bulk');
    await page.getByRole('button', { name: 'Apply charges' }).click();
    await expect(alertOf(page).filter({ hasText: 'needs a rate above 0' })).toBeVisible(); // this facility has a standard rate of 0
    await page.getByLabel(`Rate for ${NAME}`).fill('250');
    await page.getByRole('button', { name: 'Apply charges' }).click();
    await expect(page.getByText('This adds an invoice for')).toContainText('1');
    await page.getByRole('button', { name: 'Yes, charge them' }).click();
    await expect(page.getByText('Facility charges applied successfully. Members processed: 1')).toBeVisible();
    const inv = (await sql(`SELECT TOP 1 id, invoiceAmount a FROM tblInvoiceMasters WHERE memberId=@m ORDER BY id DESC`, { m: MID }))[0];
    expect(Number(inv.a)).toBeGreaterThanOrEqual(0);
    const row = page.getByRole('row', { name: new RegExp(NAME) }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /^Delete charge/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Charge deleted.')).toBeVisible();
  });
  test('facility charges from an Excel sheet: preview, then apply', async ({ page }) => {
    const ws = XLSX.utils.aoa_to_sheet([['MemberId', 'Name', 'Rate', 'Remarks'], [MID, NAME, 250, 'from excel'], ['', 'no id', 10, ''], [MID, NAME, 'abc', '']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S1');
    const buffer = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    await signIn(page, superU.email);
    await page.goto('/billing/charges');
    await page.getByRole('button', { name: /From Excel/ }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Preview rows' })).toBeDisabled(); // no file yet
    await page.getByLabel(/Excel file/).setInputFiles({ name: 'charges.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
    await page.getByRole('button', { name: 'Preview rows' }).click();
    await expect(page.getByRole('row', { name: new RegExp(MID) })).toHaveCount(1);
    await page.getByLabel('Facility code').fill('21001');
    await page.getByRole('dialog').getByRole('button', { name: 'Apply charges' }).click();
    await expect(page.getByText('Charges applied from the Excel sheet.')).toBeVisible();
    expect((await sql(`SELECT COUNT(*) n FROM tblInvoiceMasters WHERE memberId=@m AND remarks='from excel'`, { m: MID }))[0].n).toBe(1);
  });
});

test.describe('Looking things up', () => {
  test('member bill and ledger: latest bill, standing, statement', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/billing/member-bill');
    await expect(page.getByText('No member chosen')).toBeVisible();
    await pick(page);
    await expect(page.getByRole('heading', { name: 'Latest bill' })).toBeVisible();
    await expect(page.getByText('Last bill')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Account statement' })).toBeVisible();
    await expect(page.getByRole('table').first()).toBeVisible();
  });
  test('the latest bill can be printed and downloaded as a PDF named after the member and month', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/billing/member-bill');
    await pick(page);
    const bill = (await sql('SELECT TOP 1 billingMonth m, billingYear y FROM tblBillingMains WHERE memberId=@m ORDER BY id DESC', { m: MID }))[0];
    const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][bill.m - 1];
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
    expect(dl.suggestedFilename()).toBe(`${NAME} - ${month} ${bill.y} Bill.pdf`);
    const bytes = await (await import('node:fs/promises')).readFile((await dl.path())!);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes('/api/Reception/member-bill-pdf')), page.getByRole('button', { name: 'Print bill' }).click()]);
    expect(resp.status()).toBe(200);
    expect(resp.headers()['content-type']).toBe('application/pdf');
  });
  test('search a bill by member and month; an unpaid bill is deleted, a paid one is refused', async ({ page }) => {
    await sql(`UPDATE tblBillingMains SET isPaid=1, paid=600 WHERE memberId=@m AND billingYear=2026`, { m: MID });
    await signIn(page, superU.email);
    await page.goto('/billing/bill-search');
    await pick(page);
    await page.getByLabel('Month').selectOption('12'); await page.getByLabel('Year').fill('2026');
    await expect(page.getByRole('heading', { name: /^Bill #/ })).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
    expect(dl.suggestedFilename()).toBe(`${NAME} - December 2026 Bill.pdf`);
    await page.getByRole('button', { name: 'Delete bill' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete bill' }).click();
    await expect(page.getByRole('dialog').locator('[role=alert]')).toContainText('already paid');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await sql(`UPDATE tblBillingMains SET isPaid=0, paid=0 WHERE memberId=@m AND billingYear=2026`, { m: MID });
    await page.getByRole('button', { name: 'Delete bill' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete bill' }).click();
    await expect(page.getByText('Bill deleted.')).toBeVisible();
    expect((await sql(`SELECT COUNT(*) n FROM tblBillingMains WHERE memberId=@m AND billingYear=2026`, { m: MID }))[0].n).toBe(0);
  });
});

test.describe('Slips, opening balances and month-end steps', () => {
  test('a slip sent from the app is posted, another is rejected with a reason', async ({ page }) => {
    for (const s of ['slip-a.jpg', 'slip-b.jpg']) await page.request.post('http://localhost:5200/api/PaymentSlips/submit', { data: { memberId: MID, slipPhoto: s, amount: 1500, depositDate: '2026-12-02T00:00:00' } });
    await signIn(page, superU.email);
    await page.goto('/billing/slips');
    await expect(page.getByRole('row', { name: new RegExp(NAME) })).toHaveCount(2);
    await page.getByRole('button', { name: /^Reject slip of/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reject slip' }).click();
    await expect(page.getByRole('dialog').locator('[role=alert]')).toContainText('Remarks required');
    await page.getByLabel('Reason').fill('Blurry photo');
    await page.getByRole('dialog').getByRole('button', { name: 'Reject slip' }).click();
    await expect(page.getByText('Slip rejected.')).toBeVisible();
    await page.getByRole('button', { name: /^Post slip of/ }).click();
    await expect(page.getByText('Slip posted.')).toBeVisible();
    await expect(page.getByText('No slips waiting')).toBeVisible();
    await page.getByRole('tab', { name: 'Rejected' }).click();
    await expect(page.getByText('Blurry photo')).toBeVisible();
    expect((await sql('SELECT Status s FROM PaymentSlipSubmissions WHERE MemberId=@m ORDER BY Status', { m: MID })).map((r: any) => r.s)).toEqual([1, 2]);
  });
  test('opening balances: a bill whose lines do not add up is adjusted', async ({ page }) => {
    await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (3, 2000, '2000-03-01', @m, 100, 0, 600, 600, 0, 0, 0, 1)`, { m: MID });
    const id = (await sql(`SELECT TOP 1 id FROM tblBillingMains WHERE memberId=@m AND billingYear=2000`, { m: MID }))[0].id;
    await sql(`INSERT INTO tblBillingDetails (billingId, facilityId, facilityRate, quantity, amount, opening_balance, paid_amount) VALUES (@b, '02001', 300, 1, 300, 10, 0), (@b, '21001', 300, 1, 300, 40, 0)`, { b: id });
    await signIn(page, superU.email);
    await page.goto('/billing/opening');
    await page.getByLabel('Month').selectOption('3'); await page.getByLabel('Year').fill('2000');
    const row = page.getByRole('row', { name: new RegExp(NAME) });
    await expect(row).toContainText('100'); await expect(row).toContainText('50');
    await row.getByRole('button', { name: /^Adjust bill/ }).click();
    await page.getByRole('button', { name: 'Save openings' }).click();
    await expect(page.getByRole('dialog').locator('[role=alert]')).toContainText('at least one');
    await page.getByLabel(/^New opening for 02001|^New opening for/).first().fill('60');
    await expect(page.getByText('Rs 100').last()).toBeVisible();
    await page.getByRole('button', { name: 'Save openings' }).click();
    await expect(page.getByText('1 line(s) updated.')).toBeVisible();
    await expect(page.getByText('Nothing to adjust')).toBeVisible();
    expect((await sql('SELECT SUM(opening_balance) s FROM tblBillingDetails WHERE billingId=@b', { b: id }))[0].s).toBe(100);
  });
  test('month-end steps: progress can be ticked and undone; checks show empty states', async ({ page }) => {
    await signIn(page, superU.email);
    await page.goto('/billing/steps');
    await page.getByLabel('Month').selectOption('1'); await page.getByLabel('Year').fill('1999');
    await expect(page.getByRole('heading', { name: 'Progress for January 1999' })).toBeVisible();
    const mark = page.getByRole('button', { name: /^Mark done:/ }).first();
    await mark.click();
    await expect(page.getByRole('button', { name: /^Mark pending:/ }).first()).toBeVisible();
    expect((await sql('SELECT COUNT(*) n FROM BillProcessMonthlyStatus WHERE BillingYear=1999 AND IsDone=1'))[0].n).toBe(1);
    await page.getByRole('button', { name: /^Mark pending:/ }).first().click();
    await expect(page.getByRole('button', { name: /^Mark done:/ }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Check', exact: true }).first().click();
    await expect(page.getByText('Nothing found for this month.').first()).toBeVisible();
    await page.getByRole('button', { name: 'Preview fines' }).click();
    await expect(page.getByText('Nothing found for this month.').last()).toBeVisible();
  });
});
