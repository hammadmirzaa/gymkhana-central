import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, RightFor, type AuthUser } from '../auth/auth.decorators.js';

const msg = (e: any) => String(e?.message ?? e);
const noContent = (m: string) => BaseResponse.fail(204, m);
export const P = 'gymkhana.Payment', PD = 'gymkhana.PaymentDetail', BM = 'gymkhana.TblBillingMain', BD = 'gymkhana.TblBillingDetail', MEM = 'gymkhana.TblMember', BANK = 'gymkhana.Bank';
const dec = (v: unknown) => Number(v ?? 0) || 0;
/** The old Payment entity carried its navigation property: a payment is listed with "bill": null. */
export const payOut = (r: any) => (r ? { ...r, bill: null } : r);

abstract class PaymentBase {
  constructor(protected repo: EntityRepo, protected db: DbService, protected audit: AuditService) {}
  protected c(key: string, p: string) { return this.repo.col(key, p); }
  protected t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }

  /** Rows of "payments joined to member, bill and bank" that are not yet posted, newest first, one page. */
  protected async page(page: number, pageSize: number, select: string, extraJoin = '') {
    const rows = await this.db.query('gymkhana', `
      SELECT ${select}
      FROM ${this.t(P)} p
      JOIN ${this.t(MEM)} m ON p.${this.c(P, 'MemberId')} = m.${this.c(MEM, 'MemberId')}
      JOIN ${this.t(BM)} b ON p.${this.c(P, 'BillId')} = b.[Id]
      JOIN ${this.t(BANK)} bn ON CONVERT(int, p.${this.c(P, 'GlCode')}) = bn.[Id]
      ${extraJoin}
      WHERE p.${this.c(P, 'IsPost')} = 0
      ORDER BY p.[Id] DESC OFFSET @o ROWS FETCH NEXT @n ROWS ONLY`, { o: Math.max(0, (page - 1) * pageSize), n: pageSize });
    const total = (await this.db.query('gymkhana', `SELECT COUNT(*) AS n FROM ${this.t(P)} WHERE ${this.c(P, 'IsPost')} = 0`))[0].n as number;
    return { rows, total };
  }

  /** Re-derives the billing detail rows' paid amount when a payment is taken away. */
  protected async rebuildDetails(tx: any, payment: any, payDetails: any[]) {
    for (const pd of payDetails) {
      const d = (await tx.query(`SELECT TOP 1 [Id], ${this.c(BD, 'PaidAmount')} AS paid FROM ${this.t(BD)} WHERE ${this.c(BD, 'BillingId')} = @b AND ${this.c(BD, 'FacilityId')} = @f ORDER BY [Id]`, { b: payment.billId, f: pd.facilityCode }))[0];
      if (d) await tx.query(`UPDATE ${this.t(BD)} SET ${this.c(BD, 'PaidAmount')} = @v WHERE [Id] = @i`, { v: dec(d.paid) - dec(pd.amount), i: d.Id });
    }
  }
}

@RightFor('PAYMENT')
@Controller('api/BillReceived')
export class BillReceivedController extends PaymentBase {
  constructor(repo: EntityRepo, db: DbService, audit: AuditService) { super(repo, db, audit); }

  @Act('view') @Get('bill-received-payments')
  async list(@Query('page') page = '1', @Query('pageSize') pageSize = '30') {
    try {
      const { rows, total } = await this.page(Number(page) || 1, Number(pageSize) || 0, `
        p.[Id] AS id, p.${this.c(P, 'SlipPhoto')} AS slipPhoto, m.${this.c(MEM, 'MemberId')} AS memberId, m.${this.c(MEM, 'FullName')} AS memberName,
        p.${this.c(P, 'PaymentDate')} AS depositDate, ISNULL(p.${this.c(P, 'Pdate')}, p.${this.c(P, 'PaymentDate')}) AS receivingDate, ISNULL(p.${this.c(P, 'BillId')}, 0) AS billNo,
        p.${this.c(P, 'SlipNo')} AS slipNo, m.${this.c(MEM, 'Phone')} AS phoneNo, ISNULL(b.${this.c(BM, 'TotalBill')}, 0) AS totalBill, p.${this.c(P, 'PaymentAmount')} AS paymentAmount,
        ISNULL(b.${this.c(BM, 'TotalBill')}, 0) - p.${this.c(P, 'PaymentAmount')} AS balance, bn.${this.c(BANK, 'BankName')} AS bank,
        COALESCE(p.${this.c(P, 'UpdatedAt')}, p.${this.c(P, 'CreatedAt')}, p.${this.c(P, 'PaymentDate')}) AS updatedAt`);
      return rows.length ? BaseResponse.success({ totalRecords: total, payments: rows }, 'Payments records retrieved successfully.') : noContent('No Payment Records found.');
    } catch (e) { return BaseResponse.error('Failed to load payments: ' + msg(e)); }
  }

