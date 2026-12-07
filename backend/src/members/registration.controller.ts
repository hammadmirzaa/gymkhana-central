import { Body, Controller, ForbiddenException, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService, type Tx } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow, parseWallClock } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { LoggedIn, type AuthUser } from '../auth/auth.decorators.js';
import { PermissionService } from '../auth/permission.service.js';
import { ASSOC, BANK, DOC, FAC, M } from './members.controller.js';

const msg = (e: any) => String(e?.message ?? e);
const PROGRESS = 'gymkhana.MemberRegistrationProgress';
const STEP_NAMES: Record<number, string> = { 1: 'Basic Info & Bank Details', 2: 'Membership Status', 3: 'Personal & Contact Details', 4: 'Supplementary Members', 5: 'Documents', 6: 'Facilities' };
const NOT_FOUND = 'MEMBER_NOT_FOUND';
const has = (v: unknown) => v !== undefined && v !== null; // C#: dto.X ?? existing
/** Audit entries are found by member id, so every logged line carries it (PascalCase like the old log). */
const withId = (memberId: string, items: any[]) => items.map((x) => ({ MemberId: memberId, ...Object.fromEntries(Object.entries(x ?? {}).map(([k, v]) => [k.charAt(0).toUpperCase() + k.slice(1), v])) }));

