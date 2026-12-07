import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { DbService, sqlTypes } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Require } from '../auth/auth.decorators.js';

/** Calendar date as UTC midnight: the SQL driver sends Dates as UTC, so this lands on the intended day. */
const dateOnly = (v: any): Date | null => {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
};
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const D = (v: Date | null) => ({ type: sqlTypes.Date, value: v });
const num = (v: any) => (v === null || v === undefined ? 0 : Number(v));
const str = (v: any) => (v === null || v === undefined ? null : String(v));

function checkPeriod(b: Record<string, any>): string | null {
  const m = Number(b.billingmonth);
  if (!(m > 0 && m <= 12)) return 'BillingMonth must be between 1 and 12.';
  if (!(Number(b.billingyear) > 0)) return 'BillingYear is required.';
  return null;
}

/**
 * The monthly "Final Bill" steps. Bills are produced by the same stored procedures the old system used
 * (so numbers match exactly); migration 001 repairs their carry-forward rule.
 */
@Controller('api/FinalBill')
export class FinalBillController {
  constructor(private readonly db: DbService, private readonly audit: AuditService) {}

  /** Step 1: preview every member's bill for the month. Nothing is saved. */
  @Require('FINAL_BILL', 'view')
  @Post('final-bill')
  @HttpCode(200)
  async preview(@Body() body: any) {
    const b = ci(body);
    try {
      const bad = checkPeriod(b);
      if (bad) return BaseResponse.badRequest(bad);
      if (blank(b.membertype)) return BaseResponse.badRequest('MemberType is required.');
      const [rows] = await this.db.exec('gymkhana', 'dbo.sp_FinalBill', {
        BillingMonth: Number(b.billingmonth), BillingYear: Number(b.billingyear), MemberType: String(b.membertype).trim(),
      }, 180000);
      const data = (rows ?? []).map(mapPreview);
      return BaseResponse.success(data, data.length ? `Final bill preview loaded. Members: ${data.length}` : 'No members found for billing in the given period.');
    } catch (e) {
      return BaseResponse.error('Failed to load final bill: ' + (e as any)?.message);
    }
  }

