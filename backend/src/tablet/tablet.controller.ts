// The restaurant tablet: login, member look-up, table list, taking and cancelling orders.
// Same addresses and answers as the old TabAccount / TabMemberShipType / TabFoodOrdering / TabCancelOrder controllers
// (the tablet apps call these without a login token, as before).
import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import bcrypt from 'bcryptjs';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { FileResolver } from '../common/file-resolver.js';
import { blank, ci, localNow, toDotNetJson } from '../common/dotnet-json.js';
import { Public } from '../auth/auth.decorators.js';

const HU = 'hotel.User', HM = 'hotel.Member', HST = 'hotel.Staff', HTN = 'hotel.TableNo', HH = 'hotel.Hall', HKM = 'hotel.KotMain', HKD = 'hotel.KotDetail', HCA = 'hotel.Cancel', HDC = 'hotel.Dclossing', HIT = 'hotel.Item', HSU = 'hotel.Setup', HRL = 'hotel.AspNetRole';
const MEM = 'gymkhana.TblMember', BM = 'gymkhana.TblBillingMain';
const NRE = 'Object reference not set to an instance of an object.';
const msg = (e: any) => String(e?.message ?? e);
const dec = (v: unknown) => Number(v ?? 0) || 0;
const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v));
const flag = (v: unknown) => v === true || v === 1 || String(v).toLowerCase() === 'true';
/** A JsonResult object that was put inside another JSON answer (the old API did that by mistake in some places). */
const wrapped = (value: unknown) => ({ contentType: null, serializerSettings: null, statusCode: null, value });
const enumOf = (v: unknown, names: string[]): number => { if (typeof v === 'number') return v; const i = names.findIndex((n) => n.toLowerCase() === String(v ?? '').toLowerCase()); return i >= 0 ? i : Number(v) || 0; };
const REQUEST = ['New', 'Runing', 'Billing', 'Cancel'];
const crash = (res: Response) => res.status(500).send();
const send = (res: Response, v: unknown) => res.json(toDotNetJson(v));

