import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow, parseWallClock } from '../common/dotnet-json.js';
import { Act, Require, RightFor } from '../auth/auth.decorators.js';

const msg = (e: any) => String(e?.message ?? e);
const MEM = 'gymkhana.TblMember', BM = 'gymkhana.TblBillingMain', BD = 'gymkhana.TblBillingDetail', P = 'gymkhana.Payment', IM = 'gymkhana.TblInvoiceMaster', ID = 'gymkhana.TblInvoiceDetail',
  FOOD = 'gymkhana.TblFood', FAC = 'gymkhana.TblMembersFacility', SEG = 'gymkhana.TblFacilitySegmentMaster', HBM = 'hotel.BillMain';
const dec = (v: unknown) => Number(v ?? 0) || 0;
/** .NET decimal Math.Round(x, 0): halves go to the even number. */
const roundEven0 = (v: number) => { const f = Math.floor(v), d = v - f; return Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(v); };
/** {0:N0} */
const n0 = (v: number) => Math.round(v).toLocaleString('en-US');
/** The old FineSetting section (not in the settings file, so these defaults applied). */
const FINE = { enabled: (process.env.FINE_ENABLED ?? 'true') !== 'false', percentage: Number(process.env.FINE_PERCENTAGE ?? 1), facilityCode: process.env.FINE_FACILITY_CODE ?? '20001', threshold: Number(process.env.FINE_THRESHOLD ?? 20000) };

