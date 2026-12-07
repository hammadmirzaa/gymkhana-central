// Day 6 (part A): the restaurant tablet calls. Reads are compared with the OLD API on the same data;
// writes are done once through the old API and once through the new one on twin fixtures, and the rows they leave are compared.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, hsql, oldApi, sql } from './helpers.js';

/** "how long this table has been running" moves with the clock, so it is only checked for shape and closeness (within 5 s). */
const secs = (t: string) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  for (let i = 0; i < (n.json?.tableList?.length ?? 0); i++) {
    const a = n.json.tableList[i], b = o.json?.tableList?.[i];
    if (a.timeDiff != null && b?.timeDiff != null) { expect(a.timeDiff).toMatch(/^\d+:\d+:\d+$/); expect(Math.abs(secs(a.timeDiff) - secs(b.timeDiff))).toBeLessThanOrEqual(5); a.timeDiff = b.timeDiff; }
  }
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};

let members: string[] = [], cards: string[] = [];
beforeAll(async () => {
  members = (await hsql(`SELECT TOP 4 MemberId m FROM Members ORDER BY NEWID()`)).map((r: any) => r.m);
  cards = (await hsql(`SELECT TOP 2 MemberShipCardNo c FROM Members WHERE MemberShipCardNo IS NOT NULL AND LTRIM(MemberShipCardNo) <> '' ORDER BY NEWID()`)).map((r: any) => r.c);
});
afterAll(async () => { await closeDb(); });

describe('Read parity with the old API', () => {
  it('brand name, halls and tables', async () => {
    await same('/api/TabAccount/GetBrandName');
    for (const r of [1, 2, 99]) await same(`/api/TabFoodOrdering/TabGetHallList?ResId=${r}`);
    const halls = (await hsql('SELECT id FROM Hall')).map((h: any) => h.id);
    for (const h of halls) for (const s of [0, 1]) await same('/api/TabFoodOrdering/TabGetTableList', { method: 'POST', body: { ResId: 1, HallId: h, RequestStatus: s } });
    await same('/api/TabFoodOrdering/TabGetTableList', { method: 'POST', body: { ResId: 1, HallId: 99999, RequestStatus: 0 } });
    await same('/api/TabFoodOrdering/TabGetTableList', { method: 'POST', body: { ResId: 1, HallId: halls[0], RequestStatus: 'Runing' } });
  });
  it('who is sitting at a table, and member photos', async () => {
    await same('/api/TabFoodOrdering/GetMemberInfo?ResId=1&tableNo=Table No C1');
    await same('/api/TabFoodOrdering/GetMemberInfo?ResId=1&tableNo=nothing');
    for (const m of members) await same(`/api/TabFoodOrdering/GetMemberPhoto?MemberId=${encodeURIComponent(m)}`);
    await same('/api/TabFoodOrdering/GetMemberPhoto?MemberId=NO-SUCH');
  });
  it('member look-up by code, card and QR; staff; pin check', async () => {
    for (const m of members) for (const scan of [0, 1, 2]) await same('/api/TabMemberShipType/GetMemberShipType', { method: 'POST', body: { memberShipType: 0, ScanBy: scan, Id: m } });
    for (const c of cards) await same('/api/TabMemberShipType/GetMemberShipType', { method: 'POST', body: { memberShipType: 0, ScanBy: 1, Id: c } });
    await same('/api/TabMemberShipType/GetMemberShipType', { method: 'POST', body: { memberShipType: 0, ScanBy: 0, Id: 'NO-SUCH' } });
    for (const s of [1, 99999, 'abc']) await same('/api/TabMemberShipType/GetMemberShipType', { method: 'POST', body: { memberShipType: 1, ScanBy: 0, Id: String(s) } });
    for (const m of members) {
      const pin = (await hsql('SELECT Pin p FROM Members WHERE MemberId=@m', { m }))[0]?.p;
      await same(`/api/TabMemberShipType/GetPinCode?memberCode=${encodeURIComponent(m)}&Pin=${encodeURIComponent(pin ?? '')}`);
      await same(`/api/TabMemberShipType/GetPinCode?memberCode=${encodeURIComponent(m)}&Pin=nope`);
    }
  });
  it('login, registration and pin changes answer the same for bad input', async () => {
    await same('/api/TabAccount/login', { method: 'POST', body: { Username: 'nobody@nowhere', Password: 'x' } });
    await same('/api/TabAccount/RegisterUser', { method: 'POST', body: { Name: 'x' } });
    await same('/api/TabAccount/RegisterUser', { method: 'POST', body: { Name: 'x', Email: 'a@b.c', Password: '1', ConfirmPassword: '2', RestaurantId: 1, RoleName: 1 } });
    await same('/api/TabAccount/ChangePassword', { method: 'POST', body: { Username: 'nobody@nowhere', Password: 'x' } });
    await same('/api/TabAccount/ChangePin', { method: 'POST', body: { MemberId: 'NO-SUCH', OldPin: '1', NewPin: '2' } });
  });
  it('cancel calls and table transfer answer the same for bad input', async () => {
    await same('/api/TabCancelOrder/TabCancelDetail', { method: 'POST', body: { TableId: 'NO-TABLE', ResId: 1 } });
    await same('/api/TabCancelOrder/TabCanelTableSave', { method: 'POST', body: { TableNo: 'NO-TABLE', ResId: 1, Reason: 'x' } });
    await same('/api/TabCancelOrder/TabTableTransfer?tableFrom=&tableTo=B&resId=1', { method: 'POST' });
    await same('/api/TabCancelOrder/TabTableTransfer?tableFrom=A&tableTo=&resId=1', { method: 'POST' });
    await same('/api/TabCancelOrder/TabTableTransfer?tableFrom=A&tableTo=A&resId=1', { method: 'POST' });
    await same('/api/TabCancelOrder/TabTableTransfer?tableFrom=NO-A&tableTo=NO-B&resId=1', { method: 'POST' });
    await same('/api/TabCancelOrder/TabTableTransfer?tableFrom=Table No C1&tableTo=Table No C2&resId=1', { method: 'POST' });
  });
});

