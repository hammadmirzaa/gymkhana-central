// Builds the progress deck. Run: node build-deck.js   (from docs/deck; screenshots in ./shots, live proof in evidence.json)
// Each project day appends its slides below (see the "DAY n" blocks) and the deck is rebuilt.
const path = require('node:path');
const fs = require('node:fs');
const pptxgen = require('pptxgenjs');

const SHOTS = path.join(__dirname, 'shots');
const EV = JSON.parse(fs.readFileSync(path.join(__dirname, 'evidence.json'), 'utf8'));
const OUT = path.join(__dirname, 'Gymkhana-Central-Progress-Day-1-to-6.pptx');

// ---------- look
const C = { dark: '1B1B1F', red: 'A31621', redDark: '7A0F17', grey: '6B6F76', light: 'F3F3F4', line: 'D9DADD', white: 'FFFFFF', green: '1E7B4F', greenBg: 'E6F3EC', redBg: 'FBE9EA', text: '26272B' };
const HEAD = 'Cambria', BODY = 'Calibri', MONO = 'Courier New';
const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5
pres.title = 'Gymkhana Central - progress report, Days 1 to 5';
pres.author = 'Gymkhana Central project';
pres.company = 'Gujranwala Gymkhana';
pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };

pres.defineSlideMaster({
  title: 'CONTENT', background: { color: C.white },
  objects: [{ text: { text: 'Gymkhana Central  |  Progress report', options: { x: 0.5, y: 7.05, w: 6, h: 0.3, fontFace: BODY, fontSize: 10, color: C.grey, margin: 0 } } }],
  slideNumber: { x: 12.3, y: 7.05, w: 0.6, h: 0.3, fontFace: BODY, fontSize: 10, color: C.grey, align: 'right', margin: 0 },
});
pres.defineSlideMaster({ title: 'DARK', background: { color: C.dark } });

const SEC = {};
const section = (t) => { SEC.cur = t; pres.addSection({ title: t }); };
const slide = (master = 'CONTENT') => pres.addSlide({ masterName: master, sectionTitle: SEC.cur });

const shot = (f) => path.join(SHOTS, f + '.png');
const exists = (f) => fs.existsSync(shot(f));

function title(s, text, sub) {
  s.addText(text, { x: 0.5, y: 0.3, w: 12.3, h: 0.65, fontFace: HEAD, fontSize: 30, bold: true, color: C.dark, margin: 0, isTextBox: true, valign: 'middle' });
  if (sub) s.addText(sub, { x: 0.5, y: 0.95, w: 12.3, h: 0.35, fontFace: BODY, fontSize: 15, color: C.grey, margin: 0, isTextBox: true });
}
function tag(s, text, x, y, w, kind) {
  const fill = kind === 'before' ? C.grey : kind === 'after' ? C.red : kind === 'bad' ? C.redDark : C.green;
  s.addText(text, { x, y, w, h: 0.32, fontFace: BODY, fontSize: 12, bold: true, color: C.white, fill: { color: fill }, align: 'center', valign: 'middle', margin: 0, isTextBox: true, rectRadius: 0.05, shape: pres.ShapeType.roundRect });
}
function picture(s, f, x, y, w, alt) {
  if (!exists(f)) throw new Error('missing screenshot ' + f);
  s.addShape(pres.ShapeType.rect, { x: x - 0.02, y: y - 0.02, w: w + 0.04, h: w / 1.6 + 0.04, fill: { color: C.white }, line: { color: C.line, width: 1 } });
  s.addImage({ path: shot(f), x, y, w, h: w / 1.6, altText: alt || f });
}
function bullets(s, items, x, y, w, h, opt = {}) {
  s.addText(items.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < items.length - 1, paraSpaceAfter: 5 } })), {
    x, y, w, h, fontFace: BODY, fontSize: opt.size || 14, color: C.text, margin: 0, valign: 'top', isTextBox: true,
  });
}
function notes(s, t) { s.addNotes(t); }

// ---------- slide kinds
function pair({ t, sub, old, nw, oldTag = 'BEFORE  |  old software', newTag = 'AFTER  |  Gymkhana Central', oldNotes, newNotes, speaker, oldAlt, newAlt }) {
  const s = slide(); title(s, t, sub);
  tag(s, oldTag, 0.5, 1.42, 6.0, 'before'); tag(s, newTag, 6.83, 1.42, 6.0, 'after');
  picture(s, old, 0.5, 1.82, 6.0, oldAlt); picture(s, nw, 6.83, 1.82, 6.0, newAlt);
  bullets(s, oldNotes, 0.5, 5.75, 6.0, 1.25); bullets(s, newNotes, 6.83, 5.75, 6.0, 1.25);
  if (speaker) notes(s, speaker);
  return s;
}
function single({ t, sub, img, tagText, bulletsList, speaker, kind = 'after' }) {
  const s = slide(); title(s, t, sub);
  tag(s, tagText, 0.5, 1.42, 7.6, kind);
  picture(s, img, 0.5, 1.82, 7.6);
  bullets(s, bulletsList, 8.5, 1.82, 4.35, 4.9, { size: 15 });
  if (speaker) notes(s, speaker);
  return s;
}
function quadWithNotes(o) {
  const s = slide(); title(s, o.t, o.sub);
  const PW = 3.7, cx = [0.5, 4.4], cy = [1.5, 4.25];
  o.items.forEach((it, i) => {
    const x = cx[i % 2], y = cy[Math.floor(i / 2)];
    tag(s, it.label, x, y, PW, it.kind || 'after');
    picture(s, it.img, x, y + 0.38, PW, it.label);
  });
  bullets(s, o.bulletsList, 8.55, 1.5, 4.3, 5.2, { size: 15 });
  if (o.speaker) notes(s, o.speaker);
  return s;
}
function evidence({ t, sub, oldLabel, oldText, newLabel, newText, bulletsList, speaker, oldKind = 'bad' }) {
  const s = slide(); title(s, t, sub);
  tag(s, oldLabel, 0.5, 1.5, 6.0, oldKind); tag(s, newLabel, 6.83, 1.5, 6.0, 'good');
  s.addText(oldText, { x: 0.5, y: 1.9, w: 6.0, h: 2.75, fontFace: MONO, fontSize: 12, color: C.text, fill: { color: C.redBg }, margin: 0.12, valign: 'top', isTextBox: true });
  s.addText(newText, { x: 6.83, y: 1.9, w: 6.0, h: 2.75, fontFace: MONO, fontSize: 12, color: C.text, fill: { color: C.greenBg }, margin: 0.12, valign: 'top', isTextBox: true });
  bullets(s, bulletsList, 0.5, 4.95, 12.3, 1.95, { size: 15 });
  if (speaker) notes(s, speaker);
  return s;
}
function divider(day, name, sub, points) {
  const s = slide('DARK');
  s.addText(day, { x: 0.8, y: 1.3, w: 6, h: 1.4, fontFace: HEAD, fontSize: 66, bold: true, color: 'E04A55', margin: 0, isTextBox: true });
  s.addText(name, { x: 0.8, y: 2.7, w: 11.5, h: 0.9, fontFace: HEAD, fontSize: 38, bold: true, color: C.white, margin: 0, isTextBox: true });
  s.addText(sub, { x: 0.8, y: 3.6, w: 11, h: 0.6, fontFace: BODY, fontSize: 18, color: 'C9CBD1', margin: 0, isTextBox: true });
  s.addText(points.map((p, i) => ({ text: p, options: { bullet: { indent: 16 }, breakLine: i < points.length - 1, paraSpaceAfter: 6 } })), { x: 0.8, y: 4.6, w: 11.5, h: 2.2, fontFace: BODY, fontSize: 17, color: C.white, margin: 0, valign: 'top', isTextBox: true });
  return s;
}
const short = (v, n = 300) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t.length > n ? t.slice(0, n) + ' ...' : t; };
const j = (o, n) => short(JSON.stringify(o), n);

