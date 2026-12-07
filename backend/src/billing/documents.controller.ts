import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService, type Tx } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow, parseWallClock } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, Public, Require, RightFor, type AuthUser } from '../auth/auth.decorators.js';
import { BD, BM, MEM, P } from './payments.controller.js';

const msg = (e: any) => String(e?.message ?? e);
const noContent = (m: string) => BaseResponse.fail(204, m);
const CNM = 'gymkhana.TblCreditNoteMaster', CND = 'gymkhana.TblCreditNoteDetail', IM = 'gymkhana.TblInvoiceMaster', ID = 'gymkhana.TblInvoiceDetail';
/** DateTime.UtcNow in the old code: the UTC clock as it was stored. */
const utcNow = () => new Date();
/** The old TblBillingMain entity carried an (empty) list of its payments. */
const billOut = (b: any) => (b ? { ...b, payments: [] } : b);

/**
 * Credit notes and invoices share one shape: a master row with detail rows, saved together.
 * `paged` filters deleted rows BEFORE paging (the old query paged first, so deleted rows used up page slots).
 */
abstract class DocBase {
  constructor(protected repo: EntityRepo, protected db: DbService, protected audit: AuditService) {}
  protected c(key: string, p: string) { return this.repo.col(key, p); }
  protected t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }

  protected async search(term: string, cardNo: boolean) {
    const f = (p: string) => `CHARINDEX(@s, ${this.c(MEM, p)}) > 0`;
    return this.repo.list(MEM, { where: [f('FullName'), f('MemberId'), cardNo ? f('MemberShipCardNo') : ''].filter(Boolean).join(' OR '), params: { s: term } });
  }

  protected async masters(masterKey: string, detailKey: string, o: { id?: number; memberId?: string; page?: number; pageSize?: number }) {
    const w = [`${this.c(masterKey, 'IsDelete')} = 0`], params: Record<string, unknown> = {};
    if (o.id != null) { w.push('[Id] = @id'); params.id = o.id; }
    if (o.memberId != null) { w.push(`${this.c(masterKey, 'MemberId')} = @m`); params.m = o.memberId; }
    const rows = await this.repo.list(masterKey, { where: w.join(' AND '), params, orderBy: o.page ? `${this.c(masterKey, 'UpdatedAt')} DESC, [Id]` : '[Id]' });
    const slice = o.page ? rows.slice((o.page - 1) * (o.pageSize ?? 0), (o.page - 1) * (o.pageSize ?? 0) + (o.pageSize ?? 0)) : rows;
    const out: { master: any; details: any[] }[] = [];
    for (const m of slice) out.push({ master: m, details: await this.repo.list(detailKey, { where: `${this.c(detailKey, 'InvoiceId')} = @i`, params: { i: m.id }, orderBy: '[Id]' }) });
    return out;
  }

  /** Saves a master with its detail rows in one transaction (insert, or update + diff of the details). Returns the saved master row. */
  protected async saveDoc(masterKey: string, detailKey: string, master: any, details: any[], fillDetail: (d: Record<string, unknown>, item: any) => void) {
    const mc = ci(master);
    const isUpdate = Number(mc.id) > 0;
    let saved: any;
    await this.db.tx('gymkhana', async (tx: Tx) => {
      if (isUpdate) {
        if (!(await this.repo.first(masterKey, '[Id] = @id', { id: Number(mc.id) }))) throw new Error('NOT_FOUND');
        saved = await this.repo.update(masterKey, '[Id] = @id', { id: Number(mc.id) }, master, {}, undefined, tx);
        const existing = await tx.query(`SELECT [Id] FROM ${this.t(detailKey)} WHERE ${this.c(detailKey, 'InvoiceId')} = @i`, { i: saved.id });
        const incoming = details.map((d) => Number(ci(d).id)).filter((x) => x > 0);
        for (const e of existing) if (!incoming.includes(e.Id)) await tx.query(`DELETE FROM ${this.t(detailKey)} WHERE [Id] = @i`, { i: e.Id });
        for (const item of details) {
          const ic = ci(item);
          if (Number(ic.id) > 0) {
            if (existing.some((e) => e.Id === Number(ic.id))) await this.repo.update(detailKey, '[Id] = @id', { id: Number(ic.id) }, item, {}, undefined, tx);
          } else { const f: Record<string, unknown> = { InvoiceId: saved.id }; fillDetail(f, ic); await this.repo.insert(detailKey, item, f, tx); }
        }
      } else {
        saved = await this.repo.insert(masterKey, master, { IsDelete: 0, ...(blank(mc.invoicedate) ? { InvoiceDate: utcNow() } : {}) }, tx);
        for (const item of details) { const f: Record<string, unknown> = { InvoiceId: saved.id }; fillDetail(f, ci(item)); await this.repo.insert(detailKey, item, f, tx); }
      }
    });
    return { saved, isUpdate };
  }

  protected logsAs(masterKey: string, detailKey: string, masterName: string, detailName: string, logs: any[]) {
    return logs.map((l) => {
      const d = ci(l.data);
      const det = d[detailName.toLowerCase()];
      return { tableId: l.tableId, action: l.action, performedAt: l.performedAt, data: {
        [masterName]: d[masterName.toLowerCase()] ? this.repo.fromLog(masterKey, d[masterName.toLowerCase()]) : null,
        [detailName]: Array.isArray(det) ? det.map((x: any) => this.repo.fromLog(detailKey, x)) : null } };
    });
  }
}