/** The other steps of the monthly billing screen: payment differences, food bills, fines, previews. Same addresses and answers as the old FinalBill controller. */
@RightFor('FINAL_BILL')
@Controller('api/FinalBill')
export class FinalBillExtrasController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private c(key: string, p: string) { return this.repo.col(key, p); }
  private t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }

  private badPeriod(b: Record<string, any>, monthMsg: string, yearMsg: string): BaseResponse<any> | null {
    const m = Number(b.billingmonth) || 0, y = Number(b.billingyear) || 0;
    if (m <= 0 || m > 12) return BaseResponse.badRequest(monthMsg);
    if (y <= 0) return BaseResponse.badRequest(yearMsg);
    return null;
  }

  private async includeService(): Promise<boolean> {
    try {
      const r = await this.db.query('gymkhana', `SELECT TOP 1 s.SettingValue AS v FROM dbo.AppSettings s JOIN dbo.AppSettingGroups g ON s.GroupId = g.Id
        WHERE g.GroupName = 'Hotel' AND s.SettingKey = 'IncludeServiceCharges' AND ISNULL(s.IsDeleted, 0) = 0 AND ISNULL(s.IsActive, 1) = 1 AND ISNULL(g.IsDeleted, 0) = 0 AND ISNULL(g.IsActive, 1) = 1`);
      const v = r[0]?.v ? String(r[0].v) : 'true';
      return v.toLowerCase() === 'false' ? false : true;
    } catch { return true; }
  }

  // ---------------------------------------------------------------- payment difference
  private diffSql(order = '') {
    return `SELECT bm.[Id] AS billId, bm.${this.c(BM, 'MemberId')} AS memberId, ISNULL(bm.${this.c(BM, 'Payment')}, 0) AS bPayment, vp.Expr1 AS actualPayment, ISNULL(bm.${this.c(BM, 'Payment')}, 0) - vp.Expr1 AS diff
      FROM ${this.t(BM)} bm JOIN dbo.[vwPaid] vp ON bm.[Id] = vp.billId
      WHERE bm.${this.c(BM, 'BillingMonth')} = @m AND bm.${this.c(BM, 'BillingYear')} = @y AND bm.${this.c(BM, 'Payment')} - vp.Expr1 <> 0 ${order}`;
  }

  @Act('view') @Post('payment-difference') @HttpCode(200)
  async paymentDiff(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body), bad = this.badPeriod(b, 'BillingMonth must be between 1 and 12.', 'BillingYear is required.');
      if (bad) return bad;
      const list = await this.db.query('gymkhana', this.diffSql(`ORDER BY bm.${this.c(BM, 'MemberId')}`), { m: Number(b.billingmonth), y: Number(b.billingyear) });
      return BaseResponse.success(list, list.length ? `Payment differences loaded. Count: ${list.length}` : 'No payment differences found.');
    } catch (e) { return BaseResponse.error('Failed to load payment differences: ' + msg(e)); }
  }

  @Act('edit') @Post('payment-difference/correction') @HttpCode(200)
  async paymentCorrection(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body), bad = this.badPeriod(b, 'BillingMonth must be between 1 and 12.', 'BillingYear is required.');
      if (bad) return bad;
      const p = { m: Number(b.billingmonth), y: Number(b.billingyear) };
      const diffs = await this.db.query('gymkhana', this.diffSql(), p);
      if (!diffs.length) return BaseResponse.success('No payment differences found to correct.');
      let updated = 0;
      await this.db.tx('gymkhana', async (tx) => { for (const d of diffs) { await tx.query(`UPDATE ${this.t(BM)} SET ${this.c(BM, 'Payment')} = @v WHERE [Id] = @i`, { v: d.actualPayment, i: d.billId }); updated++; } });
      return BaseResponse.success(`Payment correction completed. Differences found: ${diffs.length}, Records updated: ${updated}`);
    } catch (e) { return BaseResponse.error('Failed to correct payment differences: ' + msg(e)); }
  }

  // ---------------------------------------------------------------- restaurant credit bills -> monthly food amounts
  private async creditBills(m: number, y: number, trimId: boolean) {
    const H = (p: string) => this.repo.col(HBM, p);
    const rows = await this.db.query('hotel', `SELECT ${trimId ? `LTRIM(RTRIM(${H('CustomerId')}))` : H('CustomerId')} AS memberId, ISNULL(SUM(${H('Gtotal')}), 0) AS amount, ISNULL(SUM(${H('Service')}), 0) AS service, ISNULL(SUM(${H('Gst')}), 0) AS gst
      FROM dbo.[${this.repo.desc(HBM).table}] WHERE ${H('Rtype')} IS NOT NULL AND LTRIM(RTRIM(${H('Rtype')})) = 'Credit' AND LTRIM(RTRIM(ISNULL(${H('CustomerId')}, ''))) <> '' AND ${H('Cdate')} IS NOT NULL AND MONTH(${H('Cdate')}) = @m AND YEAR(${H('Cdate')}) = @y
      GROUP BY ${H('CustomerId')}`, { m, y });
    return rows as { memberId: string; amount: number; service: number; gst: number }[];
  }

  @Act('view') @Post('food-bill-credit') @HttpCode(200)
  async foodCredit(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body), bad = this.badPeriod(b, 'Month must be between 1 and 12.', 'Year is required.');
      if (bad) return bad;
      const incl = await this.includeService();
      const bills = await this.creditBills(Number(b.billingmonth), Number(b.billingyear), false);
      if (!bills.length) return BaseResponse.success([], 'No credit food bills found.');
      const names = new Map((await this.db.query('gymkhana', `SELECT ${this.c(MEM, 'MemberId')} AS id, ${this.c(MEM, 'FullName')} AS name FROM ${this.t(MEM)}`)).map((r) => [r.id, r.name]));
      const list = bills.map((x) => ({ memberId: x.memberId, memberName: names.has(x.memberId) ? names.get(x.memberId) : 'Unknown', amount: incl ? dec(x.amount) : dec(x.amount) - dec(x.service), service: dec(x.service), gst: dec(x.gst) }))
        .sort((a, c) => String(a.memberId).localeCompare(String(c.memberId), 'en', { sensitivity: 'variant' }));
      return BaseResponse.success(list, `Credit food bills loaded. Count: ${list.length}`);
    } catch (e) { return BaseResponse.error('Failed to load credit food bills: ' + msg(e)); }
  }

  @Act('create') @Post('save-food-bills') @HttpCode(200)
  async saveFood(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body), bad = this.badPeriod(b, 'Month must be between 1 and 12.', 'Year is required.');
      if (bad) return bad;
      const m = Number(b.billingmonth), y = Number(b.billingyear);
      const incl = await this.includeService();
      const bills = await this.creditBills(m, y, true);
      if (!bills.length) return BaseResponse.success('OK', 'No credit food bills found for the period.');
      const have = new Set((await this.db.query('gymkhana', `SELECT ${this.c(FOOD, 'MemberId')} AS id FROM ${this.t(FOOD)} WHERE ${this.c(FOOD, 'FoodMonth')} = @m AND ${this.c(FOOD, 'FoodYear')} = @y`, { m, y })).map((r) => String(r.id ?? '').trim().toLowerCase()).filter(Boolean));
      const todo = bills.filter((x) => x.memberId && String(x.memberId).trim() && !have.has(String(x.memberId).trim().toLowerCase()));
      if (!todo.length) return BaseResponse.success('OK', 'All food bills already exist for this period. Nothing to insert.');
      const now = localNow();
      await this.db.tx('gymkhana', async (tx) => {
        for (const x of todo) await this.repo.insert(FOOD, {}, { FoodMonth: m, FoodYear: y, MemberId: x.memberId, FoodAmount: incl ? dec(x.amount) : dec(x.amount) - dec(x.service), Service: dec(x.service), Gst: dec(x.gst), CreatedAt: now, UpdatedAt: now, CreatedBy: Number(b.createdby) || 0 }, tx);
      });
      return BaseResponse.success('OK', `Food bills saved. Inserted: ${todo.length}, Skipped (already exist): ${bills.length - todo.length}`);
    } catch (e) { return BaseResponse.error('Failed to save food bills: ' + msg(e)); }
  }

  // ---------------------------------------------------------------- fines
  private async fineRows(b: Record<string, any>) {
    const rate = FINE.percentage / 100;
    const from = parseWallClock(b.paymentfromdate), to = parseWallClock(b.paymenttodate);
    const late = await this.db.query('gymkhana', `SELECT p.${this.c(P, 'MemberId')} AS memberId, SUM(ISNULL(bm.${this.c(BM, 'TotalBill')}, 0)) AS totalBill, SUM(p.${this.c(P, 'PaymentAmount')}) AS paid
      FROM ${this.t(P)} p JOIN ${this.t(BM)} bm ON p.${this.c(P, 'BillId')} = bm.[Id]
      WHERE p.${this.c(P, 'PaymentDate')} >= @f AND p.${this.c(P, 'PaymentDate')} <= @t AND bm.${this.c(BM, 'TotalBill')} >= bm.${this.c(BM, 'Payment')} AND bm.${this.c(BM, 'Isbill')} = 1
      GROUP BY p.${this.c(P, 'MemberId')}`, { f: from, t: to });
    const unpaid = await this.db.query('gymkhana', `SELECT ${this.c(BM, 'MemberId')} AS memberId, ISNULL(${this.c(BM, 'TotalBill')}, 0) AS totalBill FROM ${this.t(BM)}
      WHERE ${this.c(BM, 'BillingMonth')} = @m AND ${this.c(BM, 'BillingYear')} = @y AND ${this.c(BM, 'Payment')} = 0 AND ISNULL(${this.c(BM, 'TotalBill')}, 0) > 0 AND ${this.c(BM, 'Isbill')} = 1`, { m: Number(b.billingmonth), y: Number(b.billingyear) });
    const out: { memberId: string; fineType: string; totalBill: number; fineAmount: number }[] = [];
    for (const r of late) { const fine = roundEven0(dec(r.totalBill) * rate); if (fine > 0) out.push({ memberId: r.memberId, fineType: dec(r.paid) <= FINE.threshold ? `Late Paid (<=${n0(FINE.threshold)})` : `Late Paid (>${n0(FINE.threshold)})`, totalBill: dec(r.totalBill), fineAmount: fine }); }
    for (const r of unpaid) { const fine = roundEven0(dec(r.totalBill) * rate); if (fine > 0) out.push({ memberId: r.memberId, fineType: dec(r.totalBill) <= FINE.threshold ? `Not Paid (<=${n0(FINE.threshold)})` : `Not Paid (>${n0(FINE.threshold)})`, totalBill: dec(r.totalBill), fineAmount: fine }); }
    return out;
  }

  @Act('view') @Post('fine-preview') @HttpCode(200)
  async finePreview(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      if (!FINE.enabled) return BaseResponse.badRequest('Fine calculation is disabled in settings.');
      const b = ci(body), bad = this.badPeriod(b, 'BillingMonth must be between 1 and 12.', 'BillingYear is required.');
      if (bad) return bad;
      const rows = await this.fineRows(b);
      if (!rows.length) return BaseResponse.success(rows, 'No members found for fine calculation.');
      rows.sort((a, c) => String(a.memberId).localeCompare(String(c.memberId), 'en', { sensitivity: 'variant' }));
      return BaseResponse.success(rows, `Fine preview loaded. Members: ${rows.length}, Rate: ${FINE.percentage}%, Threshold: ${n0(FINE.threshold)}`);
    } catch (e) { return BaseResponse.error('Failed to preview fines: ' + msg(e)); }
  }

  @Act('create') @Post('apply-fine') @HttpCode(200)
  async applyFine(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      if (!FINE.enabled) return BaseResponse.badRequest('Fine calculation is disabled in settings.');
      const b = ci(body), bad = this.badPeriod(b, 'BillingMonth must be between 1 and 12.', 'BillingYear is required.');
      if (bad) return bad;
      const inv = parseWallClock(b.invoicedate);
      if (!inv || inv.getUTCFullYear() <= 1) return BaseResponse.badRequest('InvoiceDate is required.');
      const rows = await this.fineRows(b);
      if (!rows.length) return BaseResponse.success('OK', 'No members found for fine calculation.');
      const now = localNow();
      await this.db.tx('gymkhana', async (tx) => {
        for (const r of rows) {
          const m = await this.repo.insert(IM, {}, { InvoiceDate: inv, MemberId: r.memberId, AdvanceAmount: 0, BalanceAmount: r.fineAmount, SubTotalAmount: r.fineAmount, DiscountPercentage: 0, TaxPercentage: 0, OtherCharges: 0, InvoiceAmount: r.fineAmount, PaymentMode: 'Credit', IsDelete: 0, RowAddUser: String(Number(b.createdby) || 0), CreatedAt: now, UpdatedAt: now, Remarks: 'Fine' }, tx);
          await this.repo.insert(ID, {}, { InvoiceId: m.id, FacilityCode: FINE.facilityCode, Qty: 1, Rate: r.fineAmount, TaxPercentage: 0, Taxamount: 0, DiscountedRate: 0, Discount: '0', NetRate: r.fineAmount, Amount: r.fineAmount, CreatedAt: now, UpdatedAt: now }, tx);
        }
      });
      return BaseResponse.success('OK', `Fines applied. Members: ${rows.length}, Rate: ${FINE.percentage}%`);
    } catch (e) { return BaseResponse.error('Failed to apply fines: ' + msg(e)); }
  }

  // ---------------------------------------------------------------- previews
  private async facilitiesOf(memberId: string) {
    return (await this.db.query('gymkhana', `SELECT f.${this.c(FAC, 'FacilityCode')} AS facilityCode, m.${this.c(SEG, 'FacilityDescription')} AS facilityName, COALESCE(f.${this.c(FAC, 'CustomizeRate')}, m.${this.c(SEG, 'FacilityRate')}, 0) AS amount
      FROM ${this.t(FAC)} f JOIN ${this.t(SEG)} m ON f.${this.c(FAC, 'FacilityCode')} = m.${this.c(SEG, 'FacilityCode')} WHERE f.${this.c(FAC, 'MemberId')} = @m ORDER BY f.[Id]`, { m: memberId })) as { facilityCode: string; facilityName: string; amount: number }[];
  }
  private async foodOf(memberId: string, m: number, y: number) {
    const r = await this.db.query('gymkhana', `SELECT TOP 1 ${this.c(FOOD, 'FoodAmount')} AS v FROM ${this.t(FOOD)} WHERE ${this.c(FOOD, 'MemberId')} = @i AND ${this.c(FOOD, 'FoodMonth')} = @m AND ${this.c(FOOD, 'FoodYear')} = @y ORDER BY [Id]`, { i: memberId, m, y });
    return dec(r[0]?.v);
  }

  /** Deletes a restaurant bill: the bill is zeroed and closed, its lines and kitchen orders go, and a copy is kept in the deleted-bills history. */
  @Require('DELETE_BILL', 'delete') @Post('DeleteBill') @HttpCode(200)
  async deleteBill(@Body() body: any) {
    try {
      const r = ci(body ?? {});
      if (blank(r.billid)) return BaseResponse.badRequest('BillId is required.');
      const resId = Number(r.resid) || 0;
      if (resId <= 0) return BaseResponse.badRequest('ResId is required.');
      const billId = String(r.billid);
      const bill = await this.repo.first(HBM, `${this.c(HBM, 'BillId')} = @b AND ${this.c(HBM, 'ResId')} = @r`, { b: billId, r: resId });
      if (!bill) return BaseResponse.badRequest('Bill not found.');
      const details = await this.repo.list('hotel.BillDetail', { where: `${this.c('hotel.BillDetail', 'BillId')} = @b AND ${this.c('hotel.BillDetail', 'ResId')} = @r`, params: { b: billId, r: resId } });
      let trackingId = 0, detailsDeleted = 0, kotMainsDeleted = 0, kotDetailsDeleted = 0;
      await this.db.tx('hotel', async (tx) => {
        const now = localNow();
        const main = await this.repo.insert('hotel.DeletedBillMain', { originalBillId: bill.billId, resId: bill.resId, billDate: bill.cdate, tableNo: bill.tableNo, kot: bill.kot, guest: bill.guest, noGuest: bill.noguest, total: bill.total, service: bill.service, discount: bill.discount, gTotal: bill.gtotal, advance: bill.advance, net: bill.net, userName: bill.userName, status: bill.status, type: bill.type, remarks: bill.remarks, monthof: bill.monthof, timing: bill.timing, post: bill.post, rType: bill.rtype, rDate: bill.rdate, gst: bill.gst, name: bill.name, address: bill.address, customerType: bill.customerType, customerId: bill.customerId, pStatus: bill.pstatus, packingCharges: bill.packingCharges, guestCharges: bill.guestCharges, invoiceNumber: bill.invoiceNumber, deleteRemarks: r.remarks ?? null, deletedAt: now, deletedBy: r.deletedby ?? null }, {}, tx);
        trackingId = main.id;
        for (const d of details) await this.repo.insert('hotel.DeletedBillDetail', { deletedBillMainId: main.id, originalBillId: d.billId, resId: d.resId, code: d.code, qty: d.qty, iSize: d.isize, price: d.price, amount: d.amount, menuId: d.menuId }, {}, tx);
        await this.repo.update(HBM, '[Id] = @i', { i: bill.id }, {}, { Total: 0, Service: 0, Discount: 0, Gtotal: 0, Advance: 0, Net: 0, Gst: 0, PackingCharges: 0, GuestCharges: 0, Status: 'close', Type: true, Remarks: r.remarks ?? null, UpdatedAt: now }, ['Total', 'Service', 'Discount', 'Gtotal', 'Advance', 'Net', 'Gst', 'PackingCharges', 'GuestCharges', 'Status', 'Type', 'Remarks', 'UpdatedAt'], tx);
        detailsDeleted = details.length;
        await this.repo.remove('hotel.BillDetail', `${this.c('hotel.BillDetail', 'BillId')} = @b AND ${this.c('hotel.BillDetail', 'ResId')} = @r`, { b: billId, r: resId }, tx);
        const kots = await tx.query(`SELECT ${this.c('hotel.KotMain', 'KotId')} AS kotId FROM ${this.t('hotel.KotMain')} WHERE ${this.c('hotel.KotMain', 'BillId')} = @b AND ${this.c('hotel.KotMain', 'ResId')} = @r`, { b: billId, r: resId });
        kotMainsDeleted = kots.length;
        for (const k of kots) {
          const n = (await tx.query(`SELECT COUNT(*) AS n FROM ${this.t('hotel.KotDetail')} WHERE ${this.c('hotel.KotDetail', 'KotId')} = @k`, { k: k.kotId }))[0].n;
          kotDetailsDeleted += n;
          if (n > 0) await this.repo.remove('hotel.KotDetail', `${this.c('hotel.KotDetail', 'KotId')} = @k`, { k: k.kotId }, tx);
        }
        if (kots.length) await this.repo.remove('hotel.KotMain', `${this.c('hotel.KotMain', 'BillId')} = @b AND ${this.c('hotel.KotMain', 'ResId')} = @r`, { b: billId, r: resId }, tx);
      });
      return BaseResponse.success({ billId, resId, trackingId, billDetailsDeleted: detailsDeleted, kotMainsDeleted, kotDetailsDeleted }, 'Bill deleted successfully.');
    } catch (e) { return BaseResponse.error(`Failed to delete bill: ${msg(e)} | Inner: No inner exception | Detail: `); }
  }

  @Act('view') @Post('alternate-final-bill') @HttpCode(200)
  async alternate(@Body() body: any) {
    try {
      const b = ci(body ?? {}), month = Number(b.month) || 0, year = Number(b.year) || 0;
      const members = await this.repo.list(MEM, { where: `${this.c(MEM, 'MemberShipStatus')} IN (1, 5) AND ${this.c(MEM, 'StopBillGeneration')} = 0 AND ${this.c(MEM, 'MemberType')} = @t`, params: { t: b.membertype ?? null }, orderBy: this.c(MEM, 'MemberId') });
      const billed = new Set((await this.db.query('gymkhana', `SELECT ${this.c(BM, 'MemberId')} AS id FROM ${this.t(BM)} WHERE ${this.c(BM, 'BillingMonth')} = @m AND ${this.c(BM, 'BillingYear')} = @y`, { m: month, y: year })).map((r) => r.id));
      const pm = month === 1 ? 12 : month - 1, py = month === 1 ? year - 1 : year;
      const out = [];
      for (const mem of members.filter((x: any) => !billed.has(x.memberId))) {
        const food = await this.foodOf(mem.memberId, month, year);
        const facilities = await this.facilitiesOf(mem.memberId);
        const opening: number[] = []; let totalOpening = 0;
        for (const f of facilities) {
          const d = (await this.db.query('gymkhana', `SELECT TOP 1 d.${this.c(BD, 'OpeningBalance')} AS ob, d.${this.c(BD, 'Amount')} AS am, d.${this.c(BD, 'PaidAmount')} AS pd FROM ${this.t(BM)} m JOIN ${this.t(BD)} d ON m.[Id] = d.${this.c(BD, 'BillingId')}
            WHERE m.${this.c(BM, 'MemberId')} = @i AND m.${this.c(BM, 'BillingMonth')} = @m AND m.${this.c(BM, 'BillingYear')} = @y AND m.${this.c(BM, 'Isbill')} = 1 AND d.${this.c(BD, 'FacilityId')} = @f`, { i: mem.memberId, m: pm, y: py, f: f.facilityCode }))[0];
          const v = dec(d?.ob) + dec(d?.am) - dec(d?.pd);
          opening.push(v); totalOpening += v;
        }
        const totalBill = facilities.reduce((s, f) => s + dec(f.amount), 0);
        out.push({ memberId: mem.memberId, memberName: mem.fullName, food, openingBalance: opening, payment: 0, facilities: facilities.map((f) => ({ ...f, amount: dec(f.amount) })), summary: { totalOpeningAmount: totalOpening, totalBill, totalPaid: 0, totalFood: food, grandTotal: totalOpening + totalBill + food } });
      }
      return BaseResponse.success(out, 'Final bill preview loaded.');
    } catch (e) { return BaseResponse.error('Failed to load final bill preview: ' + msg(e)); }
  }

  @Act('view') @Post('current-month-bill') @HttpCode(200)
  async currentMonth(@Body() body: any) {
    try {
      const b = ci(body ?? {}), month = Number(b.month) || 0, year = Number(b.year) || 0;
      const mem = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @i AND ${this.c(MEM, 'MemberShipStatus')} IN (1, 5) AND ${this.c(MEM, 'StopBillGeneration')} = 0`, { i: b.memberid ?? null });
      if (!mem) return BaseResponse.notFound('Member not found or not eligible for billing.');
      const food = await this.foodOf(mem.memberId, month, year);
      const facilities = (await this.facilitiesOf(mem.memberId)).map((f) => ({ ...f, amount: dec(f.amount) }));
      const paid = dec((await this.db.query('gymkhana', `SELECT SUM(${this.c(P, 'PaymentAmount')}) AS s FROM ${this.t(P)} WHERE ${this.c(P, 'MemberId')} = @i AND MONTH(${this.c(P, 'PaymentDate')}) = @m AND YEAR(${this.c(P, 'PaymentDate')}) = @y`, { i: mem.memberId, m: month, y: year }))[0]?.s);
      const totalBill = facilities.reduce((s, f) => s + f.amount, 0);
      return BaseResponse.success({ memberId: mem.memberId, memberName: mem.fullName, food, payment: paid, facilities, summary: { totalBill, totalPaid: paid, totalFood: food, grandTotal: totalBill + food } }, 'Single member final bill loaded.');
    } catch (e) { return BaseResponse.error('Failed to load single member final bill: ' + msg(e)); }
  }
}
