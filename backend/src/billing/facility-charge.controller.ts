import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import * as XLSX from 'xlsx';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, parseWallClock } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, RightFor, type AuthUser } from '../auth/auth.decorators.js';

const msg = (e: any) => String(e?.message ?? e);
const noContent = (m: string) => BaseResponse.fail(204, m);
const IM = 'gymkhana.TblInvoiceMaster', ID = 'gymkhana.TblInvoiceDetail', MEM = 'gymkhana.TblMember';
const utcNow = () => new Date();
const dec = (v: unknown) => Number(v ?? 0) || 0;
/** C# Convert.ToInt32(string): digits only, otherwise the same error text. */
const toInt32 = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Math.trunc(v);
  const s = String(v).trim();
  if (!/^[+-]?\d+$/.test(s)) throw new Error('Input string was not in a correct format.');
  return Number(s);
};
const upload = () => FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

/** First sheet of an .xls / .xlsx file, rows as arrays of text (what ExcelDataReader's DataTable gave). */
function readSheet(buf: Buffer): (string | null)[][] {
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  return rows.map((r) => r.map((c) => (c === null || c === undefined ? null : String(c))));
}
/** decimal.TryParse */
const tryDecimal = (s: string | null | undefined): number | null => { if (s == null) return null; const t = s.trim(); return /^[+-]?(\d+(,\d{3})*|\d*)(\.\d+)?$/.test(t) && /\d/.test(t) ? Number(t.replace(/,/g, '')) : null; };