// ----------------------------------------------------------------------------------------------- credit notes
@RightFor('CREDIT_NOTE')
@Controller('api/CreditNote')
export class CreditNoteController extends DocBase {
  constructor(repo: EntityRepo, db: DbService, audit: AuditService) { super(repo, db, audit); }
  private dto = (x: { master: any; details: any[] }) => ({ creditNoteMaster: x.master, creditNoteDetails: x.details });

  @Act('view') @Get('search-member')
  async searchMember(@Query('searchTerm') term: string) {
    if (blank(term)) return BaseResponse.badRequest('Search term cannot be empty.');
    const l = await this.search(term, false);
    return l.length ? BaseResponse.success(l, 'Members found successfully.') : noContent('No members found matching the search term.');
  }

  @Act('view') @Get('get-all-credits')
  async all(@Query('page') page = '1', @Query('pageSize') pageSize = '30') {
    const list = await this.masters(CNM, CND, { page: Number(page) || 1, pageSize: Number(pageSize) || 0 });
    const total = await this.repo.count(CNM, `${this.c(CNM, 'IsDelete')} = 0`);
    return list.length ? BaseResponse.success({ totalCount: total, creditNotes: list.map(this.dto) }, 'Credit notes retrieved successfully.') : noContent('No credit notes found.');
  }

  @Act('view') @Get('get-credit-by-id')
  async byId(@Query('id') id: string) {
    if (!(Number(id) > 0)) return BaseResponse.badRequest('Invalid credit note ID.');
    const l = await this.masters(CNM, CND, { id: Number(id) });
    return l[0] ? BaseResponse.success(this.dto(l[0]), 'Credit note retrieved successfully.') : noContent('Credit note not found.');
  }

  @Act('view') @Get('get-credit-by-member')
  async byMember(@Query('memberId') memberId: string) {
    if (blank(memberId)) return BaseResponse.badRequest('Member ID cannot be empty.');
    const l = await this.masters(CNM, CND, { memberId });
    return l.length ? BaseResponse.success(l.map(this.dto), 'Credit notes retrieved successfully.') : noContent('No credit notes found for this member.');
  }

  @Act('view') @Get('get-credit-logs')
  async logs() {
    try {
      const l = await this.audit.getLogs(LogTable.CreditNote);
      return l.length ? BaseResponse.success(this.logsAs(CNM, CND, 'creditNoteMaster', 'creditNoteDetails', l), 'Credit note logs retrieved successfully.') : noContent('No logs found for this credit note.');
    } catch (e) { return BaseResponse.error('Error getting creditnote logs: ' + msg(e)); }
  }

  /** The old code searched the log for "Id":"<member id>" (a key that never holds a member id), so this finds entries only by accident. Kept as it was. */
  @Act('view') @Get('get-credit-logs-by-member')
  async logsByMember(@Query('memberId') memberId: string) {
    if (blank(memberId)) return BaseResponse.badRequest('Member ID cannot be empty.');
    try {
      const l = await this.audit.getLogs(LogTable.CreditNote, memberId);
      return l.length ? BaseResponse.success(this.logsAs(CNM, CND, 'creditNoteMaster', 'creditNoteDetails', l), 'Credit note logs retrieved successfully.') : noContent('No logs found for this member.');
    } catch (e) { return BaseResponse.error('Error getting creditnote logs: ' + msg(e)); }
  }