  /** Step 2: create and save the bills for the month (members already billed are skipped). */
  @Require('FINAL_BILL', 'create')
  @Post('generate-bill')
  @HttpCode(200)
  async generate(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      const bad = checkPeriod(b);
      if (bad) return BaseResponse.badRequest(bad);
      if (blank(b.membertype)) return BaseResponse.badRequest('MemberType is required.');
      const billDate = dateOnly(b.billdate);
      if (!billDate) return BaseResponse.badRequest('BillDate is required.');
      const dueDate = dateOnly(b.duedate) ?? addDays(billDate, 10);
      const [rows] = await this.db.exec('gymkhana', 'dbo.sp_FinalBill_GenerateAndSave', {
        BillingMonth: Number(b.billingmonth), BillingYear: Number(b.billingyear), MemberType: String(b.membertype).trim(),
        BillDate: D(billDate), DueDate: D(dueDate),
      });
      const membersBilled = num(rows?.[0]?.MembersBilled);
      const data = { membersBilled, billingMonth: Number(b.billingmonth), billingYear: Number(b.billingyear), memberType: b.membertype, billDate, dueDate };
      if (membersBilled > 0)
        await this.audit.log(LogTable.InvoiceBill, { month: data.billingMonth, year: data.billingYear, memberType: data.memberType, membersBilled }, 'GenerateBills', req.user?.userId);
      return BaseResponse.success(data, membersBilled
        ? `Bills generated successfully. Members billed: ${membersBilled}`
        : 'No eligible members found for billing. All may already be billed.');
    } catch (e) {
      return BaseResponse.error('Failed to generate bills: ' + (e as any)?.message);
    }
  }

  @Require('SINGLE_MEMBER_BILL', 'view')
  @Post('final-bill-single')
  @HttpCode(200)
  async previewSingle(@Body() body: any) {
    const b = ci(body);
    try {
      if (blank(b.memberid)) return BaseResponse.badRequest('MemberId is required.');
      const bad = checkPeriod(b);
      if (bad) return BaseResponse.badRequest(bad);
      const id = String(b.memberid).trim();
      const [rows] = await this.db.exec('gymkhana', 'dbo.sp_FinalBill_SingleMember', {
        MemberId: id, BillingMonth: Number(b.billingmonth), BillingYear: Number(b.billingyear),
      }, 120000);
      if (!rows?.length) return BaseResponse.fail(204, `No billing record found for Member ${id} in period ${b.billingmonth}/${b.billingyear}.`);
      const r = rows[0];
      return BaseResponse.success({
        memberId: str(r['Member ID']) ?? id, memberName: str(r['Member Name']), food: num(r['Food']),
        openingBalance: str(r['Opeining Balance']) ?? '0.00', payment: str(r['Payment']) ?? '0.00',
        availableFacilities: str(r['Available Facilities']), totalAmount: str(r['Total Amount']) ?? '0.00',
        grandTotalNumeric: num(r['GrandTotalNumeric']),
      }, `Bill preview loaded for Member ${id}.`);
    } catch (e) {
      return BaseResponse.error('Failed to load single member final bill preview: ' + (e as any)?.message);
    }
  }

  @Require('SINGLE_MEMBER_BILL', 'create')
  @Post('generate-bill-single')
  @HttpCode(200)
  async generateSingle(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      if (blank(b.memberid)) return BaseResponse.badRequest('MemberId is required.');
      const bad = checkPeriod(b);
      if (bad) return BaseResponse.badRequest(bad);
      const billDate = dateOnly(b.billdate);
      if (!billDate) return BaseResponse.badRequest('BillDate is required.');
      const dueDate = dateOnly(b.duedate) ?? addDays(billDate, 10);
      const id = String(b.memberid).trim();
      const [rows] = await this.db.exec('gymkhana', 'dbo.sp_FinalBill_GenerateAndSave_SingleMember', {
        MemberId: id, BillingMonth: Number(b.billingmonth), BillingYear: Number(b.billingyear), BillDate: D(billDate), DueDate: D(dueDate),
      }, 180000);
      if (!rows?.length) return BaseResponse.fail(409, `Member ${id} is not eligible for billing or has already been billed for this period.`);
      const r = rows[0];
      const data = {
        memberId: id, billingMonth: Number(b.billingmonth), billingYear: Number(b.billingyear), billDate, dueDate, isSuccess: true,
        billingId: r['BillingId'] != null ? num(r['BillingId']) : null,
        memberName: str(r['Member Name'] ?? r['MemberName']), food: r['Food'] != null ? num(r['Food']) : null,
        openingBalance: str(r['Opeining Balance']), payment: str(r['Payment']), totalAmount: str(r['Total Amount']),
        grandTotalNumeric: r['GrandTotalNumeric'] != null ? num(r['GrandTotalNumeric']) : null,
      };
      await this.audit.log(LogTable.InvoiceBill, { memberId: id, month: data.billingMonth, year: data.billingYear, billingId: data.billingId }, 'GenerateSingleMemberBill', req.user?.userId);
      return BaseResponse.success(data, `Bill generated and saved successfully for Member ${id}.`);
    } catch (e) {
      return BaseResponse.error('Failed to generate single member bill: ' + (e as any)?.message);
    }
  }

  /** Step 5: members whose bill balance differs from their ledger balance. */
  @Require('FINAL_BILL', 'view')
  @Post('ledger-difference')
  @HttpCode(200)
  async ledgerDifference(@Body() body: any) {
    const b = ci(body);
    try {
      const bad = checkPeriod(b);
      if (bad) return BaseResponse.badRequest(bad);
      const [rows] = await this.db.exec('gymkhana', 'dbo.sp_LedgerDifferenceReport', {
        BillingMonth: Number(b.billingmonth), BillingYear: Number(b.billingyear),
        BillingCutoffDate: D(dateOnly(b.billingcutoffdate)), PaymentCutoffDate: D(dateOnly(b.paymentcutoffdate)),
        MemberId: blank(b.memberid) ? null : String(b.memberid).trim(),
        OnlyDifferences: b.onlydifferences === undefined ? true : !!b.onlydifferences,
      });
      const data = (rows ?? []).map((r) => ({
        billId: num(r.BillId), memberId: str(r.MemberId), memberName: str(r.MemberName), ledgerDr: num(r.LedgerDr), ledgerCr: num(r.LedgerCr),
        ledgerBalance: num(r.LedgerBalance), totalBill: num(r.TotalBill), payment: num(r.Payment), billBalance: num(r.BillBalance), difference: num(r.Difference),
      }));
      return BaseResponse.success(data, data.length ? `Ledger differences loaded. Rows: ${data.length}` : 'No ledger differences found.');
    } catch (e) {
      return BaseResponse.error('Failed to load ledger differences: ' + (e as any)?.message);
    }
  }

  /** Writes the corrected opening / closing figures back onto the chosen bills. */
  @Require('FINAL_BILL', 'edit')
  @Post('ledger-difference/apply-corrections')
  @HttpCode(200)
  async applyCorrections(@Body() body: any, @Req() req: any) {
    const b = ci(body);
    try {
      const changes: any[] = (Array.isArray(b.changes) ? b.changes : []).map(ci);
      if (!changes.length) return BaseResponse.badRequest('Invalid request: correction changes list is empty.');
      for (const c of changes)
        if (!Number.isFinite(Number(c.id)) || !Number.isFinite(Number(c.opening)) || !Number.isFinite(Number(c.clossing)))
          return BaseResponse.badRequest('Every correction needs a numeric Id, Opening and Clossing.');
      await this.db.tx('gymkhana', async (tx) => {
        // BillDiff is a shared staging table; clearing and filling it happens inside one transaction.
        await tx.query('DELETE FROM dbo.BillDiff');
        for (const c of changes)
          await tx.query('INSERT INTO dbo.BillDiff (Id, Opening, Clossing) VALUES (@id, @o, @c)', { id: Number(c.id), o: Number(c.opening), c: Number(c.clossing) });
        await tx.query(`UPDATE m SET m.openingBalance = s.Opening, m.totalBill = s.Clossing
                          FROM dbo.tblBillingMains m INNER JOIN dbo.BillDiff s ON s.ID = m.ID`);
        await tx.query(`UPDATE d SET d.opening_balance = 0
                          FROM dbo.tblBillingDetails d INNER JOIN dbo.BillDiff s ON s.ID = d.billingId`);
        await tx.query(`UPDATE d SET d.opening_balance = s.Opening
                          FROM dbo.tblBillingDetails d INNER JOIN dbo.BillDiff s ON s.ID = d.billingId
                         WHERE d.facilityId = '02001'`);
      });
      await this.audit.log(LogTable.InvoiceBill, { recordsModified: changes.length, bills: changes.map((c) => c.id) }, 'ApplyLedgerCorrections', b.createdby ?? req.user?.userId);
      return BaseResponse.success<string>('OK', `Ledger balances updated successfully in the database. Total bills corrected: ${changes.length}`);
    } catch (e) {
      return BaseResponse.error('Failed to apply ledger corrections: ' + (e as any)?.message);
    }
  }

  /**
   * NEW. Safety check for a month's bills: compares each bill's Opening Balance with what the member
   * actually owed at the end of the previous month (the latest earlier bill, however it was saved).
   * Anything listed here would have needed the manual "Ledger Diff" retyping in the old system.
   */
  @Require('FINAL_BILL', 'view')
  @Post('opening-balance-check')
  @HttpCode(200)
  async openingBalanceCheck(@Body() body: any) {
    const b = ci(body);
    try {
      const bad = checkPeriod(b);
      if (bad) return BaseResponse.badRequest(bad);
      const rows = await this.db.query('gymkhana', OPENING_CHECK_SQL, { m: Number(b.billingmonth), y: Number(b.billingyear) });
      const data = rows.map((r) => ({
        billId: num(r.billId), memberId: str(r.memberId), memberName: str(r.memberName), openingOnBill: num(r.openingOnBill),
        totalBill: num(r.totalBill), expectedOpening: num(r.expectedOpening), difference: num(r.difference), previousBillId: r.previousBillId ?? null,
        previousBillIsFinal: r.previousIsbill === 1,
      }));
      return BaseResponse.success(data, data.length
        ? `${data.length} bill(s) have an opening balance that does not match last month's closing.`
        : 'All opening balances match last month\'s closing balances.');
    } catch (e) {
      return BaseResponse.error('Failed to check opening balances: ' + (e as any)?.message);
    }
  }

  /** Member types that can be billed (feeds the type picker on the monthly bills screen). */
  @Require('FINAL_BILL', 'view')
  @Get('member-types')
  async memberTypes() {
    try {
      const rows = await this.db.query('gymkhana', "SELECT DISTINCT LTRIM(RTRIM(MemberType)) AS t FROM dbo.tblMembers WHERE MemberType IS NOT NULL AND LTRIM(RTRIM(MemberType)) <> '' ORDER BY 1");
      return BaseResponse.success(rows.map((r) => r.t as string), 'Member types loaded.');
    } catch (e) {
      return BaseResponse.error('Failed to load member types: ' + (e as any)?.message);
    }
  }
}

