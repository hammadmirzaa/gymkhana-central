// Screenshots for the Day 5 slides (old :3000 vs new :3100). A made-up demo member is used for dialogs; lists of real members are blurred.
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');
const OUT = path.resolve(__dirname, '../../docs/deck/shots');
const NEW = 'http://localhost:3100', OLD = 'http://localhost:3000';
const VP = { width: 1440, height: 900 };
const MID = '99-D5X01-00', NAME = 'Demo Billing Member';
const snap = async (p, f) => { await p.screenshot({ path: path.join(OUT, f + '.png') }); console.log('ok', f); };
const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); } };
const blur = (p) => p.addStyleTag({ content: 'tbody td { filter: blur(5px) !important; }' });
async function wipe() {
  await sql(`DELETE FROM payment_detail WHERE payment_id IN (SELECT id FROM payments WHERE memberId LIKE '99-D5X%'); DELETE FROM payments WHERE memberId LIKE '99-D5X%';
             DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId LIKE '99-D5X%'); DELETE FROM tblBillingMains WHERE memberId LIKE '99-D5X%';
             DELETE FROM tblInvoiceDetails WHERE invoiceId IN (SELECT id FROM tblInvoiceMasters WHERE memberId LIKE '99-D5X%'); DELETE FROM tblInvoiceMasters WHERE memberId LIKE '99-D5X%';
             DELETE FROM PaymentSlipSubmissions WHERE MemberId LIKE '99-D5X%'; DELETE FROM tblMembers WHERE memberId LIKE '99-D5X%'; DELETE FROM TblLogs WHERE LogDescription LIKE '%99-D5X%'`);
}
(async () => {
  await cleanup(); await wipe();
  const u = await makeUser('d5deck', 1);
  await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit]) VALUES (@m, '01', @n, 1, 0, 50000)`, { m: MID, n: NAME });
  await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (12, 2026, '2026-12-01', @m, 0, 0, 6000, 6000, 0, 0, 0, 1)`, { m: MID });
  const bill = (await sql('SELECT id FROM tblBillingMains WHERE memberId=@m', { m: MID }))[0].id;
  await sql(`INSERT INTO tblBillingDetails (billingId, facilityId, facilityRate, quantity, amount, opening_balance, paid_amount) VALUES (@b, '02001', 3000, 1, 3000, 0, 0), (@b, '21001', 3000, 1, 3000, 0, 0)`, { b: bill });
  await sql(`INSERT INTO PaymentSlipSubmissions (MemberId, DepositDate, Amount, SlipPhoto, Remarks, Status, CreatedAt, UpdatedAt) VALUES (@m, '2026-12-02', 6000, 'slip.jpg', 'Paid at HBL', 0, GETDATE(), GETDATE())`, { m: MID });
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    const nc = await b.newContext({ viewport: VP }); const p = await nc.newPage();
    await p.goto(NEW + '/login'); await p.getByLabel('Email').fill(u.email); await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await p.getByRole('button', { name: 'Sign in' }).click(); await p.getByTestId('whoami').waitFor();
    const list = async (url, f, table = true) => { await p.goto(NEW + url); if (table) await p.getByRole('table').first().waitFor({ timeout: 20000 }).catch(() => {}); await p.waitForTimeout(800); await blur(p); await snap(p, f); };
    await step('new-payments', () => list('/billing/payments', 'new-payments'));
    await step('new-payments-dialog', async () => {
      await p.getByRole('button', { name: /Receive payment/ }).click(); await p.getByLabel('Find a member').fill('99-D5X01'); await p.getByRole('button', { name: new RegExp(NAME) }).click();
      await p.getByText(/will be received in full/).waitFor(); await p.getByLabel('Slip number').fill('HBL-2041'); await snap(p, 'new-payments-dialog'); await p.keyboard.press('Escape');
    });
    await step('new-partial', () => list('/billing/partial-payments', 'new-partial'));
    await step('new-partial-dialog', async () => {
      await p.getByRole('button', { name: /Receive part payment/ }).click(); await p.getByLabel('Find a member').fill('99-D5X01'); await p.getByRole('button', { name: new RegExp(NAME) }).click();
      await p.getByText(/Bill #/).waitFor(); await p.getByLabel(/^Pay now for/).first().fill('2000'); await p.getByLabel('Slip number').fill('HBL-2042'); await snap(p, 'new-partial-dialog'); await p.keyboard.press('Escape');
    });
    await step('new-invoices', () => list('/billing/invoices', 'new-invoices'));
    await step('new-invoice-dialog', async () => {
      await p.getByRole('button', { name: /New invoice/ }).click(); await p.getByLabel('Find a member').fill('99-D5X01'); await p.getByRole('button', { name: new RegExp(NAME) }).click();
      await p.getByLabel('Facility code 1').fill('21001'); await p.getByLabel('Quantity 1').fill('2'); await p.getByLabel('Rate 1').fill('500'); await p.getByLabel('Discount %').fill('10'); await snap(p, 'new-invoice-dialog');
      await p.getByRole('button', { name: /Save invoice/ }).click(); await p.waitForTimeout(500); await p.getByRole('button', { name: 'Cancel' }).click();
    });
    await step('new-credit', () => list('/billing/credit-notes', 'new-credit'));
    await step('new-charges', () => list('/billing/charges', 'new-charges'));
    await step('new-charges-dialog', async () => {
      await p.getByRole('button', { name: /Charge members/ }).click(); await p.getByLabel('Member type').selectOption('01'); await p.getByLabel('Facility', { exact: true }).selectOption({ index: 2 }); await p.getByRole('button', { name: 'Show members' }).click(); await p.waitForTimeout(1500); await blur(p); await snap(p, 'new-charges-dialog'); await p.keyboard.press('Escape');
    });
    await step('new-memberbill', async () => {
      await p.goto(NEW + '/billing/member-bill'); await p.getByLabel('Find a member').fill('99-D5X01'); await p.getByRole('button', { name: new RegExp(NAME) }).click(); await p.getByRole('heading', { name: 'Account statement' }).waitFor(); await p.waitForTimeout(1500); await snap(p, 'new-memberbill');
    });
    await step('new-billsearch', async () => {
      await p.goto(NEW + '/billing/bill-search'); await p.getByLabel('Find a member').fill('99-D5X01'); await p.getByRole('button', { name: new RegExp(NAME) }).click(); await p.getByLabel('Month').selectOption('12'); await p.getByLabel('Year').fill('2026'); await p.getByRole('heading', { name: /^Bill #/ }).waitFor(); await snap(p, 'new-billsearch');
    });
    await step('new-slips', async () => { await p.goto(NEW + '/billing/slips'); await p.getByRole('table').first().waitFor({ timeout: 20000 }); await blur(p); await snap(p, 'new-slips'); });
    await step('new-opening', async () => { await p.goto(NEW + '/billing/opening'); await p.getByLabel('Month').selectOption('11'); await p.getByLabel('Year').fill('2026'); await p.waitForTimeout(2000); await blur(p); await snap(p, 'new-opening'); });
    await step('new-steps', async () => {
      await p.goto(NEW + '/billing/steps'); await p.getByRole('button', { name: 'Check', exact: true }).first().click(); await p.getByRole('button', { name: 'Check', exact: true }).nth(1).click(); await p.waitForTimeout(2500); await blur(p); await snap(p, 'new-steps');
    });
    await nc.close();

    const oc = await b.newContext({ viewport: VP }); const o = await oc.newPage();
    await o.goto(OLD + '/login', { timeout: 90000 }); await o.waitForTimeout(8000);
    await o.getByPlaceholder('Email').fill(u.email); await o.getByPlaceholder('Enter password').fill(PASSWORD); await o.getByRole('button', { name: 'Continue' }).click();
    await o.waitForURL((x) => !x.pathname.includes('login'), { timeout: 40000 });
    const go = async (url, f, wait = 80000) => { await o.goto(OLD + url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await o.waitForSelector('tbody tr', { timeout: wait }).catch(() => {}); await o.waitForTimeout(2500); await blur(o); await snap(o, f); };
    for (const [u2, f] of [['/transaction/payment', 'old-payment'], ['/transaction/partial-payment', 'old-partial'], ['/transaction/invoice', 'old-invoice'], ['/transaction/facility-charge', 'old-charge'], ['/transaction/credit-note', 'old-credit'], ['/transaction/search-member-bill', 'old-billsearch'], ['/transaction/opening-balance-adjustment', 'old-opening'], ['/transaction/unposted-slips', 'old-slips']])
      await step(f, () => go(u2, f));
    await step('old-reception', async () => { await o.goto(OLD + '/transaction/reception', { waitUntil: 'domcontentloaded', timeout: 90000 }); await o.waitForTimeout(8000); await snap(o, 'old-reception'); });
    await step('old-finalbill', async () => { await o.goto(OLD + '/transaction/final-bill', { waitUntil: 'domcontentloaded', timeout: 90000 }); await o.waitForTimeout(8000); await snap(o, 'old-finalbill'); });
    await oc.close();
  } finally { await b.close(); await wipe(); await cleanup(); await close(); }
})();