  @Act('create') @Post('create-credit') @HttpCode(200)
  async create(@Body() body: any, @Req() req: { user: AuthUser }) {
    const b = ci(body ?? {});
    if (!b.creditnotemaster || !Array.isArray(b.creditnotedetails) || !b.creditnotedetails.length) return BaseResponse.badRequest('Invalid credit note request.');
    try {
      const { saved, isUpdate } = await this.saveDoc(CNM, CND, b.creditnotemaster, b.creditnotedetails, () => undefined);
      const details = await this.repo.list(CND, { where: `${this.c(CND, 'InvoiceId')} = @i`, params: { i: saved.id }, orderBy: '[Id]' });
      await this.audit.log(LogTable.CreditNote, { CreditNoteMaster: this.repo.toLog(CNM, saved), CreditNoteDetails: details.map((d) => this.repo.toLog(CND, d)) }, isUpdate ? 'Update' : 'Create', req.user.userId);
      return BaseResponse.success({ creditNoteMaster: saved, creditNoteDetails: details }, 'Credit note saved successfully.');
    } catch (e) { return msg(e) === 'NOT_FOUND' ? BaseResponse.badRequest('Credit note not found for update.') : BaseResponse.error('Error saving credit note: ' + msg(e)); }
  }

  @Act('delete') @Delete('delete-credit')
  async remove(@Query('id') id: string, @Req() req: { user: AuthUser }) {
    if (!(Number(id) > 0)) return BaseResponse.badRequest('Invalid credit note ID.');
    const m = (await this.masters(CNM, CND, { id: Number(id) }))[0];
    if (!m) return noContent('Credit note not found.');
    const saved = await this.repo.update(CNM, '[Id] = @id', { id: Number(id) }, {}, { IsDelete: 1 }, ['IsDelete']);
    await this.audit.log(LogTable.CreditNote, { CreditNoteMaster: this.repo.toLog(CNM, saved), CreditNoteDetails: m.details.map((d) => this.repo.toLog(CND, d)) }, 'Delete', req.user.userId);
    const r = new BaseResponse<null>(); r.responseCode = 200; r.responseMessage = 'Credit note deleted successfully.';
    return r;
  }
}

// ----------------------------------------------------------------------------------------------- invoices and bills
@RightFor('INVOICE')
@Controller('api/Invoice')
export class InvoiceController extends DocBase {
  constructor(repo: EntityRepo, db: DbService, audit: AuditService) { super(repo, db, audit); }
  private dto = (x: { master: any; details: any[] }) => ({ invoiceMaster: x.master, tblInvoiceDetail: x.details });

  @Act('view') @Get('search-member')
  async searchMember(@Query('searchTerm') term: string) {
    if (blank(term)) return BaseResponse.badRequest('Search term cannot be empty.');
    const l = await this.search(term, true);
    return l.length ? BaseResponse.success(l, 'Members found successfully.') : noContent('No members found matching the search term.');
  }

  @Act('view') @Get('search-member-facilities')
  async searchFacilities(@Query('query') query: string, @Query('memberId') memberId: string) {
    if (blank(query)) return BaseResponse.badRequest('Search query is required.');
    const q = query.trim().toLowerCase(), F = 'gymkhana.TblMembersFacility', S = 'gymkhana.TblFacilitySegmentMaster';
    const rows = await this.db.query('gymkhana', `
      SELECT f.[Id] AS id, f.${this.c(F, 'FacilityCode')} AS facilityCode, m.${this.c(S, 'FacilityDescription')} AS facilityDescription, ISNULL(f.${this.c(F, 'CustomizeRate')}, 0) AS customizeRate,
             ISNULL(f.${this.c(F, 'IsActive')}, 0) AS isActive, 0 AS category, CAST(NULL AS nvarchar(10)) AS categoryName
      FROM ${this.t(F)} f JOIN ${this.t(S)} m ON f.${this.c(F, 'FacilityCode')} = m.${this.c(S, 'FacilityCode')}
      WHERE f.${this.c(F, 'IsActive')} = 1 AND f.${this.c(F, 'MemberId')} = @m AND (LOWER(f.${this.c(F, 'FacilityCode')}) LIKE @q OR LOWER(m.${this.c(S, 'FacilityDescription')}) LIKE @q)
      ORDER BY m.${this.c(S, 'FacilityDescription')}`, { m: memberId ?? null, q: `%${q}%` });
    return rows.length ? BaseResponse.success(rows) : noContent('No facilities matched your search.');
  }

  @Act('view') @Get('get-all-invoices')
  async all(@Query('page') page = '1', @Query('pageSize') pageSize = '30') {
    try {
      const list = await this.masters(IM, ID, { page: Number(page) || 1, pageSize: Number(pageSize) || 0 });
      const total = await this.repo.count(IM, `${this.c(IM, 'IsDelete')} = 0`);
      return list.length ? BaseResponse.success({ invoices: list.map(this.dto), totalCount: total }, 'Invoices retrieved successfully.') : noContent('No invoices found.');
    } catch (e) { return BaseResponse.error('Failed to retrieve invoices: ' + msg(e)); }
  }