// =====================================================================================================
// OPENING
// =====================================================================================================
section('Opening');
{
  const s = slide('DARK');
  s.addShape(pres.ShapeType.roundRect, { x: 0.8, y: 0.6, w: 2.0, h: 2.0, rectRadius: 0.12, fill: { color: C.white }, line: { color: C.white, width: 0 } });
  s.addImage({ path: path.join(__dirname, '../../frontend/public/brand/logo.png'), x: 0.95, y: 0.75, w: 1.7, h: 1.7, altText: 'Gujranwala Gymkhana logo', sizing: { type: 'contain', w: 1.7, h: 1.7 } });
  s.addText('Gymkhana Central', { x: 0.8, y: 2.6, w: 11.5, h: 1.1, fontFace: HEAD, fontSize: 54, bold: true, color: C.white, margin: 0, isTextBox: true });
  s.addText('One place to run the club', { x: 0.8, y: 3.7, w: 11, h: 0.5, fontFace: BODY, fontSize: 22, color: 'E04A55', margin: 0, isTextBox: true });
  s.addText('Progress report: Days 1 to 5, before and after', { x: 0.8, y: 4.7, w: 11, h: 0.5, fontFace: BODY, fontSize: 20, color: C.white, margin: 0, isTextBox: true });
  s.addText('Every screen shown here is a real screenshot of the old software and of the new software, taken on the same data on 2 December 2026.', { x: 0.8, y: 5.3, w: 10.5, h: 0.8, fontFace: BODY, fontSize: 15, color: 'C9CBD1', margin: 0, isTextBox: true });
  notes(s, 'Audience: committee, GM, accounts staff and the technical team. Old = the current Club Smart software (running on :3000/:5153 locally). New = Gymkhana Central (:3100/:5200). Both read the same local copy of the SQL Server data; the live server is untouched until the end of the project.');
}
{
  const s = slide(); title(s, 'Where we are', 'Days 1 to 5 of the 16-day plan are finished and tested');
  const stat = (n, label, x, y) => {
    s.addText(n, { x, y, w: 3.9, h: 0.9, fontFace: HEAD, fontSize: 54, bold: true, color: C.red, margin: 0, isTextBox: true });
    s.addText(label, { x, y: y + 0.95, w: 3.7, h: 0.8, fontFace: BODY, fontSize: 15, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  };
  stat('344', 'of the old 459 server calls rebuilt (counted by calling every old address on the new server)', 0.5, 1.6);
  stat('260', 'automatic server tests pass (52 + 75 + 44 + 44 + 45)', 4.7, 1.6);
  stat('69', 'automatic browser tests pass in Edge (19 + 17 + 14 + 13 + 5 + 1)', 8.9, 1.6);
  stat('48', 'members whose November bill was wrong: found, fixed, audit-logged', 0.5, 3.9);
  stat('15', 'old problems fixed on the way (3 in Day 3, 6 in Day 4, 4 in Day 5, 2 in Day 6)', 4.7, 3.9);
  stat('0', 'test records left in the database after all tests', 8.9, 3.9);
  s.addText('Not yet built: reports and the food and store dashboards (Day 7), settings and messaging screens, payment gateway. Nothing from the old software is being dropped.', { x: 0.5, y: 6.2, w: 12.3, h: 0.7, fontFace: BODY, fontSize: 14, color: C.grey, margin: 0, isTextBox: true });
  notes(s, '252 = about 45 by end of Day 2, plus roughly 85 in Day 3, plus 51 in Day 4, plus 71 in Day 5, plus 84 in Day 6. 344 is the live count (every old address called on the new server). Total old endpoints: 459 in the compiled GymKhana.dll. Tests: backend vitest 260/260, browser Playwright 69/69.');
}
{
  const s = slide(); title(s, 'What is being rebuilt, and how it is kept safe', 'Same data, new engine, new screens');
  const col = (hd, lines, x, kind) => {
    tag(s, hd, x, 1.5, 3.9, kind);
    bullets(s, lines, x, 1.95, 3.9, 3.3, { size: 14 });
  };
  col('OLD SOFTWARE', ['ASP.NET Core server (compiled, no source)', 'Next.js dashboard "Club Smart"', '459 server calls, about 89 screens', 'SQL Server: gymkhana, Hotel, GeneralStore'], 0.5, 'before');
  col('NEW SOFTWARE', ['NestJS server (readable source, tested)', 'Next.js dashboard "Gymkhana Central"', 'Same SQL Server databases and tables', 'Same addresses and answers, so tablet and mobile apps keep working'], 4.72, 'after');
  col('HOW WE STAY SAFE', ['Work only on the local copy, never the live server', 'Every new answer compared with the old server on the same data', 'Database changes ship as numbered scripts with a rollback', 'Server work happens at the very end'], 8.95, 'good');
  s.addText('Rule from the owner: everything in the old software must exist in the new one. Nothing is skipped or deleted.', { x: 0.5, y: 5.6, w: 12.3, h: 0.6, fontFace: HEAD, fontSize: 18, italic: true, color: C.dark, margin: 0, isTextBox: true });
  notes(s, 'The new server talks to the same databases. Because the answers match the old server (79 comparison tests in Day 3 alone), the existing mobile and tablet apps are not affected. New database changes are delivered as idempotent SQL scripts (database/migrations) so the live database never has to be copied.');
}
{
  const s = slide(); title(s, 'The 16-day plan', 'Green = finished and tested');
  const days = [['1-2', 'Foundation, billing fix, login and rights', true], ['3', 'Setup and directories', true], ['4', 'Members and registration', true], ['5', 'Billing, payments, ledgers', true], ['6', 'Restaurant, kitchen, rooms, store, mobile', false], ['7', 'Reports', false], ['8-12', 'Remaining screens and settings', false], ['13-14', 'Polish and fixes', false], ['15', 'Full testing', false], ['16', 'Hand-over and server rollout', false]];
  days.forEach(([d, label, done], i) => {
    const x = 0.5 + (i % 5) * 2.5, y = 1.7 + Math.floor(i / 5) * 2.3;
    s.addShape(pres.ShapeType.roundRect, { x, y, w: 2.3, h: 2.0, rectRadius: 0.08, fill: { color: done ? C.greenBg : C.light }, line: { color: done ? C.green : C.line, width: 1 } });
    s.addText('Day ' + d, { x: x + 0.15, y: y + 0.15, w: 2.0, h: 0.5, fontFace: HEAD, fontSize: 22, bold: true, color: done ? C.green : C.dark, margin: 0, isTextBox: true });
    s.addText(label, { x: x + 0.15, y: y + 0.75, w: 2.0, h: 1.05, fontFace: BODY, fontSize: 14, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  });
  s.addText('From now on this deck is extended at the end of every day, with the same before and after screens and the problems found.', { x: 0.5, y: 6.4, w: 12.3, h: 0.5, fontFace: BODY, fontSize: 14, color: C.grey, margin: 0, isTextBox: true });
  notes(s, 'Plan source: Gymkhana_Software_Upgrade_Plan. Website/Members Portal and WhatsApp are outside the 16 days by the owner\'s decision.');
}

// =====================================================================================================
// DAY 1  - billing
// =====================================================================================================
section('Day 1 - Billing');
divider('Day 1', 'Foundation and the billing carry-forward fix', 'Why some members\' November bills did not include what they owed from October', ['Found the cause in the data, not by guessing', 'Fixed it once, in the database, so old and new software both benefit', 'Corrected the 48 affected bills through the real screen, with an audit trail']);
{
  const s = slide(); title(s, 'The problem: 48 members began November at zero', 'Each owed Rs 3,000 from their October registration bill');
  s.addChart(pres.charts.BAR, [
    { name: 'Before the fix', labels: ['Opening balance', 'Total November bill'], values: [0, 144000] },
    { name: 'After the fix', labels: ['Opening balance', 'Total November bill'], values: [EV.billing.opening, EV.billing.total] },
  ], {
    x: 0.5, y: 1.5, w: 7.2, h: 4.9, barDir: 'col', barGrouping: 'clustered', chartColors: [C.grey, C.red],
    showTitle: true, title: 'November bills of the 48 members, in Rs', titleFontSize: 14, titleColor: C.text, titleFontFace: '+mn-lt',
    showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 12, dataLabelColor: C.text, dataLabelFontFace: '+mn-lt', dataLabelFormatCode: '#,##0',
    catAxisLabelColor: C.text, catAxisLabelFontSize: 12, catAxisLabelFontFace: '+mn-lt', valAxisLabelColor: C.grey, valAxisLabelFontSize: 11, valAxisLabelFontFace: '+mn-lt', valAxisLabelFormatCode: '#,##0',
    valGridLine: { color: C.line, size: 0.5 }, catGridLine: { style: 'none' }, showLegend: true, legendPos: 'b', legendFontSize: 12, legendColor: C.text, legendFontFace: '+mn-lt',
  });
  bullets(s, [
    '48 new members were billed Rs 3,000 in October',
    'Those bills were saved with a "not a regular bill" flag',
    'November carry-forward only looked at regular bills',
    'So all 48 got Opening Balance 0 in November, and the ledger disagreed with the bill',
    `Corrected on the local copy: opening ${EV.billing.opening.toLocaleString('en-US')}, total ${EV.billing.total.toLocaleString('en-US')} in all`,
  ], 8.1, 1.6, 4.75, 4.9, { size: 15 });
  notes(s, 'Root cause confirmed on the data: 48 new-member registration bills (Rs 3,000 each, October) had isbill = 0. All four sp_FinalBill* procedures carried balances forward only from isbill = 1. Before: opening 0 and total 144,000 (48 x 3,000). After: opening 144,000 (48 x 3,000) and total 288,000 (48 x 6,000). Numbers read live from the database for this deck.');
}
{
  const s = slide(); title(s, 'The fix, in plain steps', 'One change in the database, tested before it was applied');
  const steps = [['1', 'Find', 'Compared every November opening balance with October closing. 48 members differed, all new registrations.'], ['2', 'Fix', 'Migration 001: carry-forward now also takes the October bill when the member has no regular bill that month. Never counted twice.'], ['3', 'Prove', 'Re-ran one member inside a rolled-back test: opening 0 to 3,000, total 3,000 to 6,000.'], ['4', 'Correct', 'Used the new "Check opening balances" screen to correct the 48 bills in one click. Logged in the audit trail.']];
  steps.forEach(([n, h, d], i) => {
    const x = 0.5 + i * 3.1;
    s.addShape(pres.ShapeType.ellipse, { x, y: 1.7, w: 0.7, h: 0.7, fill: { color: C.red }, line: { color: C.red, width: 0 } });
    s.addText(n, { x, y: 1.7, w: 0.7, h: 0.7, fontFace: HEAD, fontSize: 22, bold: true, color: C.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x, y: 2.6, w: 2.8, h: 0.5, fontFace: HEAD, fontSize: 22, bold: true, color: C.dark, margin: 0, isTextBox: true });
    s.addText(d, { x, y: 3.15, w: 2.8, h: 2.3, fontFace: BODY, fontSize: 14, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  });
  s.addText('Because the fix lives in the database, the OLD software gets it as well when the script is run on the server. Originals are saved for rollback.', { x: 0.5, y: 5.8, w: 12.3, h: 0.7, fontFace: BODY, fontSize: 15, italic: true, color: C.dark, margin: 0, isTextBox: true });
  notes(s, 'Files: database/migrations/001_fix_finalbill_carry_forward.sql and database/rollback/001_revert_finalbill_carry_forward.sql. The migration uses an @backup directive that stores the original stored-procedure definitions in dbo.schema_migration_backups before altering them. Server work (running the script and repeating the correction on server data) is scheduled for the end of the project, as agreed.');
}
pair({
  t: 'Monthly bills: before and after', sub: 'Generating and checking the month\'s bills',
  old: 'old-final-bill', nw: 'new-billing-nov',
  oldNotes: ['Final Bill: one Generate Bill button', 'Month and year must be chosen first, no explanation', 'No way to see if balances were carried forward'],
  newNotes: ['Three guided steps; nothing saved until step 3', 'Step 2 checks every opening balance against last month and fixes differences in one click', 'Preview shows exactly what will be billed'],
  speaker: 'Old screen: transaction/final-bill. New screen: Billing > Monthly bills. The new screen shows November 2026 selected. Step 2 is the new Check opening balances tool (endpoint POST /api/FinalBill/opening-balance-check, new in this rebuild).',
});
single({
  t: 'The new "check opening balances" result', sub: 'Run after the 48 were corrected',
  img: 'new-billing-check', tagText: 'AFTER  |  November 2026 checked', kind: 'after',
  bulletsList: ['Green message: every opening balance matches last month\'s closing', 'Before the correction this lists the 48 members with the difference', 'Needs the FINAL_BILL edit right', 'Every correction is written to the audit log (table: invoice bill)', '5 other November members are still flagged for the GM to review'],
  speaker: 'The 5 other members flagged (opening 0 but last month closing not 0): 01-000362-00 (-42,000), 01-000880-00 (-6,000), 01-000909-00 (-3,000), 01-001059-00 (-6,000), 01-001122-00 (+3,000). Different cause from the 48; not touched because they may be deliberate resets.',
});

// =====================================================================================================
// DAY 2 - login, security
// =====================================================================================================
section('Day 2 - Login and security');
divider('Day 2', 'Login, security and permissions', 'Who may sign in, and what each person may see and change', ['Same passwords, same users: people can sign in to both systems', 'The server now enforces rights; the old server did not check anyone', 'Clear messages for wrong passwords, expired sessions and missing rights']);
pair({
  t: 'Sign-in page', sub: 'First impression and branding',
  old: 'old-login-filled', nw: 'new-login-filled',
  oldNotes: ['"Welcome Back", small club logo, sports collage inside a green map shape', 'Green "Club Smart" look; the product has no name of its own'],
  newNotes: ['Large club logo, name "Gymkhana Central", photo of the club building', 'Show/hide password, brand colours taken from the logo'],
  speaker: 'The system name "Gymkhana Central" and the use of the club building photo were confirmed by the owner. Palette comes from the logo (crimson and black). The logo background was made transparent. No gradients.',
});
pair({
  t: 'Sign-in errors: wrong password', sub: 'What a user sees when something is wrong',
  old: 'old-login-wrong', nw: 'new-login-wrong',
  oldNotes: ['A small pop-up in the corner: "Email or Password is wrong"', 'Empty form: only the browser\'s own "Please fill out this field"'],
  newNotes: ['The message sits above the form in plain words, and the email stays typed', 'An empty form names each missing field; sign-in locks for 15 minutes after 5 wrong tries'],
  speaker: 'Old empty-form behaviour (screenshot taken): the browser shows its own tooltip "Please fill out this field." New: "Email is required" and "Password is required" under each field. Lockout after 5 failures protects against password guessing.',
});
quadWithNotes({
  t: 'Sign-in states in the new software', sub: 'Every situation has a clear screen',
  items: [{ img: 'new-login-empty', label: 'Empty form' }, { img: 'new-login-wrong', label: 'Wrong password' }, { img: 'new-login-offline', label: 'Server unreachable' }, { img: 'new-login-expired', label: 'Session expired' }],
  bulletsList: ['Empty form: each missing field is named', 'Wrong password: clear message, nothing typed is lost', 'Server unreachable: tells the user to try again, not a blank page', 'Expired session: sends the user back with a "please sign in again" note', 'All four are covered by automatic browser tests'],
  speaker: 'The offline screenshot was produced by blocking the login request in the test browser. The expired screenshot is the page shown after the server rejects an old token (401).',
});
{
  const old = EV.openOld, nw = EV.openNew, staff = EV.staffNew;
  evidence({
    t: 'Found: the old server answered without a login', sub: 'Live test, same request to both servers',
    oldLabel: 'OLD  |  asks for the bank list with no login', oldText: `GET /api/ManageBanks/get-all-banks\n(no token, no password)\n\nHTTP ${old.status}\n${short(JSON.stringify(old.body), 230)}`,
    newLabel: 'NEW  |  same request', newText: `GET /api/ManageBanks/get-all-banks\n(no token)\n\nHTTP ${nw.status}\n${JSON.stringify(nw.body)}\n\nSigned in, but a user without the BANK right:\nHTTP ${staff.status}\n${JSON.stringify(staff.body)}`,
    bulletsList: ['The old server had no login check on its calls, anyone who could reach it could read or change data', 'The old dashboard even sends its delete requests with no token (checked in its source)', 'New: every call needs a signed login token, and each call checks the person\'s right on the server', 'Tablet and mobile apps are kept working: their endpoints stay open until those apps are updated (Day 6 onward)'],
    speaker: 'Evidence read live from the running old (:5153) and new (:5200) servers on 2 December 2026. Hiding a menu item in the browser is not security; the new server enforces it. Super Admin is never locked out. Default is deny if a route has no declared right.',
  });
}
pair({
  t: 'A person without rights', sub: 'Staff role has no rights assigned (kept exactly as before)',
  old: 'old-users', nw: 'new-staff-direct', oldTag: 'BEFORE  |  old software (Users screen)', newTag: 'AFTER  |  staff opens Banks directly',
  oldNotes: ['Menus are hidden in the browser only', 'Anyone could still call the data directly'],
  newNotes: ['Sidebar shows only Overview and My password', 'Opening a page by its address gives a plain permission message and "Try again"'],
  speaker: 'Roles were deliberately left as they are, by the owner\'s decision: only Super Admin and Management hold rights. The Staff user here is a temporary test user created for this screenshot and deleted afterwards.',
});
pair({ t: 'Users', sub: 'Managing who can sign in', old: 'old-users', nw: 'new-users', oldNotes: ['User Management: photo, role, application type, rights, facilities, actions', '27 users, 10 per page'], newNotes: ['Same users, search, add, edit, delete with confirmation', 'A person cannot delete their own account; passwords need 6+ characters'], speaker: 'Old route: settings/user. New route: settings/users. The old dashboard\'s Assign Facilities column is not part of the Day 2 scope and is carried forward with the later settings days.' });
pair({ t: 'Roles', sub: 'Groups of users', old: 'old-roles', nw: 'new-roles', oldNotes: ['Roles Management: 9 roles, active yes/no, rights link'], newNotes: ['Same 9 roles, none changed', 'Assigning rights to a role no longer wipes individuals\' personal exceptions (the old code did)'], speaker: 'Role names and rights are untouched, per the owner\'s decision "go with the previous roles, don\'t disturb them".' });
pair({ t: 'Rights list', sub: 'The list of things a user can be allowed to do', old: 'old-rights', nw: 'new-rights', oldNotes: ['Rights Management: 73 rights with identifiers', 'Created 5/18/2026'], newNotes: ['Same 73 rights, searchable', 'These identifiers are what the server checks on every call'], speaker: 'Rights identifiers such as BANK, FACILITY, FINAL_BILL are now checked by the server.' });
single({ t: 'Access rights: by role and by person', sub: 'Who may view, create, edit or delete each screen', img: 'new-access', tagText: 'AFTER  |  Access rights, Super Admin role chosen', bulletsList: ['One grid for a whole role', 'Also per person, for exceptions', 'A new endpoint (matrix) lets the screen grant a first right, the old one could not', 'Changes take effect on that person\'s next call, enforced by the server'], speaker: 'New endpoint GET /api/UserRoleRights/user/{id}/matrix. In the old system rights could only be edited per role in the dashboard.' });
pair({ t: 'My password', sub: 'Changing your own password', old: 'old-password', nw: 'new-password', oldNotes: ['Change-password form'], newNotes: ['You can change only your own password (the old server allowed changing anyone\'s with their old password)', 'Rules shown on the form'], speaker: 'Passwords stay bcrypt-hashed and remain compatible both ways, so people can sign in to either system.' });
pair({ t: 'Home page', sub: 'What you see after signing in', old: 'old-home', nw: 'new-home', oldNotes: ['"Club Smart" sales dashboard: sales, order takers, charts; tabs Food, Kitchen, Member, Games, Store, Room', 'Shows 0 sales on this local copy'], newNotes: ['Overview with tiles for exactly the areas this user may open', 'The sales dashboard is rebuilt with reports and the restaurant screens (Days 6 and 7)'], speaker: 'Not dropped: the old sales dashboard and its Food/Kitchen/Member/Games/Store/Room areas are in the later days of the plan.' });
pair({ t: 'Page not found', sub: 'A wrong address', old: 'old-404', nw: 'new-404', oldNotes: ['Old 404 page'], newNotes: ['Friendly message and a button back to the overview'], speaker: 'The master prompt asked for a 404 page, skeleton loaders, empty and error states and confirmations. They appear throughout this deck.' });
{
  const s = slide(); title(s, 'Day 2: deliberate differences, all for safety', 'Things that behave differently on purpose');
  const rows = [['1', 'Rights for a role no longer erase individual exceptions', 'The old code deleted them.'], ['2', 'Change only your own password', 'The old server let anyone change another person\'s with the old password.'], ['3', 'No deleting your own account; new passwords 6+ characters', 'Prevents lock-outs and weak passwords.'], ['4', 'Sign-in lock after 5 wrong tries (15 min) and security headers', 'Stops password guessing.'], ['5', 'Login also returns a signed token; all calls need it', 'Needed for server-side rights.']];
  rows.forEach(([n, a, b], i) => {
    const y = 1.55 + i * 1.05;
    s.addShape(pres.ShapeType.ellipse, { x: 0.5, y, w: 0.55, h: 0.55, fill: { color: C.red }, line: { color: C.red, width: 0 } });
    s.addText(n, { x: 0.5, y, w: 0.55, h: 0.55, fontFace: HEAD, fontSize: 18, bold: true, color: C.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(a, { x: 1.3, y: y - 0.05, w: 11.5, h: 0.4, fontFace: BODY, fontSize: 17, bold: true, color: C.dark, margin: 0, isTextBox: true });
    s.addText(b, { x: 1.3, y: y + 0.35, w: 11.5, h: 0.4, fontFace: BODY, fontSize: 14, color: C.grey, margin: 0, isTextBox: true });
  });
  notes(s, 'From docs/DAY-1-2-REPORT.md. Also: the login result keeps the old field "resturantId" (null) for compatibility.');
}

// =====================================================================================================
// DAY 3 - setup
// =====================================================================================================
section('Day 3 - Setup and directories');
divider('Day 3', 'Master setup and directories', '15 old controllers (about 85 server calls) and 13 setup screens', ['Banks, member types, professions, facilities and their rates, affiliated clubs', 'Menu categories, menu items with recipes, halls, tables, departments, cancel reasons', 'Same addresses and answers as the old server, checked 79 times on the same data']);

const SETUP_COMMON = 'Needs its own right; search, add, edit, delete with confirmation, skeleton, empty and error states';
pair({ t: 'Banks', sub: 'Where payments are received', old: 'old-bank', nw: 'new-bank', oldNotes: ['Bank Information: name, address, city, GL code, "Created By" number', '7 banks'], newNotes: ['Same 7 banks, account number and GL code in one clean list', 'Internal user numbers no longer shown; ' + 'edit and delete icons are labelled'], speaker: SETUP_COMMON + '. Right: BANK. GL code comes from the accounts database (CompAccounts) on the server.' });
pair({ t: 'Member types', sub: 'Categories of membership', old: 'old-membertype', nw: 'new-membertype', oldNotes: ['Member Type Information (found under Transaction in the old menu)', '12 types: Hereditary, National Heroes, Corporate, Family...'], newNotes: ['Now under Setup with the other lists', 'Same 12 types with code, description and active'], speaker: 'Right: MEMBERTYPE. Old route: transaction/membertype.' });
pair({ t: 'Professions', sub: 'Member occupations', old: 'old-profession', nw: 'new-profession', oldNotes: ['"No Data Found": this table is empty in the club data'], newNotes: ['Same empty table, but it says "No professions yet" and how to add the first one'], speaker: 'The Professions controller returns real HTTP status codes (the others return 200 with a code inside, as the old one did). Right: PROFESSION.' });
pair({ t: 'Facilities', sub: 'Services the club bills for', old: 'old-facility', nw: 'new-facility', oldNotes: ['Facility list in the old dashboard'], newNotes: ['Code, facility, category and active, with a line explaining what facilities are', 'GL account picked from the accounts list (server only)'], speaker: 'Right: FACILITY. The GL accounts list reads the separate CompAccounts database that exists only on the server, so it will be checked there.' });
pair({ t: 'Facility rates', sub: 'The price of each facility per member type', old: 'old-facility-details', nw: 'new-facility-rates-full', oldNotes: ['Facility Details: 41 rows, 11+ columns wide (rate, GST, attendance, monthly base...)', 'Hard to scan and edit'], newNotes: ['Facility with a rate for each member type: member, guest and family', 'Edit all rates of a facility together'], speaker: 'Right: FACILITY_DETAILS. An update that does not mention the "deleted" flag can no longer silently reset it (in the old code that could hide a facility segment).' });
pair({ t: 'Affiliated clubs', sub: 'Reciprocal clubs and their documents', old: 'old-affiliated', nw: 'new-affiliated', oldNotes: ['"No Data Found": no clubs are entered yet'], newNotes: ['"No affiliated clubs yet" with a hint; notes the list is shown in the members\' mobile app', 'The mobile app\'s club list stays open as before'], speaker: 'Right: AFFILIATED_CLUBS. Mobile routes GetClubList, GetContactDoc, GetAffiliationDoc and GetClubSOP stay public because the apps have no staff login. Document lists read the UPLOAD_DIR folder.' });
pair({ t: 'Menu categories', sub: 'Restaurant menu groups', old: 'old-menu-category', nw: 'new-menu-category', oldNotes: ['21 categories'], newNotes: ['Same 21 categories, search and edit'], speaker: 'Right: MENU_CATEGORY.' });
pair({ t: 'Menu items', sub: 'Dishes, prices and departments', old: 'old-menu-item', nw: 'new-menu-item', oldNotes: ['Menu Item: code, name, main head, department, full/half/small price, status', '163 items, 10 per page'], newNotes: ['Same items and prices', 'New chef-hat button opens the recipe editor for that dish'], speaker: 'Right: MENU_ITEM (Hotel database).' });
single({ t: 'Recipe editor for a menu item', sub: 'Ingredients taken from the general store', img: 'new-menu-recipe', tagText: 'AFTER  |  Recipe - Alfredo Pasta', bulletsList: ['Pick an ingredient from the store list', 'Amounts per full, half, small and extra-large portion', 'Add or remove ingredients, then save', 'Old server crashed when opening a recipe that had ingredients; fixed (see next slides)'], speaker: 'Endpoints: GET /api/Items/recipe, POST /api/Items/recipe/save, DELETE /api/Items/recipe. Ingredients come from the store.Item table.' });
pair({ t: 'Halls', sub: 'Restaurant halls and areas', old: 'old-hall', nw: 'new-hall', oldNotes: ['Hall Information: order, name, restaurant', '9 halls'], newNotes: ['Same 9 halls, display order editable'], speaker: 'Right: HALL.' });
pair({ t: 'Tables', sub: 'Tables in each hall', old: 'old-table', nw: 'new-table', oldNotes: ['Table list'], newNotes: ['Hall chosen from a list, seats as a number'], speaker: 'Right: TABLE.' });
pair({ t: 'Departments', sub: 'Kitchen and bar departments', old: 'old-department', nw: 'new-department', oldNotes: ['15 departments'], newNotes: ['Same 15 departments', 'Opening one by its number works now (it always failed in the old server)'], speaker: 'Right: DEPARTMENT. Old GET /api/Departments/{id} always returned an internal error.' });
pair({ t: 'Cancel reasons', sub: 'Why an order or bill is cancelled', old: 'old-cancel-reason', nw: 'new-cancel-reason', oldNotes: ['3 reasons'], newNotes: ['Same reasons; active reasons are readable by any signed-in user (needed by other screens)'], speaker: 'Right: CANCEL_REASON.' });
single({ t: 'Application types', sub: 'Which part of the club software a user belongs to', img: 'new-appsettings', tagText: 'AFTER  |  Application types', bulletsList: ['Three types: Games, Members and Restaurant', 'Each can be switched on or off, edited or deleted', 'The "with statistics" version of this list crashed in the old server; it works now', 'The old dashboard\'s separate "App Setting Groups" screen belongs to the later settings days'], speaker: 'Right: SETTINGS. Endpoint GET /api/ApplicationTypes/with-stats.' });

// ---- states, before vs after, on the Banks screen
quadWithNotes({
  t: 'Adding a bank: before and after', sub: 'The form and its validation',
  items: [{ img: 'old-banks-add', label: 'BEFORE  |  Add New Bank', kind: 'before' }, { img: 'old-banks-validation', label: 'BEFORE  |  Save pressed empty', kind: 'before' }, { img: 'new-banks-add', label: 'AFTER  |  Add bank' }, { img: 'new-banks-validation', label: 'AFTER  |  Save pressed empty' }],
  bulletsList: ['Both forms check the required fields before saving', 'Old: five required fields (name, address, account no., city, GL code)', 'New: only name and GL code are required; address and account number are optional', 'New form is checked in the browser and again on the server'],
  speaker: 'Honest note: the old form also validated. In the new form, address and account number were made optional because the existing bank records already have blank or "-" values for them.',
});
quadWithNotes({
  t: 'The new screens handle every situation', sub: 'Loading, failure, no results and risky actions',
  items: [{ img: 'new-banks-loading', label: 'Loading: skeleton rows' }, { img: 'new-banks-error', label: 'Server unreachable: Try again' }, { img: 'new-banks-nomatch', label: 'Search with no match' }, { img: 'new-banks-confirm', label: 'Delete asks to confirm' }],
  bulletsList: ['Skeleton rows instead of a blank page while loading', 'A clear error with a Try again button', 'Search says "Nothing matches your search"', 'Delete always asks first, and says what will be removed', 'Same behaviour on all 13 setup screens'],
  speaker: 'Loading shot: a 4-second delay was injected into the request to capture it. Error shot: the request was blocked in the test browser. Nothing was saved or deleted while taking these screenshots.',
});
single({ t: 'Editing a record', sub: 'Banks as the example', img: 'new-banks-edit', tagText: 'AFTER  |  Edit bank', bulletsList: ['Same form as Add, filled in', 'Cancel closes without saving', 'Changes are checked again on the server', 'A saved record shows a success message, a failure shows why'], speaker: 'The automatic browser tests add, edit, delete and verify a record on every master screen and remove it afterwards.' });

// ---- three old crashes
{
  const a = EV.deptOld, b = EV.deptNew;
  evidence({
    t: 'Old crash 1: opening a department by number', sub: 'Departments and day closings',
    oldLabel: 'OLD  |  GET /api/Departments/1', oldText: `HTTP ${a.status}\n${short(JSON.stringify(a.body), 360)}`,
    newLabel: 'NEW  |  GET /api/Departments/1', newText: `HTTP ${b.status}\n${JSON.stringify(b.body)}`,
    bulletsList: ['Cause: the old code passed text where a number was expected', 'Always failed, for every department', 'Same fix applied to day closings'],
    speaker: 'Read live from both servers on 2 December 2026.',
  });
}
{
  const a = EV.statsOld, b = EV.statsNew;
  evidence({
    t: 'Old crash 2: application types with statistics', sub: 'Settings',
    oldLabel: 'OLD  |  GET /api/ApplicationTypes/with-stats', oldText: `HTTP ${a.status}\n${short(JSON.stringify(a.body), 360)}`,
    newLabel: 'NEW  |  same request', newText: `HTTP ${b.status}\n${short(JSON.stringify(b.body), 360)}`,
    bulletsList: ['Cause: two database operations started at the same time on one connection', 'The new server runs them one after another'],
    speaker: 'Read live from both servers.',
  });
}
{
  const a = EV.recipeOld, b = EV.recipeNew, it = EV.recipeItem;
  const nIng = b.body?.data?.ingredientCount;
  evidence({
    t: 'Old crash 3: opening a recipe that has ingredients', sub: 'Menu items',
    oldLabel: `OLD  |  GET /api/Items/recipe (item ${it.c})`, oldText: `HTTP ${a.status}\n${short(JSON.stringify(a.body), 360)}`,
    newLabel: 'NEW  |  same request', newText: `HTTP ${b.status}\nresponseMessage: "${b.body?.responseMessage}"\nitemName: "${b.body?.data?.itemName}"\ningredientCount: ${nIng}`,
    bulletsList: ['Cause: the old code compared text with a number when matching store items', 'Happened for every dish that has ingredients, so recipes could never be opened', 'New: the recipe opens, and can be edited and saved'],
    speaker: 'Item chosen automatically: the first menu item that has ingredients in the Hotel database.',
  });
}
{
  const s = slide(); title(s, 'One safety improvement in the master data', 'Updates can no longer hide a record by accident');
  bullets(s, ['In the old code an update that did not mention the "deleted" flag reset it', 'On facility rates that could silently hide a facility segment', 'The new server never changes that flag unless the request says so', 'Old behaviour that is harmless was kept on purpose: partial updates still reset other omitted fields, exactly as before'], 0.5, 1.7, 7.4, 4.5, { size: 17 });
  s.addShape(pres.ShapeType.roundRect, { x: 8.4, y: 1.8, w: 4.4, h: 3.8, rectRadius: 0.1, fill: { color: C.light }, line: { color: C.line, width: 1 } });
  s.addText('Why it matters', { x: 8.7, y: 2.0, w: 3.8, h: 0.5, fontFace: HEAD, fontSize: 20, bold: true, color: C.red, margin: 0, isTextBox: true });
  s.addText('Billing reads the facility rate list. A rate that disappears without anyone deleting it means a member is not charged.', { x: 8.7, y: 2.6, w: 3.8, h: 2.8, fontFace: BODY, fontSize: 16, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  notes(s, 'Tested in the browser and server suites: an update without is_deleted leaves the stored flag unchanged.');
}

// =====================================================================================================
// TESTING / LIMITS / NEXT
// =====================================================================================================
// =====================================================================================================
// DAY 4 - members and registration
// =====================================================================================================
const EV4 = JSON.parse(fs.readFileSync(path.join(__dirname, 'evidence4.json'), 'utf8'));
section('Day 4 - Members and registration');
divider('Day 4', 'Membership and registration', '51 old server calls and 7 new screens, in the new "Members" menu', ['The member list, the full member profile and the six-step registration', 'Status changes, discount cards and introductory letter approvals', 'Photos, cheque scans and documents can be uploaded safely']);
pair({ t: 'Members list', sub: 'Everyone registered with the club (names are blurred in this deck)', old: 'old-registration', nw: 'new-members',
  oldNotes: ['"Register Members": a table with small icons, 10 rows per page', 'Slow to fill: the old screen takes many seconds to show 1,379 members'], newNotes: ['Search by name or member ID, filter by member type, 25 per page', 'A member count, and a clear "Nothing matches" message'],
  speaker: 'Old route: transaction/registeration. New route: Members > All members (right REGISTERATION). Real names and IDs are blurred in the screenshots because this deck is shown to everyone.' });
pair({ t: 'Registering a member: step 1', sub: 'Basic information and cheques', old: 'old-registration-add', nw: 'new-wizard-1',
  oldNotes: ['"Add Member" opens a form on top of the list', 'Everything is on one long form'], newNotes: ['Six numbered steps, each saved on its own', 'Cheque rows with a scan; the member ID format is checked as you type'],
  speaker: 'The six steps are the same as the old ones: Basic info and bank details, Membership status, Personal and contact details, Supplementary members, Documents, Facilities.' });
if (exists('old-registration-validation')) pair({ t: 'Mistakes are caught before saving', sub: 'Pressing Save on an empty first step', old: 'old-registration-validation', nw: 'new-wizard-validation', oldNotes: ['Old form checks the fields'], newNotes: ['Every problem is listed under its field in plain words', 'Steps 2 to 6 stay locked until the member exists'], speaker: 'Rules kept from the old form: member ID like 01-000123-00, mobile 03001234567 or +923001234567, CNIC 12345-1234567-1.' });
else single({ t: 'Mistakes are caught before saving', sub: 'Pressing Save on an empty first step', img: 'new-wizard-validation', tagText: 'AFTER  |  step 1 with nothing filled in', bulletsList: ['Every problem is listed under its field in plain words', 'Steps 2 to 6 stay locked until the member exists', 'Same rules as the old form: ID like 01-000123-00, mobile 03001234567, CNIC 12345-1234567-1'], speaker: 'Rules kept from the old form.' });
quadWithNotes({ t: 'Steps 2 to 5', sub: 'Status, personal details, family and documents', items: [{ img: 'new-wizard-2', label: 'Step 2: membership status' }, { img: 'new-wizard-3-error', label: 'Step 3: wrong CNIC is refused' }, { img: 'new-wizard-4', label: 'Step 4: family members' }, { img: 'new-wizard-5', label: 'Step 5: documents' }],
  bulletsList: ['Step 2: Active, Closed, Frozen, Terminated, Suspended, Waiting interview, Deferred, Absent or Rejected', 'Step 3: photo, CNIC, contact, work, card and credit limit, billing contact', 'Step 4: spouse and children, with relation, date of birth, CNIC and card', 'Step 5: scans or PDF, up to 10 MB each'], speaker: 'All uploads are checked: photos, scans and PDF only, 10 MB at most. The demo member in these pictures has made-up details.' });
single({ t: 'Step 6: facilities and family package', sub: 'What the member is charged for', img: 'new-wizard-6', tagText: 'AFTER  |  facilities offered for this member type', bulletsList: ['Only facilities that have a rate for the member type are listed', 'Tick a facility and change this member\'s rate if needed', 'Family package switch', '"Finish registration" opens the new profile'], speaker: 'Facility rates come from Setup > Facility rates (Day 3). The group heading "Other facilities" appears where a facility has no category in the data.' });
single({ t: 'Edit later: every step remembers', sub: 'The old wizard never marked steps as done', img: 'new-wizard-edit', tagText: 'AFTER  |  editing an existing member', bulletsList: ['Green ticks show which steps are complete', 'All fields come back filled in', 'The member ID cannot be changed', 'Change one step and leave'], speaker: 'The old wizard could not remember completed steps because of a missing database column (see the problems slide). Fixed with migration 002.' });
single({ t: 'Member profile', sub: 'One page for everything about a member', img: 'new-profile', tagText: 'AFTER  |  profile with photo, status and actions', bulletsList: ['Photo (or initials), status chip, family package', 'Change status, Edit and Delete follow the person\'s rights', 'Six tabs: Profile, Bank details, Family, Documents, Facilities, History', 'The old software had no single profile page'], speaker: 'The page uses GET /api/RegisterMembers/get-member/{id}, the same call as before.' });
quadWithNotes({ t: 'The profile tabs', sub: 'Bank, family, documents, history', items: [{ img: 'new-profile-bank', label: 'Bank details' }, { img: 'new-profile-family', label: 'Family' }, { img: 'new-profile-docs', label: 'Documents' }, { img: 'new-profile-history', label: 'History' }],
  bulletsList: ['Each tab has a friendly empty message when there is nothing yet', 'Cheque scans and documents open in a new tab', 'History lists every status change and everything recorded about the member', 'A member who has bills can never be deleted'], speaker: 'History reads the audit trail written by every save (TblLogs), the same trail the old software kept.' });
pair({ t: 'Updating a status', sub: 'Find a member and change their status', old: 'old-update-status', nw: 'new-status-empty',
  oldNotes: ['A search box and a status list', 'A red warning that stays on screen'], newNotes: ['Type 2 letters, pick the member, see the current status and recent changes', 'Nothing to confuse: the form appears once a member is chosen'], speaker: 'Right: UPDATE_STATUS (edit). The change is written to the member and to the history.' });
quadWithNotes({ t: 'A second look before closing a membership', sub: 'Status changes are checked', items: [{ img: 'new-status-confirm', label: 'Terminating asks first' }, { img: 'new-status-same', label: 'Same status is refused' }, { img: 'new-profile-status', label: 'Also from the profile' }, { img: 'new-profile-delete', label: 'Delete asks first' }],
  bulletsList: ['Closing, terminating or rejecting asks for confirmation', 'Choosing the status the member already has is refused', 'Status must be one of the nine known values', 'Every change records who and when'], speaker: 'Status values: 1 Active, 2 Closed, 3 Frozen, 4 Terminated, 5 Suspended, 6 Waiting interview, 7 Deferred, 8 Absent, 9 Rejected.' });
pair({ t: 'Discount cards', sub: 'What each bank card takes off a restaurant bill', old: 'old-discount-cards', nw: 'new-discount-cards',
  oldNotes: ['Cards shown as small badges in a row', 'Hard to see bank, type, percent and limit together'], newNotes: ['A table: bank, card, discount %, most off one bill, active', 'Search, add, edit, switch off, delete'], speaker: 'Right: DISCOUNT_CARDS. The restaurant and tablet apps read the active cards and the calculation without a staff login.' });
pair({ t: 'Adding a discount card', sub: 'The form', old: 'old-discount-add', nw: 'new-discount-validation',
  oldNotes: ['An upload box for a card picture and a free-text card type'], newNotes: ['Bank and card type are choices, not typing', 'Percent must be between 0.01 and 100; clear messages'], speaker: 'The card picture upload is part of the later restaurant screens; the percentage rules are the same as the old server.' });
single({ t: 'Discount banks', sub: 'Banks that offer a discount', img: 'new-discount-banks', tagText: 'AFTER  |  discount banks', bulletsList: ['A bank with cards cannot be deleted: remove the cards first, or switch the bank off', 'Duplicate names are refused', 'In the old software banks could only be added from inside the card form'], speaker: 'Endpoints: discount-banks-list, create-discount-banks, discount-banks/{id}.' });
single({ t: 'Introductory letters', sub: 'Members ask, staff approve', img: 'new-letters-all', tagText: 'AFTER  |  all requests, with Approve and Reject', bulletsList: ['Tabs: Pending, Approved, Rejected, All', 'Approve with one click; the letter becomes a PDF', 'Reject asks for a reason, which the member sees', 'The old software showed only a small icon with a count in the top bar'], speaker: 'Right: REGISTERATION (view to see, approve to decide). Requests come from the members\' mobile app. A PDF letter is made only for approved requests.' });
single({ t: 'Rejecting needs a reason', sub: 'A reason is required', img: 'new-letters-reject', tagText: 'AFTER  |  reject dialog', bulletsList: ['"Please give a reason" until one is typed', 'The reason is stored with the request', 'A pending request cannot be printed'], speaker: 'Messages (e-mail, app notification, WhatsApp) that the old server sent on approve and reject are not sent yet; see the "Not sent yet" slide.' });
{
  const o = EV4.openOld, n = EV4.openNew;
  evidence({
    t: 'Found: members\' personal data was open to anyone', sub: 'One member profile, same request to both servers (details withheld here)',
    oldLabel: 'OLD  |  GET /api/RegisterMembers/get-member/{id}, no login', oldText: `HTTP ${o.status}\nanswer: Success\n\nreturned for ONE member:\n- ${o.memberFields} member fields${o.hasNic ? ', including CNIC' : ''}${o.hasPhone ? ', mobile number' : ''}${o.hasEmail ? ', e-mail' : ''}${o.hasAddress ? ', home address' : ''}\n- ${o.bank} bank cheque(s)\n- ${o.family} family member(s)\n- ${o.documents} document(s)\n\nand the full list of ${EV4.listOld.count.toLocaleString('en-US')} members\ncould be read the same way`,
    newLabel: 'NEW  |  same request', newText: `GET /api/RegisterMembers/get-member/{id}\n(no token)\n\nHTTP ${n.status}\n${JSON.stringify(n.body)}\n\nThe member list: HTTP ${EV4.listNew.status}\n${JSON.stringify(EV4.listNew.body)}`,
    bulletsList: ['The old server returned CNIC numbers, phone numbers, addresses, cheque scans and family details to anyone who could reach it', 'Now every member call needs a login and the right REGISTERATION, UPDATE_STATUS or DISCOUNT_CARDS', 'Photos and scans are still reachable by their (long) file address, as before'],
    speaker: 'Evidence read live. No personal data is shown on this slide: only what kinds of data came back.' });
}
evidence({
  t: 'Found: the wizard never remembered a finished step', sub: 'A missing database column, hidden by an empty error handler',
  oldLabel: 'OLD  |  table MemberRegistrationProgresses', oldText: `Columns: ${EV4.progressCols.filter((c) => c !== 'Remarks').join(', ')}\n\nThe program writes a column\nthat does not exist: "Remarks"\n\nEvery save failed with\n  Invalid column name 'Remarks'\nand the failure was ignored,\nso progress stayed empty:\n  completedSteps: 0 (always)`,
  newLabel: 'NEW  |  after migration 002', newText: `Columns: ${EV4.progressCols.join(', ')}\n\nOne nullable column added by\n002_member_registration_progress_remarks.sql\n\nSteps are now remembered:\n  completedSteps: 6\n  isFullyRegistered: true\n\n(a failed save is now logged\ninstead of hidden)`,
  bulletsList: ['The migration is tiny, safe to re-run, and has a rollback script', 'The old software gets the benefit as soon as the script runs on the server', 'Local copy already updated; the server is done at the end of the project'],
  speaker: 'The column list before the fix is the current list without Remarks. Found when the first registration test showed 0 completed steps and the server log printed the database error.' });
{
  const s = slide(); title(s, 'Other old problems fixed on the way', 'Found while reading the old code and testing it');
  const rows = [
    ['Save wiped related records', 'Saving a member without mentioning bank details, family, documents or facilities deleted them. Now a list is replaced only when it is sent.'],
    ['Member history was empty', 'The "all logs" call returned an empty member plus raw text. Each entry now has its own data, action and time.'],
    ['Files could be deleted anywhere', 'The delete-file call accepted paths like ..\\..\\ and could remove any file on the server. Now limited to the upload folder.'],
    ['Letters overwrote each other', 'One PDF per member was overwritten by the next request, and a pending letter could be printed. Now one per letter, approved only.'],
    ['Anything could be uploaded', 'Programs and huge files were accepted. Now photos, scans and PDF up to 10 MB.'],
    ['Mail settings were public', 'A test call showed the mail-server settings to anyone. Now needs the Settings right.'],
  ];
  rows.forEach(([a, b], i) => {
    const y = 1.5 + i * 0.9;
    s.addText(a, { x: 0.5, y, w: 3.6, h: 0.7, fontFace: BODY, fontSize: 16, bold: true, color: C.red, margin: 0, isTextBox: true, valign: 'top' });
    s.addText(b, { x: 4.15, y, w: 8.7, h: 0.8, fontFace: BODY, fontSize: 14, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  });
  notes(s, 'From docs/DAY-4-REPORT.md. Also fixed: records made by the Day 3 setup screens had a time 5 hours behind the clock (found in this day\'s work and corrected for all new records).');
}
{
  const s = slide(); title(s, 'Not sent yet: messages to members', 'Messaging is outside the work so far, by the owner\'s decision');
  bullets(s, ['Welcome message by WhatsApp when a registration is finished', 'WhatsApp to administrators when a member asks for an introductory letter', 'E-mail, app notification and WhatsApp to the member and the other club when a letter is approved or rejected'], 0.5, 1.7, 7.4, 3.2, { size: 17 });
  s.addShape(pres.ShapeType.roundRect, { x: 8.4, y: 1.8, w: 4.4, h: 3.4, rectRadius: 0.1, fill: { color: C.light }, line: { color: C.line, width: 1 } });
  s.addText('What still works', { x: 8.7, y: 2.0, w: 3.8, h: 0.5, fontFace: HEAD, fontSize: 20, bold: true, color: C.red, margin: 0, isTextBox: true });
  s.addText('Every change is saved exactly as before: registration, approval, rejection, history. Only the message is not sent. The screen tells staff so after an approval.', { x: 8.7, y: 2.6, w: 3.8, h: 2.4, fontFace: BODY, fontSize: 16, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  notes(s, 'Decision for the GM: send these by WhatsApp / e-mail again when messaging is built, or only through the app?');
}

// =====================================================================================================
// DAY 5 - billing, payments, ledgers
// =====================================================================================================
section('Day 5 - Billing');
divider('Day 5', 'Billing, payments and ledgers', '71 more old server calls and 10 new screens in the "Billing" menu', ['The new server answers exactly like the old one (about 120 side-by-side comparisons)', 'Payments, part payments, invoices, credit notes, facility charges, slips, month-end steps', 'Member bill and ledger, bill search, opening balances']);
pair({ t: 'Payments', sub: 'Money received against a member\'s latest bill (names blurred)', old: 'old-payment', nw: 'new-payments', oldNotes: ['"Payment Information": 100 rows a page, 9,655 payments', 'Small icons for review and edit'], newNotes: ['Clear columns: member, bill, slip, bank, bill, paid, balance', '"Receive payment" asks for the member, bank and slip number'], speaker: 'Right: PAYMENT. The list is GET /api/BillReceived/bill-received-payments. A payment can only be recorded for the member\'s latest bill and pays it in full, exactly as before.' });
single({ t: 'Receiving a payment', sub: 'Pick the member, the bill appears, choose bank and slip', img: 'new-payments-dialog', tagText: 'AFTER  |  receive a payment', bulletsList: ['Search by name or member ID', 'Shows the latest bill and the amount that will be received', 'Bank list comes from the Banks setup', 'Deleting a payment puts the bill back to unpaid'], speaker: 'POST /api/BillReceived/add-payment. Rejects a bill that is not the member\'s latest (message: "You can only update the payment for the last bill.").' });
pair({ t: 'Part payments', sub: 'Pay a bill in instalments, line by line', old: 'old-partial', nw: 'new-partial', oldNotes: ['A wide table with many small icons', 'Add / print / delete icons only'], newNotes: ['Who entered it, the bill, and this payment', 'Delete recalculates the bill balance'], speaker: 'Right: PARTIAL_PAYMENT.' });
single({ t: 'Receiving a part payment', sub: 'Amounts per facility line, never more than is due', img: 'new-partial-dialog', tagText: 'AFTER  |  part payment by line', bulletsList: ['Each line shows what is due and what was paid before', 'More than is due is refused with a message', 'When the bill is fully paid a suspended member becomes active again'], speaker: 'POST /api/PartialBillReceived/add-partial-payment. The re-activation (status 5 to 1 when the balance is 0 or less) is the old behaviour.' });
pair({ t: 'Invoices', sub: 'Charges added to a member\'s account', old: 'old-invoice', nw: 'new-invoices', oldNotes: ['"Invoices Information": 522 invoices', 'Add New Invoice and Add New Bill buttons'], newNotes: ['Number, member, date, facilities, remarks, amount', 'Delete asks first'], speaker: 'Right: INVOICE. "Add New Bill" in the old screen is the add-bill call; bills are normally made by the monthly process.' });
single({ t: 'A new invoice', sub: 'Lines, discount, tax and a live total', img: 'new-invoice-dialog', tagText: 'AFTER  |  new invoice', bulletsList: ['Facility, quantity and rate per line', 'Discount % and tax % worked out as you type', 'Needs at least one line and a total above 0'], speaker: 'POST /api/Invoice/create-invoice. Missing tax amount and discount are stored as 0, as before.' });
pair({ t: 'Credit notes', sub: 'Amounts taken off a member\'s account', old: 'old-credit', nw: 'new-credit', oldNotes: ['Credit note list'], newNotes: ['Same document as an invoice, other direction', 'No credit notes exist in the data yet'], speaker: 'Right: CREDIT_NOTE. The table is empty in the club data.' });
pair({ t: 'Facility charges', sub: 'One facility to many members', old: 'old-charge', nw: 'new-charges', oldNotes: ['"Facility Charge": 522 charges'], newNotes: ['Same list, delete with confirmation'], speaker: 'Right: FACILITY_CHARGE.' });
single({ t: 'Charging a member type', sub: 'Pick type and facility, untick the ones to skip', img: 'new-charges-dialog', tagText: 'AFTER  |  charge members (names blurred)', bulletsList: ['All members of the type are ticked: untick the ones to skip', 'Rate per member is editable', 'A confirmation shows how many members and the total before anything is saved', 'Or import a sheet from Excel (.xlsx or .xls) with a preview'], speaker: 'GET members-by-facility-member-type, POST apply-facility-charges, POST preview-excel and charge-from-excel. The confirmation step is new on the screen only; the server call is the old one.' });
pair({ t: 'Payment slips', sub: 'Slips members send from the club app', old: 'old-slips', nw: 'new-slips', oldNotes: ['Unposted slips page: shows a "Runtime Error" screen in this local copy'], newNotes: ['Pending, Posted, Rejected tabs', 'Reject needs a reason, which the member sees'], speaker: 'Right: UNPOSTED_SLIPS. The member-app calls (submit, my slips) stay open because that app has no staff login.' });
pair({ t: 'Month-end steps', sub: 'The checks around the monthly bills', old: 'old-finalbill', nw: 'new-steps', oldNotes: ['Final Bill screen: one Generate Bill button'], newNotes: ['Progress checklist per month', 'Payment differences, restaurant credit bills, late fines: check, then apply'], speaker: 'GET/POST BillProcess, FinalBill payment-difference, food-bill-credit, save-food-bills, fine-preview, apply-fine. Fine rate 1%, threshold Rs 20,000 and fine facility 20001 are the old defaults.' });
pair({ t: 'Member bill and ledger', sub: 'Everything about one member\'s account', old: 'old-reception', nw: 'new-memberbill', oldNotes: ['Reception: a search box that opens a small form', 'Details appear on another screen'], newNotes: ['Latest bill, standing, available limit', 'Account statement for any dates, with a running balance'], speaker: 'Right: RECEPTION. Uses search-member-info, member-bill and member-ledger.' });
pair({ t: 'Search a bill, and opening balances', sub: 'Find a bill; fix openings that do not add up', old: 'old-billsearch', nw: 'new-billsearch', oldNotes: ['Search member bill (a small dialog)'], newNotes: ['Bill and its lines in one view', 'An unpaid bill can be deleted; a paid one is refused'], speaker: 'Right: SEARCH_MEMBER_BILL. delete-bill refuses a paid bill and a bill with payments.' });
{
  const s = slide(); title(s, 'Found: the opening balance screen never worked', 'A database view it needs was missing');
  const t = (x, y, w, h, text, fill, mono = true) => s.addText(text, { x, y, w, h, fontFace: mono ? MONO : BODY, fontSize: 12, color: C.text, fill: { color: fill }, margin: 0.12, valign: 'top', isTextBox: true });
  tag(s, 'OLD  |  Opening Balance Adjustment', 0.5, 1.5, 6.0, 'bad'); tag(s, 'NEW  |  after migration 003', 6.83, 1.5, 6.0, 'good');
  t(0.5, 1.9, 6.0, 2.6, 'POST /api/Reception/billing-opening-mismatch\n\nHTTP 500 (empty answer)\n\nThe program reads the view\n  dbo.vwBillOpeningMismatch\nwhich is not in the database.\nOnly dbo.vwopeningdiff exists, and it is\nfixed to April 2026.', C.redBg);
  t(6.83, 1.9, 6.0, 2.6, 'Same request, November 2026\n\nHTTP 200\n16 bills whose opening balance does not\nmatch their lines\n\nSame request, December 2026\n\nHTTP 200, nothing to fix', C.greenBg);
  bullets(s, ['Migration 003 creates the view for every month (one new view, nothing else touched, with a rollback script)', 'Old and new servers share the database, so the old screen works too once the script is run', 'Local copy updated; the server gets it at the end of the project'], 0.5, 4.8, 12.3, 1.8, { size: 15 });
  notes(s, 'Counts read live from the running old server after the migration: 16 bills for 11/2026, 0 for 12/2026. The old server also refuses years below 2000.');
}
{
  const s = slide(); title(s, 'More old problems fixed in billing', 'Found while reading the old code and comparing both servers');
  const rows = [['Short pages', 'Invoices and credit notes were paged before deleted rows were removed, so a page could be short. Fixed.'], ['Grand total 0', 'The alternate bill preview and the current-month bill showed a grand total of 0 for a member without a food amount. Fixed.'], ['Edit a charge', 'Updating a facility charge re-added the old lines with their old numbers, which the database refused. Lines are now replaced cleanly.'], ['Kept as it was', 'Payments only for the latest bill, paid in full; the reception "food" figure that is always 0; logs by member that rarely match. Copied exactly, listed in the report.']];
  rows.forEach(([a, b], i) => { const y = 1.55 + i * 1.2; s.addText(a, { x: 0.5, y, w: 3.0, h: 0.8, fontFace: BODY, fontSize: 17, bold: true, color: C.red, margin: 0, isTextBox: true, valign: 'top' }); s.addText(b, { x: 3.6, y, w: 9.2, h: 1.0, fontFace: BODY, fontSize: 15, color: C.text, margin: 0, isTextBox: true, valign: 'top' }); });
  notes(s, 'From docs/DAY-5-REPORT.md. Rule from the owner: copy the old server exactly, fix only errors, add nothing.');
}
{
  const s = slide(); title(s, 'Billing still to come', 'Listed so nothing is lost');
  bullets(s, ['Bill PDFs and downloads (3 calls) and the reception bill PDF', 'WhatsApp sending of bills (3 calls): messaging is outside the work for now', 'Restaurant bill delete and the tablet billing calls (Update bill, Reopen bill, delete unfinalised bills): Day 6 with the restaurant and tablet work', 'Member app ledger and the billing figures on the member dashboard'], 0.5, 1.7, 12.3, 3.6, { size: 18 });
  notes(s, 'See docs/DAY-5-REPORT.md "Not done yet".');
}

// =====================================================================================================
// DAY 6 - restaurant, kitchen, rooms, apps
// =====================================================================================================
section('Day 6 - Restaurant, kitchen and apps');
divider('Day 6', 'Restaurant, kitchen, reservations and the apps', '84 more old server calls and 4 new screens (a Restaurant menu and one in Billing)', ['The restaurant tablet: login, tables, orders, bills, cancel and transfer', 'The member app: menu, cart, order, kitchen, food bills, reservations, notifications, statement', 'Update, reopen and delete a restaurant bill; delete unfinalised bills']);
{
  const s = slide(); title(s, 'What Day 6 covers', 'Most of these are calls made by the tablets and the member app, so there is little to see on a screen');
  const rows = [['Restaurant tablet and bills (30 calls)', 'Staff login, member look-up by code / card, halls and tables, taking an order, bill preview, saving a bill, cancelling items or a whole table, moving a table, change payment type, reopen, closing date, unfinalised-bill clean-up'], ['Member app (46 calls)', 'Restaurants and menu, cart, placing an order, kitchen screen, food bills, room and table reservations, help desk, statement, notifications, profile, polls, promotions, phone link'], ['Games app (6 calls)', 'Games staff login, their facilities, marking attendance, billing a facility, fixed facilities'], ['Web (2 calls)', 'Games dashboard and rooms dashboard, plus four new screens that use the bill calls above']];
  rows.forEach(([a, b], i) => { const y = 1.5 + i * 1.25; s.addText(a, { x: 0.5, y, w: 3.6, h: 1.0, fontFace: BODY, fontSize: 18, bold: true, color: C.red, margin: 0, isTextBox: true, valign: 'top' }); s.addText(b, { x: 4.2, y, w: 8.6, h: 1.1, fontFace: BODY, fontSize: 15, color: C.text, margin: 0, isTextBox: true, valign: 'top' }); });
  notes(s, 'Counts add up to 84 calls. Every call was compared with the old server on the same data; calls that write were done once through each server on twin test records and the rows they left were compared.');
}
pair({ t: 'Update a restaurant bill', sub: 'Change how a bill is paid, or move it to another member', old: 'old-updatebill', nw: 'new-updatebill', oldNotes: ['Restaurant name, bill id, "Get Bill Details"', 'A bill number has to be typed in full'], newNotes: ['Same steps, with the bill shown before you change it', 'Payment type: Credit, Credit Card or Cash; remarks are kept on the bill'], speaker: 'Right: UPDATE_BILL. Server: TabBilling get-bill-main and UpdateBill.' });
pair({ t: 'Reopen a restaurant bill', sub: 'Only a bill of today, and only when its table is free', old: 'old-reopenbill', nw: 'new-reopenbill', oldNotes: ['Reopen Bill: restaurant, bill id, reason'], newNotes: ['The list of reopened bills is on the same page', 'The old bill is kept in the history, the table becomes busy again'], speaker: 'Right: REOPEN_BILL. Server: TabBilling ReopenBill and reopen-history.' });
single({ t: 'Delete a restaurant bill', sub: 'A confirmation, a reason, and a copy kept in the deleted-bills history', img: 'new-deletebill', tagText: 'AFTER  |  delete a restaurant bill', bulletsList: ['The bill is zeroed and closed, its items and kitchen orders are removed', 'The old screen asked no confirmation', 'Right: DELETE_BILL (the old server did not check)'], speaker: 'Server: FinalBill/DeleteBill. Before: old-deletebill.png in the shots folder.' });
pair({ t: 'Delete registration fee bills', sub: 'Bills that were made but never finalised', old: 'old-regfee', nw: 'new-regfee', oldNotes: ['A table of unfinalised bills with a delete icon each'], newNotes: ['Filter by month, year or member', 'Tick several and delete them together, with a confirmation'], speaker: 'Right: DELETE_REGISTRATION_FEE. Server: TabBilling unfinalized-bills, delete-unfinalized-bill, bulk-delete.' });
{
  const s = slide(); title(s, 'Found: two old problems', 'Fixed in the new server; nothing else changed');
  const rows = [['Room reservation update', 'The old call looked the reservation up with the wrong kind of number and always failed with "key value ... of type int ... does not match decimal". It works now (only the new one is checked).'], ['Bulk delete of unfinalised bills', 'On this local database version the old call fails with a syntax error whenever it has bills to delete. The new one deletes them. (The club server may be newer; either way the new call works.)']];
  rows.forEach(([a, b], i) => { const y = 1.7 + i * 1.7; s.addText(a, { x: 0.5, y, w: 3.4, h: 1.2, fontFace: BODY, fontSize: 20, bold: true, color: C.red, margin: 0, isTextBox: true, valign: 'top' }); s.addText(b, { x: 4.0, y, w: 8.8, h: 1.5, fontFace: BODY, fontSize: 16, color: C.text, margin: 0, isTextBox: true, valign: 'top' }); });
  bullets(s, ['Odd old behaviour copied on purpose: device calls answer "false" even when they worked; the old code saved a bill and then failed if the member was missing', 'The apps still call these without a login, as before'], 0.5, 5.2, 12.3, 1.5, { size: 15 });
  notes(s, 'Rule from the owner: copy the old server exactly, fix only errors, add nothing.');
}
{
  const s = slide(); title(s, 'Day 6 still to come', 'Listed so nothing is lost');
  bullets(s, ['Food dashboard (11 calls) and store dashboard (3 calls): they are reports, so they move to Day 7 with the 21 reports', 'Messages the old code sent after orders, reservations and attendance (WhatsApp, app push, SMS, e-mail) are not sent yet', 'Payment gateway (5) and MCB card payment (1): external payment services', 'Bill PDFs for WhatsApp (generate-single-pdf, generate-all-pdfs, download-bill) and the test SMS call', 'PRA tax invoice call (switched off in the old settings)'], 0.5, 1.6, 12.3, 4.8, { size: 17 });
  notes(s, 'See docs/DAY-6-REPORT.md.');
}

section('Testing and next steps');
{
  const s = slide(); title(s, 'How it was tested', 'Every server answer compared with the old server, every screen driven in a real browser');
  s.addChart(pres.charts.BAR, [
    { name: 'Server tests', labels: ['Days 1-2', 'Day 3', 'Day 4', 'Day 5', 'Day 6'], values: [52, 75, 44, 44, 45] },
    { name: 'Browser tests', labels: ['Days 1-2', 'Day 3', 'Day 4', 'Day 5', 'Day 6'], values: [19, 17, 14, 14, 5] },
  ], {
    x: 0.5, y: 1.5, w: 6.4, h: 4.9, barDir: 'col', barGrouping: 'clustered', chartColors: [C.red, C.dark],
    showTitle: true, title: 'Automatic tests, all passing', titleFontSize: 14, titleColor: C.text, titleFontFace: '+mn-lt',
    showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 12, dataLabelColor: C.text, dataLabelFontFace: '+mn-lt',
    catAxisLabelColor: C.text, catAxisLabelFontSize: 12, catAxisLabelFontFace: '+mn-lt', valAxisLabelColor: C.grey, valAxisLabelFontSize: 11, valAxisLabelFontFace: '+mn-lt',
    valGridLine: { color: C.line, size: 0.5 }, catGridLine: { style: 'none' }, showLegend: true, legendPos: 'b', legendFontSize: 12, legendColor: C.text, legendFontFace: '+mn-lt',
  });
  bullets(s, ['260 server tests: login, rights, billing, members, restaurant and app calls, and about 400 side-by-side comparisons with the old server', '69 browser tests in Edge: sign-in, menus per role, every master screen, the registration, status, letters, discount cards, payments, invoices, charges, slips', 'Test data is removed after every run (database cleanliness check: all zeros)', 'Real bugs the tests caught and we fixed: 5-hour date shift, one-day-early bill dates, stale month label, rights screen unable to grant a first right'], 7.3, 1.6, 5.5, 4.9, { size: 15 });
  notes(s, 'Server: vitest e2e against two live servers (new :5200 and old :5153 as the reference). Browser: Playwright with the Edge channel. Day 1-2: 52 + 19. Day 3: 75 + 17. Day 4: 44 + 14. Day 5: 44 + 14. Day 6: 45 + 5.');
}
{
  const s = slide(); title(s, 'Honest list of limits and open decisions', 'Nothing hidden');
  const rows = [
    ['GL accounts', 'The accounts database (CompAccounts) is only on the server, so the facility GL list will be verified there.'],
    ['Tablet and mobile apps', 'The ported app calls are open without a login, exactly like the old server, until the apps are updated to sign in. This includes calls that change or delete restaurant bills.'],
    ['5 flagged November members', 'Opening 0 but last month had a balance. For the GM to review; may be deliberate.'],
    ['Server rollout', 'Run the database scripts and repeat the November correction at the very end, after a backup.'],
    ['Keys in the old settings file', 'Payment and WhatsApp keys were deliberately not copied; they move to protected settings when those features are ported.'],
    ['Local demo login', 'A test admin login on the local copy is removed before the server rollout.'],
    ['Messages', 'WhatsApp, e-mail and app messages sent by the old server (welcome, letters, bills) are not sent yet.'],
    ['Reports and dashboards', 'The food and store dashboards and all 21 reports are Day 7.'],
  ];
  rows.forEach(([a, b], i) => {
    const y = 1.4 + i * 0.7;
    s.addText(a, { x: 0.5, y, w: 3.4, h: 0.65, fontFace: BODY, fontSize: 16, bold: true, color: C.red, margin: 0, isTextBox: true, valign: 'top' });
    s.addText(b, { x: 3.95, y, w: 8.9, h: 0.75, fontFace: BODY, fontSize: 15, color: C.text, margin: 0, isTextBox: true, valign: 'top' });
  });
  notes(s, 'See docs/DAY-1-2-REPORT.md, DAY-3-REPORT.md, DAY-4-REPORT.md and DAY-5-REPORT.md.');
}
{
  const s = slide('DARK');
  s.addText('Next: Day 7', { x: 0.8, y: 1.0, w: 11, h: 1.0, fontFace: HEAD, fontSize: 48, bold: true, color: C.white, margin: 0, isTextBox: true });
  s.addText('Reports and the food and store dashboards', { x: 0.8, y: 2.0, w: 11, h: 0.6, fontFace: BODY, fontSize: 24, color: 'E04A55', margin: 0, isTextBox: true });
  s.addText(['21 reports (members, ledgers, bills, food and menu)', 'Food dashboard (11 calls) and store dashboard (3 calls)', 'Print and download for each report', 'Then: settings, messaging and the remaining screens'].map((p, i, a) => ({ text: p, options: { bullet: { indent: 16 }, breakLine: i < a.length - 1, paraSpaceAfter: 6 } })), { x: 0.8, y: 3.0, w: 6.5, h: 3.2, fontFace: BODY, fontSize: 18, color: C.white, margin: 0, valign: 'top', isTextBox: true });
  s.addText('This deck will be extended after every day: before and after screens, the problems found, and the test results.', { x: 7.8, y: 3.0, w: 4.8, h: 2.0, fontFace: HEAD, fontSize: 20, italic: true, color: 'C9CBD1', margin: 0, isTextBox: true, valign: 'top' });
  notes(s, 'Standing rule agreed with the owner: update this deck at the end of every project day.');
}

pres.writeFile({ fileName: OUT }).then((f) => console.log('written', f));
