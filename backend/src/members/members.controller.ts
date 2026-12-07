import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, ddMMyyyy, hhmmTt, localNow, parseWallClock } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, LoggedIn, Require, RightFor, type AuthUser } from '../auth/auth.decorators.js';
import { PermissionService } from '../auth/permission.service.js';
import { deleteStoredFile } from '../common/files.js';

const msg = (e: any) => String(e?.message ?? e);
const noContent = (m = 'No content found') => BaseResponse.fail(204, m);
const CATEGORY = ['', 'Games', 'Festivals', 'Charges', 'Gym', 'Others']; // FacilityCategory enum: Games = 1 ...
const categoryName = (c: number) => CATEGORY[c] || 'Unknown';

export const M = 'gymkhana.TblMember', BANK = 'gymkhana.TblBankDetail', ASSOC = 'gymkhana.TblMembersAssociate', DOC = 'gymkhana.MemberDocument', FAC = 'gymkhana.TblMembersFacility';

/** Entity as stored for the audit trail (PascalCase, like the old LogService wrote it). */
export const logRows = (repo: EntityRepo, key: string, rows: any[]) => rows.map((r) => repo.toLog(key, r));

@RightFor('REGISTERATION')
@Controller('api/RegisterMembers')
export class RegisterMembersController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService, private perms: PermissionService) {}

  private t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }
  private c(key: string, p: string) { return this.repo.col(key, p); }

  // ------------------------------------------------------------------ lists
  /** Member search used by many screens (billing, payments, status updates): any signed-in user. */
  @LoggedIn() @Get('get-all-members')
  async getAllMembers(@Query('search') search?: string) {
    try {
      const mt = 'gymkhana.MemberType';
      const s = search?.trim();
      const rows = await this.db.query('gymkhana', `
        SELECT m.[Id] AS id, m.${this.c(M, 'MemberId')} AS memberId,
               CASE WHEN mt.${this.c(mt, 'MemberId')} IS NOT NULL THEN mt.${this.c(mt, 'MemberDescription')} ELSE m.${this.c(M, 'MemberType')} END AS memberType,
               m.${this.c(M, 'FullName')} AS fullName, m.${this.c(M, 'DateOfBirth')} AS dateOfBirth, m.${this.c(M, 'JoiningDate')} AS joiningDate,
               m.${this.c(M, 'Age')} AS age, m.${this.c(M, 'IsManual')} AS isManual, m.${this.c(M, 'IsFamilyBase')} AS isFamilyBase, m.${this.c(M, 'MemberShipAmount')} AS memberShipAmount
        FROM ${this.t(M)} m LEFT JOIN ${this.t(mt)} mt ON m.${this.c(M, 'MemberType')} = mt.${this.c(mt, 'MemberId')}
        ${s ? `WHERE CHARINDEX(@s, m.${this.c(M, 'FullName')}) > 0 OR CHARINDEX(@s, m.${this.c(M, 'MemberId')}) > 0` : ''}
        ORDER BY m.${this.c(M, 'UpdatedAt')} DESC`, s ? { s } : {});
      return rows.length ? BaseResponse.success(rows, `Members loaded successfully. Count: ${rows.length}`) : noContent();
    } catch (e) { return BaseResponse.error('Failed to fetch members: ' + msg(e)); }
  }

  @Act('view') @Get('get-members')
  async getMembersPaged(@Query('page') page = '1', @Query('pageSize') pageSize = '25') {
    try {
      const p = Math.max(1, Math.trunc(Number(page)) || 1), ps = Math.max(0, Math.trunc(Number(pageSize)) || 0);
      const rows = await this.db.query('gymkhana', `
        SELECT m.[Id] AS id, m.${this.c(M, 'MemberId')} AS memberId, m.${this.c(M, 'MemberType')} AS memberType, m.${this.c(M, 'FullName')} AS fullName,
               m.${this.c(M, 'DateOfBirth')} AS dateOfBirth, m.${this.c(M, 'JoiningDate')} AS joiningDate, m.${this.c(M, 'Age')} AS age,
               m.${this.c(M, 'IsManual')} AS isManual, m.${this.c(M, 'IsFamilyBase')} AS isFamilyBase, m.${this.c(M, 'MemberShipAmount')} AS memberShipAmount
        FROM ${this.t(M)} m ORDER BY m.${this.c(M, 'CreatedAt')} DESC, m.[Id] DESC OFFSET @o ROWS FETCH NEXT @n ROWS ONLY`, { o: (p - 1) * ps, n: ps });
      return BaseResponse.success(rows);
    } catch (e) { return BaseResponse.error('Failed to fetch members: ' + msg(e)); }
  }

  /** Status history that was written to the audit log (TableId 6), newest first. */
  private async statusLogsFromAudit(memberId: string) {
    const rows = await this.db.query('gymkhana', 'SELECT LogDescription FROM TblLogs WHERE TableId = 6 AND LogDescription LIKE @n ORDER BY Id DESC', { n: `%"MemberId":"${memberId.replace(/[%_[]/g, '[$&]')}"%` });
    return rows.map((r) => {
      const j = JSON.parse(r.LogDescription);
      const d = j?.Data ?? j;
      const st = Number.parseInt(String(d?.MembershipStatus ?? ''), 10);
      const when = parseWallClock(d?.ModifiedAt);
      return { status: Number.isNaN(st) ? 0 : st, date: when ? ddMMyyyy(when) : '', time: when ? hhmmTt(when) : '', user: d?.ModifiedBy ?? 'Admin' };
    });
  }

  @Act('view') @Get('get-member/:id')
  async getMemberById(@Param('id', ParseIntPipe) id: number) {
    try {
      const member = await this.repo.first(M, '[Id] = @id', { id });
      if (!member) return BaseResponse.notFound('Member not found.');
      const memberId = member.memberId;
      const bankDetails = await this.repo.list(BANK, { where: `${this.c(BANK, 'MemberId')} = @m`, params: { m: memberId } });
      const associates = await this.repo.list(ASSOC, { where: `${this.c(ASSOC, 'MemberId')} = @m AND ${this.c(ASSOC, 'IsDelete')} = 0`, params: { m: memberId } });
      const documents = await this.repo.list(DOC, { where: `${this.c(DOC, 'MemberId')} = @m`, params: { m: memberId } });
      const sm = 'gymkhana.TblFacilitySegmentMaster';
      const facilities = await this.db.query('gymkhana', `
        SELECT f.[Id] AS id, f.${this.c(FAC, 'FacilityCode')} AS facilityCode, m.${this.c(sm, 'FacilityDescription')} AS facilityDescription,
               ISNULL(f.${this.c(FAC, 'CustomizeRate')}, 0) AS customizeRate, ISNULL(f.${this.c(FAC, 'IsActive')}, 0) AS isActive, 0 AS category, CAST(NULL AS nvarchar(10)) AS categoryName
        FROM ${this.t(FAC)} f JOIN ${this.t(sm)} m ON f.${this.c(FAC, 'FacilityCode')} = m.${this.c(sm, 'FacilityCode')}
        WHERE f.${this.c(FAC, 'MemberId')} = @m AND f.${this.c(FAC, 'IsActive')} = 1`, { m: memberId });
      let membershipLogs: any[];
      try { membershipLogs = await this.statusLogsFromAudit(memberId); }
      catch (e) { return BaseResponse.error('Membership log parsing failed: ' + msg(e)); }
      return BaseResponse.success({ member, bankDetails, associates, documents, facilities, membershipLogs });
    } catch (e) { return BaseResponse.error('Something went wrong: ' + msg(e)); }
  }

  // ------------------------------------------------------------------ lookups used by the registration screens
  @LoggedIn() @Get('get-member-type')
  async getMemberTypes() {
    try { const l = await this.repo.list('gymkhana.MemberType'); return l.length ? BaseResponse.success(l) : noContent(); } catch (e) { return BaseResponse.error(msg(e)); }
  }

  @LoggedIn() @Get('get-cities')
  async getCities() {
    try { const l = await this.repo.list('gymkhana.City', { orderBy: `${this.c('gymkhana.City', 'CityName')} DESC` }); return l.length ? BaseResponse.success(l) : noContent(); } catch (e) { return BaseResponse.error(msg(e)); }
  }

  @LoggedIn() @Get('get-member-relationships')
  async getRelationships() {
    try { const l = await this.repo.list('gymkhana.TblMembersRelationShipe'); return l.length ? BaseResponse.success(l) : noContent(); } catch (e) { return BaseResponse.error(msg(e)); }
  }

  @LoggedIn() @Get('facilities/member-type/:memberTypeId')
  async facilitiesForMemberType(@Param('memberTypeId') memberTypeId: string) {
    const sm = 'gymkhana.TblFacilitySegmentMaster', sd = 'gymkhana.TblFacilitySegmentDetail', fc = 'gymkhana.Facility';
    try {
      const rows = await this.db.query('gymkhana', `
        SELECT m.${this.c(sm, 'FacilityCode')} AS facilityCode, m.${this.c(sm, 'FacilityDescription')} AS facilityDescription,
               ISNULL(d.${this.c(sd, 'StandardRate')}, 0) AS defaultRate, ISNULL(fac.${this.c(fc, 'Category')}, 0) AS category
        FROM ${this.t(sm)} m JOIN ${this.t(sd)} d ON m.${this.c(sm, 'FacilityCode')} = d.${this.c(sd, 'FacilityCode')}
        CROSS JOIN ${this.t(fc)} fac
        WHERE m.${this.c(sm, 'IsDeleted')} = 0 AND d.${this.c(sd, 'IsDeleted')} = 0
          AND LEFT(m.${this.c(sm, 'FacilityCode')}, LEN(fac.${this.c(fc, 'FacilityCode')})) = fac.${this.c(fc, 'FacilityCode')}
          AND d.${this.c(sd, 'MemberTypeId')} = @t
        ORDER BY m.${this.c(sm, 'FacilityDescription')}`, { t: memberTypeId });
      for (const r of rows) r.categoryName = categoryName(r.category);
      return rows.length ? BaseResponse.success(rows) : noContent('No Facilities found for the specified member type.');
    } catch (e) { return BaseResponse.error(msg(e)); }
  }

  @Act('view') @Get('get-member-facilities')
  async memberFacilities(@Query('memberId') memberId: string) {
    const sm = 'gymkhana.TblFacilitySegmentMaster', fc = 'gymkhana.Facility';
    try {
      const rows = await this.db.query('gymkhana', `
        SELECT f.[Id] AS id, f.${this.c(FAC, 'FacilityCode')} AS facilityCode, m.${this.c(sm, 'FacilityDescription')} AS facilityDescription,
               ISNULL(f.${this.c(FAC, 'CustomizeRate')}, 0) AS customizeRate, ISNULL(f.${this.c(FAC, 'IsActive')}, 0) AS isActive, ISNULL(fac.${this.c(fc, 'Category')}, 0) AS category
        FROM ${this.t(FAC)} f JOIN ${this.t(sm)} m ON f.${this.c(FAC, 'FacilityCode')} = m.${this.c(sm, 'FacilityCode')}
        CROSS JOIN ${this.t(fc)} fac
        WHERE LEFT(f.${this.c(FAC, 'FacilityCode')}, LEN(fac.${this.c(fc, 'FacilityCode')})) = fac.${this.c(fc, 'FacilityCode')}
          AND f.${this.c(FAC, 'MemberId')} = @m AND f.${this.c(FAC, 'IsActive')} = 1
        ORDER BY m.${this.c(sm, 'FacilityDescription')}`, { m: memberId });
      for (const r of rows) r.categoryName = categoryName(r.category);
      return rows.length ? BaseResponse.success(rows) : noContent('No facilities found for this member.');
    } catch (e) { return BaseResponse.error(msg(e)); }
  }

  // ------------------------------------------------------------------ history
  @Act('view') @Get('get-member-update-logs/:memberId')
  async updateLogs(@Param('memberId') memberId: string) {
    try {
      const logs = await this.audit.getLogs(LogTable.Member, memberId, 'MemberId');
      if (!logs.length) return noContent('No update logs found for this member.');
      return BaseResponse.success(logs.map((l) => ({ tableId: l.tableId, action: l.action, performedAt: l.performedAt, data: this.repo.fromLog(M, l.data) })), 'Member Logs have been retrieved.');
    } catch (e) { return BaseResponse.error('Failed to fetch update logs: ' + msg(e)); }
  }

  @Act('view') @Get('get-status-history/:memberId')
  async statusHistory(@Param('memberId') memberId: string) {
    const ML = 'gymkhana.MembershipLog';
    try {
      const rows = await this.repo.list(ML, { where: `${this.c(ML, 'MemberId')} = @m`, params: { m: memberId }, orderBy: `${this.c(ML, 'CreatedAt')} DESC` });
      const list = rows.map((x: any) => {
        const d: Date | null = x.createdAt instanceof Date ? x.createdAt : x.createdAt ? parseWallClock(x.createdAt) : null;
        return { status: x.membershipStatus, date: d ? ddMMyyyy(d) : '', time: d ? hhmmTt(d) : '', user: x.rowModUser };
      });
      return list.length ? BaseResponse.success(list) : noContent('No status history found for this member.');
    } catch (e) { return BaseResponse.error('Failed to fetch status history: ' + msg(e)); }
  }

  /**
   * Every audit entry that mentions the member. The old endpoint returned an empty member for the main record and the
   * raw text for the rest; this returns each entry's own data, typed, with its action and time.
   */
  @Act('view') @Get('get-logs/member/:memberId')
  async memberLogs(@Param('memberId') memberId: string) {
    const names: Record<number, string> = { 1: 'Member', 2: 'BankDetails', 3: 'Associates', 4: 'Documents', 5: 'Facilities', 6: 'MembershipStatus' };
    const keyOf: Record<number, string> = { 1: M, 2: BANK, 3: ASSOC, 4: DOC, 5: FAC };
    try {
      const rows = await this.db.query('gymkhana', 'SELECT TableId, LogDescription FROM TblLogs WHERE LogDescription LIKE @n ORDER BY Id DESC', { n: `%"MemberId":"${memberId.replace(/[%_[]/g, '[$&]')}"%` });
      if (!rows.length) return noContent('No logs found for the specified member.');
      const out = rows.map((r) => {
        let data: any = r.LogDescription, action: string | null = null, performedAt: string | null = null;
        try {
          const j = JSON.parse(r.LogDescription);
          action = j.Action ?? null; performedAt = j.PerformedAt ?? null;
          const k = keyOf[r.TableId as number];
          data = k ? (Array.isArray(j.Data) ? j.Data.map((x: any) => this.repo.fromLog(k, x)) : this.repo.fromLog(k, j.Data)) : j.Data ?? j;
        } catch { /* unreadable entry: raw text, as before */ }
        return { tableId: r.TableId, tableName: names[r.TableId as number] ?? String(r.TableId), action, performedAt, data };
      });
      return BaseResponse.success(out);
    } catch (e) { return BaseResponse.error(msg(e)); }
  }

  // ------------------------------------------------------------------ write
  /**
   * Whole-member save (member + bank details + associates + documents + facilities) in one transaction.
   * A child list is replaced only when the request actually contains it - the old API wiped a member's bank details,
   * associates, documents and facilities whenever a save did not mention them.
   */
  @LoggedIn() @Post('register-member') @HttpCode(200)
  async registerMember(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const b = ci(body);
      const m = b.member && typeof b.member === 'object' ? b.member : null;
      if (!m) return BaseResponse.badRequest('Invalid request.');
      const mc = ci(m);
      const memberId = String(mc.memberid ?? '').trim();
      if (!memberId) return BaseResponse.badRequest('Member ID is required.');
      const existing = (await this.db.query('gymkhana', `SELECT [Id] FROM ${this.t(M)} WHERE ${this.c(M, 'MemberId')} = @m`, { m: memberId }))[0];
      const need = existing ? 'edit' : 'create';
      if (!(await this.perms.can(req.user, 'REGISTERATION', need))) throw new ForbiddenException(`You do not have permission (REGISTERATION: ${need}).`);
      const now = localNow();
      const lists = { bank: b.bankdetails, assoc: b.associates, doc: b.documents, fac: b.facilities } as Record<string, any[] | null | undefined>;
      for (const [k, v] of Object.entries(lists)) if (v != null && !Array.isArray(v)) return BaseResponse.badRequest(`${k} must be a list.`);
      const out = await this.db.tx('gymkhana', async (tx) => {
        let row: any;
        const force: Record<string, unknown> = { MemberId: memberId };
        if (blank(mc.updatedat)) force.UpdatedAt = now;
        if (existing) {
          // only what the request carries is written (the old save blanked every field the request left out)
          const keep = this.repo.desc(M).props.filter((p) => p.pascal !== 'Id' && p.pascal.toLowerCase() in mc).map((p) => p.pascal);
          row = await this.repo.update(M, '[Id] = @id', { id: existing.Id }, m, force, keep, tx);
        } else {
          if (blank(mc.createdat)) force.CreatedAt = now;
          row = await this.repo.insert(M, m, force, tx);
        }
        const saved: Record<string, any[]> = {};
        // fills what a list item leaves out, where the table does not allow an empty value
        const replace = async (key: string, items: any[] | null | undefined, fill: Record<string, unknown> = {}) => {
          if (items == null) return;
          await this.repo.remove(key, `${this.c(key, 'MemberId')} = @m`, { m: memberId }, tx);
          saved[key] = [];
          for (const it of items) {
            const ic = ci(it), force: Record<string, unknown> = { MemberId: memberId };
            for (const [k, v] of Object.entries(fill)) if (blank(ic[k.toLowerCase()])) force[k] = v;
            saved[key].push(await this.repo.insert(key, it, force, tx));
          }
        };
        await replace(BANK, lists.bank);
        await replace(ASSOC, lists.assoc, { MemberType: 'Associate', MemberRelationId: '', RelationToMainAccount: 'Other', Status: 'Active', IsDelete: 0, CreatedAt: now, UpdatedAt: now });
        await replace(DOC, lists.doc);
        await replace(FAC, lists.fac);
        return { row, saved };
      });
      const by = req.user.userId;
      await this.audit.log(LogTable.Member, this.repo.toLog(M, out.row), existing ? 'Update' : 'Create', by);
      const logTable: Record<string, LogTable> = { [BANK]: LogTable.BankDetails, [ASSOC]: LogTable.Associates, [DOC]: LogTable.Documents, [FAC]: LogTable.Facilities };
      for (const [k, rows] of Object.entries(out.saved)) if (rows.length) await this.audit.log(logTable[k], logRows(this.repo, k, rows), 'Save', by);
      return BaseResponse.success(out.row, 'Member registered successfully.');
    } catch (e) {
      if (e instanceof ForbiddenException) throw e;
      return BaseResponse.error('Registration failed: ' + msg(e));
    }
  }

  @Require('UPDATE_STATUS', 'edit') @Post('update-membership-status') @HttpCode(200)
  async updateStatus(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const b = ci(body);
      const memberId = String(b.memberid ?? '');
      const status = Number(b.membershipstatus);
      if (!Number.isInteger(status) || status < 0 || status > 9) return BaseResponse.badRequest('Membership status must be a number from 0 to 9.');
      const member = await this.repo.first(M, `${this.c(M, 'MemberId')} = @m`, { m: memberId });
      if (!member) return BaseResponse.notFound('Member not found.');
      const when = parseWallClock(b.createdat) ?? localNow();
      await this.repo.update(M, '[Id] = @id', { id: member.id }, {}, { MemberShipStatus: status, UpdatedAt: when }, ['MemberShipStatus', 'UpdatedAt']);
      await this.audit.log(LogTable.MembershipStatus, { MemberId: member.memberId, MembershipStatus: status, ModifiedBy: b.rowmoduser == null ? String(req.user.userId) : String(b.rowmoduser), ModifiedAt: when.toISOString().replace('Z', '') }, 'Membership Status Updated', req.user.userId);
      return BaseResponse.success('Membership status updated successfully.');
    } catch (e) { return BaseResponse.error('Failed to update membership status: ' + msg(e)); }
  }

  @Act('delete') @Delete('delete-associate/:id')
  async deleteAssociate(@Param('id', ParseIntPipe) id: number) {
    try {
      const a = await this.repo.first(ASSOC, '[Id] = @id', { id });
      if (!a) return BaseResponse.notFound('Associate member not found.');
      deleteStoredFile('AssociatePhotos', a.memberId, a.memberPic);
      await this.repo.remove(ASSOC, '[Id] = @id', { id });
      return BaseResponse.success('Associate member deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete associate: ' + msg(e)); }
  }

  @Act('delete') @Delete('delete-document/:id')
  async deleteDocument(@Param('id', ParseIntPipe) id: number) {
    try {
      const d = await this.repo.first(DOC, '[Id] = @id', { id });
      if (!d) return BaseResponse.notFound('Document not found.');
      deleteStoredFile('MemberDocuments', d.memberId, d.documentPath);
      await this.repo.remove(DOC, '[Id] = @id', { id });
      return BaseResponse.success('Document deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete document: ' + msg(e)); }
  }

  @Act('delete') @Delete('remove-facility/:id')
  async removeFacility(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(FAC, '[Id] = @id', { id }))) return BaseResponse.notFound('Facility not found.');
      await this.repo.remove(FAC, '[Id] = @id', { id });
      return BaseResponse.success('Facility removed successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete facility: ' + msg(e)); }
  }

  /** A member with billing history can never be deleted. Files are removed only after the database delete succeeded. */
  @Act('delete') @Delete('delete-member/:id')
  async deleteMember(@Param('id', ParseIntPipe) id: number, @Req() req: { user: AuthUser }) {
    try {
      const member = await this.repo.first(M, '[Id] = @id', { id });
      if (!member) return BaseResponse.notFound('Member not found.');
      const memberId = member.memberId;
      const billed = await this.db.query('gymkhana', 'SELECT TOP 1 1 AS x FROM dbo.[tblBillingMains] WHERE [memberId] = @m', { m: memberId });
      if (billed.length) return BaseResponse.error('This Member cannot be deleted because billing records exist.');
      const assoc = await this.repo.list(ASSOC, { where: `${this.c(ASSOC, 'MemberId')} = @m`, params: { m: memberId } });
      const banks = await this.repo.list(BANK, { where: `${this.c(BANK, 'MemberId')} = @m`, params: { m: memberId } });
      const docs = await this.repo.list(DOC, { where: `${this.c(DOC, 'MemberId')} = @m`, params: { m: memberId } });
      await this.db.tx('gymkhana', async (tx) => {
        for (const k of [ASSOC, BANK, DOC, FAC, 'gymkhana.MembershipLog', 'gymkhana.MemberRegistrationProgress']) await this.repo.remove(k, `${this.c(k, 'MemberId')} = @m`, { m: memberId }, tx);
        await this.repo.remove(M, '[Id] = @id', { id }, tx);
      });
      for (const a of assoc) deleteStoredFile('AssociatePhotos', memberId, a.memberPic);
      for (const x of banks) deleteStoredFile('BankCheques', memberId, x.imageName);
      for (const d of docs) deleteStoredFile('MemberDocuments', memberId, d.documentPath);
      deleteStoredFile('MemberPhotos', memberId, member.imagePath);
      await this.audit.log(LogTable.Member, this.repo.toLog(M, member), 'Delete', req.user.userId);
      return BaseResponse.success('Member and all related data deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete member: ' + msg(e)); }
  }
}
