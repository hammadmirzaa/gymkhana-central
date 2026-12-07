// Day 5 (part C): the reception desk. Reads are compared with the OLD API on the same data; writes use a throw-away member.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEW_API, OLD_API, api, canon, closeDb, loginToken, makeUser, oldApi, sql } from './helpers.js';

let superT: string, staffT: string;
const users: number[] = [];
const MID = '99-D5C01-00';

async function clean() {
  await sql(`DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId LIKE '99-D5C%');
             DELETE FROM tblBillingMains WHERE memberId LIKE '99-D5C%'; DELETE FROM tblMembers WHERE memberId LIKE '99-D5C%'; DELETE FROM TblLogs WHERE LogDescription LIKE '%99-D5C%'`);
}
beforeAll(async () => {
  const s = await makeUser('d5csuper', 1), t = await makeUser('d5cstaff', 1004);
  users.push(s.id, t.id);
  superT = await loginToken(s.email); staffT = await loginToken(t.email);
  await clean();
});
afterAll(async () => { await clean(); for (const id of users) await sql('DELETE FROM UserRoleRights WHERE UserId=@i; DELETE FROM users WHERE id=@i', { i: id }); await closeDb(); });

const get = (p: string) => api(p, { token: superT });
const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { token: superT, method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};

describe('Read parity with the old API', () => {
  let ids: string[] = [], card = '', food = '';
  beforeAll(async () => {
    ids = (await sql(`SELECT TOP 4 memberId FROM tblMembers WHERE memberId IN (SELECT memberId FROM tblBillingMains) ORDER BY NEWID()`)).map((r: any) => r.memberId);
    card = (await sql(`SELECT TOP 1 memberShipCardNo c FROM tblMembers WHERE memberShipCardNo IS NOT NULL AND LTRIM(memberShipCardNo) <> ''`))[0]?.c ?? 'none';
    food = (await sql(`SELECT TOP 1 CustomerId c FROM [Hotel].dbo.BillMain WHERE CustomerId IN (SELECT memberId FROM tblMembers) AND Cdate >= '2026-01-01'`))[0]?.c ?? ids[0];
  });
  it('member financial info by id and by card, and bad input', async () => {
    for (const m of ids) await same(`/api/Reception/search-member-info?searchBy=id&memberId=${encodeURIComponent(m)}&month=12&year=2026`);
    await same(`/api/Reception/search-member-info?searchBy=RF&rfcode=${encodeURIComponent(card)}&month=11&year=2026`);
    for (const q of ['searchBy=id&memberId=NO-SUCH&month=12&year=2026', 'searchBy=other&month=12&year=2026', 'month=12&year=2026', 'searchBy=id&memberId=x&month=13&year=2026', 'searchBy=id&memberId=x&month=1&year=1999']) await same(`/api/Reception/search-member-info?${q}`);
  });
  it('a member\'s latest bill', async () => {
    for (const m of ids) await same(`/api/Reception/member-bill?memberId=${encodeURIComponent(m)}`);
    await same('/api/Reception/member-bill?memberId=NO-SUCH'); await same('/api/Reception/member-bill?memberId=');
  });
  it('opening balance mismatches and billing details', async () => {
    for (const [m, y] of [[11, 2026], [12, 2026], [10, 2026], [5, 2025]]) await same('/api/Reception/billing-opening-mismatch', { method: 'POST', body: { billingMonth: m, billingYear: y } });
    await same('/api/Reception/billing-opening-mismatch', { method: 'POST', body: { billingMonth: 13, billingYear: 2026 } });
    await same('/api/Reception/billing-opening-mismatch', { method: 'POST', body: { billingMonth: 5, billingYear: 1999 } });
    const b = (await sql('SELECT TOP 3 id FROM tblBillingMains ORDER BY id DESC')).map((r: any) => r.id);
    for (const id of [...b, 999999]) await same(`/api/Reception/billing-details/${id}`);
  });
  it('member ledger, all-member ledgers and restaurant bills', async () => {
    for (const m of ids.slice(0, 2)) await same(`/api/Reception/member-ledger?memberId=${encodeURIComponent(m)}&fromDate=2026-01-01&toDate=2026-12-31`);
    await same('/api/Reception/member-ledger?memberId=NO-SUCH&fromDate=2026-01-01&toDate=2026-12-31');
    await same('/api/Reception/all-member-ledgers?fromDate=2026-01-01&toDate=2026-12-31&page=1&pageSize=3');
    await same(`/api/Reception/food-bill?memberId=${encodeURIComponent(food)}&fromDate=2026-01-01&toDate=2026-12-31`);
    await same('/api/Reception/food-bill?memberId=NO-SUCH&fromDate=2026-01-01&toDate=2026-12-31');
    await same(`/api/Reception/food-bill?memberId=${encodeURIComponent(ids[0])}&fromDate=1999-01-01&toDate=1999-02-01`);
  });
});

describe('Who may do what', () => {
  it('needs a login and the reception rights', async () => {
    for (const p of ['/api/Reception/member-bill?memberId=x', '/api/Reception/billing-details/1', '/api/Reception/food-bill?memberId=x']) { expect((await api(p)).status, p).toBe(401); expect((await api(p, { token: staffT })).status, p).toBe(403); }
  });
});