function mapPreview(r: any) {
  return {
    memberId: str(r['Member ID']), memberName: str(r['Member Name']), food: num(r['Food']),
    openingBalance: str(r['Opeining Balance']), payment: str(r['Payment']),
    availableFacilities: str(r['Available Facilities']), totalAmount: str(r['Total Amount']),
    grandTotalNumeric: num(r['GrandTotalNumeric']),
  };
}

// For every bill in the target month: find that member's latest bill BEFORE it (regardless of isbill) and
// compare its closing (totalBill - payment) with this bill's openingBalance.
const OPENING_CHECK_SQL = `
SELECT b.id AS billId, b.memberId, mm.FullName AS memberName,
       ISNULL(b.openingBalance, 0) AS openingOnBill, ISNULL(b.totalBill, 0) AS totalBill,
       ISNULL(p.totalBill, 0) - ISNULL(p.payment, 0) AS expectedOpening,
       ISNULL(b.openingBalance, 0) - (ISNULL(p.totalBill, 0) - ISNULL(p.payment, 0)) AS difference,
       p.id AS previousBillId, p.isbill AS previousIsbill
  FROM dbo.tblBillingMains b
  LEFT JOIN dbo.tblMembers mm ON mm.MemberId = b.memberId
  OUTER APPLY (
        SELECT TOP 1 x.id, x.totalBill, x.payment, x.isbill
          FROM dbo.tblBillingMains x
         WHERE x.memberId = b.memberId
           AND (x.billingYear * 12 + x.billingMonth) < (b.billingYear * 12 + b.billingMonth)
         ORDER BY (x.billingYear * 12 + x.billingMonth) DESC, x.isbill DESC, x.id DESC) p
 WHERE b.billingMonth = @m AND b.billingYear = @y AND b.isbill = 1
   AND ISNULL(b.openingBalance, 0) <> ISNULL(p.totalBill, 0) - ISNULL(p.payment, 0)
 ORDER BY b.memberId`;