  @Act('view') @Get('get-invoice-by-id')
  async byId(@Query('id') id: string) {
    if (!(Number(id) > 0)) return BaseResponse.badRequest('Invalid invoice ID.');
    try {
      const l = await this.masters(IM, ID, { id: Number(id) });
      return l[0] ? BaseResponse.success(this.dto(l[0]), 'Invoice retrieved successfully.') : noContent('Invoice not found.');
    } catch (e) { return BaseResponse.error('Failed to retrieve invoice: ' + msg(e)); }
  }

  @Require('SEARCH_MEMBER_BILL', 'view') @Get('search-member-bill-record')
  async billRecord(@Query('memberId') memberId: string, @Query('month') month: string, @Query('year') year: string) {
    if (blank(memberId)) return BaseResponse.badRequest('Member ID cannot be empty.');
    try {
      const m = Number(month), y = Number(year);
      if (!(m >= 1 && m <= 12 && y >= 1 && y <= 9999)) throw new Error('Year, Month, and Day parameters describe an un-representable DateTime.');
      const from = new Date(Date.UTC(y, m - 1, 1)), to = new Date(Date.UTC(y, m, 0));
      const bills = await this.repo.list(BM, { where: `${this.c(BM, 'MemberId')} = @m AND ${this.c(BM, 'BillingDate')} >= @f AND ${this.c(BM, 'BillingDate')} <= @t`, params: { m: memberId, f: from, t: to }, orderBy: '[Id]' });
      if (!bills.length) return noContent('No billing records found for this member in the specified month and year.');
      const out = [];
      for (const b of bills) out.push({ billingMain: billOut(b), billingDetails: await this.repo.list(BD, { where: `${this.c(BD, 'BillingId')} = @b`, params: { b: b.id }, orderBy: '[Id]' }) });
      return BaseResponse.success(out, 'Billing records retrieved successfully.');
    } catch (e) { return BaseResponse.error('Failed to retrieve billing records: ' + msg(e)); }
  }

  @Act('view') @Get('get-invoice-logs')
  async logs() {
    try {
      const l = await this.audit.getLogs(LogTable.InvoiceCharge);
      return l.length ? BaseResponse.success(this.logsAs(IM, ID, 'invoiceMaster', 'tblInvoiceDetail', l), 'Invoice logs retrieved successfully.') : noContent('No logs found for this invoice.');
    } catch (e) { return BaseResponse.error('Failed to retrieve invoice logs: ' + msg(e)); }
  }

  @Act('view') @Get('get-invoice-log-by-id')
  async logById(@Query('memberId') memberId: string) {
    try {
      if (blank(memberId)) return BaseResponse.error('Member ID cannot be empty.');
      const l = await this.audit.getLogs(LogTable.InvoiceCharge, memberId, 'MemberId');
      return l.length ? BaseResponse.success(this.logsAs(IM, ID, 'invoiceMaster', 'tblInvoiceDetail', l), 'Logs retrieved successfully.') : noContent('No logs found for this member.');
    } catch (e) { return BaseResponse.error('Failed to retrieve logs: ' + msg(e)); }
  }

  @Require('SEARCH_MEMBER_BILL', 'view') @Get('get-billing-logs')
  async billingLogs() {
    try {
      const l = await this.audit.getLogs(LogTable.InvoiceBill);
      return l.length ? BaseResponse.success(this.billLogs(l), 'Billing logs retrieved successfully.') : noContent('No billing logs found.');
    } catch (e) { return BaseResponse.error('Failed to retrieve billing logs: ' + msg(e)); }
  }

  @Require('SEARCH_MEMBER_BILL', 'view') @Get('get-billing-log-by-id')
  async billingLogById(@Query('memberId') memberId: string) {
    try {
      if (blank(memberId)) return BaseResponse.error('Member ID cannot be empty.');
      const l = await this.audit.getLogs(LogTable.InvoiceBill, memberId, 'MemberId');
      return l.length ? BaseResponse.success(this.billLogs(l), 'Billing logs retrieved successfully.') : noContent('No billing logs found for this member.');
    } catch (e) { return BaseResponse.error('Failed to retrieve billing logs: ' + msg(e)); }
  }
  private billLogs(l: any[]) { return this.logsAs(BM, BD, 'billingMain', 'billingDetails', l).map((x) => ({ ...x, data: { ...x.data, billingMain: billOut(x.data.billingMain) } })); }

