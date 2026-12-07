// The member app's restaurant calls: restaurant / hall / table lists, menu, cart, placing an order, the kitchen screen and food bills.
// Same addresses and answers as the old FoodOrdering / Cart / kitchen / FoodBills controllers (the apps call these without a login token, as before).
import { Body, Controller, Delete, Get, HttpCode, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { blank, ci, localNow, parseWallClock, toDotNetJson } from '../common/dotnet-json.js';
import { Public } from '../auth/auth.decorators.js';

const HTN = 'hotel.TableNo', HH = 'hotel.Hall', HKM = 'hotel.KotMain', HKD = 'hotel.KotDetail', HIT = 'hotel.Item', HDC = 'hotel.Dclossing', HBM = 'hotel.BillMain', HBD = 'hotel.BillDetail', HCART = 'hotel.Cart';
const NRE = 'Object reference not set to an instance of an object.';
const msg = (e: any) => String(e?.message ?? e);
const dec = (v: unknown) => Number(v ?? 0) || 0;
const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v));
const flag = (v: unknown) => v === true || v === 1 || String(v).toLowerCase() === 'true';
const crash = (res: Response) => res.status(500).send();
const send = (res: Response, v: unknown) => res.json(toDotNetJson(v));
/** SQL CAST(decimal AS int): the fraction is cut off. */
const int = (v: unknown) => (v === null || v === undefined ? null : Math.trunc(Number(v)));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const URL_FOR_PIC = (process.env.GYM_URL_FOR_PIC ?? 'http://182.180.113.190:153').replace(/\/+$/, '');
const p2 = (n: number) => String(n).padStart(2, '0');
/** "h:mm tt" of a wall-clock Date. */
const hmmTt = (d: Date) => `${d.getUTCHours() % 12 === 0 ? 12 : d.getUTCHours() % 12}:${p2(d.getUTCMinutes())} ${d.getUTCHours() < 12 ? 'AM' : 'PM'}`;