// ------------------------------------------------------------------------------------------ writes: twin fixtures, old on A, new on B
const MID = '99-D6A01-00';
const TBL = { old: ['ZZ6-A1', 'ZZ6-A2'], new: ['ZZ6-B1', 'ZZ6-B2'] };
const call = (who: 'old' | 'new', path: string, body?: unknown) => (who === 'old' ? oldApi(path, { method: 'POST', body }) : api(path, { method: 'POST', body }));
/** Rows a table left behind, without ids, times and the table's own name. */
async function rowsOf(table: string) {
  const strip = (r: any) => { const o: any = {}; for (const [k, v] of Object.entries(r)) if (!['id', 'KotID', 'KotId', 'Kot', 'created_at', 'updated_at', 'OTime', 'CanId', 'TableNo', 'KOT'].includes(k)) o[k] = v instanceof Date ? 'date' : v; return o; };
  const k = (await hsql('SELECT * FROM KotMain WHERE TableNo = @t OR TableNo = @a', { t: table, a: 'TAKE AWAY ' + MID })).map(strip);
  return k;
}
async function wipe() {
  await hsql(`DELETE FROM KotDetail WHERE KotID IN (SELECT KotID FROM KotMain WHERE TableNo LIKE 'ZZ6-%' OR CustomerId = @m); DELETE FROM Cancel WHERE TableNo LIKE 'ZZ6-%';
              DELETE FROM KotMain WHERE TableNo LIKE 'ZZ6-%' OR CustomerId = @m; DELETE FROM TableNo WHERE TableNo LIKE 'ZZ6-%'; DELETE FROM users WHERE email LIKE 'tab6test%'`, { m: MID });
  await sql(`DELETE FROM tblMembers WHERE memberId = @m`, { m: MID });
}
describe('Writes leave the same rows in the old and the new API', () => {
  let item: any;
  beforeAll(async () => {
    await wipe();
    await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit], Pin) VALUES (@m, '01', 'E2E Tablet Member', 1, 0, 50000, '1111')`, { m: MID });
    for (const t of [...TBL.old, ...TBL.new]) await hsql(`INSERT INTO TableNo (TableNo, Seats, ResID, Status, typeID, Hall, OrderBy) VALUES (@t, 4, 1, 0, 1, 'Cafe Gym', 99)`, { t });
    item = (await hsql('SELECT TOP 1 Code, MenuId, PriceF FROM Item WHERE Code IS NOT NULL'))[0];
  });
  afterAll(wipe);

  const order = (table: string, extra: any = {}) => ({ Cdate: '2026-12-05T00:00:00', IsTakeAway: false, TableNo: table, ResId: 1, Phone: '0300', Name: 'E2E', CustomerId: MID, OrderTaker: 'waiter', UserName: 'e2e', request: 0, DetailInput: [{ ItemId: item.Code, Qty: 2, Isize: 'F', UnitPrice: 100, Amount: 200, MenuId: item.MenuId, Remarks: 'no salt' }], ...extra });

  it('taking an order, then the running-table views', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabFoodOrdering/TabAddOrder', order(TBL[who][0]));
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    expect(r.new.json).toEqual({ isSuccess: true, message: 'Record successfully Inserted' });
    const [a, b] = [await rowsOf(TBL.old[0]), await rowsOf(TBL.new[0])];
    expect(b).toEqual(a);
    const det = async (t: string) => (await hsql(`SELECT d.Code, d.Qty, d.ISize, d.Price, d.Amount, d.Type, d.served, d.MenuId, d.Remarks FROM KotDetail d JOIN KotMain k ON k.KotID = d.KotID WHERE k.TableNo = @t`, { t }));
    expect(await det(TBL.new[0])).toEqual(await det(TBL.old[0]));
    expect((await hsql('SELECT Status s FROM TableNo WHERE TableNo=@t', { t: TBL.new[0] }))[0].s).toBe(true);
    // the table is now busy: the same call again on the same table is refused the same way
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabFoodOrdering/TabAddOrder', order(TBL[who][0], { CustomerId: 'someone-else' }));
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    // views of the running table
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabCancelOrder/TabCancelDetail', { TableId: TBL[who][0], ResId: 1 });
    const strip = (j: any) => { const x = JSON.parse(JSON.stringify(j)); delete x.tableInfo.id; delete x.tableInfo.tableNo1; delete x.order; x.results.forEach((q: any) => { delete q.kot; delete q.kotID; delete q.tableNo; }); return x; };
    expect(r.new.status).toBe(200);
    expect(canon(strip(r.new.json))).toEqual(canon(strip(r.old.json)));
    expect(r.new.json.results.length).toBe(1);
  });
  it('a take-away order uses the member as the table name', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) { await hsql(`DELETE FROM KotDetail WHERE KotID IN (SELECT KotID FROM KotMain WHERE TableNo = @a); DELETE FROM KotMain WHERE TableNo = @a`, { a: 'TAKE AWAY ' + MID }); r[who] = await call(who, '/api/TabFoodOrdering/TabAddOrder', order(TBL[who][1], { IsTakeAway: true })); r[who + 'rows'] = (await rowsOf('none')); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    expect(r.newrows).toEqual(r.oldrows);
    expect(r.newrows[0]).toMatchObject({ Status: true, CustomerType: 'Member' });
  });
  it('one item, then a whole table, is cancelled; a table is transferred', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) {
      const k = (await hsql('SELECT TOP 1 KotID k FROM KotMain WHERE TableNo=@t', { t: TBL[who][0] }))[0].k;
      r[who] = await call(who, '/api/TabCancelOrder/TabCanelSave', { TableNo: TBL[who][0], ResId: 1, Username: 'e2e', CancelReason: 'Wrong item', CancelTabInput: [{ Kot: k, KotId: k, Code: item.Code, Qty: 1, Isize: 'F', Price: 100, Amount: 100, MenuId: item.MenuId }] });
    }
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    const can = async (t: string) => (await hsql('SELECT Code, Qty, ISize, Price, Amount, Reason, TableNo, username, workstation, ResID, MenuId FROM Cancel WHERE TableNo=@t', { t })).map((x: any) => ({ ...x, TableNo: 'T' }));
    expect(await can(TBL.new[0])).toEqual(await can(TBL.old[0]));
    expect((await can(TBL.new[0])).length).toBe(1);
    // transfer to the free table
    for (const who of ['old', 'new'] as const) await hsql(`INSERT INTO TableNo (TableNo, Seats, ResID, Status, typeID, Hall, OrderBy) SELECT @n, 4, 1, 0, 1, 'Cafe Gym', 99 WHERE NOT EXISTS (SELECT 1 FROM TableNo WHERE TableNo=@n)`, { n: 'ZZ6-X' });
    for (const who of ['old', 'new'] as const) {
      await hsql(`UPDATE TableNo SET Status = 0 WHERE TableNo = 'ZZ6-X'`);
      r[who] = await oldOrNew(who, `/api/TabCancelOrder/TabTableTransfer?tableFrom=${TBL[who][0]}&tableTo=ZZ6-X&resId=1`);
      const moved = (await hsql(`SELECT TableNo t FROM KotMain WHERE TableNo = 'ZZ6-X'`)).length;
      r[who + 'moved'] = moved;
      await hsql(`UPDATE KotMain SET TableNo = @t WHERE TableNo = 'ZZ6-X'`, { t: TBL[who][0] }); await hsql(`UPDATE TableNo SET Status = 1 WHERE TableNo = @t`, { t: TBL[who][0] });
    }
    const norm = (j: any) => { const x = { ...j }; delete x.from; delete x.to; return x; };
    expect(canon(norm(r.new.json))).toEqual(canon(norm(r.old.json)));
    expect(r.new.json).toMatchObject({ isSuccess: true, ordersTransferred: 1 });
    expect(r.newmoved).toBe(r.oldmoved);
    // cancel the whole table
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabCancelOrder/TabCanelTableSave', { TableNo: TBL[who][0], ResId: 1, Reason: 'Guest left' });
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    const state = async (t: string) => ({ kot: (await hsql('SELECT Status s FROM KotMain WHERE TableNo=@t', { t })).map((x: any) => x.s), table: (await hsql('SELECT Status s FROM TableNo WHERE TableNo=@t', { t }))[0].s, cancels: (await can(t)).length });
    expect(await state(TBL.new[0])).toEqual(await state(TBL.old[0]));
    expect((await state(TBL.new[0])).table).toBe(false);
  });
  it('pin change, registration, login and the closing date', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) { await sql(`UPDATE tblMembers SET Pin='1111' WHERE memberId=@m`, { m: MID }); r[who] = await call(who, '/api/TabAccount/ChangePin', { MemberId: MID, OldPin: '1111', NewPin: '2222' }); r[who + 'pin'] = (await sql(`SELECT Pin p FROM tblMembers WHERE memberId=@m`, { m: MID }))[0].p; }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.newpin).toBe('2222'); expect(r.oldpin).toBe('2222');
    expect(canon((await call('new', '/api/TabAccount/ChangePin', { MemberId: MID, OldPin: 'bad', NewPin: '3' })).json)).toEqual(canon((await call('old', '/api/TabAccount/ChangePin', { MemberId: MID, OldPin: 'bad', NewPin: '3' })).json));
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabAccount/RegisterUser', { Name: 'T', Email: `tab6test.${who}@x.y`, Password: 'Pass#123', ConfirmPassword: 'Pass#123', RestaurantId: 1, RoleName: 2 });
    expect(r.new.json).toEqual(r.old.json); expect(r.new.json.message).toBe('User Register Successfully');
    const u = async (who: string) => { const x = (await hsql('SELECT name, role_id, brand_id, branch_id, application_id, created_by, user_photo, ResID FROM users WHERE email=@e', { e: `tab6test.${who}@x.y` }))[0]; return x; };
    expect(await u('new')).toEqual(await u('old'));
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabAccount/login', { Username: `tab6test.${who}@x.y`, Password: 'Pass#123' });
    expect(r.new.status).toBe(r.old.status);
    const lg = (j: any) => ({ ...j, result: j.result && { ...j.result, userName: 'x' } });
    expect(canon(lg(r.new.json))).toEqual(canon(lg(r.old.json)));
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabAccount/login', { Username: `tab6test.${who}@x.y`, Password: 'wrong' });
    expect(r.new.json).toEqual(r.old.json);
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/TabAccount/ChangePassword', { Username: `tab6test.${who}@x.y`, Password: 'N#1' });
    expect(r.new.status).toBe(r.old.status);
    // the closing date: refused while orders are open, moves one day when none are
    const keep = (await hsql('SELECT TOP 1 SNo, CDate, pStatus FROM DClossing'))[0];
    for (const who of ['old', 'new'] as const) {
      r[who] = await call(who, '/api/TabAccount/UpdateDate'); r[who + 'after'] = (await hsql('SELECT CDate, pStatus FROM DClossing WHERE SNo=@s', { s: keep.SNo }))[0];
      await hsql('UPDATE DClossing SET CDate=@c, pStatus=@p WHERE SNo=@s', { c: keep.CDate, p: keep.pStatus, s: keep.SNo });
    }
    expect(canon(r.new.json)).toEqual(canon(r.old.json));
    expect(r.newafter).toEqual(r.oldafter);
  });
});
const oldOrNew = (who: 'old' | 'new', path: string) => (who === 'old' ? oldApi(path, { method: 'POST' }) : api(path, { method: 'POST' }));
