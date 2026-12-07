// Live proof for the Day 4 slides -> docs/deck/evidence4.json. Prints no personal data: only what KIND of data came back.
const fs = require('node:fs');
const path = require('node:path');
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');
const OLD = 'http://localhost:5153', NEW = 'http://localhost:5200';
const call = async (base, p, opt = {}) => { const r = await fetch(base + p, opt); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j }; };
(async () => {
  await cleanup();
  const out = {};
  try {
    const m = (await sql(`SELECT TOP 1 m.id FROM tblMembers m WHERE m.memberId IN (SELECT memberId FROM tblBankDetails) AND m.nic IS NOT NULL AND m.phone IS NOT NULL`))[0];
    const old = await call(OLD, `/api/RegisterMembers/get-member/${m.id}`);
    const d = old.body.data;
    out.openOld = { status: old.status, responseCode: old.body.responseCode, memberFields: Object.keys(d.member).length, hasNic: !!d.member.nic, hasPhone: !!d.member.phone, hasEmail: 'email' in d.member, hasAddress: 'address' in d.member, bank: d.bankDetails.length, family: d.associates.length, documents: d.documents.length };
    out.openNew = await call(NEW, `/api/RegisterMembers/get-member/${m.id}`);
    const list = await call(OLD, '/api/RegisterMembers/get-all-members');
    out.listOld = { status: list.status, count: list.body.data.length };
    out.listNew = await call(NEW, '/api/RegisterMembers/get-all-members');
    out.logsOld = (await call(OLD, `/api/RegisterMembers/get-logs/member/${encodeURIComponent((await sql('SELECT TOP 1 memberId m FROM tblMembers WHERE memberId IN (SELECT memberId FROM tblBankDetails)'))[0].m)}`)).body;
    out.progressCols = (await sql(`SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('dbo.MemberRegistrationProgresses') ORDER BY column_id`)).map((r) => r.name);
    out.members = (await sql('SELECT COUNT(*) n FROM tblMembers'))[0].n;
    fs.writeFileSync(path.resolve(__dirname, '../../docs/deck/evidence4.json'), JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ ...out, logsOld: undefined, openNew: out.openNew.status, listNew: out.listNew.status }, null, 1));
  } finally { await cleanup(); await close(); }
})();