  @Act('create') @Post('create-invoice') @HttpCode(200)
  async create(@Body() body: any, @Req() req: { user: AuthUser }) {
    const b = ci(body ?? {});
    if (!b.invoicemaster || !Array.isArray(b.tblinvoicedetail) || !b.tblinvoicedetail.length) return BaseResponse.badRequest('Invalid invoice request.');
    try {
      // a new detail row with no tax amount / discount gets 0, as before
      const { saved, isUpdate } = await this.saveDoc(IM, ID, b.invoicemaster, b.tblinvoicedetail, (f, item) => { if (item.taxamount == null) f.Taxamount = 0; if (item.discount == null) f.Discount = '0'; });
      const details = await this.repo.list(ID, { where: `${this.c(ID, 'InvoiceId')} = @i`, params: { i: saved.id }, orderBy: '[Id]' });
      await this.audit.log(LogTable.InvoiceCharge, { InvoiceMaster: this.repo.toLog(IM, saved), TblInvoiceDetail: details.map((d) => this.repo.toLog(ID, d)) }, isUpdate ? 'Update' : 'Create', req.user.userId);
      return BaseResponse.success({ invoiceMaster: saved, tblInvoiceDetail: details }, 'Invoice saved successfully.');
    } catch (e) { return msg(e) === 'NOT_FOUND' ? noContent('Invoice not found for update.') : BaseResponse.error('Error saving invoice: ' + msg(e)); }
  }

  @Act('create') @Post('add-bill') @HttpCode(200)
  async addBill(@Body() body: any, @Req() req: { user: AuthUser }) {
    const b = ci(body ?? {});
    if (!b.billingmain || !Array.isArray(b.billingdetails) || !b.billingdetails.length) return BaseResponse.badRequest('Invalid bill data supplied.');
    try {
      const mc = ci(b.billingmain);
      let main: any, rows: any[] = [];
      await this.db.tx('gymkhana', async (tx) => {
        main = await this.repo.insert(BM, b.billingmain, { ...(mc.openingbalance == null ? { OpeningBalance: 0 } : {}), ...(mc.paid == null ? { Paid: 0 } : {}), ...(mc.balance == null ? { Balance: 0 } : {}), ...(blank(mc.createdat) ? { CreatedAt: utcNow() } : {}) }, tx);
        for (const d of b.billingdetails) rows.push(await this.repo.insert(BD, d, { BillingId: main.id, OpeningBalance: main.openingBalance, CreatedBy: main.createdBy, CreatedAt: main.createdAt, UpdatedBy: main.updatedBy, UpdatedAt: main.updatedAt }, tx));
      });
      await this.audit.log(LogTable.InvoiceBill, { BillingMain: this.repo.toLog(BM, main), BillingDetails: rows.map((d) => this.repo.toLog(BD, d)) }, 'Create', req.user.userId);
      return BaseResponse.success('Bill added successfully.');
    } catch (e) { return BaseResponse.error('Error while saving bill: ' + msg(e)); }
  }

  @Act('delete') @Delete('delete-invoice/:id')
  async deleteInvoice(@Param('id', ParseIntPipe) id: number, @Req() req: { user: AuthUser }) {
    if (id <= 0) return BaseResponse.badRequest('Invalid invoice ID.');
    try {
      if (!(await this.repo.first(IM, '[Id] = @id', { id }))) return noContent('Invoice not found.');
      await this.db.tx('gymkhana', async (tx) => {
        await this.repo.update(IM, '[Id] = @id', { id }, {}, { IsDelete: 1 }, ['IsDelete'], tx);
        await this.repo.remove(ID, `${this.c(ID, 'InvoiceId')} = @i`, { i: id }, tx);
      });
      await this.audit.log(LogTable.InvoiceCharge, { InvoiceId: id }, 'Delete', req.user.userId);
      return BaseResponse.success('Invoice deleted successfully.');
    } catch (e) { return BaseResponse.error('Error deleting invoice: ' + msg(e)); }
  }