@Public()
@Controller('api/TabAccount')
export class TabAccountController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  @Get('GetBrandName')
  async brand(@Res() res: Response) {
    const setup = await this.repo.first(HSU, '1 = 1');
    if (!setup) return crash(res);
    send(res, { isSuccess: true, message: 'Record get successfully', brandName: setup.compName ?? null });
  }

  @Post('RegisterUser') @HttpCode(200)
  async register(@Body() b: any) {
    const r = ci(b);
    const email = r.email as string | undefined, password = r.password as string | undefined, confirm = r.confirmpassword as string | undefined, resId = Number(r.restaurantid) || 0;
    if (!blank(email) && !blank(password) && !blank(confirm) && resId > 0) {
      if (password === confirm) {
        const now = localNow();
        await this.repo.insert(HU, { name: r.name ?? null, email, password: bcrypt.hashSync(password!, 10), userPhoto: '', branchId: 0, brandId: 0, roleId: enumOf(r.rolename, ['', 'Admin', 'User']), applicationId: 0, createdAt: now, createdBy: 0, updatedAt: now, resId });
        return { isSuccess: true, message: 'User Register Successfully' };
      }
      return { isSuccess: false, message: 'Password is null' };
    }
    return { isSuccess: false, message: 'All fields are required.' };
  }

  /** The old call tried to INSERT the existing user again, so it always failed with a server error; that is kept. */
  @Post('ChangePassword') @HttpCode(200)
  async changePassword(@Body() b: any, @Res() res: Response) {
    const r = ci(b);
    const user = await this.repo.first(HU, `${this.repo.col(HU, 'Email')} = @e`, { e: r.username ?? null });
    if (!user) return send(res, { isSuccess: false, message: 'Email or Password is wrong' });
    bcrypt.hashSync(String(r.password ?? ''), 10);
    return crash(res);
  }

  @Post('login') @HttpCode(200)
  async login(@Body() b: any, @Res() res: Response) {
    const r = ci(b);
    const user = await this.repo.first(HU, `${this.repo.col(HU, 'Email')} = @e`, { e: r.username ?? null });
    let ok = false;
    try { ok = !!user && bcrypt.compareSync(String(r.password ?? ''), String(user.password ?? '')); } catch { ok = false; }
    if (!user || !ok) return send(res, { isSuccess: false, message: 'Email or Password is wrong' });
    const role = await this.repo.first(HRL, `[Id] = @i`, { i: String(user.roleId) });
    if (!role) return crash(res);
    send(res, { isSuccess: true, message: 'Record get successfully', result: { userName: user.email, roleId: user.roleId, roleName: role.name, brandId: user.brandId, branchId: user.branchId, userPhoto: user.userPhoto, applicationId: user.applicationId, resturantId: user.resId, userId: null } });
  }

  @Post('ChangePin') @HttpCode(200)
  async changePin(@Body() b: any) {
    const r = ci(b);
    const m = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m AND ${this.repo.col(MEM, 'Pin')} = @p`, { m: r.memberid ?? null, p: r.oldpin ?? null });
    if (!m) return { isSuccess: false, message: 'Email or Password is wrong' };
    await this.repo.update(MEM, '[Id] = @i', { i: m.id }, {}, { Pin: r.newpin ?? null }, ['Pin']);
    return { isSuccess: true, message: 'Pin Change Successfully' };
  }

  @Post('UpdateDate') @HttpCode(200)
  async updateDate() {
    try {
      const list = await this.db.query('hotel', `SELECT KotID AS kotId, TableNo AS tableNo, ResID AS resId, CDate AS cdate, UserName AS userName, CustomerId AS customerId FROM dbo.KotMain WHERE Status = 0 ORDER BY ResID, TableNo`);
      if (list.length) {
        const openTables = [...new Set(list.map((x: any) => x.tableNo).filter((t: any) => t && String(t).trim() !== ''))];
        return { isSuccess: false, message: 'Date cannot be updated because running/open orders exist.', openOrderCount: list.length, openTables, runningOrders: list };
      }
      const d = await this.repo.first(HDC, '1 = 1');
      if (!d) return { isSuccess: false, message: 'Dclosing record not found.' };
      if (!d.cdate) return { isSuccess: false, message: 'Current closing date is null.' };
      const next = new Date(d.cdate.getTime() + 86400000);
      await this.repo.update(HDC, `${this.repo.col(HDC, 'Sno')} = @s`, { s: d.sno }, {}, { Cdate: next, PStatus: false }, ['Cdate', 'PStatus']);
      return { isSuccess: true, message: 'Date updated successfully.', newDate: next };
    } catch (e) { return { isSuccess: false, message: 'Failed to update date.', error: msg(e) }; }
  }
}

@Public()
@Controller('api/TabMemberShipType')
export class TabMemberShipTypeController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  private async dashboard(memberId: string): Promise<{ isSuccess: boolean; message: string; result?: any }> {
    try {
      const now = localNow();
      const latest = (await this.repo.list(BM, { where: `${this.repo.col(BM, 'MemberId')} = @m`, params: { m: memberId }, orderBy: '[Id] DESC', top: 1 }))[0];
      if (!latest) return { isSuccess: false, message: 'No billing record found.' };
      const member = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId });
      if (!member) return { isSuccess: false, message: "Provided contact number doesn't match with profile registration" };
      const food = dec((await this.db.query('hotel', `SELECT SUM(GTotal) AS s FROM dbo.BillMain WHERE CustomerId = @m AND RType = 'Credit' AND MONTH(CDate) = @mo AND YEAR(CDate) = @y`, { m: memberId, mo: now.getUTCMonth() + 1, y: now.getUTCFullYear() }))[0]?.s);
      const b = (await this.db.query('gymkhana', `SELECT TOP 1 ${this.repo.col(BM, 'TotalBill')} AS t, ${this.repo.col(BM, 'Payment')} AS p FROM dbo.[${this.repo.desc(BM).table}] b WHERE ${this.repo.col(BM, 'BillingMonth')} = @mo AND ${this.repo.col(BM, 'BillingYear')} = @y AND ${this.repo.col(BM, 'MemberId')} = @m`, { mo: latest.billingMonth, y: latest.billingYear, m: memberId }))[0];
      if (!b) return { isSuccess: true, message: 'Record get successfully', result: null };
      const limit = dec(member.limit), balance = dec(b.t) - dec(b.p);
      return { isSuccess: true, message: 'Record get successfully', result: { lastBill: dec(b.t), finalBill: balance, isPaidBill: balance <= 0, isPaidFood: balance <= 0, limit, totalBill: food + balance, foodBill: food, availableLimit: limit - (food + balance), balance } };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Post('GetMemberShipType') @HttpCode(200)
  async get(@Body() b: any, @Res() res: Response) {
    const r = ci(b);
    const type = enumOf(r.membershiptype, ['Member', 'Staff']), scan = enumOf(r.scanby, ['Code', 'RF', 'QRCode']);
    if (type === 0) {
      const notFound = { isSuccess: false, message: 'Member are Not Found' };
      const byRf = scan === 1;
      const member = await this.repo.first(HM, byRf ? `${this.repo.col(HM, 'MemberShipCardNo')} = @i` : `${this.repo.col(HM, 'MemberId')} = @i`, { i: r.id ?? null });
      if (!member) return send(res, notFound);
      const dash = await this.dashboard(member.memberId);
      member.imagePath = 'Upload/members/' + (member.imagePath ?? '');
      if (scan === 0) return send(res, { isSuccess: true, message: 'Please Enter Your Pin Code', pin: member.pin, member, result: { result: wrapped(dash) } });
      return send(res, { isSuccess: true, message: 'Your RF is verifed', member, memberId: member.memberId, result: byRf ? wrapped(dash) : dash });
    }
    const id = Number(r.id);
    if (!Number.isInteger(id) || id < -32768 || id > 32767) return crash(res); // Convert.ToInt16 failed
    let staff: any = null;
    try { staff = await this.repo.first(HST, `${this.repo.col(HST, 'StaffId')} = @i`, { i: id }); } catch { return crash(res); }
    if (staff) return send(res, { isSuccess: true, message: 'Please Enter Your Pin Code', result: staff });
    send(res, { isSuccess: false, message: 'Member Not Found' });
  }

  @Get('GetPinCode')
  async pin(@Query('memberCode') memberCode?: string, @Query('Pin') pin?: string) {
    const member = await this.repo.first(HM, `${this.repo.col(HM, 'MemberId')} = @m AND ${this.repo.col(HM, 'Pin')} = @p`, { m: memberCode ?? null, p: pin ?? null });
    if (!member) return { isSuccess: false, message: 'Member Not Found' };
    return { isSuccess: true, message: 'Please Enter Your Pin Code', result: wrapped(await this.dashboard(member.memberId)) };
  }
}

@Public()
@Controller('api/TabFoodOrdering')
export class TabFoodOrderingController {
  constructor(private repo: EntityRepo, private db: DbService, private files: FileResolver) {}

  @Get('TabGetHallList')
  async halls(@Query('ResId') resId?: string) {
    const rows = await this.repo.list(HH, { where: `${this.repo.col(HH, 'ResId')} = @r`, params: { r: Number(resId) || 0 } });
    return { isSuccess: true, message: 'Record get successfully', hall: rows.map((h: any) => ({ hall: h.hall1, sno: h.sno, id: h.id, resId: h.resId })) };
  }

  @Post('TabGetTableList') @HttpCode(200)
  async tables(@Body() b: any, @Res() res: Response) {
    const r = ci(b);
    const status = enumOf(r.requeststatus, REQUEST), resId = Number(r.resid) || 0, hallId = Number(r.hallid) || 0;
    const hall = await this.repo.first(HH, '[Id] = @i', { i: hallId });
    if (!hall) return crash(res);
    const running = status !== 0;
    const rows = await this.db.query('hotel', `SELECT tb.TableNo AS tableNo1, tb.TypeID AS typeId, tb.ID AS id, tb.ResID AS resId, tb.Seats AS seats, tb.Status AS status, tb.OrderBy AS orderBy,
        ${running ? `(SELECT TOP 1 k.OTime FROM dbo.KotMain k WHERE k.TableNo = tb.TableNo AND k.ResID = tb.ResID ORDER BY k.ID DESC)` : 'NULL'} AS otime
      FROM dbo.TableNo tb WHERE @h = tb.Hall AND tb.ResID = @r AND tb.Status = @s ORDER BY tb.OrderBy`, { h: hall.hall1, r: resId, s: running ? 1 : 0 });
    const seen = new Set<string>();
    const tableList = rows.map((t: any) => {
      const base: any = { tableNo1: t.tableNo1, seats: t.seats, resId: t.resId, status: t.status, typeId: t.typeId, id: t.id, hall: hall.hall1, orderBy: t.orderBy, orderBTime: null, timeDiff: null };
      if (running && t.otime) {
        const o = t.otime as Date, now = localNow(), ms = now.getTime() - o.getTime();
        const parts = [Math.trunc(ms / 3600000) % 24, Math.trunc(ms / 60000) % 60, Math.trunc(ms / 1000) % 60];
        base.orderBTime = `${o.getUTCHours()}:${o.getUTCMinutes()}:${o.getUTCSeconds()}`;
        base.timeDiff = `${parts[0]}:${parts[1]}:${parts[2]}`;
      }
      return base;
    }).filter((t: any) => { const k = JSON.stringify(t); if (seen.has(k)) return false; seen.add(k); return true; });
    send(res, { isSuccess: true, message: 'Record get successfully', requestStatus: status, result: 'selfOrder', tableList });
  }

  @Get('GetMemberInfo')
  async memberInfo(@Query('ResId') resId?: string, @Query('tableNo') tableNo?: string) {
    const rows = await this.db.query('hotel', `SELECT DISTINCT tb.MName AS name, tb.TableNo AS tableNo, tb.CustomerId AS customerId, tt.type_name AS type FROM dbo.UseTable tb JOIN dbo.TableNo tn ON tb.TableNo = tn.TableNo JOIN dbo.TableTypes tt ON tn.TypeID = tt.ID WHERE tb.ResID = @r AND tb.TableNo = @t`, { r: Number(resId) || 0, t: tableNo ?? null });
    return { isSuccess: true, message: 'Record get successfully', memberInfo: rows };
  }

  @Get('GetMemberPhoto')
  async photo(@Query('MemberId') memberId?: string) {
    const m = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId ?? null });
    return { isSuccess: true, message: 'Record get successfully', memberInfo: m ? { memberPic: await this.files.memberPhoto(m.memberId, m.imagePath) } : null };
  }

  @Post('TabAddOrder') @HttpCode(200)
  async addOrder(@Body() b: any) {
    try {
      const r = ci(b);
      const customer = r.customerid ?? null, tableNo = r.tableno ?? null, resId = num(r.resid);
      const inUse = await this.db.query('hotel', 'SELECT CustomerId FROM dbo.UseTable WHERE CustomerId = @c', { c: customer });
      if (!inUse.length) {
        const onTable = await this.db.query('hotel', 'SELECT CustomerId FROM dbo.UseTable WHERE TableNo = @t', { t: tableNo });
        if (onTable.some((x: any) => x.CustomerId !== null && x.CustomerId !== undefined)) return { isSuccess: false, message: 'Table Already Occupied!' };
      }
      const last = (await this.db.query('hotel', 'SELECT TOP 1 KotID AS k FROM dbo.KotMain ORDER BY KotID DESC'))[0];
      if (!last) throw new Error(NRE);
      const kotId = dec(last.k) + 1, now = localNow(), takeAway = flag(r.istakeaway);
      await this.repo.insert(HKM, { kotId, cdate: r.cdate ?? null, kot: kotId, tableNo: takeAway ? 'TAKE AWAY ' + (customer ?? '') : tableNo, otaker: r.ordertaker ?? null, userName: r.username ?? null, status: takeAway, otime: now, diff: true, resId, phone: r.phone ?? null, name: r.name ?? null, address: '', customerType: 'Member', customerId: customer, billId: '0', pstatus: false, createdAt: now, updatedAt: now, requestType: enumOf(r.request, REQUEST) });
      const details: any[] = [];
      for (const it of (Array.isArray(r.detailinput) ? r.detailinput : []).map(ci)) {
        const t = localNow();
        details.push({ kotId, code: num(it.itemid), qty: num(it.qty), isize: it.isize ?? null, price: num(it.unitprice), amount: num(it.amount), type: false, served: false, menuId: num(it.menuid), createdAt: t, updatedAt: t, remarks: it.remarks ?? null });
        const item = await this.repo.first(HIT, `${this.repo.col(HIT, 'Code')} = @c`, { c: num(it.itemid) });
        if (!item) throw new Error(NRE); // the old code read the item's cooking time without checking it exists
      }
      for (const d of details) await this.repo.insert(HKD, d);
      const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'TableNo1')} = @t AND ${this.repo.col(HTN, 'ResId')} = @r`, { t: tableNo, r: resId });
      if (table) await this.repo.update(HTN, '[Id] = @i', { i: table.id }, {}, { Status: true }, ['Status']);
      const m = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: customer });
      if (!m) throw new Error(NRE);
      return { isSuccess: true, message: 'Record successfully Inserted' };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }
}

