// The games / facility app: staff login, their facilities, marking attendance, billing a facility, a member's fixed facilities.
// Same addresses and answers as the old FacilityAttendance / FacilityBooking controllers (called without a login token, as before).
// The push and WhatsApp messages the old code sent after attendance and billing are not sent (messaging is left out for now).
import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import bcrypt from 'bcryptjs';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { blank, ci, localNow, toDotNetJson } from '../common/dotnet-json.js';
import { Public } from '../auth/auth.decorators.js';

const MA = 'gymkhana.TblManualAttendance', IM = 'gymkhana.TblInvoiceMaster', ID = 'gymkhana.TblInvoiceDetail', MF = 'gymkhana.TblMembersFacility', SEG = 'gymkhana.TblFacilitySegmentMaster', MEM = 'gymkhana.TblMember';
const send = (res: Response, v: unknown) => res.json(toDotNetJson(v));
const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v));
/** appsettings "NotAllowed:AllowedFacilityCodes": facilities hidden from the fixed-facilities list. */
const HIDDEN = new Set((process.env.ALLOWED_FACILITY_CODES ?? '02001,012221').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));

@Public()
@Controller('api/FacilityAttendance')
export class FacilityAttendanceController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private q = (text: string, p?: Record<string, unknown>) => this.db.query('gymkhana', text, p);

  @Post('login') @HttpCode(200)
  async login(@Body() b: any, @Res() res: Response) {
    const r = ci(b);
    const user = (await this.q('SELECT TOP 1 * FROM dbo.users WHERE email = @e', { e: r.username ?? null }))[0];
    let ok = false;
    try { ok = !!user && bcrypt.compareSync(String(r.password ?? ''), String(user.password ?? '')); } catch { ok = false; }
    if (!user || !ok) return send(res, { isSuccess: false, message: 'Email or Password is wrong' });
    const role = (await this.q('SELECT TOP 1 role_name FROM dbo.roles WHERE id = @i', { i: user.role_id }))[0];
    if (!role || role.role_name !== 'games') return send(res, { isSuccess: false, message: 'Role Name is not Game. Please contact Admin.' });
    send(res, { isSuccess: true, message: 'Record get successfully', result: { userName: user.email, roleId: user.role_id, roleName: role.role_name, brandId: user.brand_id, branchId: user.branch_id, userPhoto: user.user_photo, applicationId: user.application_id, resturantId: null, userId: user.id } });
  }

  @Post('GetUserFacilities') @HttpCode(200)
  async facilities(@Query('userId') userId?: string) {
    const rows = await this.q(`SELECT fsm.MainFacilityCode AS mainFacilityCode, fsm.FacilityCode AS facilityCode, fsm.FacilityDescription AS facilityName, fsm.FacilityRate AS facilityRate, fsm.IsAttendenceBase AS isAttendenceBase, fsm.IsMonthlyBase AS isMonthlyBase
      FROM dbo.UserFaclities uf JOIN dbo.tblFacilitySegmentMasters fsm ON uf.FacilityCode = fsm.MainFacilityCode WHERE uf.UserId = @u`, { u: Number(userId) || 0 });
    return { isSuccess: true, message: 'Record get successfully', result: rows.map((x: any) => ({ ...x, memberTypeId: null, standardRate: null, grate: null, familyRate: null, rowAddUser: null, createdAt: null, rowModUser: null, updatedAt: null, isDeleted: null })) };
  }

  @Post('CreateFacilityAttendance') @HttpCode(200)
  async attend(@Body() b: any) {
    const r = ci(b);
    if (b === null || b === undefined || typeof b !== 'object' || blank(r.memberid)) return { isSuccess: false, message: 'Member ID is required.' };
    const list = Array.isArray(r.facilitiescode) ? r.facilitiescode.map(ci) : [];
    const now = localNow();
    const day = r.attendancedate ?? null;
    for (const it of list) await this.repo.insert(MA, { docDate: day, memberGuestType: 0, timeIn: now, memberId: String(r.memberid).trim(), facilityCode: it.facilitiescode ?? null, attendanceDate: day, note: r.remarks ?? null });
    return { isSuccess: true, message: 'Record Insert successfully' };
  }

  @Post('StoreFacilityInvoice') @HttpCode(200)
  async invoice(@Body() b: any) {
    const r = ci(b);
    const total = num(r.total) ?? 0;
    const m = await this.repo.insert(IM, { invoiceDate: r.invoicedate ?? null, memberId: r.memberid ?? null, advanceAmount: 0, balanceAmount: total, subTotalAmount: total, discountPercentage: 0, taxPercentage: 0, otherCharges: 0, invoiceAmount: total, paymentMode: 'Credit', isDelete: 0, rowAddUser: r.userid ?? null, paymentType: 'Credit', remarks: '' });
    for (const it of (Array.isArray(r.facilitiescode) ? r.facilitiescode : []).map(ci)) {
      await this.repo.insert(ID, { invoiceId: m.id, facilityCode: it.facilitiescode ?? null, qty: num(it.qty) ?? 0, rate: num(it.rate) ?? 0, taxPercentage: 0, taxamount: 0, discountedRate: 0, discount: '0', netRate: num(it.rate) ?? 0, amount: num(it.amount) ?? 0 });
    }
    return { isSuccess: true, message: 'Created successfully' };
  }

  @Get('GetFixedFacilities')
  async fixed(@Query('memberId') memberId?: string) {
    const member = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId ?? null });
    const rows = await this.q(`SELECT mf.FacilityCode AS facilityCode, fsm.FacilityDescription AS facilityDescription, fsm.FacilityName AS facilityName FROM dbo.tblMembersFacilities mf JOIN dbo.tblFacilitySegmentMasters fsm ON mf.FacilityCode = fsm.FacilityCode WHERE mf.MemberId = @m`, { m: memberId ?? null });
    return { isSuccess: true, message: 'Record get successfully', familyPackage: member?.familyPackage ?? false, result: rows.filter((x: any) => !HIDDEN.has(String(x.facilityCode ?? '').toLowerCase())) };
  }
}

@Public()
@Controller('api/FacilityBooking')
export class FacilityBookingController {
  constructor(private repo: EntityRepo) {}

  @Post('GetFacilityAttendaceList') @HttpCode(200)
  async list() {
    return { isSuccess: true, message: 'Facilities Attendance', facilitiesList: await this.repo.list(MF, {}) };
  }
}