  @Require('SEARCH_MEMBER_BILL', 'delete') @Delete('delete-bill/:id')
  async deleteBill(@Param('id', ParseIntPipe) id: number, @Req() req: { user: AuthUser }) {
    if (id <= 0) return BaseResponse.badRequest('Invalid bill ID.');
    try {
      const bill = await this.repo.first(BM, '[Id] = @id', { id });
      if (!bill) return noContent('Bill not found.');
      if (bill.isPaid === 1 || Number(bill.paid ?? 0) > 0) return BaseResponse.fail(409, 'Cannot delete: Bill is already paid.');
      if (await this.repo.exists(P, `${this.c(P, 'BillId')} = @b`, { b: id })) return BaseResponse.fail(409, 'Cannot delete: Payments exist for this bill.');
      await this.db.tx('gymkhana', async (tx) => {
        await this.repo.remove(BD, `${this.c(BD, 'BillingId')} = @b`, { b: id }, tx);
        await this.repo.remove(BM, '[Id] = @id', { id }, tx);
      });
      await this.audit.log(LogTable.InvoiceBill, { BillingId: id }, 'Delete', req.user.userId);
      return BaseResponse.success('Bill deleted successfully.');
    } catch (e) { return BaseResponse.error('Error deleting bill: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------------------------------------- monthly bill steps
const BPS = 'gymkhana.BillProcessSetting', BPM = 'gymkhana.BillProcessMonthlyStatus';
@RightFor('FINAL_BILL')
@Controller('api/BillProcess')
export class BillProcessController {
  constructor(private repo: EntityRepo) {}
  private c(key: string, p: string) { return this.repo.col(key, p); }

  @Act('view') @Get('settings')
  async settings() {
    try { const l = await this.repo.list(BPS, { orderBy: this.c(BPS, 'StepOrder') }); return BaseResponse.success(l, `Settings loaded. Count: ${l.length}`); }
    catch (e) { return BaseResponse.error('Failed to load settings: ' + msg(e)); }
  }

  @Act('create') @Post('settings') @HttpCode(200)
  async create(@Body() body: any) {
    try {
      const b = ci(body ?? {});
      if (blank(b.stepname)) return BaseResponse.badRequest('StepName is required.');
      const name = String(b.stepname).trim();
      if (await this.repo.exists(BPS, `${this.c(BPS, 'StepName')} = @n`, { n: name })) return BaseResponse.badRequest('A setting with this name already exists.');
      const now = localNow();
      return BaseResponse.success(await this.repo.insert(BPS, {}, { StepName: name, StepOrder: Number(b.steporder) || 0, IsActive: b.isactive === undefined ? true : !!b.isactive, CreatedAt: now, UpdatedAt: now }), 'Setting created.');
    } catch (e) { return BaseResponse.error('Failed to create setting: ' + msg(e)); }
  }

  @Act('edit') @Put('settings/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      if (!(await this.repo.exists(BPS, '[Id] = @id', { id }))) return BaseResponse.badRequest('Setting not found.');
      const r = await this.repo.update(BPS, '[Id] = @id', { id }, {}, { IsActive: !!ci(body).isactive, UpdatedAt: localNow() }, ['IsActive', 'UpdatedAt']);
      return BaseResponse.success(r, 'Setting updated.');
    } catch (e) { return BaseResponse.error('Failed to update setting: ' + msg(e)); }
  }

  @Act('delete') @Delete('settings/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(BPS, '[Id] = @id', { id }))) return BaseResponse.badRequest('Setting not found.');
      await this.repo.remove(BPS, '[Id] = @id', { id });
      return BaseResponse.success('OK', 'Setting deleted.');
    } catch (e) { return BaseResponse.error('Failed to delete setting: ' + msg(e)); }
  }

  @Act('view') @Get('monthly-status')
  async monthly(@Query('month') month: string, @Query('year') year: string) {
    try {
      const m = Number(month) || 0, y = Number(year) || 0;
      if (m <= 0 || m > 12 || y <= 0) return BaseResponse.badRequest('Valid month and year are required.');
      const settings = await this.repo.list(BPS, { where: `${this.c(BPS, 'IsActive')} = 1`, orderBy: this.c(BPS, 'StepOrder') });
      const sts = await this.repo.list(BPM, { where: `${this.c(BPM, 'BillingMonth')} = @m AND ${this.c(BPM, 'BillingYear')} = @y`, params: { m, y } });
      const list = settings.map((s: any) => { const x = sts.find((z: any) => z.settingId === s.id); return { settingId: s.id, stepName: s.stepName, stepOrder: s.stepOrder, isActive: s.isActive, isDone: x?.isDone ?? false, doneAt: x?.doneAt ?? null, doneBy: x?.doneBy ?? null }; });
      return BaseResponse.success(list, `Status loaded. Done: ${list.filter((x) => x.isDone).length}, Pending: ${list.filter((x) => !x.isDone).length}`);
    } catch (e) { return BaseResponse.error('Failed to load monthly status: ' + msg(e)); }
  }

  @Act('edit') @Post('mark-step') @HttpCode(200)
  async mark(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body);
      const sid = Number(b.settingid) || 0, m = Number(b.billingmonth) || 0, y = Number(b.billingyear) || 0;
      if (sid <= 0) return BaseResponse.badRequest('SettingId is required.');
      if (m <= 0 || m > 12 || y <= 0) return BaseResponse.badRequest('Valid month and year are required.');
      if (!(await this.repo.exists(BPS, `[Id] = @i AND ${this.c(BPS, 'IsActive')} = 1`, { i: sid }))) return BaseResponse.badRequest('Setting not found or inactive.');
      const now = localNow(), done = !!b.isdone;
      const ex = await this.repo.first(BPM, `${this.c(BPM, 'SettingId')} = @s AND ${this.c(BPM, 'BillingMonth')} = @m AND ${this.c(BPM, 'BillingYear')} = @y`, { s: sid, m, y });
      const f = { IsDone: done, DoneAt: done ? now : null, DoneBy: b.doneby == null ? null : Number(b.doneby), UpdatedAt: now };
      const row = ex ? await this.repo.update(BPM, '[Id] = @id', { id: ex.id }, {}, f, Object.keys(f)) : await this.repo.insert(BPM, {}, { SettingId: sid, BillingMonth: m, BillingYear: y, CreatedAt: now, ...f });
      return BaseResponse.success(row, done ? 'Step marked as done.' : 'Step marked as pending.');
    } catch (e) { return BaseResponse.error('Failed to update step: ' + msg(e)); }
  }

