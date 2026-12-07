// Screenshots for the Day 6 slides (old :3000 vs new :3100). Made-up demo bills; member lists are blurred.
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, sql, hsql, PASSWORD } = require('./db.cjs');
const OUT = path.resolve(__dirname, '../../docs/deck/shots');
const NEW = 'http://localhost:3100', OLD = 'http://localhost:3000';
const VP = { width: 1440, height: 900 };
const snap = async (p, f) => { await p.screenshot({ path: path.join(OUT, f + '.png') }); console.log('ok', f); };
const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); } };
const blur = (p) => p.addStyleTag({ content: 'tbody td { filter: blur(5px) !important; }' });
const today = new Date().toISOString().slice(0, 10);
async function wipe() {
  await hsql(`DELETE FROM BillDetail WHERE BillID LIKE 'ZZ97%'; DELETE FROM BillMain WHERE BillID LIKE 'ZZ97%'; DELETE FROM ReopenBillDetails WHERE ReopenBillMainId IN (SELECT Id FROM ReopenBillMains WHERE OriginalBillId LIKE 'ZZ97%'); DELETE FROM ReopenBillMains WHERE OriginalBillId LIKE 'ZZ97%'; DELETE FROM TableNo WHERE TableNo LIKE 'ZZ97-%'`);
  await sql(`DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId = '99-D6X01-00'); DELETE FROM tblBillingMains WHERE memberId = '99-D6X01-00'; DELETE FROM tblMembers WHERE memberId = '99-D6X01-00'`);
}
(async () => {
  await cleanup(); await wipe();
  const u = await makeUser('d6deck', 1);
  for (const [id, t] of [['ZZ9701', 'ZZ97-T1'], ['ZZ9702', 'ZZ97-T2']]) {
    await hsql(`INSERT INTO BillMain (BillID, CDate, TableNo, Kot, Guest, NOGuest, Total, Service, Discount, GTotal, Advance, Net, UserName, Status, Type, Remarks, Monthof, Timing, Post, RType, RDate, GST, ResID, Name, Address, CustomerType, CustomerId, PStatus, created_at, updated_at, PackingCharges, GuestCharges) VALUES (@b, @d, @t, '1', 'Demo', 2, 1850, 0, 0, 1850, 0, 1850, 'demo', 'Close', 1, '', 'Dec', '01:00:00', 0, 'Credit', GETDATE(), 0, 1, '', '', 'Member', '00-000000-00', 0, GETDATE(), GETDATE(), 0, 0)`, { b: id, d: today, t });
    await hsql(`INSERT INTO BillDetail (BillID, Code, Qty, ISize, Price, Amount, ResID, MenuId, created_at, updated_at) VALUES (@b, 1, 1, 'F', 1850, 1850, 1, 1, GETDATE(), GETDATE())`, { b: id });
  }
  await hsql(`INSERT INTO TableNo (TableNo, Seats, ResID, Status, typeID, Hall, OrderBy) VALUES ('ZZ97-T2', 4, 1, 0, 1, 'Cafe Gym', 99)`);
  await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit]) VALUES ('99-D6X01-00', '01', 'Demo Registration Member', 1, 0, 1000)`);
  for (const f of [0, 0]) { await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (3, 1999, '1999-03-01', '99-D6X01-00', 0, 0, 5000, 5000, 0, 0, 0, @f)`, { f }); }
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    const nc = await b.newContext({ viewport: VP }); const p = await nc.newPage();
    await p.goto(NEW + '/login'); await p.getByLabel('Email').fill(u.email); await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await p.getByRole('button', { name: 'Sign in' }).click(); await p.getByTestId('whoami').waitFor();
    await step('new-update', async () => { await p.goto(NEW + '/restaurant/update-bill'); await p.getByLabel('Restaurant').selectOption('1'); await p.getByLabel('Bill number').fill('ZZ9701'); await p.getByRole('button', { name: 'Get bill details' }).click(); await p.getByText('ZZ97-T1').waitFor(); await p.getByLabel('Payment type').selectOption('Cash'); await snap(p, 'new-updatebill'); });
    await step('new-reopen', async () => { await p.goto(NEW + '/restaurant/reopen-bill'); await p.getByLabel('Restaurant').selectOption('1'); await p.getByLabel('Bill number').fill('ZZ9702'); await p.getByLabel('Reason').fill('Wrong amount entered'); await p.getByRole('button', { name: 'Reopen bill' }).click(); await p.getByText(/Bill reopened/).waitFor(); await p.waitForTimeout(1200); await snap(p, 'new-reopenbill'); });
    await step('new-delete', async () => { await p.goto(NEW + '/restaurant/delete-bill'); await p.getByLabel('Restaurant').selectOption('1'); await p.getByLabel('Bill number').fill('ZZ9701'); await p.getByLabel('Reason').fill('Entered twice'); await p.getByRole('button', { name: 'Delete bill' }).click(); await p.getByRole('dialog').waitFor(); await snap(p, 'new-deletebill'); });
    await step('new-regfee', async () => { await p.goto(NEW + '/billing/delete-registration-fee'); await p.getByLabel('Member ID').fill('99-D6X01-00'); await p.getByRole('row', { name: /Demo Registration/ }).first().waitFor(); await p.getByLabel('Select all').check(); await snap(p, 'new-regfee'); });
    await nc.close();
    const oc = await b.newContext({ viewport: VP }); const o = await oc.newPage();
    await o.goto(OLD + '/login', { timeout: 90000 }); await o.waitForTimeout(8000);
    await o.getByPlaceholder('Email').fill(u.email); await o.getByPlaceholder('Enter password').fill(PASSWORD); await o.getByRole('button', { name: 'Continue' }).click();
    await o.waitForURL((x) => !x.pathname.includes('login'), { timeout: 40000 });
    for (const [url, f] of [['/transaction/update-bill', 'old-updatebill'], ['/transaction/reopen-bill', 'old-reopenbill'], ['/transaction/delete-bill', 'old-deletebill'], ['/transaction/delete-registration-fee', 'old-regfee']])
      await step(f, async () => { await o.goto(OLD + url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await o.waitForTimeout(9000); await blur(o); await snap(o, f); });
    await oc.close();
  } finally { await b.close(); await wipe(); await cleanup(); await close(); }
})();
