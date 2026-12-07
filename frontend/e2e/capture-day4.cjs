// Screenshots for the Day 4 slides (old software :3000 vs new :3100). A throw-away demo member with made-up details is
// used for every profile / wizard picture; lists that show real members are blurred. Everything created is removed at the end.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('@playwright/test');
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');

const OUT = path.resolve(__dirname, '../../docs/deck/shots');
const NEW = 'http://localhost:3100', OLD = 'http://localhost:3000', API = 'http://localhost:5200';
const VP = { width: 1440, height: 900 };
const MID = '99-888001-00';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const snap = async (p, f) => { await p.screenshot({ path: path.join(OUT, f + '.png') }); console.log('ok', f); };
const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); } };
const blur = (p) => p.addStyleTag({ content: 'tbody td, [role=listbox] li, ul.divide-y li { filter: blur(5px) !important; }' });

async function wipe() {
  await sql(`DELETE FROM tblBankDetails WHERE memberId LIKE '99-888%'; DELETE FROM tblMembersAssociates WHERE memberId LIKE '99-888%'; DELETE FROM MemberDocument WHERE memberId LIKE '99-888%'; DELETE FROM tblMembersFacilities WHERE memberId LIKE '99-888%';
             DELETE FROM MembershipLogs WHERE memberId LIKE '99-888%'; DELETE FROM MemberRegistrationProgresses WHERE memberId LIKE '99-888%'; DELETE FROM IntorductoryLetter WHERE memberid LIKE '99-888%'; DELETE FROM tblMembers WHERE memberId LIKE '99-888%';
             DELETE FROM TblLogs WHERE LogDescription LIKE '%"MemberId":"99-888%'; DELETE FROM AffiliatedClub WHERE Name LIKE 'Demo Club%'`);
  await sql(`DELETE FROM [Hotel].dbo.DiscountCards WHERE CardType = 'Demo'`).catch(() => {});
  try { const m = /^UPLOAD_DIR=(.+)$/m.exec(fs.readFileSync(path.resolve(__dirname, '../../backend/.env'), 'utf8')); if (m) for (const f of ['MemberPhotos', 'AssociatePhotos', 'BankCheques', 'MemberDocuments']) fs.rmSync(path.join(m[1].trim(), f, MID), { recursive: true, force: true }); } catch {}
}
const call = (page, p, body, method = 'POST') => page.evaluate(async ([p, b, m]) => {
  const tok = JSON.parse(sessionStorage.getItem('gk.session')).token;
  const r = await fetch('http://localhost:5200' + p, { method: m, headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` }, body: JSON.stringify(b) });
  return r.json();
}, [p, body, method]);

(async () => {
  await cleanup(); await wipe();
  const u = await makeUser('d4deck', 1);
  const typeId = (await sql(`SELECT TOP 1 d.MemberTypeId t FROM tblFacilitySegmentDetails d JOIN tblFacilitySegmentMasters m ON m.FacilityCode = d.FacilityCode WHERE d.is_deleted = 0 AND m.is_deleted = 0`))[0].t;
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    // ------------------------------------------------ NEW
    const nc = await b.newContext({ viewport: VP }); const p = await nc.newPage();
    await p.goto(NEW + '/login'); await p.getByLabel('Email').fill(u.email); await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await p.getByRole('button', { name: 'Sign in' }).click(); await p.getByTestId('whoami').waitFor();

    await step('new-members', async () => { await p.goto(NEW + '/members'); await p.getByRole('table').waitFor(); await blur(p); await p.waitForTimeout(400); await snap(p, 'new-members'); });
    await step('new-members-empty', async () => { await p.getByLabel('Search members').fill('zzzqq-nobody'); await p.waitForTimeout(400); await snap(p, 'new-members-nomatch'); });
    await step('new-wizard-validation', async () => {
      await p.goto(NEW + '/members/register'); await p.getByRole('heading', { name: /^Step 1/ }).waitFor();
      await p.getByRole('button', { name: 'Save and continue' }).click(); await p.waitForTimeout(500); await snap(p, 'new-wizard-validation');
    });
    // build the demo member through the real screens
    await step('new-wizard-1', async () => {
      await p.goto(NEW + '/members/register'); await p.getByRole('heading', { name: /^Step 1/ }).waitFor();
      await p.getByLabel('Member ID', { exact: true }).fill(MID); await p.getByLabel('Member type').selectOption(typeId); await p.getByLabel('Title').selectOption('Mr');
      await p.getByLabel('Full name').fill('Demo Member'); await p.getByLabel('Date of birth').fill('1988-04-12'); await p.getByLabel('Membership fee (Rs)').fill('50000');
      await p.getByRole('button', { name: 'Add a cheque' }).click(); await p.getByLabel('Bank', { exact: true }).fill('HBL'); await p.getByLabel('Cheque no.').fill('000123'); await p.getByLabel('Amount (Rs)').fill('50000');
      await p.getByLabel('Scan of the cheque').setInputFiles({ name: 'cheque.png', mimeType: 'image/png', buffer: PNG });
      await p.getByRole('link', { name: 'View uploaded file' }).waitFor(); await snap(p, 'new-wizard-1');
      await p.getByRole('button', { name: 'Save and continue' }).click(); await p.getByRole('heading', { name: /^Step 2/ }).waitFor();
    });
    await step('new-wizard-2', async () => { await p.getByLabel('Membership status').selectOption('1'); await snap(p, 'new-wizard-2'); await p.getByRole('button', { name: 'Save and continue' }).click(); await p.getByRole('heading', { name: /^Step 3/ }).waitFor(); });
    await step('new-wizard-3', async () => {
      await p.getByLabel('Father or husband name').fill('Demo Father'); await p.getByLabel('Gender').selectOption('Male'); await p.getByLabel('CNIC', { exact: true }).fill('34101-0000000-0');
      await p.getByLabel('Mobile', { exact: true }).first().fill('03000000000'); await p.getByLabel('E-mail', { exact: true }).first().fill('demo@example.com'); await p.getByLabel('City', { exact: true }).first().fill('Gujranwala');
      await p.getByLabel('Occupation').fill('Engineer'); await p.getByLabel('Credit limit (Rs)').fill('25000');
      await p.getByLabel('CNIC', { exact: true }).fill('1234'); await p.getByRole('button', { name: 'Save and continue' }).click(); await p.waitForTimeout(500); await snap(p, 'new-wizard-3-error');
      await p.getByLabel('CNIC', { exact: true }).fill('34101-0000000-0'); await p.evaluate(() => window.scrollTo(0, 0)); await snap(p, 'new-wizard-3');
      await p.getByRole('button', { name: 'Save and continue' }).click(); await p.getByRole('heading', { name: /^Step 4/ }).waitFor();
    });
    await step('new-wizard-4', async () => {
      await p.getByRole('button', { name: 'Add a family member' }).click(); await p.getByLabel('Name', { exact: true }).fill('Demo Spouse'); await p.getByLabel('Relation').selectOption({ index: 1 }); await p.getByLabel('Gender', { exact: true }).selectOption('Female');
      await snap(p, 'new-wizard-4'); await p.getByRole('button', { name: 'Save and continue' }).click(); await p.getByRole('heading', { name: /^Step 5/ }).waitFor();
    });
    await step('new-wizard-5', async () => {
      await p.getByRole('button', { name: 'Add a document' }).click(); await p.getByLabel('Document', { exact: true }).fill('CNIC copy');
      await p.getByLabel('File', { exact: true }).setInputFiles({ name: 'cnic.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
      await p.getByRole('link', { name: 'View uploaded file' }).waitFor(); await snap(p, 'new-wizard-5'); await p.getByRole('button', { name: 'Save and continue' }).click(); await p.getByRole('heading', { name: /^Step 6/ }).waitFor();
    });
    await step('new-wizard-6', async () => {
      await p.getByRole('checkbox', { name: /^Charge / }).first().waitFor(); await p.getByRole('checkbox', { name: /^Charge / }).first().check(); await p.getByRole('checkbox', { name: /^Charge / }).nth(1).check().catch(() => {});
      await snap(p, 'new-wizard-6'); await p.getByRole('button', { name: 'Finish registration' }).click(); await p.waitForURL(/\/members\/\d+$/); await p.getByRole('heading', { level: 1 }).waitFor(); await p.waitForTimeout(600);
    });
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0]?.id;
    await step('new-profile', async () => { await snap(p, 'new-profile'); });
    for (const [tab, f] of [['Bank details', 'new-profile-bank'], ['Family', 'new-profile-family'], ['Documents', 'new-profile-docs'], ['Facilities', 'new-profile-facilities'], ['History', 'new-profile-history']])
      await step(f, async () => { await p.getByRole('tab', { name: tab }).click(); await p.waitForTimeout(700); await snap(p, f); });
    await step('new-profile-status', async () => { await p.getByRole('button', { name: 'Change status' }).click(); await p.waitForTimeout(400); await snap(p, 'new-profile-status'); await p.getByRole('button', { name: 'Cancel' }).click(); });
    await step('new-profile-delete', async () => { await p.getByRole('button', { name: 'Delete' }).click(); await p.waitForTimeout(400); await snap(p, 'new-profile-delete'); await p.getByRole('button', { name: 'Cancel' }).click(); });
    await step('new-wizard-edit', async () => { await p.goto(NEW + `/members/register?m=${MID}`); await p.getByLabel('Full name').waitFor(); await p.waitForTimeout(600); await snap(p, 'new-wizard-edit'); });
    await step('new-status-page', async () => {
      await p.goto(NEW + '/members/status'); await snap(p, 'new-status-empty');
      await p.getByLabel('Find a member').fill('Demo Mem'); await p.getByRole('button', { name: /Demo Member/ }).click(); await p.getByLabel('New status').selectOption('4'); await p.getByRole('button', { name: 'Update status' }).click(); await p.waitForTimeout(500); await snap(p, 'new-status-confirm');
      await p.getByRole('button', { name: 'Cancel' }).click(); await p.getByLabel('New status').selectOption('1'); await p.getByRole('button', { name: 'Update status' }).click(); await p.waitForTimeout(500); await snap(p, 'new-status-same');
    });
    // letters
    await step('new-letters', async () => {
      await call(p, '/api/AffiliatedClubs', { name: 'Demo Club Lahore', city: 'Lahore', email: 'club@example.com' });
      const clubId = (await sql(`SELECT TOP 1 Id id FROM AffiliatedClub WHERE Name LIKE 'Demo Club%'`))[0].id;
      for (let i = 0; i < 3; i++) await p.request.post(API + '/api/IntroductoryLetter/SaveIntroductoryLetter', { data: { memberid: MID, vdate: '2027-01-15', clubId } });
      await p.goto(NEW + '/members/letters'); await p.getByRole('table').waitFor(); await snap(p, 'new-letters');
      await p.getByRole('button', { name: /^Reject letter for/ }).first().click(); await p.getByRole('dialog').getByRole('button', { name: 'Reject letter' }).click(); await p.waitForTimeout(400); await snap(p, 'new-letters-reject');
      await p.getByLabel('Reason').fill('Not eligible this month'); await p.getByRole('dialog').getByRole('button', { name: 'Reject letter' }).click(); await p.waitForTimeout(800);
      await p.getByRole('button', { name: /^Approve letter for/ }).first().click(); await p.waitForTimeout(800);
      await p.getByRole('tab', { name: 'All' }).click(); await p.waitForTimeout(700); await snap(p, 'new-letters-all');
    });
    await step('new-letters-empty', async () => { await p.getByRole('tab', { name: 'Rejected' }).click(); await p.waitForTimeout(500); await snap(p, 'new-letters-rejected'); });
    // discount
    await step('new-discount', async () => {
      await p.goto(NEW + '/setup/discount-cards'); await p.getByRole('table').waitFor(); await snap(p, 'new-discount-cards');
      await p.getByRole('button', { name: /^Add card/i }).click(); await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(400); await snap(p, 'new-discount-validation');
      await p.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      await p.goto(NEW + '/setup/discount-banks'); await p.getByRole('table').waitFor(); await snap(p, 'new-discount-banks');
    });
    await nc.close();

    // ------------------------------------------------ OLD
    const oc = await b.newContext({ viewport: VP }); const o = await oc.newPage();
    await o.goto(OLD + '/login', { timeout: 90000 }); await o.waitForTimeout(8000);
    await o.getByPlaceholder('Email').fill(u.email); await o.getByPlaceholder('Enter password').fill(PASSWORD); await o.getByRole('button', { name: 'Continue' }).click();
    await o.waitForURL((x) => !x.pathname.includes('login'), { timeout: 40000 });
    const go = async (url) => { await o.goto(OLD + url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await o.waitForSelector('tbody tr', { timeout: 80000 }).catch(() => {}); await o.waitForTimeout(2500); };
    await step('old-registration', async () => { await go('/transaction/registeration'); await blur(o); await o.waitForTimeout(300); await snap(o, 'old-registration'); });
    await step('old-registration-add', async () => { await o.getByRole('button', { name: 'Add Member' }).click(); await o.waitForTimeout(2500); await snap(o, 'old-registration-add'); });
    await step('old-registration-add-validation', async () => { await o.getByRole('button', { name: /next|continue|save/i }).last().click(); await o.waitForTimeout(1200); await snap(o, 'old-registration-validation'); });
    await step('old-update-status', async () => { await o.goto(OLD + '/transaction/update-status', { waitUntil: 'domcontentloaded' }); await o.waitForTimeout(6000); await snap(o, 'old-update-status'); });
    await step('old-discount', async () => { await go('/transaction/discount-cards'); await snap(o, 'old-discount-cards'); });
    await step('old-discount-add', async () => { await o.getByRole('button', { name: 'Add Discount Card' }).click(); await o.waitForTimeout(1500); await snap(o, 'old-discount-add'); });
    await step('old-member-dashboard', async () => { await o.goto(OLD + '/member/member-details', { waitUntil: 'domcontentloaded', timeout: 90000 }); await o.waitForTimeout(25000); await blur(o); await snap(o, 'old-member-details'); });
    await oc.close();
  } finally { await b.close(); await wipe(); await cleanup(); await close(); }
})();