  @Act('view') @Get('payment/:id')
  async byId(@Param('id', ParseIntPipe) id: number) {
    try {
      const p = await this.repo.first(P, '[Id] = @id', { id });
      return p ? BaseResponse.success(payOut(p), 'Payment retrieved successfully.') : noContent('Payment not found.');
    } catch (e) { return BaseResponse.error('Failed to load payment: ' + msg(e)); }
  }

  @Act('view') @Get('show-member-info')
  async memberInfo(@Query('memberId') memberId?: string, @Query('billId') billId?: string) {
    try {
      let bill: any = null;
      if (!blank(memberId)) bill = (await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m`, params: { m: memberId }, orderBy: '[Id] DESC', top: 1 }))[0] ?? null;
      else if (billId != null && billId !== '') bill = await this.repo.first(BM, '[Id] = @i', { i: Number(billId) });
      if (!bill) return noContent('No bill found.');
      const m = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: bill.memberId });
      return BaseResponse.success({ billId: bill.id, totalBill: dec(bill.totalBill), fullName: m?.fullName ?? null, memberId: m?.memberId ?? null, billMonth: `${bill.billingMonth ?? ''}-${bill.billingYear ?? ''}` });
    } catch (e) { return BaseResponse.error('Failed to load member info: ' + msg(e)); }
  }

  @Act('create') @Post('add-payment') @HttpCode(200)
  async add(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body);
      const isUpdate = Number(b.id) > 0;
      const last = (await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m`, params: { m: b.memberid ?? null }, orderBy: '[Id] DESC', top: 1 }))[0];
      if (!last || last.id !== Number(b.billid)) return BaseResponse.error('You can only update the payment for the last bill.');
      let saved: any, details: any[] = [];
      try {
        await this.db.tx('gymkhana', async (tx) => {
          if (isUpdate) {
            const ex = await this.repo.first(P, '[Id] = @id', { id: Number(b.id) });
            if (!ex) throw new Error('PAYMENT_NOT_FOUND');
            saved = await this.repo.update(P, '[Id] = @id', { id: Number(b.id) }, body, {}, undefined, tx);
            await this.repo.remove(PD, `${this.c(PD, 'PaymentId')} = @p`, { p: saved.id }, tx);
          } else saved = await this.repo.insert(P, body, {}, tx);
          const rows = await tx.query(`SELECT ${this.repo.selectList(this.repo.desc(BD))} FROM ${this.t(BD)} WHERE ${this.c(BD, 'BillingId')} = @b`, { b: Number(b.billid) });
          for (const d of rows) {
            const due = dec(d.amount) + dec(d.openingBalance);
            d.paidAmount = due;
            await tx.query(`UPDATE ${this.t(BD)} SET ${this.c(BD, 'PaidAmount')} = @v WHERE [Id] = @i`, { v: due, i: d.id });
            if (due > 0) await this.repo.insert(PD, {}, { PaymentId: saved.id, FacilityCode: d.facilityId, Amount: due, CreatedAt: saved.createdAt, UpdatedAt: saved.createdAt }, tx);
          }
          details = rows;
          await tx.query(`UPDATE ${this.t(BM)} SET ${this.c(BM, 'Payment')} = ${this.c(BM, 'TotalBill')}, ${this.c(BM, 'Balance')} = 0, ${this.c(BM, 'IsPaid')} = 1 WHERE [Id] = @i`, { i: Number(b.billid) });
        });
      } catch (e) { if (msg(e) === 'PAYMENT_NOT_FOUND') return BaseResponse.badRequest('Payment not found for update.'); throw e; }
      await this.audit.log(LogTable.Payment, { Payment: this.repo.toLog(P, saved), BillDetails: details.map((d) => this.repo.toLog(BD, d)) }, isUpdate ? 'Update' : 'Create', req.user.userId);
      return BaseResponse.success({ payment: payOut(saved), billDetails: details }, isUpdate ? 'Payment updated successfully.' : 'Payment added successfully.');
    } catch (e) { return BaseResponse.error('Failed to save payment: ' + msg(e)); }
  }

  @Act('delete') @Delete('payment/delete/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      const pay = await this.repo.first(P, '[Id] = @id', { id });
      if (!pay) return noContent('Payment not found.');
      await this.db.tx('gymkhana', async (tx) => {
        const bill = (await tx.query(`SELECT [Id], ${this.c(BM, 'Payment')} AS pay, ${this.c(BM, 'Balance')} AS bal FROM ${this.t(BM)} WHERE [Id] = @b`, { b: pay.billId }))[0];
        if (bill) await tx.query(`UPDATE ${this.t(BM)} SET ${this.c(BM, 'Payment')} = @p, ${this.c(BM, 'Balance')} = @b WHERE [Id] = @i`, { p: dec(bill.pay) - dec(pay.paymentAmount), b: dec(bill.bal) + dec(pay.paymentAmount), i: bill.Id });
        const pds = await tx.query(`SELECT ${this.c(PD, 'FacilityCode')} AS facilityCode, ${this.c(PD, 'Amount')} AS amount FROM ${this.t(PD)} WHERE ${this.c(PD, 'PaymentId')} = @p`, { p: id });
        await this.rebuildDetails(tx, pay, pds);
        await this.repo.remove(PD, `${this.c(PD, 'PaymentId')} = @p`, { p: id }, tx);
        await this.repo.remove(P, '[Id] = @id', { id }, tx);
      });
      return BaseResponse.success('Payment deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete payment: ' + msg(e)); }
  }
}