  @Act('view') @Get('yearly-overview')
  async yearly(@Query('year') year: string) {
    try {
      const y = Number(year) || 0;
      if (y <= 0) return BaseResponse.badRequest('Year is required.');
      const settings = await this.repo.list(BPS, { where: `${this.c(BPS, 'IsActive')} = 1`, orderBy: this.c(BPS, 'StepOrder') });
      const all = await this.repo.list(BPM, { where: `${this.c(BPM, 'BillingYear')} = @y`, params: { y } });
      const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const out = [];
      for (let month = 1; month <= 12; month++) {
        const steps = settings.map((s: any) => { const x = all.find((z: any) => z.settingId === s.id && z.billingMonth === month); return { stepName: s.stepName, isDone: x?.isDone ?? false, doneAt: x?.doneAt ?? null, doneBy: x?.doneBy ?? null }; });
        out.push({ month, monthName: MONTHS[month - 1], steps, allDone: steps.every((x) => x.isDone), doneCount: steps.filter((x) => x.isDone).length, pendingCount: steps.filter((x) => !x.isDone).length });
      }
      return BaseResponse.success(out, `Yearly overview for ${y} loaded.`);
    } catch (e) { return BaseResponse.error('Failed to load yearly overview: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------------------------------------- payment slips
const PSS = 'gymkhana.PaymentSlipSubmission';
const slipRow = (s: any, m?: any) => ({ id: s.id, memberId: s.memberId, memberName: m?.fullName ?? null, phone: m?.phone ?? null, depositDate: s.depositDate, amount: s.amount ?? 0, slipPhoto: s.slipPhoto, remarks: s.remarks, status: s.status, adminRemarks: s.adminRemarks, reviewedBy: s.reviewedBy ?? null, reviewedAt: s.reviewedAt ?? null, createdAt: s.createdAt });
const SLIP_STATUS = ['Pending', 'Posted', 'Rejected'];

@Controller('api/PaymentSlips')
export class PaymentSlipsController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private c(key: string, p: string) { return this.repo.col(key, p); }

  /** Member app: send a slip. */
  @Public() @Post('submit') @HttpCode(200)
  async submit(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body);
      if (blank(b.memberid)) return BaseResponse.badRequest('MemberId is required.');
      if (blank(b.slipphoto)) return BaseResponse.badRequest('SlipPhoto is required.');
      const mid = String(b.memberid).trim();
      if (!(await this.repo.exists(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: mid }))) return BaseResponse.badRequest('Member not found.');
      const now = localNow(), dd = parseWallClock(b.depositdate);
      const row = await this.repo.insert(PSS, {}, { MemberId: mid, DepositDate: dd, Amount: b.amount == null ? null : Number(b.amount), SlipPhoto: String(b.slipphoto).trim(), Remarks: b.remarks == null ? null : String(b.remarks).trim(), Status: 0, AdminRemarks: null, ReviewedBy: null, ReviewedAt: null, CreatedAt: now, UpdatedAt: now });
      return BaseResponse.success(row, 'Slip submitted successfully.');
    } catch (e) { return BaseResponse.error('Failed to submit slip: ' + msg(e)); }
  }

  /** Member app: my slips. */
  @Public() @Get('my-slips')
  async mine(@Query('memberId') memberId: string) {
    try {
      if (blank(memberId)) return BaseResponse.badRequest('MemberId is required.');
      const l = await this.repo.list(PSS, { where: `${this.c(PSS, 'MemberId')} = @m`, params: { m: memberId.trim() }, orderBy: `${this.c(PSS, 'CreatedAt')} DESC` });
      return BaseResponse.success(l.map((s: any) => slipRow(s)), `Slips loaded. Count: ${l.length}`);
    } catch (e) { return BaseResponse.error('Failed to load slips: ' + msg(e)); }
  }