@Public()
@Controller('api/TabCancelOrder')
export class TabCancelOrderController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  @Post('TabCancelDetail') @HttpCode(200)
  async detail(@Body() b: any, @Res() res: Response) {
    const r = ci(b), resId = Number(r.resid) || 0;
    const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'ResId')} = @r AND ${this.repo.col(HTN, 'TableNo1')} = @t`, { r: resId, t: r.tableid ?? null });
    if (!table) return crash(res);
    const order = (await this.repo.list(HKM, { where: `${this.repo.col(HKM, 'ResId')} = @r AND ${this.repo.col(HKM, 'TableNo')} = @t AND ${this.repo.col(HKM, 'Status')} = 0`, params: { r: resId, t: table.tableNo1 }, orderBy: '[Id] DESC', top: 1 }))[0];
    if (!order) return crash(res);
    const rows = await this.db.query('hotel', 'exec GetKotDetails @t, @r, @c', { t: table.tableNo1, r: resId, c: order.customerId ?? null });
    const pick = (x: any, k: string) => x[Object.keys(x).find((y) => y.toLowerCase() === k.toLowerCase())!] ?? null;
    const results = rows.map((x: any) => ({ code: pick(x, 'Code'), name: pick(x, 'Name'), qty: pick(x, 'Qty'), iSize: pick(x, 'ISize'), price: pick(x, 'Price'), amount: pick(x, 'Amount'), tableNo: pick(x, 'TableNo'), kot: dec(pick(x, 'Kot')), kotID: dec(pick(x, 'KotID')), resId: pick(x, 'ResId'), menuId: pick(x, 'MenuId') }));
    send(res, { isSuccess: true, message: 'billing detail', tableInfo: table, order, results });
  }

  /** The old catch blocks answered "success" together with the error text; that is kept. */
  @Post('TabCanelSave') @HttpCode(200)
  async cancelItems(@Body() b: any) {
    try {
      const r = ci(b);
      for (const it of (Array.isArray(r.canceltabinput) ? r.canceltabinput : []).map(ci)) {
        const t = localNow();
        await this.repo.insert(HCA, { kotId: num(it.kotid), kot: num(it.kotid), code: num(it.code), qty: num(it.qty), isize: it.isize ?? null, price: num(it.price), tableNo: r.tableno ?? null, username: r.username ?? null, workstation: 'MobileApp', amount: num(it.amount), resId: num(r.resid), menuId: num(it.menuid), reason: r.cancelreason ?? null, createdAt: t, updatedAt: t });
      }
      return { isSuccess: true, message: 'Item Are Canceled Success Fully' };
    } catch (e) { return { isSuccess: true, message: msg(e) }; }
  }

  @Post('TabCanelTableSave') @HttpCode(200)
  async cancelTable(@Body() b: any) {
    try {
      const r = ci(b), resId = num(r.resid), tableNo = r.tableno ?? null;
      const rows = await this.db.query('hotel', `SELECT k.KotID AS kotId, k.UserName AS userName, kd.Code AS code, kd.Qty AS qty, kd.ISize AS isize, kd.Price AS price, kd.Amount AS amount, kd.MenuId AS menuId
        FROM dbo.KotMain k JOIN dbo.KotDetail kd ON k.KotID = kd.KotID WHERE k.ResId = @r AND k.TableNo = @t AND k.Status = 0`, { r: resId, t: tableNo });
      for (const x of rows) {
        const t = localNow();
        await this.repo.insert(HCA, { kotId: x.kotId, kot: x.kotId, code: x.code, qty: x.qty, isize: x.isize, price: x.price, tableNo, username: x.userName, workstation: 'MobileApp', amount: x.amount, resId, menuId: x.menuId, reason: r.reason ?? null, createdAt: t, updatedAt: t });
      }
      const kot = await this.repo.first(HKM, `${this.repo.col(HKM, 'ResId')} = @r AND ${this.repo.col(HKM, 'TableNo')} = @t AND ${this.repo.col(HKM, 'Status')} = 0`, { r: resId, t: tableNo });
      if (!kot) throw new Error(NRE);
      const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'ResId')} = @r AND ${this.repo.col(HTN, 'TableNo1')} = @t`, { r: resId, t: tableNo });
      if (!table) throw new Error(NRE);
      await this.repo.update(HKM, '[Id] = @i', { i: kot.id }, {}, { Status: true }, ['Status']);
      await this.repo.update(HTN, '[Id] = @i', { i: table.id }, {}, { Status: false }, ['Status']);
      return { isSuccess: true, message: 'Item Are Canceled Success Fully' };
    } catch (e) { return { isSuccess: true, message: msg(e) }; }
  }

  @Post('TabTableTransfer') @HttpCode(200)
  async transfer(@Query('tableFrom') from?: string, @Query('tableTo') to?: string, @Query('resId') resId?: string) {
    try {
      if (blank(from)) return { isSuccess: false, message: 'tableFrom is required.' };
      if (blank(to)) return { isSuccess: false, message: 'tableTo is required.' };
      if (from!.trim() === to!.trim()) return { isSuccess: false, message: 'Source and destination table cannot be the same.' };
      const rid = Number(resId) || 0;
      const src = await this.repo.first(HTN, `${this.repo.col(HTN, 'TableNo1')} = @t AND ${this.repo.col(HTN, 'ResId')} = @r`, { t: from, r: rid });
      if (!src) return { isSuccess: false, message: 'Source table not found.' };
      const running = await this.repo.list(HKM, { where: `${this.repo.col(HKM, 'TableNo')} = @t AND ${this.repo.col(HKM, 'Status')} = 0 AND ${this.repo.col(HKM, 'ResId')} = @r`, params: { t: from, r: rid } });
      if (running.length === 0) return { isSuccess: false, message: 'No running orders found on source table.' };
      const dest = await this.repo.first(HTN, `${this.repo.col(HTN, 'TableNo1')} = @t AND ${this.repo.col(HTN, 'ResId')} = @r`, { t: to, r: rid });
      if (!dest) return { isSuccess: false, message: 'Destination table not found.' };
      if (dest.status === true) return { isSuccess: false, message: 'Destination table is already occupied. Transfer not allowed.' };
      for (const k of running) await this.repo.update(HKM, '[Id] = @i', { i: k.id }, {}, { TableNo: to }, ['TableNo']);
      await this.repo.update(HTN, '[Id] = @i', { i: src.id }, {}, { Status: false }, ['Status']);
      await this.repo.update(HTN, '[Id] = @i', { i: dest.id }, {}, { Status: true }, ['Status']);
      return { isSuccess: true, message: 'Table transferred successfully.', from, to, ordersTransferred: running.length };
    } catch (e) { return { isSuccess: false, message: 'Table transfer failed: ' + msg(e) }; }
  }
}
