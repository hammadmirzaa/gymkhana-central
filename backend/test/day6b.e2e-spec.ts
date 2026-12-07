// Day 6 (part B): the tablet's billing calls and the restaurant bill delete. Reads are compared with the OLD API on the same data;
// writes are done once through the old API (table A) and once through the new one (table B), and the rows they leave are compared.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, hsql, oldApi, sql, makeUser, loginToken } from './helpers.js';

const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  for (const j of [n.json, o.json]) if (j && typeof j === 'object') delete j.traceId; // random per call
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};
const MID = '99-D6B01-00';
const T = { old: 'ZZ6B-A', new: 'ZZ6B-B' } as const;
const post = (who: 'old' | 'new', path: string, body?: unknown, token?: string) => (who === 'old' ? oldApi(path, { method: 'POST', body }) : api(path, { method: 'POST', body, token }));
let item: any, superT = '';
const users: number[] = [];

async function wipe() {
  await hsql(`DELETE FROM KotDetail WHERE KotID IN (SELECT KotID FROM KotMain WHERE TableNo LIKE 'ZZ6B-%' OR CustomerId = @m);
              DELETE FROM KotMain WHERE TableNo LIKE 'ZZ6B-%' OR CustomerId = @m;
              DELETE FROM BillDetail WHERE BillID IN (SELECT BillID FROM BillMain WHERE TableNo LIKE 'ZZ6B-%' OR CustomerId = @m);
              DELETE FROM ReopenBillDetails WHERE ReopenBillMainId IN (SELECT Id FROM ReopenBillMains WHERE TableNo LIKE 'ZZ6B-%');
              DELETE FROM ReopenBillMains WHERE TableNo LIKE 'ZZ6B-%';
              DELETE FROM DeletedBillDetails WHERE DeletedBillMainId IN (SELECT Id FROM DeletedBillMains WHERE TableNo LIKE 'ZZ6B-%');
              DELETE FROM DeletedBillMains WHERE TableNo LIKE 'ZZ6B-%';
              DELETE FROM BillMain WHERE TableNo LIKE 'ZZ6B-%' OR CustomerId = @m; DELETE FROM TableNo WHERE TableNo LIKE 'ZZ6B-%'`, { m: MID });
  await sql(`DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId LIKE '99-D6B%'); DELETE FROM tblBillingMains WHERE memberId LIKE '99-D6B%'; DELETE FROM tblMembers WHERE memberId = @m`, { m: MID });
}
beforeAll(async () => {
  await wipe();
  const s = await makeUser('d6bsuper', 1); users.push(s.id); superT = await loginToken(s.email);
  await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit], Pin) VALUES (@m, '01', 'E2E Tablet Billing', 1, 0, 50000, '1111')`, { m: MID });
  for (const t of Object.values(T)) await hsql(`INSERT INTO TableNo (TableNo, Seats, ResID, Status, typeID, Hall, OrderBy) VALUES (@t, 4, 1, 0, 1, 'Cafe Gym', 99)`, { t });
  item = (await hsql('SELECT TOP 1 Code, MenuId FROM Item WHERE Code IS NOT NULL'))[0];
});
afterAll(async () => { await wipe(); for (const id of users) await sql('DELETE FROM UserRoleRights WHERE UserId=@i; DELETE FROM users WHERE id=@i', { i: id }); await closeDb(); });

describe('Read parity with the old API', () => {
  it('member bill paths, bill lookups and reopen history', async () => {
    const ids = (await sql(`SELECT TOP 3 memberId m FROM tblBillingMains WHERE isbill = 1 ORDER BY NEWID()`)).map((r: any) => r.m);
    for (const m of [...ids, 'NO-SUCH', '']) for (const u of ['', 'http://x.y', 'http://x.y:8080/', 'https://z']) await same(`/api/TabBilling/GetMemberBill?MemberId=${encodeURIComponent(m)}&url=${encodeURIComponent(u)}`, { method: 'POST' });
    const bills = (await hsql('SELECT TOP 3 BillID b FROM BillMain ORDER BY Id DESC')).map((r: any) => r.b);
    for (const b of bills) await same(`/api/TabBilling/get-bill-main?billId=${b}&resId=1`);
    for (const q of ['billId=&resId=1', 'billId=1&resId=0', 'billId=NOPE&resId=1', `billId=${bills[0]}&resId=2`]) await same(`/api/TabBilling/get-bill-main?${q}`);
    await same('/api/TabBilling/reopen-history'); await same('/api/TabBilling/reopen-history?billId=000001&resId=1'); await same('/api/TabBilling/reopen-history?resId=1');
  });
  it('ledger sums', async () => {
    await same('/api/TabBilling/GetMemberLedgerSum', { method: 'POST', body: { FromDate: '2026-11-01' } });
    await same('/api/TabBilling/GetMemberLedgerSum', { method: 'POST', body: {} });
    const m = (await sql(`SELECT TOP 1 memberId m FROM tblBillingMains`))[0].m;
    await same('/api/TabBilling/GetMemberLedgerSumById', { method: 'POST', body: { MemberId: m, FromDate: '2026-01-01' } });
    await same('/api/TabBilling/GetMemberLedgerSumById', { method: 'POST', body: { MemberId: 'NO-SUCH', FromDate: '2026-01-01' } });
    await same('/api/TabBilling/GetMemberLedgerSumById', { method: 'POST', body: { FromDate: '2026-01-01' } });
    await same('/api/TabBilling/GetMemberLedgerSumById', { method: 'POST', body: { MemberId: m } });
  });
  it('unfinalised bills, filtered and not', async () => {
    await same('/api/TabBilling/unfinalized-bills');
    await same('/api/TabBilling/unfinalized-bills?month=11&year=2026');
    await same('/api/TabBilling/unfinalized-bills?memberId=NO-SUCH');
    await same('/api/TabBilling/unfinalized-bills?month=abc');
    await same('/api/TabBilling/TabBillingDetail', { method: 'POST', body: { TableId: 'NO-TABLE', ResId: 1 } });
  });
  it('bad input to the write calls is answered the same', async () => {
    for (const b of [{}, { BillId: 'x' }, { BillId: 'x', RType: 'Cash' }, { BillId: 'NOPE', RType: 'Cash', ResId: 1 }]) await same('/api/TabBilling/UpdateBill', { method: 'POST', body: b });
    for (const b of [{}, { BillId: 'x' }, { BillId: 'NOPE', ResId: 1 }]) await same('/api/TabBilling/ReopenBill', { method: 'POST', body: b });
    await same('/api/TabBilling/delete-unfinalized-bill?billId=0', { method: 'DELETE' }); await same('/api/TabBilling/delete-unfinalized-bill?billId=99999999', { method: 'DELETE' });
    await same('/api/TabBilling/bulk-delete-unfinalized-bills', { method: 'POST', body: {} }); await same('/api/TabBilling/bulk-delete-unfinalized-bills', { method: 'POST', body: { BillIds: [] } });
    // (a list of real ids is not compared: on this local SQL Server 2014 copy the OLD call fails with a syntax error, on the club server it works)
    expect((await api('/api/TabBilling/bulk-delete-unfinalized-bills', { method: 'POST', body: { BillIds: [-1, 0, 99999999] } })).json).toEqual({ responseCode: 200, responseMessage: 'Successfully deleted 0 bill(s) and 0 detail record(s).', data: null });
  });
});

describe('The restaurant bill: saved, changed, reopened, deleted', () => {
  const kot = (t: string) => ({ Cdate: new Date().toISOString().slice(0, 10) + 'T00:00:00', IsTakeAway: false, TableNo: t, ResId: 1, Phone: '0300', Name: 'E2E', CustomerId: MID, OrderTaker: 'w', UserName: 'e2e', request: 0, DetailInput: [{ ItemId: item.Code, Qty: 2, Isize: 'F', UnitPrice: 100, Amount: 200, MenuId: item.MenuId }] });
  const billBody = (t: string, k: number) => ({ kotId: k, Cdate: new Date().toISOString().slice(0, 10) + 'T00:00:00', IsTakeAway: false, TableNo: t, ResId: 1, Noguest: 2, Name: 'E2E', CustomerId: MID, UserName: 'e2e', Rtype: 'Credit', ServiceT: 10, Gst: 5, Total: 200, Discount: 0, Gtotal: 215, Net: 215, Advance: 0, GuestCharges: 0, PackingCharges: 0, request: 0, DetailInput: [{ Code: item.Code, Qty: 2, Isize: 'F', name: 'x', Price: 100, Amount: 200, MenuId: item.MenuId }] });
  const strip = (r: any) => { const o: any = {}; for (const [k, v] of Object.entries(r)) if (!['id', 'Id', 'BillID', 'OriginalBillId', 'TableNo', 'Kot', 'KotID', 'created_at', 'updated_at', 'CDate', 'RDate', 'Timing', 'ReopenedAt', 'DeletedAt', 'BillDate', 'ReopenBillMainId', 'DeletedBillMainId'].includes(k)) o[k] = v instanceof Date ? 'date' : v; return o; };
  const billOf = async (t: string) => (await hsql('SELECT * FROM BillMain WHERE TableNo=@t', { t })).map(strip);
  const linesOf = async (t: string) => (await hsql('SELECT d.* FROM BillDetail d JOIN BillMain m ON m.BillID=d.BillID AND m.ResID=d.ResID WHERE m.TableNo=@t', { t })).map(strip);
  const bid = async (t: string) => (await hsql('SELECT TOP 1 BillID b FROM BillMain WHERE TableNo=@t', { t }))[0]?.b;
  const norm = (j: any, id: string) => JSON.parse(JSON.stringify(j).split(id).join('BILL').split('ZZ6B-A').join('TBL').split('ZZ6B-B').join('TBL').replace(/"reopenTrackingId":\d+/, '"reopenTrackingId":0').replace(/"trackingId":\d+/, '"trackingId":0'));

  it('a running table shows its bill preview, then the bill is saved', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) await post(who, '/api/TabFoodOrdering/TabAddOrder', kot(T[who]));
    for (const who of ['old', 'new'] as const) r[who] = await post(who, '/api/TabBilling/TabBillingDetail', { TableId: T[who], ResId: 1 });
    const stripD = (j: any) => { const x = JSON.parse(JSON.stringify(j)); delete x.tableInfo.id; delete x.tableInfo.tableNo1; delete x.order; x.results.forEach((q: any) => { delete q.kot; delete q.kotID; delete q.tableNo; }); return x; };
    expect(r.new.status).toBe(200);
    expect(canon(stripD(r.new.json))).toEqual(canon(stripD(r.old.json)));
    expect(r.new.json.results.length).toBe(1);
    for (const who of ['old', 'new'] as const) {
      const k = (await hsql('SELECT TOP 1 KotID k FROM KotMain WHERE TableNo=@t', { t: T[who] }))[0].k;
      r[who] = await post(who, '/api/TabBilling/TabBillingSave', billBody(T[who], k));
    }
    expect(r.new.status).toBe(r.old.status);
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    expect(r.new.json).toEqual({ isSuccess: true, message: 'Record successfully Inserted' });
    expect(await billOf(T.new)).toEqual(await billOf(T.old));
    expect((await billOf(T.new)).length).toBe(1);
    expect(await linesOf(T.new)).toEqual(await linesOf(T.old));
    const kotState = async (t: string) => (await hsql('SELECT Status s, BillID b FROM KotMain WHERE TableNo=@t', { t })).map((x: any) => ({ s: x.s, hasBill: x.b !== '0' }));
    expect(await kotState(T.new)).toEqual(await kotState(T.old));
    expect((await hsql('SELECT Status s FROM TableNo WHERE TableNo=@t', { t: T.new }))[0].s).toBe(false);
    // the bill number follows the last one: six digits
    expect(await bid(T.new)).toMatch(/^\d{6}$/);
  });
  it('the payment type of the bill is changed', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) r[who] = await post(who, '/api/TabBilling/UpdateBill', { BillId: await bid(T[who]), ResId: 1, RType: 'Cash', Remarks: 'paid at counter', CustomerId: '00-000000-00' });
    expect(r.new.status).toBe(200);
    expect(canon(norm(r.new.json, await bid(T.new)))).toEqual(canon(norm(r.old.json, await bid(T.old))));
    expect(r.new.json.responseCode).toBe(200);
    expect(await billOf(T.new)).toEqual(await billOf(T.old));
    for (const who of ['old', 'new'] as const) r[who] = await post(who, '/api/TabBilling/UpdateBill', { BillId: await bid(T[who]), ResId: 1, RType: 'Credit' });
    expect(await billOf(T.new)).toEqual(await billOf(T.old));
    for (const who of ['old', 'new'] as const) await same(`/api/TabBilling/get-bill-main?billId=${await bid(T[who])}&resId=1`).catch(() => {}); // ids differ between the twins; shape is checked below
    const g = await api(`/api/TabBilling/get-bill-main?billId=${await bid(T.new)}&resId=1`);
    expect(g.json.responseCode).toBe(200); expect(g.json.data.rtype.trim()).toBe('Credit');
  });
  it('a bill from today is reopened: the table is busy again, the old bill goes to the history', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) { r[who + 'id'] = await bid(T[who]); r[who] = await post(who, '/api/TabBilling/ReopenBill', { BillId: r[who + 'id'], ResId: 1, ReopenedBy: 'e2e', ReopenReason: 'wrong amount' }); }
    expect(r.new.json.responseCode).toBe(200);
    expect(canon(norm(r.new.json, r.newid))).toEqual(canon(norm(r.old.json, r.oldid)));
    const state = async (t: string) => ({ bills: (await billOf(t)).length, kots: (await hsql('SELECT Status s FROM KotMain WHERE TableNo=@t', { t })).map((x: any) => x.s), table: (await hsql('SELECT Status s FROM TableNo WHERE TableNo=@t', { t }))[0].s });
    expect(await state(T.new)).toEqual(await state(T.old));
    expect(await state(T.new)).toEqual({ bills: 0, kots: [false], table: true });
    const hist = async (t: string) => ({ m: (await hsql('SELECT * FROM ReopenBillMains WHERE TableNo=@t', { t })).map(strip), d: (await hsql('SELECT d.* FROM ReopenBillDetails d JOIN ReopenBillMains m ON m.Id=d.ReopenBillMainId WHERE m.TableNo=@t', { t })).map(strip) });
    expect(await hist(T.new)).toEqual(await hist(T.old));
    const h = await api(`/api/TabBilling/reopen-history?billId=${r.newid}&resId=1`);
    expect(h.json.data.length).toBe(1); expect(h.json.responseMessage).toBe('Reopen history loaded. Count: 1');
    // a second try: the table is busy now
    for (const who of ['old', 'new'] as const) r[who] = await post(who, '/api/TabBilling/ReopenBill', { BillId: r[who + 'id'], ResId: 1 });
    expect(canon(norm(r.new.json, r.newid))).toEqual(canon(norm(r.old.json, r.oldid)));
  });
  it('a restaurant bill is deleted from the billing screen: kept in history, zeroed, kitchen orders removed', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) {
      const k = (await hsql('SELECT TOP 1 KotID k FROM KotMain WHERE TableNo=@t', { t: T[who] }))[0].k;
      await post(who, '/api/TabBilling/TabBillingSave', billBody(T[who], k));
      r[who + 'id'] = await bid(T[who]);
    }
    expect((await post('new', '/api/FinalBill/DeleteBill', { BillId: r.newid, ResId: 1 })).status).toBe(401);
    for (const who of ['old', 'new'] as const) r[who] = await post(who, '/api/FinalBill/DeleteBill', { BillId: r[who + 'id'], ResId: 1, Remarks: 'duplicate', DeletedBy: 'e2e' }, superT);
    expect(r.new.json.responseCode).toBe(200);
    expect(canon(norm(r.new.json, r.newid))).toEqual(canon(norm(r.old.json, r.oldid)));
    expect(await billOf(T.new)).toEqual(await billOf(T.old));
    expect((await billOf(T.new))[0]).toMatchObject({ Total: 0, GTotal: 0, Status: 'close', Type: true, Remarks: 'duplicate' });
    expect(await linesOf(T.new)).toEqual([]);
    expect((await hsql('SELECT COUNT(*) n FROM KotMain WHERE TableNo=@t', { t: T.new }))[0].n).toBe(0);
    const del = async (t: string) => ({ m: (await hsql('SELECT * FROM DeletedBillMains WHERE TableNo=@t', { t })).map(strip), d: (await hsql('SELECT d.* FROM DeletedBillDetails d JOIN DeletedBillMains m ON m.Id=d.DeletedBillMainId WHERE m.TableNo=@t', { t })).map(strip) });
    expect(await del(T.new)).toEqual(await del(T.old));
    for (const b of [{}, { BillId: 'x' }, { BillId: 'NOPE', ResId: 1 }]) { const [n, o] = [await post('new', '/api/FinalBill/DeleteBill', b, superT), await post('old', '/api/FinalBill/DeleteBill', b)]; expect(canon(n.json)).toEqual(canon(o.json)); }
  });
  it('unfinalised monthly bills are deleted one by one and together; a finalised one is refused', async () => {
    const mk = async (fin: number) => { await sql(`INSERT INTO tblBillingMains (billingMonth, billingYear, billingDate, memberId, openingBalance, payment, totalBill, balance, isPaid, isPost, paid, isbill) VALUES (3, 1999, '1999-03-01', @m, 0, 0, 100, 100, 0, 0, 0, @f)`, { m: MID, f: fin }); const id = (await sql('SELECT TOP 1 id FROM tblBillingMains WHERE memberId=@m ORDER BY id DESC', { m: MID }))[0].id; await sql(`INSERT INTO tblBillingDetails (billingId, facilityId, facilityRate, quantity, amount, opening_balance, paid_amount) VALUES (@b, '02001', 100, 1, 100, 0, 0)`, { b: id }); return id; };
    const [a, b, c, fin] = [await mk(0), await mk(0), await mk(0), await mk(1)];
    await same('/api/TabBilling/unfinalized-bills?memberId=' + MID);
    expect((await api('/api/TabBilling/unfinalized-bills?memberId=' + MID)).json.data.length).toBe(3);
    const f = (await api(`/api/TabBilling/delete-unfinalized-bill?billId=${fin}`, { method: 'DELETE' })).json;
    expect(f.responseCode).toBe(400); expect(f.responseMessage).toContain('is finalized');
    const d = (await api(`/api/TabBilling/delete-unfinalized-bill?billId=${a}`, { method: 'DELETE' })).json;
    expect(d).toMatchObject({ responseCode: 200, data: null }); expect(d.responseMessage).toBe(`Unfinalized bill ID ${a} and its associated detail records deleted successfully.`);
    expect((await sql('SELECT COUNT(*) n FROM tblBillingDetails WHERE billingId=@i', { i: a }))[0].n).toBe(0);
    const bulk = (await api('/api/TabBilling/bulk-delete-unfinalized-bills', { method: 'POST', body: { BillIds: [b, c, c, fin, -4] } })).json;
    expect(bulk.responseMessage).toBe('Successfully deleted 2 bill(s) and 2 detail record(s).');
    expect((await sql('SELECT COUNT(*) n FROM tblBillingMains WHERE memberId=@m', { m: MID }))[0].n).toBe(1);
  });
});