/** The six-step registration wizard of the old dashboard. Every step saves on its own and marks itself complete. */
@Controller('api/MemberRegistration')
export class MemberRegistrationController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService, private perms: PermissionService) {}

  private c(key: string, p: string) { return this.repo.col(key, p); }

  /** Starting a registration needs "create"; changing a member that already exists needs "edit". Either lets a step be saved. */
  private async allow(req: { user: AuthUser }, memberExists: boolean) {
    const need = memberExists ? ['edit', 'create'] as const : ['create'] as const;
    for (const a of need) if (await this.perms.can(req.user, 'REGISTERATION', a)) return;
    throw new ForbiddenException(`You do not have permission (REGISTERATION: ${need[0]}).`);
  }

  private async memberRow(memberId: string, tx?: Tx) {
    const sql = `SELECT TOP 1 [Id] AS id FROM dbo.[${this.repo.desc(M).table}] WHERE ${this.c(M, 'MemberId')} = @m`;
    return (tx ? await tx.query(sql, { m: memberId }) : await this.db.query('gymkhana', sql, { m: memberId }))[0] as { id: number } | undefined;
  }

  private async markStep(memberId: string, n: number) {
    try {
      const now = localNow();
      const ex = await this.repo.first(PROGRESS, `${this.c(PROGRESS, 'MemberId')} = @m AND ${this.c(PROGRESS, 'StepNumber')} = @s`, { m: memberId, s: n });
      if (!ex) await this.repo.insert(PROGRESS, {}, { MemberId: memberId, StepNumber: n, StepName: STEP_NAMES[n] ?? `Step ${n}`, IsCompleted: true, CompletedAt: now, Remarks: null, CreatedAt: now, UpdatedAt: now });
      else await this.repo.update(PROGRESS, '[Id] = @id', { id: ex.id }, {}, { IsCompleted: true, CompletedAt: now, UpdatedAt: now }, ['IsCompleted', 'CompletedAt', 'UpdatedAt']);
    } catch (e) { console.error('Registration progress was not saved:', msg(e)); /* a convenience: must not fail the step (as before) */ }
  }

  private async patchMember(id: number, force: Record<string, unknown>, tx?: Tx) {
    const only = Object.keys(force);
    return this.repo.update(M, '[Id] = @id', { id }, {}, force, only, tx);
  }

  @LoggedIn() @Get('progress/:memberId')
  async progress(@Param('memberId') memberId: string) {
    try {
      if (!(await this.memberRow(memberId))) return BaseResponse.badRequest('Member not found.');
      let done: any[] = [];
      try { done = await this.repo.list(PROGRESS, { where: `${this.c(PROGRESS, 'MemberId')} = @m AND ${this.c(PROGRESS, 'IsCompleted')} = 1`, params: { m: memberId } }); } catch { /* table missing: all steps open */ }
      const steps = Object.entries(STEP_NAMES).map(([k, name]) => {
        const hit = done.find((d) => d.stepNumber === Number(k));
        return { stepNumber: Number(k), stepName: name, isCompleted: !!hit, completedAt: hit?.completedAt ?? null };
      });
      return BaseResponse.success({ memberId, totalSteps: 6, completedSteps: steps.filter((s) => s.isCompleted).length, isFullyRegistered: steps.every((s) => s.isCompleted), steps }, 'Progress retrieved.');
    } catch (e) { return BaseResponse.error('Failed to get progress: ' + msg(e)); }
  }

  @LoggedIn() @Post('step1') @HttpCode(200)
  async step1(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const b = ci(body);
      const memberId = b.memberid == null ? '' : String(b.memberid);
      if (blank(memberId)) return BaseResponse.badRequest('Member ID is required.');
      if (blank(b.fullname)) return BaseResponse.badRequest('Full Name is required.');
      const now = localNow();
      const ex = await this.memberRow(memberId);
      await this.allow(req, !!ex);
      const who = b.rowadduser == null || b.rowadduser === '' ? 'admin' : String(b.rowadduser);
      const banks: any[] | null = Array.isArray(b.bankdetails) && b.bankdetails.length ? b.bankdetails : null;
      const result = await this.db.tx('gymkhana', async (tx) => {
        let id = ex?.id as number;
        if (ex) {
          const f: Record<string, unknown> = { FullName: b.fullname, MemberShipAmount: Number(b.membershipamount) || 0, OpeningBalance: Number(b.openingbalance) || 0, RowModUser: who, UpdatedAt: now };
          if (has(b.membertype)) f.MemberType = String(b.membertype);
          if (has(b.title)) f.Title = String(b.title);
          for (const [k, p] of [['dateofbirth', 'DateOfBirth'], ['joiningdate', 'JoiningDate'], ['effectivedate', 'EffectiveDate'], ['expirationdate', 'ExpirationDate']] as const) { const d = parseWallClock(b[k]); if (d) f[p] = d; }
          if (has(b.stopbillgeneration)) f.StopBillGeneration = Number(b.stopbillgeneration);
          await this.patchMember(id, f, tx);
        } else {
          const f: Record<string, unknown> = {
            MemberId: memberId, MemberType: has(b.membertype) ? String(b.membertype) : null, Title: has(b.title) ? String(b.title) : null, FullName: b.fullname,
            DateOfBirth: parseWallClock(b.dateofbirth), JoiningDate: parseWallClock(b.joiningdate), MemberShipAmount: Number(b.membershipamount) || 0, OpeningBalance: Number(b.openingbalance) || 0,
            EffectiveDate: parseWallClock(b.effectivedate), ExpirationDate: parseWallClock(b.expirationdate), StopBillGeneration: has(b.stopbillgeneration) ? Number(b.stopbillgeneration) : 0,
            RowAddUser: who, RowModUser: who, CreatedAt: now, UpdatedAt: now,
          };
          id = (await this.repo.insert(M, {}, f, tx)).id;
        }
        if (banks) {
          await this.repo.remove(BANK, `${this.c(BANK, 'MemberId')} = @m`, { m: memberId }, tx);
          for (const x of banks) {
            const bc = ci(x);
            await this.repo.insert(BANK, {}, { MemberId: memberId, BankName: bc.bankname ?? null, ChequeDate: parseWallClock(bc.chequedate), ChequeNo: bc.chequeno ?? null, Amount: bc.amount == null ? null : Number(bc.amount), ImageName: bc.filepath ?? null, RowAddUser: who, RowModUser: who, CreatedAt: now, UpdatedAt: now, IsDelete: 0 }, tx);
          }
        }
        return (await tx.query(`SELECT ${this.repo.selectList(this.repo.desc(M))} FROM dbo.[${this.repo.desc(M).table}] WHERE [Id] = @id`, { id }))[0];
      });
      await this.audit.log(LogTable.Member, this.repo.toLog(M, result), ex ? 'Update' : 'Create', req.user.userId);
      if (banks) await this.audit.log(LogTable.BankDetails, withId(memberId, banks), 'Save', req.user.userId);
      await this.markStep(memberId, 1);
      return BaseResponse.success(result, 'Step 1 completed successfully.');
    } catch (e) {
      if (e instanceof ForbiddenException) throw e;
      return BaseResponse.error('Step 1 failed: ' + msg(e));
    }
  }

  /** Shared start of steps 2-6: validates the member id and that the member exists. */
  private async begin(body: any, req: { user: AuthUser }): Promise<{ b: Record<string, any>; memberId: string; id: number } | BaseResponse<any>> {
    const b = ci(body);
    const memberId = b.memberid == null ? '' : String(b.memberid).trim();
    if (blank(memberId)) return BaseResponse.badRequest('Member ID is required.');
    const row = await this.memberRow(memberId);
    if (!row) return BaseResponse.badRequest('Member not found. Complete Step 1 first.');
    await this.allow(req, true);
    return { b, memberId, id: row.id };
  }

  @LoggedIn() @Post('step2') @HttpCode(200)
  async step2(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const s = await this.begin(body, req); if (s instanceof BaseResponse) return s;
      const status = Number(s.b.membershipstatus);
      if (!Number.isInteger(status) || status < 0 || status > 9) return BaseResponse.badRequest('Membership status must be a number from 0 to 9.');
      const now = localNow();
      const row = await this.patchMember(s.id, { MemberShipStatus: status, UpdatedAt: now });
      await this.audit.log(LogTable.MembershipStatus, { MemberId: s.memberId, MembershipStatus: status, ModifiedBy: String(req.user.userId), ModifiedAt: now.toISOString().replace('Z', '') }, 'Membership Status Updated', req.user.userId);
      await this.markStep(s.memberId, 2);
      return BaseResponse.success(row, 'Step 2 completed successfully.');
    } catch (e) { if (e instanceof ForbiddenException) throw e; return BaseResponse.error('Step 2 failed: ' + msg(e)); }
  }

  @LoggedIn() @Post('step3') @HttpCode(200)
  async step3(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const s = await this.begin(body, req); if (s instanceof BaseResponse) return s;
      const b = s.b, f: Record<string, unknown> = {};
      if (!blank(b.memberphotopath)) f.ImagePath = String(b.memberphotopath);
      // dto property -> member column; "dto.X ?? existing": only what the request actually carries is changed
      const text: Record<string, string> = {
        fathername: 'LastName', city: 'City', gender: 'PGender', marriedstatus: 'MarriedStatus', pin: 'Pin', boccupation: 'BOccupation', bcompanyname: 'BCompanyName', bjobtitle: 'BJobTitle',
        membershipcardno: 'MemberShipCardNo', country: 'Country', nic: 'Nic', phone: 'Phone', fax: 'Fax', email: 'Email', maccountno: 'MAccountNo', mcontactinfo: 'MContactInfo',
        mbillingaddress: 'MBillingAddress', mname: 'MName', mcity: 'MCity', mphone: 'MPhone', mfax: 'MFax', memail: 'MEmail', deviceid: 'Deviceid', referencememberid: 'ReferenceMemberId', mdmembershipmanager: 'MdMemberShipManager',
      };
      for (const [k, col] of Object.entries(text)) if (has(b[k])) f[col] = String(b[k]);
      for (const [k, col] of [['marriageanniversary', 'MarriageAnniversary'], ['cardexpirydate', 'CardExpiryDate']] as const) { const d = parseWallClock(b[k]); if (d) f[col] = d; }
      if (has(b.limit)) f.Limit = Number(b.limit);
      f.UpdatedAt = localNow();
      const row = await this.patchMember(s.id, f);
      await this.audit.log(LogTable.Member, this.repo.toLog(M, row), 'Update', req.user.userId);
      await this.markStep(s.memberId, 3);
      return BaseResponse.success(row, 'Step 3 completed successfully.');
    } catch (e) { if (e instanceof ForbiddenException) throw e; return BaseResponse.error('Step 3 failed: ' + msg(e)); }
  }

  /** Step 4 replaces ALL supplementary members of the member (rows without a name are skipped). */
  @LoggedIn() @Post('step4') @HttpCode(200)
  async step4(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const s = await this.begin(body, req); if (s instanceof BaseResponse) return s;
      const list: any[] = Array.isArray(s.b.associates) ? s.b.associates : [];
      const now = localNow();
      await this.db.tx('gymkhana', async (tx) => {
        await this.repo.remove(ASSOC, `${this.c(ASSOC, 'MemberId')} = @m`, { m: s.memberId }, tx);
        for (const raw of list) {
          const a = ci(raw);
          if (blank(a.membername)) continue;
          const t = (v: unknown) => (v == null ? null : String(v).trim());
          await this.repo.insert(ASSOC, {}, {
            MemberId: s.memberId, MemberRelationId: a.memberrelationid ?? null, MemberName: t(a.membername), RelationToMainAccount: t(a.relationtomainaccount) ?? 'Other', MemberGender: t(a.membergender),
            MemberJoiningDate: parseWallClock(a.memberjoiningdate) ?? now, MemberDob: parseWallClock(a.memberdob), AgeLimit: a.agelimit == null ? null : String(a.agelimit), Cnic: t(a.cnic), Rfcode: t(a.rfcode),
            MemberAge: a.memberage == null ? null : String(a.memberage), MemberPic: t(a.associatephotopath), MemberType: 'Associate', Status: 'Active', RowAddUser: 'admin', RowModUser: 'admin', CreatedAt: now, UpdatedAt: now, IsDelete: 0,
          }, tx);
        }
      });
      if (list.length) await this.audit.log(LogTable.Associates, withId(s.memberId, list), 'Save', req.user.userId);
      await this.markStep(s.memberId, 4);
      return BaseResponse.success(list, 'Step 4 completed successfully.');
    } catch (e) { if (e instanceof ForbiddenException) throw e; return BaseResponse.error('Step 4 failed: ' + msg(e)); }
  }

  @LoggedIn() @Post('step5') @HttpCode(200)
  async step5(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const s = await this.begin(body, req); if (s instanceof BaseResponse) return s;
      const list: any[] = Array.isArray(s.b.documents) ? s.b.documents : [];
      await this.db.tx('gymkhana', async (tx) => {
        await this.repo.remove(DOC, `${this.c(DOC, 'MemberId')} = @m`, { m: s.memberId }, tx);
        for (const raw of list) { const d = ci(raw); await this.repo.insert(DOC, {}, { MemberId: s.memberId, DocumentName: d.documentname ?? null, DocumentPath: d.documentpath ?? null }, tx); }
      });
      if (list.length) await this.audit.log(LogTable.Documents, withId(s.memberId, list), 'Save', req.user.userId);
      await this.markStep(s.memberId, 5);
      return BaseResponse.success(list, 'Step 5 completed successfully.');
    } catch (e) { if (e instanceof ForbiddenException) throw e; return BaseResponse.error('Step 5 failed: ' + msg(e)); }
  }

  /** Final step. The old API also sent a WhatsApp welcome here; messaging is out of scope for now, so none is sent. */
  @LoggedIn() @Post('step6') @HttpCode(200)
  async step6(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const s = await this.begin(body, req); if (s instanceof BaseResponse) return s;
      const list: any[] = Array.isArray(s.b.facilities) ? s.b.facilities : [];
      const now = localNow();
      await this.db.tx('gymkhana', async (tx) => {
        await this.repo.remove(FAC, `${this.c(FAC, 'MemberId')} = @m`, { m: s.memberId }, tx);
        for (const raw of list) {
          const f = ci(raw);
          await this.repo.insert(FAC, {}, {
            MemberId: s.memberId, FacilityCode: f.facilitycode ?? null, FacilityRate: f.facilityrate == null ? null : Number(f.facilityrate), CustomizeRate: f.customizerate == null ? null : Number(f.customizerate),
            ActiveDocDate: parseWallClock(f.activedocdate), DeActiveDocDate: parseWallClock(f.deactivedocdate), IsActive: f.isactive == null ? 1 : Number(f.isactive), IsAssociateMembers: f.isassociatemembers == null ? 0 : Number(f.isassociatemembers),
            RowAddUser: 1, RowModUser: 1, CreatedAt: now, UpdatedAt: now,
          }, tx);
        }
      });
      if (list.length) await this.audit.log(LogTable.Facilities, withId(s.memberId, list), 'Save', req.user.userId);
      await this.markStep(s.memberId, 6);
      return BaseResponse.success(list, 'Step 6 completed. Registration finished!');
    } catch (e) { if (e instanceof ForbiddenException) throw e; return BaseResponse.error('Step 6 failed: ' + msg(e)); }
  }

  @LoggedIn() @Post('update-family-package') @HttpCode(200)
  async familyPackage(@Body() body: any, @Req() req: { user: AuthUser }) {
    try {
      const b = ci(body);
      const memberId = b.memberid == null ? '' : String(b.memberid).trim();
      if (blank(memberId)) return BaseResponse.badRequest('MemberId is required.');
      const row = await this.memberRow(memberId);
      if (!row) return BaseResponse.notFound(`Member with ID '${memberId}' not found.`);
      await this.allow(req, true);
      const on = b.familypackage === true || b.familypackage === 1 || String(b.familypackage).toLowerCase() === 'true';
      const m = await this.patchMember(row.id, { FamilyPackage: on });
      return BaseResponse.success(m, `Family Package successfully ${on ? 'enabled' : 'disabled'} for Member ${m.memberId} (${m.fullName ?? m.title}).`);
    } catch (e) { if (e instanceof ForbiddenException) throw e; return BaseResponse.error('Failed to update Family Package status: ' + msg(e)); }
  }
}