@RightFor('PARTIAL_PAYMENT')
@Controller('api/PartialBillReceived')
export class PartialBillReceivedController extends PaymentBase {
  constructor(repo: EntityRepo, db: DbService, audit: AuditService) { super(repo, db, audit); }

  @Act('view') @Get('all-partial-payments')
  async list(@Query('page') page = '1', @Query('pageSize') pageSize = '30') {
    try {
      const { rows, total } = await this.page(Number(page) || 1, Number(pageSize) || 0, `
        p.[Id] AS id, p.${this.c(P, 'SlipPhoto')} AS slipPhoto, p.${this.c(P, 'SlipNo')} AS slipNo, m.${this.c(MEM, 'MemberId')} AS memberId, m.${this.c(MEM, 'FullName')} AS memberName,
        p.${this.c(P, 'PaymentDate')} AS billDate, ISNULL(p.${this.c(P, 'BillId')}, 0) AS billNo, ISNULL(b.${this.c(BM, 'TotalBill')}, 0) AS totalBill, p.${this.c(P, 'PaymentAmount')} AS totalPaidBill,
        ISNULL(b.${this.c(BM, 'TotalBill')}, 0) - p.${this.c(P, 'PaymentAmount')} AS balance, bn.${this.c(BANK, 'BankName')} AS bank, u.[name] AS createdBy,
        COALESCE(p.${this.c(P, 'UpdatedAt')}, p.${this.c(P, 'CreatedAt')}, p.${this.c(P, 'PaymentDate')}) AS updatedAt`, `JOIN dbo.[users] u ON p.${this.c(P, 'CreatedBy')} = u.[id]`);
      return rows.length ? BaseResponse.success({ totalRecords: total, partialPayments: rows }, 'Partial payments records retrieved successfully.') : noContent('No Partial Payment Records found.');
    } catch (e) { return BaseResponse.error('Failed to load partial payments: ' + msg(e)); }
  }