@RightFor('FACILITY_CHARGE')
@Controller('api/FacilityCharge')
export class FacilityChargeController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService) {}
  private c(key: string, p: string) { return this.repo.col(key, p); }
  private t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }

  @Act('view') @Get('get-all-invoices')
  async all(@Query('page') page = '1', @Query('pageSize') pageSize = '30') {
    try {
      const p = Number(page) || 1, ps = Number(pageSize) || 0;
      const rows = await this.db.query('gymkhana', `
        SELECT inv.[Id] AS id, inv.${this.c(IM, 'MemberId')} AS memberId, CASE WHEN mem.[Id] IS NOT NULL THEN mem.${this.c(MEM, 'FullName')} ELSE 'Unknown' END AS memberName,
               inv.${this.c(IM, 'InvoiceDate')} AS invoiceDate, inv.${this.c(IM, 'SubTotalAmount')} AS subTotalAmount, inv.${this.c(IM, 'TaxPercentage')} AS taxPercentage, inv.${this.c(IM, 'TaxAmount')} AS taxAmount,
               inv.${this.c(IM, 'DiscountPercentage')} AS discountPercentage,
               (SELECT TOP 1 d.${this.c(ID, 'NetRate')} FROM ${this.t(ID)} d WHERE d.${this.c(ID, 'InvoiceId')} = inv.[Id]) AS netRate,
               inv.${this.c(IM, 'Remarks')} AS remarks, inv.${this.c(IM, 'RowAddUser')} AS rowAddUser
        FROM ${this.t(IM)} inv LEFT JOIN ${this.t(MEM)} mem ON inv.${this.c(IM, 'MemberId')} = mem.${this.c(MEM, 'MemberId')}
        WHERE inv.${this.c(IM, 'IsDelete')} = 0 ORDER BY inv.[Id] DESC OFFSET @o ROWS FETCH NEXT @n ROWS ONLY`, { o: Math.max(0, (p - 1) * ps), n: ps });
      const total = await this.repo.count(IM, `${this.c(IM, 'IsDelete')} = 0`);
      return BaseResponse.success({ totalRecords: total, data: rows }, 'Invoices retrieved successfully.');
    } catch (e) { return BaseResponse.error('Failed to retrieve invoices: ' + msg(e)); }
  }

  @Act('view') @Get('get-invoice/:id')
  async one(@Param('id', ParseIntPipe) id: number) {
    try {
      const master = await this.repo.first(IM, '[Id] = @id', { id });
      if (!master) return noContent('Invoice not found.');
      const d = await this.repo.list(ID, { where: `${this.c(ID, 'InvoiceId')} = @i`, params: { i: id }, orderBy: '[Id]' });
      return BaseResponse.success({ invoiceMaster: master, tblInvoiceDetail: d }, 'Invoice data loaded successfully.');
    } catch (e) { return BaseResponse.error('Failed to load invoice for editing: ' + msg(e)); }
  }

  /** Log entries come back typed as an (empty) log row, like the old call. */
  private emptyLogs(l: any[]) { return l.map((x) => ({ tableId: x.tableId, action: x.action, performedAt: x.performedAt, data: { id: 0, tableId: null, logDescription: null } })); }

  @Act('view') @Get('get-invoice-logs')
  async logs() {
    try { const l = await this.audit.getLogs(LogTable.InvoiceCharge); return l.length ? BaseResponse.success(this.emptyLogs(l), 'Invoice logs retrieved successfully.') : noContent('No logs found for this invoice.'); }
    catch (e) { return BaseResponse.error('Failed to retrieve invoice logs: ' + msg(e)); }
  }

  @Act('view') @Get('get-invoice-log-by-id')
  async logById(@Query('memberId') memberId: string) {
    try {
      if (blank(memberId)) return BaseResponse.error('Member ID cannot be empty.');
      const l = await this.audit.getLogs(LogTable.InvoiceCharge, memberId, 'MemberId');
      return l.length ? BaseResponse.success(this.emptyLogs(l), 'Logs retrieved successfully.') : noContent('No logs found for this member.');
    } catch (e) { return BaseResponse.error('Failed to retrieve logs: ' + msg(e)); }
  }

  @Act('view') @Get('members-by-facility-member-type')
  async members(@Query('facilityCode') _f: string, @Query('memberTypeId') memberTypeId: string) {
    try {
      const rows = await this.db.query('gymkhana', `SELECT ${this.c(MEM, 'MemberId')} AS memberId, ${this.c(MEM, 'FullName')} AS fullName FROM ${this.t(MEM)} WHERE ${this.c(MEM, 'MemberType')} = @t`, { t: memberTypeId ?? null });
      return rows.length ? BaseResponse.success(rows, 'Members fetched successfully.') : noContent('No members found for the specified facility and member type.');
    } catch (e) { return BaseResponse.error('Error fetching members: ' + msg(e)); }
  }

  @Act('create') @Post('apply-facility-charges') @HttpCode(200)
  async apply(@Body() body: any) {
    try {
      const b = ci(body ?? {});
      const charges: any[] = Array.isArray(b.membercharges) ? b.membercharges : [];
      if (!charges.length) return BaseResponse.badRequest('No member charges provided.');
      if (!b.invoicemaster) return BaseResponse.badRequest('InvoiceMaster is required.');
      if (!b.tblinvoicedetail) return BaseResponse.badRequest('InvoiceDetail is required.');
      const m = ci(b.invoicemaster), d = ci(b.tblinvoicedetail);
      let n = 0;
      await this.db.tx('gymkhana', async (tx) => {
        for (const raw of charges) {
          const mc = ci(raw), rate = dec(mc.rate);
          const inv = await this.repo.insert(IM, {}, { InvoiceDate: parseWallClock(m.invoicedate) ?? utcNow(), MemberId: mc.memberid ?? null, AdvanceAmount: rate, BalanceAmount: rate, SubTotalAmount: rate, DiscountPercentage: dec(m.discountpercentage), TaxPercentage: dec(m.taxpercentage), OtherCharges: dec(m.othercharges), InvoiceAmount: rate, PaymentMode: m.paymentmode ?? 'Credit', IsDelete: 0, RowAddUser: m.rowadduser ?? null, CreatedAt: parseWallClock(m.createdat), UpdatedAt: parseWallClock(m.updatedat), PaymentType: m.paymenttype ?? null, Remarks: m.remarks ?? null, TaxAmount: null }, tx);
          await this.repo.insert(ID, {}, { InvoiceId: inv.id, FacilityCode: d.facilitycode ?? null, Qty: d.qty == null ? null : Number(d.qty), Rate: rate, TaxPercentage: dec(d.taxpercentage), Taxamount: dec(d.taxamount), DiscountedRate: dec(d.discountedrate), Discount: d.discount ?? '0', NetRate: rate, Amount: rate, Remarks: mc.memberremarks ?? null, RowAddUser: toInt32(d.rowadduser), CreatedAt: parseWallClock(d.createdat), UpdatedAt: parseWallClock(d.updatedat) }, tx);
          n++;
        }
      });
      return BaseResponse.success(`Facility charges applied successfully. Members processed: ${n}`);
    } catch (e) { return BaseResponse.error('Error applying facility charges: ' + msg(e)); }
  }

  @Act('edit') @Put('update-invoice')
  async update(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const b = ci(body ?? {});
      if (!b.invoicemaster) return BaseResponse.badRequest('InvoiceMaster is required.');
      const id = Number(ci(b.invoicemaster).id) || 0;
      if (id <= 0) return BaseResponse.badRequest('Invoice ID is required.');
      const items: any[] = Array.isArray(b.tblinvoicedetail) ? b.tblinvoicedetail : [];
      try {
        await this.db.tx('gymkhana', async (tx) => {
          if (!(await this.repo.first(IM, '[Id] = @id', { id }))) throw new Error('INVOICE_NOT_FOUND');
          await this.repo.update(IM, '[Id] = @id', { id }, b.invoicemaster, {}, undefined, tx);
          await this.repo.remove(ID, `${this.c(ID, 'InvoiceId')} = @i`, { i: id }, tx);
          for (const it of items) await this.repo.insert(ID, it, { InvoiceId: id }, tx);
        });
      } catch (e) { if (msg(e) === 'INVOICE_NOT_FOUND') return BaseResponse.badRequest('Invoice not found for update.'); throw e; }
      await this.audit.log(LogTable.InvoiceCharge, { InvoiceMaster: b.invoicemaster, InvoiceDetails: items }, 'Update Invoice', req.user.userId);
      return BaseResponse.success('Invoice updated successfully.');
    } catch (e) { return BaseResponse.error('Error while updating invoice: ' + msg(e)); }
  }

  @Act('view') @Post('preview-excel') @HttpCode(200) @UseInterceptors(upload())
  async preview(@UploadedFile() file: Express.Multer.File) {
    try {
      if (!file || !file.size) return BaseResponse.error('No Excel file uploaded.');
      const rows = readSheet(file.buffer), out: any[] = [];
      const t = (v: string | null | undefined) => (v == null ? null : v.trim());
      for (let i = 1; i < rows.length; i++) {
        const [id, name, rate, remarks] = [t(rows[i][0]), t(rows[i][1]), t(rows[i][2]), t(rows[i][3])];
        const r = tryDecimal(rate);
        if (id && r !== null) out.push({ memberId: id, fullName: name, rate: r, remarks });
      }
      return out.length ? BaseResponse.success(out, 'Excel preview loaded successfully.') : noContent('No valid rows found.');
    } catch (e) { return BaseResponse.error('Excel preview failed: ' + msg(e)); }
  }

  @Act('create') @Post('charge-from-excel') @HttpCode(200) @UseInterceptors(upload())
  async importExcel(@UploadedFile() file: Express.Multer.File, @Query('facilityCode') qf?: string, @Query('invoiceDate') qd?: string, @Query('rowAddUser') qu?: string, @Body() body?: any) {
    try {
      if (!file || !file.size) return BaseResponse.error('No file uploaded.');
      const facilityCode = qf ?? body?.facilityCode, invoiceDate = parseWallClock(qd ?? body?.invoiceDate), rowAddUser = qu ?? body?.rowAddUser;
      const user = blank(rowAddUser) ? 'excelImport' : String(rowAddUser);
      const rows = readSheet(file.buffer), list: { id: string; rate: number; remarks: string | null }[] = [];
      for (let i = 1; i < rows.length; i++) {
        const r = tryDecimal(rows[i][2]);
        if (r !== null && rows[i][0]) list.push({ id: rows[i][0]!, rate: r, remarks: rows[i][3] });
      }
      if (!list.length) return BaseResponse.error('No valid data found in Excel.');
      await this.db.tx('gymkhana', async (tx) => {
        for (const row of list) {
          const inv = await this.repo.insert(IM, {}, { InvoiceDate: invoiceDate, MemberId: row.id, AdvanceAmount: row.rate, BalanceAmount: row.rate, SubTotalAmount: row.rate, DiscountPercentage: 0, TaxPercentage: 0, OtherCharges: 0, InvoiceAmount: row.rate, PaymentMode: 'Credit', CreatedAt: utcNow(), UpdatedAt: utcNow(), RowAddUser: user, IsDelete: 0, Remarks: row.remarks }, tx);
          await this.repo.insert(ID, {}, { InvoiceId: inv.id, FacilityCode: facilityCode ?? null, Qty: 1, Rate: row.rate, NetRate: row.rate, Amount: row.rate, Discount: '0', DiscountedRate: 0, TaxPercentage: 0, Taxamount: 0, Remarks: row.remarks, RowAddUser: toInt32(user), CreatedAt: utcNow(), UpdatedAt: utcNow() }, tx);
        }
      });
      return BaseResponse.success('Excel imported and facility charges applied successfully.');
    } catch (e) { return BaseResponse.error('Excel import failed: ' + msg(e)); }
  }

  @Act('delete') @Delete('delete-invoice/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (id <= 0) return BaseResponse.badRequest('Invoice ID is required.');
      try {
        await this.db.tx('gymkhana', async (tx) => {
          if (!(await this.repo.first(IM, `[Id] = @id AND ${this.c(IM, 'IsDelete')} = 0`, { id }))) throw new Error('INVOICE_NOT_FOUND');
          await this.repo.update(IM, '[Id] = @id', { id }, {}, { IsDelete: 1 }, ['IsDelete'], tx);
          await this.repo.remove(ID, `${this.c(ID, 'InvoiceId')} = @i`, { i: id }, tx);
        });
      } catch (e) { if (msg(e) === 'INVOICE_NOT_FOUND') return BaseResponse.badRequest('Invoice not found or already deleted.'); throw e; }
      return BaseResponse.success('Invoice deleted successfully.');
    } catch (e) { return BaseResponse.error('Error deleting invoice: ' + msg(e)); }
  }
}