@Public()
@Controller('api/FoodOrdering')
export class FoodOrderingController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  @Get('GetRestaurantList')
  async restaurants(@Query('Takeaway') takeaway?: string) {
    const d = await this.repo.first(HDC, '1 = 1');
    const dclose = d ? { sno: d.sno, cdate: d.cdate, cotime: d.cotime, serviceT: d.serviceT, otherT: d.otherT, serviceR: d.serviceR, otherR: d.otherR, gst: d.gst, bedTax: d.bedTax, menuid: d.menuid, status: d.status } : null;
    const ta = flag(takeaway);
    const rows = await this.db.query('hotel', `SELECT ResId AS resId, Name AS name, Kotp AS kotp, BillP AS billP, Takeaway AS takeaway FROM dbo.restaurant WHERE ${ta ? 'Takeaway = 1 AND ' : ''}Status = 1`);
    const restaurantList = rows.map((r: any) => ({ resId: r.resId, name: r.name, kotp: r.kotp, billP: r.billP, takeaway: ta ? r.takeaway : null, icon: `Upload/RestaurantIcons/${r.resId}.jpg` }));
    return { isSuccess: true, message: 'Record get successfully', restaurantList, dclose };
  }

  @Get('CheckRunning')
  async checkRunning(@Query('MemberId') memberId?: string) {
    const rows = await this.db.query('hotel', 'SELECT TableNo AS tableNo, ResId AS resId FROM dbo.UseTable WHERE CustomerId = @m', { m: memberId ?? null });
    return { isSuccess: true, message: 'Check Running', isRunning: rows.length > 0, tableNumber: rows.length ? rows[0].tableNo : '', resId: rows.length ? rows[0].resId : 0 };
  }

  @Get('GetHallList')
  async halls(@Query('ResId') resId?: string) {
    const rows = await this.repo.list(HH, { where: `${this.repo.col(HH, 'ResId')} = @r`, params: { r: Number(resId) || 0 } });
    return { isSuccess: true, message: 'Record get successfully', hall: rows.map((h: any) => ({ hall: h.hall1, sno: h.sno, id: h.id, resId: h.resId })) };
  }

  @Post('GetTableList') @HttpCode(200)
  async tables(@Body() b: any, @Res() res: Response) {
    const r = ci(b);
    if (flag(r.istakeaway)) return send(res, { isSuccess: true, message: 'Record get successfully', result: 'Take away ' + (r.memberid ?? '') });
    const used = await this.db.query('hotel', 'SELECT TableNo AS tableNo, ResId AS resId FROM dbo.UseTable WHERE CustomerId = @m', { m: r.memberid ?? null });
    if (used.length === 0) {
      const hall = await this.repo.first(HH, '[Id] = @i', { i: Number(r.hallid) || 0 });
      if (!hall) return crash(res);
      const rows = await this.db.query('hotel', 'SELECT TableNo AS tableNo1, typeID AS typeId, id, ResID AS resId, Seats AS seats, Status AS status FROM dbo.TableNo WHERE @h = Hall AND ResID = @r AND Status = 0 ORDER BY OrderBy', { h: hall.hall1, r: Number(r.resid) || 0 });
      return send(res, { isSuccess: true, message: 'Record get successfully', result: 'selfOrder', tableList: rows.map((t: any) => ({ ...t, hall: null, orderBy: null, orderBTime: null, timeDiff: null })) });
    }
    // (the old "Distinct" compared objects, not values, so nothing was ever left out)
    const tableList = used.map((t: any) => ({ tableNo1: t.tableNo, seats: null, resId: t.resId ?? 0, status: null, typeId: null, id: null, hall: null, orderBy: null }));
    send(res, { isSuccess: true, message: 'Record get successfully', result: 'selfOrder', tableList });
  }

  @Post('GetMainHeadList') @HttpCode(200)
  async mainHeads(@Body() b: any) {
    const r = ci(b);
    const rows = await this.db.query('hotel', `SELECT DISTINCT MenuId AS menuid, MainHead AS mainHead, ResID AS resId FROM dbo.Item WHERE ResID = @r AND MenuId = @m AND Status = 'Active'`, { r: num(r.resid), m: num(r.menuid) });
    const seen = new Set<string>();
    const mainHeadList = rows.map((x: any) => ({ menuid: x.menuid, mainHead: x.mainHead, resId: x.resId, icon: x.mainHead === null ? null : `${URL_FOR_PIC}:81/Upload/MenuHeadIcon/${String(x.mainHead).replaceAll(' ', '_').replaceAll('.', '_')}.svg` })).filter((t: any) => { const k = JSON.stringify(t); if (seen.has(k)) return false; seen.add(k); return true; });
    return { isSuccess: true, message: 'Record get successfully', mainHeadList };
  }

  private menuRow = (x: any) => ({ code: x.code, name: x.name, priceF: int(x.priceF) ?? 0, priceH: int(x.priceH) ?? 0, priceS: int(x.priceS) ?? 0, xlarge: 0, showF: x.showF, showH: x.showH, showS: x.showS });

  @Post('GetMenuItemsList') @HttpCode(200)
  async menu(@Body() b: any) {
    const r = ci(b);
    const rows = await this.db.query('hotel', `SELECT Code AS code, Name AS name, PriceF AS priceF, PriceH AS priceH, PriceS AS priceS, ShowF AS showF, ShowH AS showH, ShowS AS showS FROM dbo.Item WHERE ResID = @r AND MenuId = @m AND MainHead = @h AND Status = 'Active'`, { r: num(r.resid), m: num(r.menuid), h: r.menuheadid ?? null });
    return { isSuccess: true, message: 'Record get successfully', menuItemList: rows.map(this.menuRow) };
  }

  @Post('GetSearchMenuItemsList') @HttpCode(200)
  async search(@Body() b: any) {
    const r = ci(b);
    const f = r.filter;
    const rows = f === undefined || f === null ? [] : await this.db.query('hotel', `SELECT Code AS code, Name AS name, PriceF AS priceF, PriceH AS priceH, PriceS AS priceS, ShowF AS showF, ShowH AS showH, ShowS AS showS FROM dbo.Item WHERE ResID = @r AND (@f = N'' OR CHARINDEX(@f, Name) > 0)`, { r: num(r.resid), f: String(f) });
    return { isSuccess: true, message: 'Record get successfully', menuItemList: rows.map(this.menuRow) };
  }

  @Post('AddOrder') @HttpCode(200)
  async addOrder(@Body() b: any) {
    try {
      const r = ci(b), resId = num(r.resid), customer = r.customerid ?? null, takeAway = flag(r.istakeaway), tableNo = r.tableno ?? null;
      const last = (await this.db.query('hotel', 'SELECT TOP 1 KotID AS k FROM dbo.KotMain ORDER BY KotID DESC'))[0];
      if (!last) throw new Error(NRE);
      const kotId = dec(last.k) + 1, now = localNow();
      await this.repo.insert(HKM, { kotId, cdate: r.cdate ?? null, kot: kotId, tableNo: takeAway ? 'TAKE AWAY ' + (customer ?? '') : tableNo, otaker: customer, userName: customer, status: false, otime: now, diff: true, resId, phone: r.phone ?? null, name: r.name ?? null, address: '', customerType: 'Member', customerId: customer, billId: '0', pstatus: false, createdAt: now, updatedAt: now, requestType: 0 });
      const details: any[] = [];
      let total = 0;
      for (const it of (Array.isArray(r.detailinput) ? r.detailinput : []).map(ci)) {
        const t = localNow();
        details.push({ kotId, code: num(it.itemid), qty: num(it.qty), isize: it.isize ?? null, price: num(it.unitprice), amount: num(it.amount), type: false, served: false, menuId: num(it.menuid), createdAt: t, updatedAt: t, remarks: it.remarks ?? null });
        const item = await this.repo.first(HIT, `${this.repo.col(HIT, 'Code')} = @c`, { c: num(it.itemid) });
        if (!item) throw new Error(NRE);
        total += dec(it.amount);
      }
      for (const d of details) await this.repo.insert(HKD, d);
      if (takeAway) await this.billingSave(r, kotId, total);
      const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'TableNo1')} = @t AND ${this.repo.col(HTN, 'ResId')} = @r`, { t: tableNo, r: resId });
      if (table) await this.repo.update(HTN, '[Id] = @i', { i: table.id }, {}, { Status: true }, ['Status']);
      return { isSuccess: true, message: 'Record successfully Inserted' };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  private async billingSave(r: Record<string, any>, kotId: number, total: number) {
    const resId = num(r.resid), customer = r.customerid ?? null;
    const last = (await this.db.query('hotel', 'SELECT MAX(BillID) AS m FROM dbo.BillMain WHERE ResID = @r', { r: resId }))[0]?.m ?? null;
    let n = 0;
    if (last !== null && last !== undefined) { if (!/^\s*[+-]?\d+\s*$/.test(String(last))) throw new Error(`The input string '${last}' was not in a correct format.`); n = Number(String(last).trim()); }
    n += 1;
    const fCode = n < 10 ? `00000${n}` : n < 100 ? `0000${n}` : n < 1000 ? `000${n}` : n < 10000 ? `00${n}` : n < 100000 ? `0${n}` : n < 1000000 ? String(n) : '';
    const now = localNow(), h = now.getUTCHours() % 12 === 0 ? 12 : now.getUTCHours() % 12;
    await this.repo.insert(HBM, { billId: fCode, cdate: r.cdate ?? null, kot: String(kotId), tableNo: 'TAKE AWAY ' + (customer ?? ''), guest: r.name ?? null, noguest: 0, total, service: 0, discount: 0, gtotal: total, advance: 0, net: total, guestCharges: 0, packingCharges: 0, userName: resId === 2 ? 'aziz@gmail.com' : customer, status: 'Close', type: true, remarks: '', monthof: MON[now.getUTCMonth()], timing: `${p2(h)}:${p2(now.getUTCMinutes())}:${p2(now.getUTCSeconds())}`, post: false, rtype: 'Credit', rdate: now, gst: 0, resId, name: '', address: '', customerType: 'Member', customerId: customer, pstatus: false, createdAt: now, updatedAt: now });
    for (const it of (Array.isArray(r.detailinput) ? r.detailinput : []).map(ci)) {
      const t = localNow();
      await this.repo.insert(HBD, { billId: fCode, code: num(it.itemid), qty: num(it.qty), isize: it.isize ?? null, price: num(it.unitprice), amount: num(it.amount), menuId: num(it.menuid), resId, createdAt: t, updatedAt: t });
    }
    const kot = await this.repo.first(HKM, `${this.repo.col(HKM, 'KotId')} = @k AND ${this.repo.col(HKM, 'ResId')} = @r`, { k: kotId, r: resId });
    if (kot) await this.repo.update(HKM, '[Id] = @i', { i: kot.id }, {}, { BillId: fCode, Status: true }, ['BillId', 'Status']);
  }
}

@Public()
@Controller('api/kitchen')
export class KitchenController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  @Get('GetkitchenOrders')
  async orders() {
    const groups = await this.db.query('hotel', 'SELECT TableNo AS tableNo, COUNT(*) AS n FROM dbo.KotMain WHERE Status = 0 GROUP BY TableNo');
    const kitchenList: any[] = [];
    for (const g of groups) {
      const first = (await this.db.query('hotel', 'SELECT TOP 1 OTime AS t FROM dbo.KotMain WHERE TableNo = @t AND Status = 0', { t: g.tableNo }))[0];
      kitchenList.push({ kotMain: null, tableName: g.tableNo, orderCount: g.n, orderTime: first?.t ?? null });
    }
    return { isSuccess: true, message: 'Record get successfully', kitchenList };
  }

  @Get('GetSinglekitchen')
  async single(@Query('tableName') tableName?: string) {
    try {
      if (blank(tableName)) return { isSuccess: false, message: 'Table name is required' };
      const kots = await this.repo.list(HKM, { where: `${this.repo.col(HKM, 'TableNo')} = @t AND ${this.repo.col(HKM, 'Status')} = 0`, params: { t: tableName } });
      if (!kots.length) return { isSuccess: true, message: 'No record found', orderDetail: [] };
      const rows = await this.db.query('hotel', `SELECT kd.KotID AS kotId, kd.Amount AS amount, kd.Code AS code, kd.ISize AS isize, kd.id AS id, kd.MenuId AS menuId, kd.Price AS price, kd.Qty AS qty, kd.served AS served, kd.Remarks AS remarks, kd.Type AS type, kd.created_at AS createdAt, kd.updated_at AS updatedAt, i.Name AS itemName
        FROM dbo.KotMain km JOIN dbo.KotDetail kd ON km.KotID = kd.KotID LEFT JOIN dbo.Item i ON kd.Code = i.Code AND km.ResId = i.ResID AND kd.MenuId = i.MenuId WHERE km.TableNo = @t AND km.Status = 0`, { t: tableName });
      const orderDetail = kots.map((k: any) => ({ kotMain: k, kotDetails: rows.filter((x: any) => Number(x.kotId) === Number(k.kotId)).map((x: any) => ({ kotId: x.kotId, code: x.code, itemName: x.itemName ?? null, qty: x.qty, isize: x.isize, price: x.price, amount: x.amount, type: x.type, served: x.served, menuId: x.menuId, id: x.id, createdAt: x.createdAt, updatedAt: x.updatedAt, remarks: x.remarks })) }));
      return { isSuccess: true, message: 'Record get successfully', orderDetail };
    } catch (e) { return { isSuccess: false, message: 'Error: ' + msg(e) }; }
  }

  @Post('UpdateKitchenOrder') @HttpCode(200)
  async serve(@Query('kotDetailId') id?: string, @Res() res?: Response) {
    const n = Number(id);
    if (id === undefined || id === '' || !Number.isInteger(n)) return res!.status(400).type('application/problem+json; charset=utf-8').send(JSON.stringify({ errors: { kotDetailId: [id === undefined || id === '' ? "The kotDetailId field is required." : `The value '${id}' is not valid.`] }, type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1', title: 'One or more validation errors occurred.', status: 400, traceId: '00-' + Math.random().toString(16).slice(2).padEnd(32, '0') + '-0000000000000000-00' }));
    const row = await this.repo.first(HKD, '[Id] = @i', { i: n });
    if (!row) return send(res!, { isSuccess: false, message: 'Record Not Found' });
    await this.repo.update(HKD, '[Id] = @i', { i: n }, {}, { Served: true }, ['Served']);
    send(res!, { isSuccess: true, message: 'Record Serverd successfully' });
  }

  @Get('GetLateServedOrders')
  async late(@Query('minutesThreshold') threshold?: string) {
    const t = threshold === undefined || threshold === '' ? 30 : Math.trunc(Number(threshold));
    const rows = await this.db.query('hotel', `SELECT km.CDate AS cdate, km.BillID AS billId, res.Name AS restaurantName, km.TableNo AS tableNo, km.CustomerId AS memberId, km.OTime AS otime, kd.updated_at AS served
      FROM dbo.KotDetail kd JOIN dbo.KotMain km ON kd.KotID = km.KotID JOIN dbo.restaurant res ON km.ResId = res.ResId
      WHERE kd.served = 1 AND kd.updated_at IS NOT NULL AND km.OTime IS NOT NULL AND DATEDIFF(minute, km.OTime, kd.updated_at) > @t`, { t });
    const list = rows.map((x: any) => ({ date: x.cdate ?? new Date(Date.UTC(1, 0, 1)), billId: x.billId, restaurantName: x.restaurantName, tableNo: x.tableNo, memberId: x.memberId, orderTime: hmmTt(x.otime), servingTime: hmmTt(x.served) }));
    return { isSuccess: true, count: list.length, list };
  }
}

@Public()
@Controller('api/Cart')
export class CartController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private async count(memberId: string | null) { return (await this.db.query('hotel', 'SELECT COUNT(*) AS n FROM dbo.cart WHERE MemberId = @m', { m: memberId }))[0].n as number; }

  @Post('AddToCart') @HttpCode(200)
  async add(@Body() b: any) {
    try {
      const r = ci(b), now = localNow();
      await this.repo.insert(HCART, { itemId: num(r.itemid), isize: r.isize ?? null, showSize: r.showsize ?? null, qty: num(r.qty), memberId: r.memberid ?? null, amount: num(r.amount), unitPrice: num(r.unitprice), tableNo: flag(r.istakeaway) ? 'Take away ' + (r.memberid ?? '') : r.tablenumber ?? null, orderDate: now, resId: num(r.resid), createdAt: now, updatedAt: now, remarks: r.remarks ?? null });
      const echo = { itemId: num(r.itemid), isize: r.isize ?? null, qty: num(r.qty), memberId: r.memberid ?? null, amount: num(r.amount), unitPrice: num(r.unitprice), isTakeAway: flag(r.istakeaway), tableNumber: r.tablenumber ?? null, resId: num(r.resid), isCartadded: flag(r.iscartadded), remarks: r.remarks ?? null, showSize: r.showsize ?? null };
      return { isSuccess: true, message: 'Record successfully Inserted', result: echo, count: await this.count(r.memberid ?? null) };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Put('UpdateCart') @HttpCode(200)
  async update(@Body() b: any) {
    try {
      const r = ci(b), now = localNow();
      const id = Number(r.id) || 0;
      const exists = await this.repo.first(HCART, '[Id] = @i', { i: id });
      if (!exists) throw new Error('The database operation was expected to affect 1 row(s), but actually affected 0 row(s); data may have been modified or deleted since entities were loaded. See https://go.microsoft.com/fwlink/?LinkId=527962 for information on understanding and handling optimistic concurrency exceptions.');
      const row = await this.repo.update(HCART, '[Id] = @i', { i: id }, b, { UpdatedAt: now });
      return { isSuccess: true, message: 'Record successfully Update', result: row };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Get('GetCart')
  async get(@Res() res: Response, @Query('memberId') memberId?: string, @Query('tableNo') tableNo?: string, @Query('resId') resId?: string, @Query('takeaway') takeaway?: string) {
    const table = flag(takeaway) ? 'Take away ' + (memberId ?? '') : tableNo ?? null;
    const day = await this.repo.first(HDC, '1 = 1');
    const rid = Number(resId) || 0;
    const rows = await this.db.query('hotel', `SELECT tb.id, tb.itemID AS itemId, i.Name AS itemName, tb.ISize AS isize, tb.ShowSize AS showSize, tb.Qty AS qty, tb.SessionId AS sessionId, tb.OrderDate AS orderDate, tb.MemberId AS memberId, tb.created_at AS createdAt, tb.updated_at AS updatedAt, tb.Amount AS amountRaw, tb.UnitPrice AS unitPrice, tb.TableNo AS tableNo, tb.ResID AS resId, tb.Remarks AS remarks
      FROM dbo.cart tb LEFT JOIN dbo.Item i ON CAST(tb.itemID AS decimal(18,0)) = i.Code AND i.ResID = tb.ResID WHERE tb.MemberId = @m AND tb.TableNo = @t AND tb.ResID = @r AND i.MenuId = 4`, { m: memberId ?? null, t: table, r: rid });
    const cartList = rows.map((x: any) => ({ id: x.id, itemId: x.itemId, itemName: x.itemName, isize: x.isize, qty: x.qty, sessionId: x.sessionId, orderDate: x.orderDate, memberId: x.memberId, createdAt: x.createdAt, updatedAt: x.updatedAt, amount: int(x.unitPrice === null || x.qty === null ? null : dec(x.unitPrice) * dec(x.qty)) ?? 0, unitPrice: int(x.unitPrice) ?? 0, tableNo: x.tableNo, resId: x.resId, remarks: x.remarks, menuId: 4, showSize: x.showSize }));
    if (!day) return crash(res);
    const cartview = { cdate: day.cdate, tableServiceCharges: int(day.serviceT), takeAwayCharges: int(day.otherT), isTakeAway: false, tableNo: table, resId: rid, phone: '', name: '', customerId: memberId ?? null };
    send(res, { isSuccess: true, message: 'Record get successfully', cartview, cartList, count: await this.count(memberId ?? null) });
  }

  @Delete('ClearCart')
  async clear(@Query('memberId') memberId?: string) {
    await this.db.query('hotel', 'DELETE FROM dbo.cart WHERE MemberId = @m', { m: memberId ?? null });
    return { isSuccess: true, message: 'Record Clear successfully', count: await this.count(memberId ?? null) };
  }

  @Delete('RemoveCartItem')
  async remove(@Res() res: Response, @Query('id') id?: string) {
    const n = Number(id);
    if (id === undefined || id === '' || !Number.isInteger(n)) return res.status(400).type('application/problem+json; charset=utf-8').send(JSON.stringify({ errors: { id: [id === undefined || id === '' ? 'The id field is required.' : `The value '${id}' is not valid.`] }, type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1', title: 'One or more validation errors occurred.', status: 400, traceId: '00-' + Math.random().toString(16).slice(2).padEnd(32, '0') + '-0000000000000000-00' }));
    const row = await this.repo.first(HCART, '[Id] = @i', { i: n });
    if (!row) return crash(res); // the old code removed "nothing" and then read its member: a server error
    await this.repo.remove(HCART, '[Id] = @i', { i: n });
    send(res, { isSuccess: true, message: 'Remove cart item successfully', count: await this.count(row.memberId) });
  }
}

@Public()
@Controller('api/FoodBills')
export class FoodBillsController {
  constructor(private db: DbService) {}

  @Get('GetFoodBill')
  async bills(@Res() res: Response, @Query('memberId') memberId?: string, @Query('frm') frm?: string, @Query('to') to?: string) {
    const f = parseWallClock(frm) ?? new Date(Date.UTC(1, 0, 1)), t = parseWallClock(to) ?? new Date(Date.UTC(1, 0, 1));
    const p = { m: memberId ?? null, f, t };
    const bills = await this.db.query('hotel', `SELECT bm.BillID AS billId, bm.CDate AS cdate, bm.TableNo AS tableNo, r.Name AS restaurantName, bm.NOGuest AS noofPersons, bm.GuestCharges AS gc, bm.PackingCharges AS pc, bm.GST AS gst
      FROM dbo.BillMain bm JOIN dbo.restaurant r ON bm.ResID = r.ResId WHERE bm.CustomerId = @m AND bm.CDate >= @f AND bm.CDate <= @t`, p);
    const lines = await this.db.query('hotel', `SELECT bd.Qty AS qty, i.Name AS itemName, bd.Price AS price, bd.Amount AS amount, bm.Total AS billTotal, bm.Service AS service, bm.GTotal AS total, bm.BillID AS billId
      FROM dbo.BillDetail bd JOIN dbo.Item i ON bd.Code = i.Code JOIN dbo.BillMain bm ON bd.ResID = bm.ResID AND bd.BillID = bm.BillID JOIN dbo.restaurant r ON bd.ResID = r.ResId
      WHERE bd.ResID = i.ResID AND bd.MenuId = i.MenuId AND bm.CustomerId = @m AND bm.CDate >= @f AND bm.CDate <= @t`, p);
    const items = lines.map((x: any) => ({ billId: x.billId, qty: x.qty, itemName: x.itemName, price: int(x.price) ?? 0, amount: int(x.amount) ?? 0, billTotal: int(x.billTotal) ?? 0, service: int(x.service) ?? 0, total: int(x.total) ?? 0 }));
    const billDetail = bills.map((b: any) => {
      const mine = items.filter((x) => x.billId === b.billId);
      const d = b.cdate as Date;
      return { tableNo: b.tableNo, restaurantName: b.restaurantName, noofPersons: b.noofPersons, billId: b.billId, cdate: `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`, items: mine, totalBill: mine.length ? mine[0].total : null, service: mine.length ? mine[0].service : null, guestCharges: int(b.gc), packingCharges: int(b.pc), gst: int(b.gst) };
    });
    const sum = (await this.db.query('hotel', 'SELECT SUM(GTotal) AS s FROM dbo.BillMain WHERE CustomerId = @m AND CDate >= @f AND CDate <= @t', p))[0]?.s;
    send(res, { isSuccess: true, message: 'Record get successfully', result: { billDetail, gTotalBill: int(sum ?? 0) } });
  }
}