  @Act('view') @Get('partial-payment/bill-details')
  async billDetails(@Query('memberId') memberId: string) {
    try {
      const bill = (await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m`, params: { m: memberId ?? null }, orderBy: '[Id] DESC', top: 1 }))[0];
      if (!bill) return noContent('No bill found for this member.');
      const member = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: memberId });
      const sm = 'gymkhana.TblFacilitySegmentMaster';
      const details = await this.db.query('gymkhana', `
        SELECT d.[Id] AS id, d.${this.c(BD, 'FacilityId')} AS facilityId, f.${this.c(sm, 'FacilityName')} AS facilityName, d.${this.c(BD, 'Amount')} AS amount, d.${this.c(BD, 'OpeningBalance')} AS openingBalance, d.${this.c(BD, 'PaidAmount')} AS paidAmount
        FROM ${this.t(BD)} d JOIN ${this.t(sm)} f ON d.${this.c(BD, 'FacilityId')} = f.${this.c(sm, 'FacilityCode')} WHERE d.${this.c(BD, 'BillingId')} = @b`, { b: bill.id });
      if (!member) throw new Error("Object reference not set to an instance of an object."); // the old code read member.MemberShipStatus without a check
      return BaseResponse.success({ billId: bill.id, totalBill: bill.totalBill, fullName: member.fullName, membershipStatus: member.memberShipStatus, billMonth: `${bill.billingMonth}-${bill.billingYear}`, memberId: member.memberId, billDetails: details });
    } catch (e) { return BaseResponse.error('Failed to load bill details: ' + msg(e)); }
  }

  @Act('create') @Post('add-partial-payment') @HttpCode(200)
  async add(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const b = ci(body ?? {});
      const pay = b.payment && typeof b.payment === 'object' ? b.payment : null;
      if (!pay) return BaseResponse.badRequest('Invalid payment request.');
      const pc = ci(pay);
      const member = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: pc.memberid ?? null });
      if (!member) return BaseResponse.badRequest('Member not found.');
      const isUpdate = Number(pc.id) > 0;
      let paymentId = 0, activated = false, saved: any;
      try {
        await this.db.tx('gymkhana', async (tx) => {
          if (isUpdate) {
            if (!(await this.repo.first(P, '[Id] = @id', { id: Number(pc.id) }))) throw new Error('NOT_FOUND');
            saved = await this.repo.update(P, '[Id] = @id', { id: Number(pc.id) }, pay, {}, undefined, tx);
            await this.repo.remove(PD, `${this.c(PD, 'PaymentId')} = @p`, { p: saved.id }, tx);
          } else saved = await this.repo.insert(P, pay, { Status: 1, IsPost: false }, tx);
          paymentId = saved.id;
          const details: any[] = Array.isArray(b.details) ? b.details : [];
          for (const raw of details) {
            const d = ci(raw);
            const bd = (await tx.query(`SELECT TOP 1 [Id] FROM ${this.t(BD)} WHERE [Id] = @i`, { i: Number(d.billingdetailid) }))[0];
            if (bd) await tx.query(`UPDATE ${this.t(BD)} SET ${this.c(BD, 'PaidAmount')} = @v WHERE [Id] = @i`, { v: dec(d.totalpaiddetail), i: bd.Id });
            await this.repo.insert(PD, {}, { PaymentId: saved.id, FacilityCode: d.facilityid ?? null, Amount: dec(d.paidamount), UpdatedAt: saved.updatedAt ?? localNow() }, tx);
          }
          const main = (await tx.query(`SELECT ${this.repo.selectList(this.repo.desc(BM))} FROM ${this.t(BM)} WHERE [Id] = @i`, { i: Number(pc.billid) }))[0];
          if (main) {
            const sum = dec((await tx.query(`SELECT SUM(ISNULL(pd.${this.c(PD, 'Amount')}, 0)) AS s FROM ${this.t(PD)} pd JOIN ${this.t(P)} p ON pd.${this.c(PD, 'PaymentId')} = p.[Id] WHERE p.${this.c(P, 'BillId')} = @b`, { b: main.id }))[0]?.s);
            const bal = dec(main.totalBill) - sum;
            await tx.query(`UPDATE ${this.t(BM)} SET ${this.c(BM, 'Payment')} = @p, ${this.c(BM, 'Balance')} = @b, ${this.c(BM, 'IsPaid')} = @ip, ${this.c(BM, 'UpdatedAt')} = @u WHERE [Id] = @i`, { p: sum, b: bal, ip: bal <= 0 ? 1 : 0, u: saved.updatedAt ?? localNow(), i: main.id });
            if (member.memberShipStatus === 5 && bal <= 0) {
              await tx.query(`UPDATE ${this.t(MEM)} SET ${this.c(MEM, 'MemberShipStatus')} = 1 WHERE [Id] = @i`, { i: member.id });
              activated = true;
            }
          }
        });
      } catch (e) { if (msg(e) === 'NOT_FOUND') return BaseResponse.badRequest('Partial payment not found for update.'); throw e; }
      const message = isUpdate ? 'Partial payment updated successfully.' : activated ? 'Payment added successfully. Account has been activated.' : 'Partial payment added successfully.';
      await this.audit.log(LogTable.Payment, { Payment: this.repo.toLog(P, saved) }, isUpdate ? 'Update' : 'Create', req.user.userId);
      return BaseResponse.success({ paymentId, message, isUpdate, memberActivated: activated }, message);
    } catch (e) { return BaseResponse.error('Failed to save partial payment: ' + msg(e)); }
  }

  @Act('delete') @Delete('partial-payment/delete/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      try {
        await this.db.tx('gymkhana', async (tx) => {
          const pay = (await tx.query(`SELECT ${this.repo.selectList(this.repo.desc(P))} FROM ${this.t(P)} WHERE [Id] = @i`, { i: id }))[0];
          if (!pay) throw new Error('PAYMENT_NOT_FOUND');
          const bill = (await tx.query(`SELECT [Id], ${this.c(BM, 'TotalBill')} AS totalBill FROM ${this.t(BM)} WHERE [Id] = @b`, { b: pay.billId }))[0];
          if (!bill) throw new Error('BILL_NOT_FOUND');
          const pds = await tx.query(`SELECT ${this.c(PD, 'FacilityCode')} AS facilityCode, ${this.c(PD, 'Amount')} AS amount FROM ${this.t(PD)} WHERE ${this.c(PD, 'PaymentId')} = @p`, { p: id });
          await this.rebuildDetails(tx, pay, pds);
          await this.repo.remove(PD, `${this.c(PD, 'PaymentId')} = @p`, { p: id }, tx);
          const sum = dec((await tx.query(`SELECT SUM(ISNULL(pd.${this.c(PD, 'Amount')}, 0)) AS s FROM ${this.t(PD)} pd JOIN ${this.t(P)} p ON pd.${this.c(PD, 'PaymentId')} = p.[Id] WHERE p.${this.c(P, 'BillId')} = @b AND p.[Id] <> @i`, { b: bill.Id, i: id }))[0]?.s);
          const bal = dec(bill.totalBill) - sum;
          await tx.query(`UPDATE ${this.t(BM)} SET ${this.c(BM, 'Payment')} = @p, ${this.c(BM, 'Balance')} = @b, ${this.c(BM, 'IsPaid')} = @ip WHERE [Id] = @i`, { p: sum, b: bal, ip: bal <= 0 ? 1 : 0, i: bill.Id });
          await this.repo.remove(P, '[Id] = @id', { id }, tx);
        });
      } catch (e) {
        if (msg(e) === 'PAYMENT_NOT_FOUND') return BaseResponse.badRequest('Partial payment not found.');
        if (msg(e) === 'BILL_NOT_FOUND') return BaseResponse.badRequest('Related bill not found.');
        throw e;
      }
      return BaseResponse.success('Partial payment deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete partial payment: ' + msg(e)); }
  }
}
