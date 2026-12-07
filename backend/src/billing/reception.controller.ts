import { BadRequestException, Body, Controller, Get, HttpCode, HttpException, Param, ParseIntPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { renderBillPdf } from './member-bill-pdf.js';
import { safeUploadPath } from '../common/files.js';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow, parseWallClock } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, Require, RightFor, type AuthUser } from '../auth/auth.decorators.js';

const msg = (e: any) => String(e?.message ?? e);
const noContent = (m: string) => BaseResponse.fail(204, m);
const MEM = 'gymkhana.TblMember', BM = 'gymkhana.TblBillingMain', BD = 'gymkhana.TblBillingDetail', SEG = 'gymkhana.TblFacilitySegmentMaster', MT = 'gymkhana.MemberType',
  ASSOC = 'gymkhana.TblMembersAssociate', REL = 'gymkhana.TblMembersRelationShipe', IM = 'gymkhana.TblInvoiceMaster', ID = 'gymkhana.TblInvoiceDetail',
  HBM = 'hotel.BillMain', HBD = 'hotel.BillDetail', HIT = 'hotel.Item', RES = 'hotel.Restaurant';
const dec = (v: unknown) => Number(v ?? 0) || 0;
const NRE = 'Object reference not set to an instance of an object.';

/** The reception desk: a member's bill, ledger, restaurant bills, opening balances. Same addresses and answers as before. */
@RightFor('RECEPTION')
@Controller('api/Reception')
export class ReceptionController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService) {}
  private c(key: string, p: string) { return this.repo.col(key, p); }
  private t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }

  @Act('view') @Get('search-member-info')
  async searchInfo(@Query('searchBy') searchBy?: string, @Query('memberId') memberId?: string, @Query('rfcode') rfcode?: string, @Query('month') month = '0', @Query('year') year = '0') {
    try {
      const mo = Number(month) || 0, yr = Number(year) || 0;
      if (mo <= 0 || mo > 12 || yr < 2000) return BaseResponse.badRequest('Invalid month or year.');
      if (searchBy == null) throw new Error(NRE);
      const s = searchBy.toLowerCase();
      const member = s === 'rf' ? await this.repo.first(MEM, `${this.c(MEM, 'MemberShipCardNo')} = @v`, { v: rfcode ?? null }) : s === 'id' ? await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @v`, { v: memberId ?? null }) : null;
      if (!member) return noContent('Member not found.');
      const supplementary = await this.db.query('gymkhana', `SELECT a.${this.c(ASSOC, 'MemberName')} AS memberName, a.${this.c(ASSOC, 'MemberPic')} AS memberPic, a.${this.c(ASSOC, 'Cnic')} AS cnic, a.${this.c(ASSOC, 'MemberDob')} AS memberDob, a.${this.c(ASSOC, 'MemberGender')} AS memberGender,
        (SELECT TOP 1 r.${this.c(REL, 'RelationShipName')} FROM ${this.t(REL)} r WHERE r.${this.c(REL, 'RelationShipId')} = a.${this.c(ASSOC, 'MemberRelationId')}) AS relation FROM ${this.t(ASSOC)} a WHERE a.${this.c(ASSOC, 'MemberId')} = @m`, { m: member.memberId });
      const last = (await this.db.query('gymkhana', `SELECT TOP 1 ${this.c(BM, 'Payment')} AS payment, ${this.c(BM, 'TotalBill')} AS totalBill FROM ${this.t(BM)} WHERE ${this.c(BM, 'MemberId')} = @m AND ${this.c(BM, 'Isbill')} = 1 ORDER BY [Id] DESC`, { m: member.memberId }))[0];
      const paid = dec(last?.payment), totalBill = dec(last?.totalBill), balance = totalBill - paid;
      // the old query compared the payment amount, as text, with the word "Credit": it never matched, so the food part has always been 0
      const foodBill = 0;
      const room = dec((await this.db.query('gymkhana', `SELECT SUM(ISNULL(m.${this.c(IM, 'InvoiceAmount')}, 0)) AS s FROM ${this.t(IM)} m JOIN ${this.t(ID)} d ON m.[Id] = d.${this.c(ID, 'InvoiceId')}
        WHERE m.${this.c(IM, 'MemberId')} = @m AND m.${this.c(IM, 'InvoiceDate')} IS NOT NULL AND MONTH(m.${this.c(IM, 'InvoiceDate')}) = @mo AND YEAR(m.${this.c(IM, 'InvoiceDate')}) = @y AND d.${this.c(ID, 'FacilityCode')} = '21001'`, { m: member.memberId, mo, y: yr }))[0]?.s);
      const used = balance + foodBill + room;
      return BaseResponse.success({ memberInfo: member, memberAssociates: supplementary, paid, totalBill, balanceAmount: balance, foodAndRoom: foodBill + room, availableLimit: dec(member.limit) - used }, 'Member financial info retrieved.');
    } catch (e) { return BaseResponse.error('Error loading member info: ' + msg(e)); }
  }

  @Require('OPENING_BALANCE_ADJUSTMENT', 'view') @Post('billing-opening-mismatch') @HttpCode(200)
  async mismatch(@Body() body: any) {
    const b = ci(body ?? {});
    if (body == null || !(Number(b.billingmonth) >= 1 && Number(b.billingmonth) <= 12) || !(Number(b.billingyear) >= 2000)) throw new BadRequestException({ isSuccess: false, message: 'Invalid month/year' });
    const rows = await this.db.query('gymkhana', `SELECT billingId, memberId, fullName, ISNULL(damount, 0) AS detailAmount, ISNULL(paid, 0) AS paidAmount, ISNULL(openingdetail, 0) AS openingDetail, ISNULL(openingmain, 0) AS openingMain
      FROM dbo.vwBillOpeningMismatch WHERE billingMonth = @m AND billingYear = @y ORDER BY billingId`, { m: Number(b.billingmonth), y: Number(b.billingyear) });
    return { isSuccess: true, message: 'Opening Mismatch Bills List loaded', data: rows.map((r) => ({ billingId: r.billingId, memberId: r.memberId, fullName: r.fullName, detailAmount: r.detailAmount, paidAmount: r.paidAmount, openingDetail: r.openingDetail, openingMain: r.openingMain, difference: r.openingMain - r.openingDetail })) };
  }

  @Require('OPENING_BALANCE_ADJUSTMENT', 'view') @Get('billing-details/:billingId')
  async details(@Param('billingId', ParseIntPipe) billingId: number) {
    const main = (await this.db.query('gymkhana', `SELECT b.[Id] AS id, b.${this.c(BM, 'MemberId')} AS memberId, m.${this.c(MEM, 'FullName')} AS fullName, ISNULL(b.${this.c(BM, 'OpeningBalance')}, 0) AS openingMain
      FROM ${this.t(BM)} b JOIN ${this.t(MEM)} m ON b.${this.c(BM, 'MemberId')} = m.${this.c(MEM, 'MemberId')} WHERE b.[Id] = @i`, { i: billingId }))[0];
    if (!main) throw new HttpException({ isSuccess: false, message: 'Billing not found.' }, 404);
    const rows = await this.db.query('gymkhana', `SELECT d.[Id] AS billingDetailId, d.${this.c(BD, 'FacilityId')} AS facilityId, (SELECT TOP 1 s.${this.c(SEG, 'FacilityDescription')} FROM ${this.t(SEG)} s WHERE LTRIM(RTRIM(s.${this.c(SEG, 'FacilityCode')})) = LTRIM(RTRIM(d.${this.c(BD, 'FacilityId')}))) AS facilityName, ISNULL(d.${this.c(BD, 'OpeningBalance')}, 0) AS opening
      FROM ${this.t(BD)} d WHERE d.${this.c(BD, 'BillingId')} = @i ORDER BY d.[Id]`, { i: billingId });
    return { isSuccess: true, message: 'Billing details loaded.', data: { billingId: main.id, memberId: main.memberId, fullName: main.fullName, openingMain: main.openingMain, details: rows } };
  }

  @Require('OPENING_BALANCE_ADJUSTMENT', 'edit') @Put('update-billing-details-opening/:billingDetailId')
  async updateOne(@Param('billingDetailId', ParseIntPipe) id: number, @Body() body: any) {
    if (body == null || typeof body !== 'object') throw new BadRequestException({ isSuccess: false, message: 'Body is required.' });
    if (!(await this.repo.exists(BD, '[Id] = @i', { i: id }))) throw new HttpException({ isSuccess: false, message: 'Billing detail not found.' }, 404);
    await this.repo.update(BD, '[Id] = @i', { i: id }, {}, { OpeningBalance: dec(ci(body).openingbalance), UpdatedAt: localNow() }, ['OpeningBalance', 'UpdatedAt']);
    return { isSuccess: true, message: 'Opening updated successfully.' };
  }

  @Require('OPENING_BALANCE_ADJUSTMENT', 'edit') @Put('update-multiple-billing-details-opening')
  async updateMany(@Body() body: any) {
    const items = Array.isArray(ci(body ?? {}).items) ? ci(body).items : [];
    if (!items.length) throw new BadRequestException({ isSuccess: false, message: 'Items are required.' });
    const last = new Map<number, number>(); // the last value for an id wins
    for (const it of items) { const c = ci(it); last.set(Number(c.billingdetailid) || 0, dec(c.openingbalance)); }
    let updated = 0; const missing: number[] = [];
    await this.db.tx('gymkhana', async (tx) => {
      for (const [id, v] of last) {
        if (!(await tx.query(`SELECT TOP 1 1 AS x FROM ${this.t(BD)} WHERE [Id] = @i`, { i: id })).length) { missing.push(id); continue; }
        await tx.query(`UPDATE ${this.t(BD)} SET ${this.c(BD, 'OpeningBalance')} = @v, ${this.c(BD, 'UpdatedAt')} = @u WHERE [Id] = @i`, { v, u: localNow(), i: id });
        updated++;
      }
    });
    return { isSuccess: true, message: 'Bulk opening update completed.', updatedCount: updated, missingIds: missing };
  }

  @Act('edit') @Post('clear-member-device') @HttpCode(200)
  async clearDevice(@Body() body: any, @Req() req: { user: AuthUser }) {
    const member = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: ci(body ?? {}).memberid ?? null });
    if (!member) return noContent('Member not found.');
    if (blank(member.deviceid)) return BaseResponse.badRequest('No device ID found for this member.');
    const row = await this.repo.update(MEM, '[Id] = @i', { i: member.id }, {}, { Deviceid: null, DeviceType: null, DeviceX: null }, ['Deviceid', 'DeviceType', 'DeviceX']);
    await this.audit.log(LogTable.Member, this.repo.toLog(MEM, row), 'Device ID cleared', req.user.userId);
    return BaseResponse.success('Device ID cleared successfully.');
  }

  @Act('view') @Get('member-bill')
  async memberBill(@Query('memberId') memberId: string) {
    try {
      if (blank(memberId)) return BaseResponse.badRequest('MemberId is required.');
      const latest = (await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m`, params: { m: memberId }, orderBy: '[Id] DESC', top: 1 }))[0];
      if (!latest) return noContent('No billing found for this member.');
      const now = new Date();
      let pm: number, py: number;
      if (latest.billingMonth === 1) { pm = 12; py = (latest.billingYear ?? now.getFullYear()) - 1; } else { pm = (latest.billingMonth ?? now.getMonth() + 1) - 1; py = latest.billingYear ?? now.getFullYear(); }
      const info = (await this.db.query('gymkhana', `SELECT m.${this.c(MEM, 'MemberId')} AS memberId, m.${this.c(MEM, 'FullName')} AS fullName, m.${this.c(MEM, 'Title')} AS title, m.${this.c(MEM, 'Phone')} AS phone, m.${this.c(MEM, 'Address')} AS address, mt.${this.c(MT, 'MemberDescription')} AS memberType,
          b.${this.c(BM, 'BillingMonth')} AS billMonth, b.${this.c(BM, 'BillingYear')} AS billYear, b.[Id] AS billId, b.${this.c(BM, 'BillingDate')} AS billingDate, b.${this.c(BM, 'Duedate')} AS dueDate, ISNULL(b.${this.c(BM, 'OpeningBalance')}, 0) AS openingBalance, b.${this.c(BM, 'Payment')} AS payment,
          ISNULL(b.${this.c(BM, 'TotalBill')}, 0) - ISNULL(b.${this.c(BM, 'Payment')}, 0) AS totalBill
        FROM ${this.t(BM)} b JOIN ${this.t(MEM)} m ON b.${this.c(BM, 'MemberId')} = m.${this.c(MEM, 'MemberId')} JOIN ${this.t(MT)} mt ON m.${this.c(MEM, 'MemberType')} = mt.${this.c(MT, 'MemberId')} WHERE b.[Id] = @i`, { i: latest.id }))[0] ?? null;
      if (info) Object.assign(info, { prevMonthTotalBill: 0, prevMonthPayment: 0, prevMonthBalance: 0 }); // properties the old bill summary always carried (never filled)
      const prev = (await this.db.query('gymkhana', `SELECT TOP 1 ISNULL(${this.c(BM, 'TotalBill')}, 0) AS totalBill, ISNULL(${this.c(BM, 'Payment')}, 0) AS payment, ${this.c(BM, 'BillingMonth')} AS m, ${this.c(BM, 'BillingYear')} AS y FROM ${this.t(BM)} WHERE ${this.c(BM, 'MemberId')} = @m AND ${this.c(BM, 'BillingMonth')} = @mo AND ${this.c(BM, 'BillingYear')} = @y ORDER BY [Id] DESC`, { m: memberId, mo: pm, y: py }))[0];
      const previousMonth = prev ? { prevMonth: prev.m, prevYear: prev.y, prevMonthTotalBill: prev.totalBill, prevMonthPayment: prev.payment, prevMonthBalance: prev.totalBill - prev.payment } : { prevMonth: pm, prevYear: py, prevMonthTotalBill: 0, prevMonthPayment: 0, prevMonthBalance: 0 };
      const facilities = await this.db.query('gymkhana', `SELECT ISNULL(d.${this.c(BD, 'BillingId')}, 0) AS billingId, d.${this.c(BD, 'FacilityId')} AS facilityId, f.${this.c(SEG, 'FacilityName')} AS facilityName, f.${this.c(SEG, 'FacilityDescription')} AS facilityDescription, d.${this.c(BD, 'FacilityRate')} AS facilityRate, d.${this.c(BD, 'Quantity')} AS quantity, d.${this.c(BD, 'Amount')} AS amount
        FROM ${this.t(BD)} d JOIN ${this.t(SEG)} f ON d.${this.c(BD, 'FacilityId')} = f.${this.c(SEG, 'FacilityCode')} WHERE d.${this.c(BD, 'BillingId')} = @i`, { i: latest.id });
      return BaseResponse.success({ memberInfo: info, previousMonth, facilities }, 'Billing data loaded.');
    } catch (e) { return BaseResponse.error('Failed to load billing: ' + msg(e)); }
  }

  /** The member's bill as a PDF (three copies on one page). Same answers as the old API: plain-text 400/404, JSON 500, file name Bill_<member>_<month>_<year>.pdf. */
  @Act('view') @Get('member-bill-pdf')
  async memberBillPdf(@Query('memberId') memberId: string, @Query('billId') billId: string | undefined, @Res() res: Response) {
    const text = (code: number, m: string) => res.status(code).type('text/plain; charset=utf-8').send(m);
    try {
      if (blank(memberId)) return text(400, 'memberId is required.');
      const id = billId == null || billId === '' ? 0 : Number(billId);
      if (Number.isNaN(id)) return res.status(400).type('application/problem+json; charset=utf-8').send(JSON.stringify({ errors: { billId: [`The value '${billId}' is not valid.`] }, type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1', title: 'One or more validation errors occurred.', status: 400, traceId: '00-' + randomBytes(16).toString('hex') + '-' + randomBytes(8).toString('hex') + '-00' }));
      const bill = (await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m${id > 0 ? ' AND [Id] = @b' : ''}`, params: id > 0 ? { m: memberId, b: id } : { m: memberId }, orderBy: '[Id] DESC', top: 1 }))[0];
      if (!bill) return text(404, 'Bill not found.');
      const member = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: memberId });
      if (!member) return text(404, 'Member not found.');
      const branch = (await this.db.query('gymkhana', 'SELECT TOP 1 br.branch_name, br.address, br.phone1, br.email, br.Account_1, br.Account_2, br.Notes, b.logo_name FROM dbo.Branches br JOIN dbo.Brands b ON br.brand_id = b.id'))[0];
      const bm = bill.billingMonth ?? 1, by = bill.billingYear ?? new Date().getFullYear();
      const pm = bm === 1 ? 12 : bm - 1, py = bm === 1 ? by - 1 : by;
      const prev = (await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m AND ${this.c(BM, 'BillingMonth')} = @mo AND ${this.c(BM, 'BillingYear')} = @y`, params: { m: memberId, mo: pm, y: py }, orderBy: '[Id] DESC', top: 1 }))[0];
      const facilities = (await this.db.query('gymkhana', `SELECT f.${this.c(SEG, 'FacilityName')} AS facilityName, f.${this.c(SEG, 'FacilityDescription')} AS facilityDescription, ISNULL(d.${this.c(BD, 'Amount')}, 0) AS amount
        FROM ${this.t(BD)} d JOIN ${this.t(SEG)} f ON d.${this.c(BD, 'FacilityId')} = f.${this.c(SEG, 'FacilityCode')} WHERE d.${this.c(BD, 'BillingId')} = @i ORDER BY d.[Id]`, { i: bill.id })).map((r: any) => ({ facilityName: r.facilityName ?? null, facilityDescription: r.facilityDescription ?? null, amount: dec(r.amount) }));
      const logoName = branch?.logo_name ? String(branch.logo_name).replace(/^[\/]+/, '') : '';
      const logo = logoName ? safeUploadPath('Logo', logoName) : null;
      const pdf = await renderBillPdf({
        branchName: branch?.branch_name ?? '', branchAddress: branch?.address ?? '', phone: branch?.phone1 ?? '', email: branch?.email ?? '', logoFile: logoName || null,
        account1: branch?.Account_1 ?? null, account2: branch?.Account_2 ?? null, notes: branch?.Notes ?? null,
        memberId: member.memberId, fullName: member.fullName ?? null, memberPhone: member.phone ?? null, memberAddress: member.address ?? null,
        billId: bill.id, billMonth: bill.billingMonth ?? null, billYear: bill.billingYear ?? null, dueDate: bill.duedate ?? null,
        netPayable: dec(bill.totalBill) - dec(bill.payment), prevMonthTotalBill: dec(prev?.totalBill), prevMonthPayment: dec(prev?.payment), facilities,
      }, logo && existsSync(logo) ? logo : null);
      res.status(200).set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=Bill_${memberId}_${bill.billingMonth}_${bill.billingYear}.pdf; filename*=UTF-8''Bill_${encodeURIComponent(memberId)}_${bill.billingMonth}_${bill.billingYear}.pdf`, 'Access-Control-Expose-Headers': 'Content-Disposition' }).send(pdf);
    } catch (e) { res.status(500).json({ isSuccess: false, message: msg(e) }); }
  }

  private async ledgerOf(memberId: string, from: Date | null, to: Date | null) {
    const opening = await this.db.query('gymkhana', 'exec sp_memberLedgerOpening @memberId, @fromDate, @toDate', { memberId, fromDate: from, toDate: to });
    let dr = 0, cr = 0;
    for (const r of opening) { dr += dec(r.Dr ?? r.dr); cr += dec(r.Cr ?? r.cr); }
    const rows = await this.db.query('gymkhana', 'exec sp_getMemberLedgerRecord @memberId, @fromDate, @toDate', { memberId, fromDate: from, toDate: to });
    const pick = (r: any, k: string) => r[Object.keys(r).find((x) => x.toLowerCase() === k)!];
    return { openingBalance: dr - cr, ledger: rows.map((r) => ({ cDate: pick(r, 'cdate') ?? null, remarks: pick(r, 'remarks') == null ? null : String(pick(r, 'remarks')), dr: dec(pick(r, 'dr')), cr: dec(pick(r, 'cr')) })) };
  }

  @Act('view') @Get('all-member-ledgers')
  async allLedgers(@Query('fromDate') fromDate: string, @Query('toDate') toDate: string, @Query('page') page = '1', @Query('pageSize') pageSize = '30') {
    try {
      const from = parseWallClock(fromDate), to = parseWallClock(toDate), p = Number(page) || 1, ps = Number(pageSize) || 0;
      const total = await this.repo.count(MEM);
      const members = await this.db.query('gymkhana', `SELECT m.${this.c(MEM, 'MemberId')} AS memberId, m.${this.c(MEM, 'FullName')} AS fullName, m.${this.c(MEM, 'Address')} AS address, m.${this.c(MEM, 'Phone')} AS phone, ISNULL(m.${this.c(MEM, 'MemberShipAmount')}, 0) AS memberShipAmount, mt.${this.c(MT, 'MemberDescription')} AS memberDescription
        FROM ${this.t(MEM)} m JOIN ${this.t(MT)} mt ON m.${this.c(MEM, 'MemberType')} = mt.${this.c(MT, 'MemberId')} ORDER BY m.${this.c(MEM, 'MemberId')} OFFSET @o ROWS FETCH NEXT @n ROWS ONLY`, { o: Math.max(0, (p - 1) * ps), n: ps });
      const data = [];
      for (const m of members) { const l = await this.ledgerOf(m.memberId, from, to); data.push({ memberId: m.memberId, fullName: m.fullName, address: m.address, phone: m.phone, memberDescription: m.memberDescription, memberShipAmount: m.memberShipAmount, openingBalance: l.openingBalance, ledger: l.ledger }); }
      return BaseResponse.success({ totalRecords: total, data }, 'All member ledger details retrieved.');
    } catch (e) { return BaseResponse.error('Error loading ledgers: ' + msg(e)); }
  }

  @Act('view') @Get('member-ledger')
  async memberLedger(@Query('memberId') memberId: string, @Query('fromDate') fromDate: string, @Query('toDate') toDate: string) {
    try {
      const mi = (await this.db.query('gymkhana', `SELECT m.${this.c(MEM, 'MemberId')} AS memberId, m.${this.c(MEM, 'FullName')} AS fullName, mt.${this.c(MT, 'MemberDescription')} AS memberDescription, m.${this.c(MEM, 'Address')} AS address, m.${this.c(MEM, 'Phone')} AS phone, m.${this.c(MEM, 'MemberShipAmount')} AS memberShipAmount
        FROM ${this.t(MEM)} m JOIN ${this.t(MT)} mt ON m.${this.c(MEM, 'MemberType')} = mt.${this.c(MT, 'MemberId')} WHERE m.${this.c(MEM, 'MemberId')} = @m`, { m: memberId ?? null }))[0];
      if (!mi) return noContent('Member not found.');
      const l = await this.ledgerOf(memberId, parseWallClock(fromDate), parseWallClock(toDate));
      return BaseResponse.success({ member: mi, ledger: l.ledger, openingBalance: l.openingBalance }, 'Member ledger retrieved successfully.');
    } catch (e) { return BaseResponse.error('Ledger fetch error: ' + msg(e)); }
  }

  @Act('view') @Get('food-bill')
  async foodBill(@Query('memberId') memberId: string, @Query('fromDate') fromDate: string, @Query('toDate') toDate: string) {
    try {
      const m = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: memberId ?? null });
      if (!m) return noContent('Member not found.');
      const from = parseWallClock(fromDate), to = parseWallClock(toDate);
      const H = (p: string) => this.repo.col(HBM, p), D = (p: string) => this.repo.col(HBD, p), I = (p: string) => this.repo.col(HIT, p), R = (p: string) => this.repo.col(RES, p);
      const heads = await this.db.query('hotel', `SELECT bm.${H('BillId')} AS billId, bm.${H('Cdate')} AS cdate, bm.${H('TableNo')} AS tableNo, r.${R('Name')} AS restaurantName, bm.${H('Noguest')} AS noguest, bm.${H('Rtype')} AS rtype, bm.${H('Total')} AS total, bm.${H('Service')} AS service, bm.${H('Gst')} AS gst, bm.${H('PackingCharges')} AS packingCharges, bm.${H('GuestCharges')} AS guestCharges, bm.${H('Gtotal')} AS gtotal
        FROM dbo.[${this.repo.desc(HBM).table}] bm JOIN dbo.[${this.repo.desc(RES).table}] r ON bm.${H('ResId')} = r.${R('ResId')} WHERE bm.${H('CustomerId')} = @m AND bm.${H('Cdate')} >= @f AND bm.${H('Cdate')} <= @t ORDER BY bm.${H('Rtype')}`, { m: memberId, f: from, t: to });
      if (!heads.length) return noContent('No bills found for the selected member and date range.');
      const items = await this.db.query('hotel', `SELECT bd.${D('BillId')} AS billId, bd.${D('Qty')} AS qty, bd.${D('Price')} AS price, bd.${D('Amount')} AS amount, bd.${D('Code')} AS code, i.${I('Name')} AS itemName
        FROM dbo.[${this.repo.desc(HBD).table}] bd JOIN dbo.[${this.repo.desc(HIT).table}] i ON bd.${D('Code')} = i.${I('Code')} AND bd.${D('ResId')} = i.${I('ResId')} AND bd.${D('MenuId')} = i.${I('MenuId')}
        JOIN dbo.[${this.repo.desc(HBM).table}] bm ON bd.${D('ResId')} = bm.${H('ResId')} AND bd.${D('BillId')} = bm.${H('BillId')} WHERE bd.${D('Code')} IS NOT NULL AND bd.${D('MenuId')} IS NOT NULL AND bm.${H('CustomerId')} = @m AND bm.${H('Cdate')} >= @f AND bm.${H('Cdate')} <= @t`, { m: memberId, f: from, t: to });
      const bills = heads.map((h) => ({ billId: h.billId, cDate: h.cdate, tableNo: h.tableNo, restaurantName: h.restaurantName, noGuest: h.noguest, rType: h.rtype, total: h.total, service: h.service, gst: h.gst, packingCharges: h.packingCharges, guestCharges: h.guestCharges, gTotal: h.gtotal, items: items.filter((i) => i.billId === h.billId).map((i) => ({ billId: i.billId, qty: i.qty, price: i.price, amount: i.amount, code: i.code, itemName: i.itemName })) }));
      return BaseResponse.success({ member: { memberId: m.memberId, fullName: m.fullName, phone: m.phone, address: m.address }, bills, grandTotal: bills.reduce((s, b) => s + dec(b.gTotal), 0), from, to }, 'Food bills loaded successfully.');
    } catch (e) { return BaseResponse.error('Error fetching food bill: ' + msg(e)); }
  }
}