describe('Opening balances and devices (write)', () => {
  let billId = 0, d1 = 0, d2 = 0;
  it('an opening balance can be corrected for one facility line, and many at once', async () => {
    await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, deviceid, deviceType, deviceX) VALUES (@m, '01', 'E2E Desk', 1, 0, 'dev-1', 'Android', 'x')`, { m: MID });
    await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (3, 1999, '1999-03-01', @m, 100, 0, 600, 600, 0, 0, 0, 1)`, { m: MID });
    billId = (await sql('SELECT id FROM tblBillingMains WHERE memberId=@m', { m: MID }))[0].id;
    await sql(`INSERT INTO tblBillingDetails (billingId, facilityId, facilityRate, quantity, amount, opening_balance, paid_amount) VALUES (@b, '02001', 300, 1, 300, 60, 0), (@b, '21001', 300, 1, 300, 40, 0)`, { b: billId });
    [d1, d2] = (await sql('SELECT id FROM tblBillingDetails WHERE billingId=@b ORDER BY id', { b: billId })).map((r: any) => r.id);
    await same(`/api/Reception/billing-details/${billId}`);
    const one = await api(`/api/Reception/update-billing-details-opening/${d1}`, { token: superT, method: 'PUT', body: { openingBalance: 75.5 } });
    expect(one.json).toEqual({ isSuccess: true, message: 'Opening updated successfully.' });
    expect(Number((await sql('SELECT opening_balance o FROM tblBillingDetails WHERE id=@i', { i: d1 }))[0].o)).toBe(75.5);
    expect((await api('/api/Reception/update-billing-details-opening/999999', { token: superT, method: 'PUT', body: { openingBalance: 1 } })).status).toBe(404);
    const many = await api('/api/Reception/update-multiple-billing-details-opening', { token: superT, method: 'PUT', body: { items: [{ billingDetailId: d1, openingBalance: 10 }, { billingDetailId: d1, openingBalance: 20 }, { billingDetailId: d2, openingBalance: 30 }, { billingDetailId: 999999, openingBalance: 5 }] } });
    expect(many.json).toEqual({ isSuccess: true, message: 'Bulk opening update completed.', updatedCount: 2, missingIds: [999999] });
    expect((await sql('SELECT opening_balance o FROM tblBillingDetails WHERE billingId=@b ORDER BY id', { b: billId })).map((r: any) => Number(r.o))).toEqual([20, 30]);
    expect((await api('/api/Reception/update-multiple-billing-details-opening', { token: superT, method: 'PUT', body: { items: [] } })).status).toBe(400);
    expect((await api('/api/Reception/billing-opening-mismatch', { token: superT, method: 'POST', body: { billingMonth: 0, billingYear: 2026 } })).status).toBe(400);
  });
  it('the old API sees the corrected figures', async () => {
    await same(`/api/Reception/billing-details/${billId}`);
    await same(`/api/Reception/member-bill?memberId=${MID}`);
  });
  it('a member\'s phone link can be cleared once', async () => {
    const r = await api('/api/Reception/clear-member-device', { token: superT, method: 'POST', body: { memberId: MID } });
    expect(r.json).toMatchObject({ responseCode: 200, data: 'Device ID cleared successfully.' });
    expect((await sql('SELECT deviceid d, deviceType t, deviceX x FROM tblMembers WHERE memberId=@m', { m: MID }))[0]).toEqual({ d: null, t: null, x: null });
    expect((await api('/api/Reception/clear-member-device', { token: superT, method: 'POST', body: { memberId: MID } })).json).toMatchObject({ responseCode: 400, responseMessage: 'No device ID found for this member.' });
    expect((await api('/api/Reception/clear-member-device', { token: superT, method: 'POST', body: { memberId: 'NO-SUCH' } })).json).toMatchObject({ responseCode: 204, responseMessage: 'Member not found.' });
    expect((await sql(`SELECT COUNT(*) n FROM TblLogs WHERE TableId = 1 AND LogDescription LIKE '%Device ID cleared%' AND LogDescription LIKE '%${MID}%'`))[0].n).toBe(1);
  });
});

describe('Member bill PDF (same answers as the old API)', () => {
  const raw = async (base: string, q: string, token?: string) => {
    const r = await fetch(`${base}/api/Reception/member-bill-pdf?${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    const b = Buffer.from(await r.arrayBuffer());
    return { status: r.status, type: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), body: b };
  };
  it('a real bill gives a PDF with the old file name', async () => {
    const ms = (await sql(`SELECT TOP 4 memberId FROM tblBillingMains WHERE billingMonth = 11 AND billingYear = 2026 ORDER BY NEWID()`)).map((r: any) => r.memberId);
    for (const m of ms) {
      const [n, o] = [await raw(NEW_API, `memberId=${m}`, superT), await raw(OLD_API, `memberId=${m}`, superT)];
      expect(n.status).toBe(200); expect(n.status).toBe(o.status); expect(n.type).toBe(o.type); expect(n.disp).toBe(o.disp);
      expect(n.body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(n.body.length).toBeGreaterThan(5000);
    }
  });
  it('wrong or missing input is answered exactly as before', async () => {
    const m = (await sql(`SELECT TOP 1 memberId FROM tblBillingMains`))[0].memberId;
    for (const q of ['memberId=', 'memberId=NO-SUCH', `memberId=${m}&billId=999999`]) {
      const [n, o] = [await raw(NEW_API, q, superT), await raw(OLD_API, q, superT)];
      expect([n.status, n.type, n.body.toString()], q).toEqual([o.status, o.type, o.body.toString()]);
    }
    const [n, o] = [await raw(NEW_API, `memberId=${m}&billId=abc`, superT), await raw(OLD_API, `memberId=${m}&billId=abc`, superT)];
    expect([n.status, n.type]).toEqual([o.status, o.type]);
    const [jn, jo] = [JSON.parse(n.body.toString()), JSON.parse(o.body.toString())]; delete jn.traceId; delete jo.traceId;
    expect(jn).toEqual(jo);
  });
  it('needs a login and the reception rights', async () => {
    expect((await raw(NEW_API, 'memberId=x')).status).toBe(401);
    expect((await raw(NEW_API, 'memberId=x', staffT)).status).toBe(403);
  });
});
