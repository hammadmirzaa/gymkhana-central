// The restaurant tablet's billing calls: bill preview, saving a bill, update / reopen, ledger sums, and the clean-up of unfinalised monthly bills.
// Same addresses and answers as the old TabBilling controller (the tablet calls these without a login token, as before).
import { Body, Controller, Delete, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow, toDotNetJson } from '../common/dotnet-json.js';
import { uploadRoot } from '../common/files.js';
import { Public } from '../auth/auth.decorators.js';

const HTN = 'hotel.TableNo', HKM = 'hotel.KotMain', HDC = 'hotel.Dclossing', HBM = 'hotel.BillMain', HBD = 'hotel.BillDetail', HRM = 'hotel.ReopenBillMain', HRD = 'hotel.ReopenBillDetail', HRS = 'hotel.Restaurant';
const MEM = 'gymkhana.TblMember', BM = 'gymkhana.TblBillingMain', BD = 'gymkhana.TblBillingDetail';
const NRE = 'Object reference not set to an instance of an object.';
const msg = (e: any) => String(e?.message ?? e);
const dec = (v: unknown) => Number(v ?? 0) || 0;
const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v));
const flag = (v: unknown) => v === true || v === 1 || String(v).toLowerCase() === 'true';
const crash = (res: Response) => res.status(500).send();
const send = (res: Response, v: unknown) => res.json(toDotNetJson(v));
const REQUEST = ['New', 'Runing', 'Billing', 'Cancel'];
const enumOf = (v: unknown, names: string[]): number => { if (typeof v === 'number') return v; const i = names.findIndex((n) => n.toLowerCase() === String(v ?? '').toLowerCase()); return i >= 0 ? i : Number(v) || 0; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** What the old settings file said (TypeSettings): bills are saved as "Open" with type false. */
const BILL_STATUS = process.env.BILL_STATUS ?? 'Open';
const BILL_TYPE = (process.env.BILL_TYPE ?? 'false') === 'true';
const MID_PATH = (process.env.GYM_MID_PATH ?? 'gymkhana').replace(/^\/+|\/+$/g, '');
const safeId = (m: string) => (blank(m) ? 'Unknown_Member' : m.trim().replace(/[\/\\:*?"<>|]/g, '-'));

@Public()
@Controller('api/TabBilling')
export class TabBillingController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  private async kotDetails(tableNo: string, resId: number, customer: string | null) {
    const rows = await this.db.query('hotel', 'exec GetKotDetails @t, @r, @c', { t: tableNo, r: resId, c: customer });
    const pick = (x: any, k: string) => x[Object.keys(x).find((y) => y.toLowerCase() === k.toLowerCase())!] ?? null;
    return rows.map((x: any) => ({ code: pick(x, 'Code'), name: pick(x, 'Name'), qty: pick(x, 'Qty'), iSize: pick(x, 'ISize'), price: pick(x, 'Price'), amount: pick(x, 'Amount'), tableNo: pick(x, 'TableNo'), kot: dec(pick(x, 'Kot')), kotID: dec(pick(x, 'KotID')), resId: pick(x, 'ResId'), menuId: pick(x, 'MenuId') }));
  }

  @Post('TabBillingDetail') @HttpCode(200)
  async detail(@Body() b: any, @Res() res: Response) {
    const r = ci(b), resId = Number(r.resid) || 0;
    const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'ResId')} = @r AND ${this.repo.col(HTN, 'TableNo1')} = @t`, { r: resId, t: r.tableid ?? null });
    const d = await this.repo.first(HDC, '1 = 1');
    const extra = d ? { serviceT: d.serviceT, otherT: d.otherT, serviceR: d.serviceR, otherR: d.otherR, gst: d.gst, guestCharges: d.bedTax } : null;
    if (!table) return crash(res);
    const order = (await this.repo.list(HKM, { where: `${this.repo.col(HKM, 'ResId')} = @r AND ${this.repo.col(HKM, 'TableNo')} = @t AND ${this.repo.col(HKM, 'Status')} = 0`, params: { r: resId, t: table.tableNo1 }, orderBy: '[Id] DESC', top: 1 }))[0];
    if (!order) return crash(res);
    send(res, { isSuccess: true, message: 'billing detail', tableInfo: table, extraCharges: extra, order, results: await this.kotDetails(table.tableNo1, resId, order.customerId ?? null) });
  }

  @Post('TabBillingSave') @HttpCode(200)
  async save(@Body() b: any, @Res() res: Response) {
    try {
      const r = ci(b), resId = num(r.resid), tableNo = r.tableno ?? null, takeAway = flag(r.istakeaway);
      const last = (await this.db.query('hotel', 'SELECT MAX(BillID) AS m FROM dbo.BillMain WHERE ResID = @r', { r: resId }))[0]?.m ?? null;
      let n = 0;
      if (last !== null && last !== undefined) { if (!/^\s*[+-]?\d+\s*$/.test(String(last))) throw new Error('The input string \'' + last + '\' was not in a correct format.'); n = Number(String(last).trim()); }
      n += 1;
      const fCode = n < 10 ? `00000${n}` : n < 100 ? `0000${n}` : n < 1000 ? `000${n}` : n < 10000 ? `00${n}` : n < 100000 ? `0${n}` : n < 1000000 ? String(n) : '';
      const now = localNow();
      const mon = MON[now.getUTCMonth()], h = now.getUTCHours() % 12 === 0 ? 12 : now.getUTCHours() % 12;
      const p2 = (x: number) => String(x).padStart(2, '0');
      await this.repo.insert(HBM, { billId: fCode, cdate: r.cdate ?? null, kot: r.kotid === undefined || r.kotid === null ? '' : String(r.kotid), tableNo: takeAway ? 'TAKE AWAY ' + (r.customerid ?? '') : tableNo, guest: r.name ?? null, noguest: num(r.noguest), total: num(r.total), service: num(r.servicet), discount: num(r.discount), gtotal: num(r.gtotal), advance: num(r.advance), net: num(r.net), guestCharges: num(r.guestcharges), packingCharges: num(r.packingcharges), userName: r.username ?? null, status: BILL_STATUS, type: BILL_TYPE, remarks: '', monthof: mon, timing: `${p2(h)}:${p2(now.getUTCMinutes())}:${p2(now.getUTCSeconds())}`, post: false, rtype: r.rtype ?? null, rdate: now, gst: num(r.gst), resId, name: '', address: '', customerType: 'Member', customerId: r.customerid ?? null, pstatus: false, createdAt: now, updatedAt: now });
      for (const it of (Array.isArray(r.detailinput) ? r.detailinput : []).map(ci)) {
        const t = localNow();
        await this.repo.insert(HBD, { billId: fCode, code: num(it.code), qty: num(it.qty), isize: it.isize ?? null, price: num(it.price), amount: num(it.amount), menuId: num(it.menuid), resId, createdAt: t, updatedAt: t });
      }
      const kots = await this.repo.list(HKM, { where: `${this.repo.col(HKM, 'TableNo')} = @t AND ${this.repo.col(HKM, 'Status')} = 0 AND ${this.repo.col(HKM, 'ResId')} = @r`, params: { t: tableNo, r: resId } });
      for (const k of kots) await this.repo.update(HKM, '[Id] = @i', { i: k.id }, {}, { BillId: fCode, Status: true }, ['BillId', 'Status']);
      const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'TableNo1')} = @t AND ${this.repo.col(HTN, 'ResId')} = @r`, { t: tableNo, r: resId });
      if (table) await this.repo.update(HTN, '[Id] = @i', { i: table.id }, {}, { Status: false }, ['Status']);
      const rest = await this.repo.first(HRS, `${this.repo.col(HRS, 'ResId')} = @r`, { r: resId });
      if (!rest) throw new Error(NRE);
      const member = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: r.customerid ?? null });
      if (!member) return crash(res); // the old bill printer read the member's name without checking; the bill itself is already saved
      send(res, { isSuccess: true, message: 'Record successfully Inserted' });
    } catch (e) { crash(res); }
  }

  @Post('GetMemberBill') @HttpCode(200)
  async memberBill(@Query('MemberId') memberId?: string, @Query('url') url?: string) {
    const none = { isSuccess: false, memberbillPath: '' };
    try {
      if (blank(memberId)) return none;
      const b = (await this.db.query('gymkhana', `SELECT TOP 1 b.[Id] AS id, b.${this.repo.col(BM, 'BillingMonth')} AS m, b.${this.repo.col(BM, 'BillingYear')} AS y FROM dbo.[${this.repo.desc(BM).table}] b JOIN dbo.[${this.repo.desc(MEM).table}] mm ON b.${this.repo.col(BM, 'MemberId')} = mm.${this.repo.col(MEM, 'MemberId')}
        WHERE mm.${this.repo.col(MEM, 'MemberId')} = @m AND b.${this.repo.col(BM, 'Isbill')} = 1 ORDER BY b.[Id] DESC`, { m: memberId }))[0];
      if (!b) return none;
      const month = b.m === null || b.m === undefined ? 0 : Number(b.m);
      const year = b.y === null || b.y === undefined ? localNow().getUTCFullYear() : Number(b.y);
      const billing = `${b.m ?? ''}-${b.y ?? ''}`;
      const label = month >= 1 && month <= 12 ? MON[month - 1] : String(b.m ?? '');
      const safe = safeId(memberId!), file = `${label}_${year}.pdf`, rel = `Upload/MemberBills/${safe}/${file}`;
      const exists = existsSync(join(uploadRoot(), 'MemberBills', safe, file));
      const base = (url ?? '').trim().replace(/\/+$/, '');
      let out: string;
      if (exists) out = blank(base) ? '/' + rel : base + '/' + rel;
      else {
        const p = `${MID_PATH}/public/member_bill/${memberId}/${billing}.pdf`;
        out = blank(base) ? '/' + p : (!base.includes(':') || base.endsWith('http:') || base.endsWith('https:')) ? base + ':8080/' + p : base + '/' + p;
      }
      out = out.replaceAll('//', '/').replaceAll('http:/', 'http://').replaceAll('https:/', 'https://');
      return { isSuccess: true, memberbillPath: out };
    } catch { return none; }
  }

  @Get('get-bill-main')
  async billMain(@Query('billId') billId?: string, @Query('resId') resId?: string) {
    try {
      if (blank(billId)) return BaseResponse.badRequest('billId is required.');
      const rid = Number(resId) || 0;
      if (rid <= 0) return BaseResponse.badRequest('resId must be greater than 0.');
      const bill = await this.repo.first(HBM, `${this.repo.col(HBM, 'BillId')} = @b AND ${this.repo.col(HBM, 'ResId')} = @r`, { b: billId!.trim(), r: rid });
      if (!bill) return BaseResponse.notFound('Bill not found.');
      return BaseResponse.success(bill, 'Bill details loaded successfully.');
    } catch (e) { return BaseResponse.error('Failed to fetch bill: ' + msg(e)); }
  }

  @Post('UpdateBill') @HttpCode(200)
  async update(@Body() body: any) {
    try {
      if (body === null || body === undefined || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const r = ci(body);
      if (blank(r.billid)) return BaseResponse.badRequest('Bill ID is required.');
      if (blank(r.rtype)) return BaseResponse.badRequest('Payment Type (RType) is required.');
      const resId = Number(r.resid) || 0;
      if (resId <= 0) return BaseResponse.badRequest('ResId is required.');
      const billId = String(r.billid).trim(), rtype = String(r.rtype).trim();
      const bill = await this.repo.first(HBM, `${this.repo.col(HBM, 'BillId')} = @b AND ${this.repo.col(HBM, 'ResId')} = @r`, { b: billId, r: resId });
      if (!bill) return BaseResponse.notFound('Bill not found.');
      const was = (bill.rtype ?? '').trim() || 'N/A', member = (bill.customerId ?? '').trim() || 'N/A', extra = (r.remarks ?? '').toString().trim();
      const gtotal = dec(bill.gtotal);
      const set: Record<string, unknown> = { Rtype: rtype };
      const lower = rtype.toLowerCase();
      if (lower === 'credit') { set.Net = gtotal; set.Advance = 0; } else if (lower === 'credit card' || lower === 'cash') { set.Advance = gtotal; set.Net = 0; }
      if (!blank(r.customerid)) set.CustomerId = String(r.customerid).trim();
      const customer = (set.CustomerId ?? bill.customerId ?? '') as string;
      let remarks = `RType ${was} and MemberId ${member} to ${customer}. ${extra}`.trim();
      if (remarks.length > 500) remarks = remarks.substring(0, 500);
      set.Remarks = remarks; set.UpdatedAt = localNow();
      await this.repo.update(HBM, '[Id] = @i', { i: bill.id }, {}, set, Object.keys(set));
      return BaseResponse.success({ success: true, message: 'Bill updated successfully.', billId: bill.billId, rType: rtype, gTotal: bill.gtotal, advance: 'Advance' in set ? set.Advance : bill.advance, net: 'Net' in set ? set.Net : bill.net }, 'Bill updated successfully.');
    } catch (e) { return BaseResponse.error('Error updating bill: ' + msg(e) + ' '); }
  }

  @Post('ReopenBill') @HttpCode(200)
  async reopen(@Body() body: any) {
    try {
      const r = ci(body ?? {});
      if (blank(r.billid)) return BaseResponse.badRequest('Bill ID is required.');
      const resId = Number(r.resid) || 0;
      if (resId <= 0) return BaseResponse.badRequest('ResId is required.');
      const billId = String(r.billid);
      const bill = await this.repo.first(HBM, `${this.repo.col(HBM, 'BillId')} = @b AND ${this.repo.col(HBM, 'ResId')} = @r`, { b: billId, r: resId });
      if (!bill) return BaseResponse.badRequest('Bill not found.');
      const today = localNow().toISOString().slice(0, 10);
      if (!bill.cdate) throw new Error(NRE);
      if (bill.cdate.toISOString().slice(0, 10) !== today) return BaseResponse.badRequest('Only bills from today can be reopened.');
      const tableNo = bill.tableNo;
      const table = await this.repo.first(HTN, `${this.repo.col(HTN, 'TableNo1')} = @t AND ${this.repo.col(HTN, 'ResId')} = @r AND ${this.repo.col(HTN, 'Status')} = 0`, { t: tableNo, r: resId });
      if (!table) return BaseResponse.badRequest('Table must be vacant to reopen bill.');
      const details = await this.repo.list(HBD, { where: `${this.repo.col(HBD, 'BillId')} = @b AND ${this.repo.col(HBD, 'ResId')} = @r`, params: { b: billId, r: resId } });
      let trackingId = 0;
      await this.db.tx('hotel', async (tx) => {
        const now = localNow();
        const main = await this.repo.insert(HRM, { originalBillId: bill.billId, resId: bill.resId, billDate: bill.cdate, tableNo: bill.tableNo, kot: bill.kot, guest: bill.guest, noGuest: bill.noguest, total: bill.total, service: bill.service, discount: bill.discount, gTotal: bill.gtotal, advance: bill.advance, net: bill.net, userName: bill.userName, status: bill.status, type: bill.type, remarks: bill.remarks, monthof: bill.monthof, timing: bill.timing, post: bill.post, rType: bill.rtype, rDate: bill.rdate, gst: bill.gst, name: bill.name, address: bill.address, customerType: bill.customerType, customerId: bill.customerId, pStatus: bill.pstatus, packingCharges: bill.packingCharges, guestCharges: bill.guestCharges, invoiceNumber: bill.invoiceNumber, reopenedAt: now, reopenedBy: r.reopenedby ?? null, reopenReason: r.reopenreason ?? null }, {}, tx);
        trackingId = main.id;
        for (const d of details) await this.repo.insert(HRD, { reopenBillMainId: main.id, originalBillId: d.billId, resId: d.resId, code: d.code, qty: d.qty, iSize: d.isize, price: d.price, amount: d.amount, menuId: d.menuId }, {}, tx);
        await this.repo.remove(HBD, `${this.repo.col(HBD, 'BillId')} = @b AND ${this.repo.col(HBD, 'ResId')} = @r`, { b: billId, r: resId }, tx);
        await this.repo.remove(HBM, `${this.repo.col(HBM, 'BillId')} = @b AND ${this.repo.col(HBM, 'ResId')} = @r`, { b: billId, r: resId }, tx);
        await tx.query(`UPDATE dbo.[${this.repo.desc(HKM).table}] SET ${this.repo.col(HKM, 'Status')} = 0 WHERE ${this.repo.col(HKM, 'BillId')} = @b AND ${this.repo.col(HKM, 'ResId')} = @r`, { b: billId, r: resId });
        await tx.query(`UPDATE dbo.[${this.repo.desc(HTN).table}] SET ${this.repo.col(HTN, 'Status')} = 1 WHERE [Id] = @i`, { i: table.id });
      });
      return BaseResponse.success({ success: true, message: 'Bill reopened successfully.', billId, tableNo, reopenTrackingId: trackingId }, 'Bill reopened successfully.');
    } catch (e) { return BaseResponse.error('Failed to reopen bill: ' + msg(e)); }
  }

  @Get('reopen-history')
  async reopenHistory(@Query('billId') billId?: string, @Query('resId') resId?: string) {
    try {
      const where: string[] = [], params: Record<string, unknown> = {};
      if (!blank(billId)) { where.push(`${this.repo.col(HRM, 'OriginalBillId')} = @b`); params.b = billId!.trim(); }
      const rid = num(resId);
      if (rid !== null && rid > 0) { where.push(`${this.repo.col(HRM, 'ResId')} = @r`); params.r = rid; }
      const list = await this.repo.list(HRM, { where: where.join(' AND ') || undefined, params, orderBy: `${this.repo.col(HRM, 'ReopenedAt')} DESC` });
      return BaseResponse.success(list, `Reopen history loaded. Count: ${list.length}`);
    } catch (e) { return BaseResponse.error('Failed to load reopen history: ' + msg(e)); }
  }

  private async ledgerSum(from: string) {
    const rows = await this.db.query('gymkhana', 'EXEC sp_memberLedgerSum @from = @f', { f: from });
    return rows.map((x: any) => ({ memberId: x.MemberId ?? x.memberId ?? null, totalDr: Math.trunc(dec(x.TotalDr ?? x.totalDr)), totalCr: Math.trunc(dec(x.TotalCr ?? x.totalCr)), balance: Math.trunc(dec(x.Balance ?? x.balance)) }));
  }
  private fromDate(v: unknown): string | null { if (blank(v)) return null; const d = new Date(String(v)); return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2 ? null : String(v); }

  @Post('GetMemberLedgerSum') @HttpCode(200)
  async ledgerSumAll(@Body() body: any) {
    try {
      const from = this.fromDate(ci(body ?? {}).fromdate);
      if (!from) return BaseResponse.badRequest('From Date is required.');
      return BaseResponse.success(await this.ledgerSum(from), 'Member Ledger Sum retrieved successfully.');
    } catch (e) { return BaseResponse.error('Error: ' + msg(e)); }
  }

  @Post('GetMemberLedgerSumById') @HttpCode(200)
  async ledgerSumOne(@Body() body: any) {
    try {
      const r = ci(body ?? {});
      if (blank(r.memberid)) return BaseResponse.badRequest('Member ID is required.');
      const from = this.fromDate(r.fromdate);
      if (!from) return BaseResponse.badRequest('From Date is required.');
      const row = (await this.ledgerSum(from)).find((x) => x.memberId === r.memberid);
      if (!row) return BaseResponse.notFound('Member ledger not found.');
      return BaseResponse.success(row, 'Member Ledger retrieved successfully.');
    } catch (e) { return BaseResponse.error('Error: ' + msg(e)); }
  }

  @Get('unfinalized-bills')
  async unfinalized(@Res() res: Response, @Query('month') month?: string, @Query('year') year?: string, @Query('memberId') memberId?: string) {
    const bad = (field: string, v: string) => res.status(400).type('application/problem+json; charset=utf-8').send(JSON.stringify({ errors: { [field]: [`The value '${v}' is not valid.`] }, type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1', title: 'One or more validation errors occurred.', status: 400, traceId: '00-' + randomBytes(16).toString('hex') + '-' + randomBytes(8).toString('hex') + '-00' }));
    const asInt = (v?: string) => (v === undefined || v === '' ? null : /^\s*[+-]?\d+\s*$/.test(v) ? Number(v) : NaN);
    const mo = asInt(month), yr = asInt(year);
    if (Number.isNaN(mo)) return bad('month', month!);
    if (Number.isNaN(yr)) return bad('year', year!);
    return send(res, await this.unfinalizedList(mo, yr, memberId));
  }

  private async unfinalizedList(mo: number | null, yr: number | null, memberId?: string) {
    try {
      const c = (p: string) => this.repo.col(BM, p);
      const bc = (p: string) => 'b.' + this.repo.col(BM, p);
      const where = [`(${bc('Isbill')} = 0 OR ${bc('Isbill')} IS NULL)`, `(${bc('Payment')} IS NULL OR ${bc('Payment')} = 0)`], params: Record<string, unknown> = {};
      if (mo && mo > 0) { where.push(`${bc('BillingMonth')} = @mo`); params.mo = mo; }
      if (yr && yr > 0) { where.push(`${bc('BillingYear')} = @y`); params.y = yr; }
      if (!blank(memberId)) { where.push(`${bc('MemberId')} = @m`); params.m = memberId!.trim(); }
      const rows = await this.db.query('gymkhana', `SELECT b.[Id] AS id, b.${c('MemberId')} AS memberId, COALESCE(m.${this.repo.col(MEM, 'FullName')}, m.${this.repo.col(MEM, 'Title')}, N'N/A') AS memberName, m.${this.repo.col(MEM, 'Phone')} AS memberPhone,
          b.${c('BillingMonth')} AS billingMonth, b.${c('BillingYear')} AS billingYear, b.${c('BillingDate')} AS billingDate, b.${c('OpeningBalance')} AS openingBalance, b.${c('TotalBill')} AS totalBill, b.${c('Payment')} AS payment,
          (SELECT COUNT(*) FROM dbo.[${this.repo.desc(BD).table}] d WHERE d.${this.repo.col(BD, 'BillingId')} = b.[Id]) AS detailsCount
        FROM dbo.[${this.repo.desc(BM).table}] b LEFT JOIN dbo.[${this.repo.desc(MEM).table}] m ON b.${c('MemberId')} = m.${this.repo.col(MEM, 'MemberId')} WHERE ${where.join(' AND ')} ORDER BY b.[Id] DESC`, params);
      const list = rows.map((x: any) => ({ ...x, netPayable: dec(x.totalBill) - dec(x.payment) }));
      return BaseResponse.success(list, `Retrieved ${list.length} unfinalized bill(s).`);
    } catch (e) { return BaseResponse.error('Failed to fetch unfinalized bills: ' + msg(e)); }
  }

  @Delete('delete-unfinalized-bill')
  async deleteOne(@Query('billId') billId?: string) {
    const id = Number(billId) || 0;
    if (id <= 0) return BaseResponse.badRequest('Valid billId is required.');
    try {
      const bill = await this.repo.first(BM, '[Id] = @i', { i: id });
      if (!bill) return BaseResponse.notFound(`Bill with ID ${id} not found.`);
      if (bill.isbill === 1) return BaseResponse.badRequest(`Bill ID ${id} is finalized (isbill=1). Only unfinalized bills (isbill=0) can be deleted here.`);
      await this.db.tx('gymkhana', async (tx) => {
        await this.repo.remove(BD, `${this.repo.col(BD, 'BillingId')} = @i`, { i: id }, tx);
        await this.repo.remove(BM, '[Id] = @i', { i: id }, tx);
      });
      return BaseResponse.success(null, `Unfinalized bill ID ${id} and its associated detail records deleted successfully.`);
    } catch (e) { return BaseResponse.error(`Failed to delete bill ID ${id}: ${msg(e)}`); }
  }

  @Post('bulk-delete-unfinalized-bills') @HttpCode(200)
  async deleteMany(@Body() body: any) {
    const ids = ci(body ?? {}).billids;
    if (!Array.isArray(ids) || ids.length === 0) return BaseResponse.badRequest('At least one BillId must be provided.');
    try {
      const valid = [...new Set(ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))];
      let bills = 0, details = 0;
      await this.db.tx('gymkhana', async (tx) => {
        if (!valid.length) return;
        const list = valid.join(',');
        const found = (await tx.query(`SELECT [Id] AS id FROM dbo.[${this.repo.desc(BM).table}] WHERE [Id] IN (${list}) AND (${this.repo.col(BM, 'Isbill')} = 0 OR ${this.repo.col(BM, 'Isbill')} IS NULL)`)).map((x: any) => x.id);
        if (!found.length) return;
        const f = found.join(',');
        details = (await tx.query(`SELECT COUNT(*) AS n FROM dbo.[${this.repo.desc(BD).table}] WHERE ${this.repo.col(BD, 'BillingId')} IN (${f})`))[0].n;
        bills = found.length;
        await tx.query(`DELETE FROM dbo.[${this.repo.desc(BD).table}] WHERE ${this.repo.col(BD, 'BillingId')} IN (${f})`);
        await tx.query(`DELETE FROM dbo.[${this.repo.desc(BM).table}] WHERE [Id] IN (${f})`);
      });
      return BaseResponse.success(null, `Successfully deleted ${bills} bill(s) and ${details} detail record(s).`);
    } catch (e) { return BaseResponse.error('Failed to bulk delete bills: ' + msg(e)); }
  }
}
