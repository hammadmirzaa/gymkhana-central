// Day 6 (part C): the member app's restaurant calls (menu, cart, order, kitchen, food bills). Reads are compared with the OLD API on the same data;
// writes are done once through the old API and once through the new one on twin fixtures, and the rows they leave are compared.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, hsql, oldApi, sql } from './helpers.js';

const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  for (const j of [n.json, o.json]) if (j && typeof j === 'object') delete j.traceId;
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};
const MID = '99-D6C01-00';
const T = { old: 'ZZ6C-A', new: 'ZZ6C-B' } as const;
const call = (who: 'old' | 'new', method: string, path: string, body?: unknown) => (who === 'old' ? oldApi(path, { method, body }) : api(path, { method, body }));
let item: any;

async function wipe() {
  await hsql(`DELETE FROM KotDetail WHERE KotID IN (SELECT KotID FROM KotMain WHERE TableNo LIKE 'ZZ6C-%' OR TableNo LIKE 'TAKE AWAY ${MID}%' OR CustomerId = @m);
              DELETE FROM KotMain WHERE TableNo LIKE 'ZZ6C-%' OR TableNo LIKE 'TAKE AWAY ${MID}%' OR CustomerId = @m;
              DELETE FROM BillDetail WHERE BillID IN (SELECT BillID FROM BillMain WHERE CustomerId = @m); DELETE FROM BillMain WHERE CustomerId = @m;
              DELETE FROM cart WHERE MemberId = @m; DELETE FROM TableNo WHERE TableNo LIKE 'ZZ6C-%'`, { m: MID });
  await sql(`DELETE FROM tblMembers WHERE memberId = @m`, { m: MID });
}
beforeAll(async () => {
  await wipe();
  await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit], Pin) VALUES (@m, '01', 'E2E App Member', 1, 0, 50000, '1111')`, { m: MID });
  for (const t of Object.values(T)) await hsql(`INSERT INTO TableNo (TableNo, Seats, ResID, Status, typeID, Hall, OrderBy) VALUES (@t, 4, 1, 0, 1, 'Cafe Gym', 99)`, { t });
  item = (await hsql(`SELECT TOP 1 Code, MenuId, MainHead, ResID FROM Item WHERE Status = 'Active' AND Code IS NOT NULL`))[0];
});
afterAll(async () => { await wipe(); await closeDb(); });

describe('Read parity with the old API', () => {
  it('restaurants, halls, tables and the menu', async () => {
    await same('/api/FoodOrdering/GetRestaurantList?Takeaway=false'); await same('/api/FoodOrdering/GetRestaurantList?Takeaway=true'); await same('/api/FoodOrdering/GetRestaurantList');
    for (const r of [1, 2, 99]) await same(`/api/FoodOrdering/GetHallList?ResId=${r}`);
    const halls = (await hsql('SELECT id FROM Hall')).map((h: any) => h.id);
    for (const h of halls) await same('/api/FoodOrdering/GetTableList', { method: 'POST', body: { ResId: 1, HallId: h, MemberId: 'NO-ONE', IsTakeaway: false } });
    await same('/api/FoodOrdering/GetTableList', { method: 'POST', body: { ResId: 1, HallId: 99999, MemberId: 'NO-ONE', IsTakeaway: false } });
    await same('/api/FoodOrdering/GetTableList', { method: 'POST', body: { ResId: 1, HallId: 1, MemberId: 'M-1', IsTakeaway: true } });
    await same('/api/FoodOrdering/CheckRunning?MemberId=NO-ONE');
    const heads = await hsql(`SELECT DISTINCT TOP 6 ResID r, MenuId m, MainHead h FROM Item WHERE Status = 'Active' ORDER BY ResID, MenuId, MainHead`);
    for (const x of heads) { await same('/api/FoodOrdering/GetMainHeadList', { method: 'POST', body: { ResId: x.r, Menuid: x.m } }); await same('/api/FoodOrdering/GetMenuItemsList', { method: 'POST', body: { ResId: x.r, MenuId: x.m, MenuHeadId: x.h } }); }
    await same('/api/FoodOrdering/GetMainHeadList', { method: 'POST', body: { ResId: 99, Menuid: 1 } });
    for (const f of ['a', 'tea', 'Burger', 'zzzzzz', '']) await same('/api/FoodOrdering/GetSearchMenuItemsList', { method: 'POST', body: { ResId: 1, Filter: f } });
    await same('/api/FoodOrdering/GetSearchMenuItemsList', { method: 'POST', body: { ResId: 1 } });
  });
  it('kitchen screen and late orders', async () => {
    await same('/api/kitchen/GetkitchenOrders');
    await same('/api/kitchen/GetSinglekitchen?tableName='); await same('/api/kitchen/GetSinglekitchen?tableName=NO-TABLE'); await same('/api/kitchen/GetSinglekitchen');
    for (const t of [30, 5, 1, 0, 100000]) await same(`/api/kitchen/GetLateServedOrders?minutesThreshold=${t}`);
    await same('/api/kitchen/GetLateServedOrders');
    await same('/api/kitchen/UpdateKitchenOrder?kotDetailId=999999999', { method: 'POST' }); await same('/api/kitchen/UpdateKitchenOrder?kotDetailId=abc', { method: 'POST' });
  });
  it('food bills of members that have them, and of one that has none', async () => {
    const ms = (await hsql(`SELECT TOP 4 CustomerId m FROM BillMain WHERE CDate >= '2026-01-01' GROUP BY CustomerId ORDER BY NEWID()`)).map((r: any) => r.m);
    for (const m of ms) { await same(`/api/FoodBills/GetFoodBill?memberId=${encodeURIComponent(m)}&frm=2026-01-01&to=2026-12-31`); await same(`/api/FoodBills/GetFoodBill?memberId=${encodeURIComponent(m)}&frm=2026-11-01&to=2026-11-30`); }
    await same('/api/FoodBills/GetFoodBill?memberId=NO-ONE&frm=2026-01-01&to=2026-12-31');
  });
  it('the cart (empty member, wrong ids)', async () => {
    await same('/api/Cart/GetCart?memberId=NO-ONE&tableNo=x&resId=1&takeaway=false'); await same('/api/Cart/GetCart?memberId=NO-ONE&tableNo=x&resId=1&takeaway=true');
    await same('/api/Cart/RemoveCartItem?id=999999999', { method: 'DELETE' }); await same('/api/Cart/RemoveCartItem?id=abc', { method: 'DELETE' }); await same('/api/Cart/ClearCart?memberId=NO-ONE&tableNo=x&resId=1', { method: 'DELETE' });
    await same('/api/Cart/UpdateCart', { method: 'PUT', body: { id: 999999999, memberId: 'x' } });
  });
});

describe('Writes leave the same rows in the old and the new API', () => {
  const strip = (r: any) => { const o: any = {}; for (const [k, v] of Object.entries(r)) if (!['id', 'Id', 'KotID', 'Kot', 'created_at', 'updated_at', 'OTime', 'TableNo', 'BillID', 'CDate', 'RDate', 'Timing', 'OrderDate', 'SessionId'].includes(k)) o[k] = v instanceof Date ? 'date' : v; return o; };
  const order = (t: string, extra: any = {}) => ({ Cdate: new Date().toISOString().slice(0, 10) + 'T00:00:00', IsTakeAway: false, TableNo: t, ResId: 1, Phone: '0300', Name: 'E2E', CustomerId: MID, DetailInput: [{ ItemId: item.Code, Qty: 2, Isize: 'F', UnitPrice: 100, Amount: 200, MenuId: item.MenuId, Remarks: 'x' }, { ItemId: item.Code, Qty: 1, Isize: 'H', UnitPrice: 60, Amount: 60, MenuId: item.MenuId }], ...extra });
  const rows = async (sqlText: string, p: any) => (await hsql(sqlText, p)).map(strip);

  it('an order from the app: kitchen order, then the running views', async () => {
    const r: any = {};
    for (const who of ['old', 'new'] as const) r[who] = await call(who, 'POST', '/api/FoodOrdering/AddOrder', order(T[who]));
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toEqual({ isSuccess: true, message: 'Record successfully Inserted' });
    const k = (t: string) => rows('SELECT * FROM KotMain WHERE TableNo=@t', { t });
    expect(await k(T.new)).toEqual(await k(T.old)); expect((await k(T.new)).length).toBe(1);
    const d = (t: string) => rows('SELECT d.* FROM KotDetail d JOIN KotMain m ON m.KotID=d.KotID WHERE m.TableNo=@t', { t });
    expect(await d(T.new)).toEqual(await d(T.old)); expect((await d(T.new)).length).toBe(2);
    expect((await hsql('SELECT Status s FROM TableNo WHERE TableNo=@t', { t: T.new }))[0].s).toBe(true);
    // views that now see the running order
    await same(`/api/FoodOrdering/CheckRunning?MemberId=${MID}`);
    await same('/api/FoodOrdering/GetTableList', { method: 'POST', body: { ResId: 1, HallId: 1, MemberId: MID, IsTakeaway: false } });
    await same('/api/kitchen/GetkitchenOrders');
    for (const who of ['old', 'new'] as const) r[who] = await call(who, 'GET', `/api/kitchen/GetSinglekitchen?tableName=${T[who]}`);
    const sk = (j: any) => { const x = JSON.parse(JSON.stringify(j)); x.orderDetail.forEach((o: any) => { delete o.kotMain.id; delete o.kotMain.kotId; delete o.kotMain.kot; delete o.kotMain.tableNo; delete o.kotMain.otime; delete o.kotMain.createdAt; delete o.kotMain.updatedAt; delete o.kotMain.cdate; o.kotDetails.forEach((q: any) => { delete q.id; delete q.kotId; delete q.createdAt; delete q.updatedAt; }); }); return x; };
    expect(canon(sk(r.new.json))).toEqual(canon(sk(r.old.json))); expect(r.new.json.orderDetail[0].kotDetails.length).toBe(2);
    // the kitchen serves one line
    const line = async (t: string) => (await hsql('SELECT TOP 1 d.id i FROM KotDetail d JOIN KotMain m ON m.KotID=d.KotID WHERE m.TableNo=@t ORDER BY d.id', { t }))[0].i;
    for (const who of ['old', 'new'] as const) r[who] = await call(who, 'POST', `/api/kitchen/UpdateKitchenOrder?kotDetailId=${await line(T[who])}`);
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json.message).toBe('Record Serverd successfully');
    const served = async (t: string) => (await hsql('SELECT d.served s FROM KotDetail d JOIN KotMain m ON m.KotID=d.KotID WHERE m.TableNo=@t ORDER BY d.id', { t })).map((x: any) => x.s);
    expect(await served(T.new)).toEqual(await served(T.old)); expect(await served(T.new)).toEqual([true, false]);
  });
  it('a take-away order is billed at once, as a closed credit bill', async () => {
    const r: any = {};
    const clean = () => hsql(`DELETE FROM KotDetail WHERE KotID IN (SELECT KotID FROM KotMain WHERE TableNo = 'TAKE AWAY ${MID}'); DELETE FROM KotMain WHERE TableNo = 'TAKE AWAY ${MID}'; DELETE FROM BillDetail WHERE BillID IN (SELECT BillID FROM BillMain WHERE CustomerId=@m); DELETE FROM BillMain WHERE CustomerId=@m`, { m: MID });
    const snap = async () => ({ kot: await rows(`SELECT * FROM KotMain WHERE TableNo = 'TAKE AWAY ${MID}'`, {}), bill: await rows('SELECT * FROM BillMain WHERE CustomerId=@m', { m: MID }), lines: await rows('SELECT d.* FROM BillDetail d JOIN BillMain m ON m.BillID=d.BillID AND m.ResID=d.ResID WHERE m.CustomerId=@m', { m: MID }) });
    for (const who of ['old', 'new'] as const) { await clean(); r[who] = await call(who, 'POST', '/api/FoodOrdering/AddOrder', order(T[who], { IsTakeAway: true })); r[who + 's'] = await snap(); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json.isSuccess).toBe(true);
    expect(r.news).toEqual(r.olds);
    expect(r.news.bill[0]).toMatchObject({ Total: 260, GTotal: 260, Net: 260, Status: 'Close', Type: true, RType: 'Credit         ' });
    expect(r.news.lines.length).toBe(2); expect(r.news.kot[0]).toMatchObject({ Status: true });
    await clean();
  });
  it('the cart: add, change, list, remove one, clear', async () => {
    const r: any = {};
    const add = { ItemId: item.Code, Isize: 'F', ShowSize: 'Full', Qty: 2, MemberId: MID, Amount: 200, UnitPrice: 100, IsTakeAway: false, TableNumber: 'ZZ6C-X', ResId: 1, Remarks: 'hot' };
    for (const who of ['old', 'new'] as const) {
      await hsql('DELETE FROM cart WHERE MemberId=@m', { m: MID });
      r[who] = await call(who, 'POST', '/api/Cart/AddToCart', add);
      r[who + 'rows1'] = await rows('SELECT * FROM cart WHERE MemberId=@m', { m: MID });
      r[who + 'take'] = await call(who, 'POST', '/api/Cart/AddToCart', { ...add, IsTakeAway: true }); // the take-away line uses the member in the table name
      const row = (await hsql('SELECT TOP 1 * FROM cart WHERE MemberId=@m ORDER BY id', { m: MID }))[0];
      r[who + 'upd'] = await call(who, 'PUT', '/api/Cart/UpdateCart', { id: row.id, itemId: row.itemID, isize: 'H', qty: 5, memberId: MID, amount: 500, unitPrice: 100, tableNo: row.TableNo, resId: 1, remarks: 'changed', showSize: 'Half' });
      r[who + 'rows2'] = await rows('SELECT * FROM cart WHERE MemberId=@m ORDER BY id', { m: MID });
    }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toMatchObject({ isSuccess: true, count: 1 });
    expect(r.newrows1).toEqual(r.oldrows1);
    expect(canon(r.newtake.json)).toEqual(canon(r.oldtake.json)); expect(r.newtake.json.count).toBe(2);
    const echo = (j: any) => { const x = JSON.parse(JSON.stringify(j)); delete x.result.id; delete x.result.updatedAt; return x; };
    expect(canon(echo(r.newupd.json))).toEqual(canon(echo(r.oldupd.json))); expect(r.newupd.json.isSuccess).toBe(true);
    expect(r.newrows2).toEqual(r.oldrows2);
    // the list sees only lines of menu 4, so look at the answers' shape
    await same(`/api/Cart/GetCart?memberId=${MID}&tableNo=ZZ6C-X&resId=1&takeaway=false`);
    const one = (await hsql('SELECT TOP 1 id i FROM cart WHERE MemberId=@m ORDER BY id', { m: MID }))[0].i;
    const rm = await api(`/api/Cart/RemoveCartItem?id=${one}`, { method: 'DELETE' }); expect(rm.json).toEqual({ isSuccess: true, message: 'Remove cart item successfully', count: 1 });
    const cl = await api(`/api/Cart/ClearCart?memberId=${MID}&tableNo=x&resId=1`, { method: 'DELETE' }); expect(cl.json).toEqual({ isSuccess: true, message: 'Record Clear successfully', count: 0 });
  });
});