  @Require('UNPOSTED_SLIPS', 'view') @Get('admin/list')
  async adminList(@Query('status') status?: string, @Query('memberId') memberId?: string, @Query('fromDate') fromDate?: string, @Query('toDate') toDate?: string) {
    try {
      const w: string[] = [], p: Record<string, unknown> = {};
      if (!blank(status)) { const n = /^\d+$/.test(status!) ? Number(status) : SLIP_STATUS.indexOf(status!); w.push(`s.${this.c(PSS, 'Status')} = @st`); p.st = n; }
      if (!blank(memberId)) { w.push(`s.${this.c(PSS, 'MemberId')} = @m`); p.m = memberId!.trim(); }
      const fd = parseWallClock(fromDate), td = parseWallClock(toDate);
      if (fd) { w.push(`s.${this.c(PSS, 'CreatedAt')} >= @fd`); p.fd = new Date(Date.UTC(fd.getUTCFullYear(), fd.getUTCMonth(), fd.getUTCDate())); }
      if (td) { w.push(`s.${this.c(PSS, 'CreatedAt')} < @td`); p.td = new Date(Date.UTC(td.getUTCFullYear(), td.getUTCMonth(), td.getUTCDate() + 1)); }
      const rows = await this.db.query('gymkhana', `SELECT ${this.repo.selectList(this.repo.desc(PSS), 's')}, m.${this.c(MEM, 'FullName')} AS __name, m.${this.c(MEM, 'Phone')} AS __phone FROM dbo.[${this.repo.desc(PSS).table}] s LEFT JOIN dbo.[${this.repo.desc(MEM).table}] m ON s.${this.c(PSS, 'MemberId')} = m.${this.c(MEM, 'MemberId')} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY s.${this.c(PSS, 'CreatedAt')} DESC`, p);
      const list = rows.map((r: any) => slipRow(r, { fullName: r.__name, phone: r.__phone }));
      const n = (s: number) => list.filter((x) => x.status === s).length;
      return BaseResponse.success(list, `Total: ${list.length}, Pending: ${n(0)}, Posted: ${n(1)}, Rejected: ${n(2)}`);
    } catch (e) { return BaseResponse.error('Failed to load slips: ' + msg(e)); }
  }

  @Require('UNPOSTED_SLIPS', 'view') @Get('admin/summary')
  async summary() {
    try {
      const n = async (s: number) => this.repo.count(PSS, `${this.c(PSS, 'Status')} = ${s}`);
      const [p, a, r] = [await n(0), await n(1), await n(2)];
      return BaseResponse.success({ pending: p, posted: a, rejected: r, total: p + a + r }, 'Summary loaded.');
    } catch (e) { return BaseResponse.error('Failed: ' + msg(e)); }
  }

  @Require('UNPOSTED_SLIPS', 'view') @Get('admin/:id')
  async adminGet(@Param('id', ParseIntPipe) id: number) {
    try {
      const s = await this.repo.first(PSS, '[Id] = @id', { id });
      if (!s) return BaseResponse.badRequest('Slip not found.');
      const m = await this.repo.first(MEM, `${this.c(MEM, 'MemberId')} = @m`, { m: s.memberId });
      return BaseResponse.success(slipRow(s, m), 'Slip loaded.');
    } catch (e) { return BaseResponse.error('Failed to load slip: ' + msg(e)); }
  }

  @Require('UNPOSTED_SLIPS', 'edit') @Post('admin-review') @HttpCode(200)
  async review(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body);
      const e = await this.repo.first(PSS, '[Id] = @id', { id: Number(b.id) || 0 });
      if (!e) return BaseResponse.badRequest('Slip not found.');
      if (e.status !== 0) return BaseResponse.badRequest(`Slip already ${SLIP_STATUS[e.status] ?? e.status}.`);
      const st = typeof b.status === 'string' && !/^\d+$/.test(b.status) ? SLIP_STATUS.indexOf(b.status) : Number(b.status);
      if (st === 2 && blank(b.adminremarks)) return BaseResponse.badRequest('Remarks required when rejecting.');
      const now = localNow();
      const row = await this.repo.update(PSS, '[Id] = @id', { id: e.id }, {}, { Status: st, AdminRemarks: b.adminremarks == null ? null : String(b.adminremarks).trim(), ReviewedBy: b.reviewedby == null ? null : Number(b.reviewedby), ReviewedAt: now, UpdatedAt: now }, ['Status', 'AdminRemarks', 'ReviewedBy', 'ReviewedAt', 'UpdatedAt']);
      return BaseResponse.success(row, 'Slip ' + (st === 1 ? 'posted' : 'rejected') + '.');
    } catch (e) { return BaseResponse.error('Failed to review slip: ' + msg(e)); }
  }
}
