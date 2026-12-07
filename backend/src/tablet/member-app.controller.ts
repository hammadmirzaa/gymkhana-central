// The member app: sign-in checks and device link, profile and dashboard figures, notifications, statement, polls and promotions.
// Same addresses and answers as the old Account / Notification / MemberLedger / Epool controllers (the app calls these without a login token, as before).
// The e-mail with the member's PIN and the test SMS of the old code are not sent (messaging is left out for now).
import { Body, Controller, Delete, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { FileResolver } from '../common/file-resolver.js';
import { blank, ci, localNow, parseWallClock, toDotNetJson } from '../common/dotnet-json.js';
import { uploadRoot } from '../common/files.js';
import { Public } from '../auth/auth.decorators.js';

const MEM = 'gymkhana.TblMember', BM = 'gymkhana.TblBillingMain', NOTE = 'gymkhana.Notification', ASSOC = 'gymkhana.TblMembersAssociate', REL = 'gymkhana.TblMembersRelationShipe';
const NRE = 'Object reference not set to an instance of an object.';
const msg = (e: any) => String(e?.message ?? e);
const dec = (v: unknown) => Number(v ?? 0) || 0;
const crash = (res: Response) => res.status(500).send();
const send = (res: Response, v: unknown) => res.json(toDotNetJson(v));
const NOT_MATCH = "Provided contact number doesn't match with profile registration";
const NOT_MATCH2 = "Provided contact number  doesn't match with profile registration";
const AUTHORIZED = (process.env.GYM_AUTHORIZED_MEMBER_ID ?? '00-000000-00').trim();

@Public()
@Controller('api/Account')
export class AccountController {
  constructor(private repo: EntityRepo, private db: DbService, private files: FileResolver) {}

  @Get('GetBaseUrl')
  async baseUrl(@Res() res: Response) {
    const row = (await this.db.query('hotel', 'SELECT TOP 1 BaseURL AS u FROM dbo.BaseUrlTable'))[0];
    if (!row) return crash(res);
    send(res, { isSuccess: true, message: 'Record get successfully', result: row.u });
  }

  @Get('GetVerficationCode')
  async code(@Query('memberId') memberId?: string, @Query('phoneNumber') phone?: string) {
    const ph = '0' + (phone ?? '');
    const m = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m AND ${this.repo.col(MEM, 'Phone')} = @p`, { m: memberId ?? null, p: ph });
    if (!m) return { isSuccess: false, message: "Provided contact number  doesn't match with profile registration" };
    if ((m.memberId ?? '').trim().toLowerCase() !== AUTHORIZED.toLowerCase() && !blank(m.deviceid)) return { isSuccess: false, message: 'This Member is already login on another Mobile' };
    return { isSuccess: true, message: 'Record get successfully', result: { code: m.pin, fullName: m.fullName, memberId: m.memberId, phone: m.phone, image: 'Upload/members/' + (m.imagePath ?? ''), status: m.memberShipStatus === 1 } };
  }

  private async device(memberId: string | undefined, deviceId: string | null, type: string | null) {
    try {
      const m = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId ?? null });
      if (!m) return { isSuccess: false, message: NOT_MATCH };
      await this.repo.update(MEM, '[Id] = @i', { i: m.id }, {}, { Deviceid: deviceId, DeviceType: type }, ['Deviceid', 'DeviceType']);
      return { isSuccess: false, message: 'Record SuccessFully Updated' }; // (the old answer says "false" even when it worked; the app relies on the text)
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }
  @Post('UpdateDevice') @HttpCode(200)
  updateDevice(@Query('memberId') memberId?: string, @Query('DeviceId') deviceId?: string, @Query('DeviceType') type?: string) { return this.device(memberId, deviceId ?? null, type ?? null); }
  @Post('ClearDevice') @HttpCode(200)
  clearDevice(@Query('memberId') memberId?: string) { return this.device(memberId, null, null); }
  @Delete('logOut')
  logOut(@Query('memberId') memberId?: string) { return this.device(memberId, null, null); }

  /** Money lines of the member: last bill, this month's food on credit, the card limit. */
  private async figures(memberId: string, month: number | null, year: number | null) {
    const now = localNow();
    const food = (await this.db.query('hotel', `SELECT SUM(GTotal) AS s FROM dbo.BillMain WHERE CustomerId = @m AND RType = 'Credit' AND MONTH(CDate) = @mo AND YEAR(CDate) = @y`, { m: memberId, mo: now.getUTCMonth() + 1, y: now.getUTCFullYear() }))[0]?.s;
    const b = (await this.db.query('gymkhana', `SELECT TOP 1 m.${this.repo.col(MEM, 'Limit')} AS lim, m.${this.repo.col(MEM, 'FullName')} AS fullName, m.${this.repo.col(MEM, 'Nic')} AS nic, m.${this.repo.col(MEM, 'Address')} AS address, m.${this.repo.col(MEM, 'Phone')} AS phone, m.${this.repo.col(MEM, 'ImagePath')} AS img, m.${this.repo.col(MEM, 'MemberId')} AS memberId,
        b.${this.repo.col(BM, 'TotalBill')} AS t, b.${this.repo.col(BM, 'Payment')} AS p FROM dbo.[${this.repo.desc(MEM).table}] m JOIN dbo.[${this.repo.desc(BM).table}] b ON m.${this.repo.col(MEM, 'MemberId')} = b.${this.repo.col(BM, 'MemberId')}
        WHERE b.${this.repo.col(BM, 'BillingMonth')} = @mo AND b.${this.repo.col(BM, 'BillingYear')} = @y AND m.${this.repo.col(MEM, 'MemberId')} = @m`, { mo: month, y: year, m: memberId }))[0];
    return { food: dec(food), b };
  }

  @Get('GetMemberProfile')
  async profile(@Res() res: Response, @Query('memberId') memberId?: string) {
    const latest = (await this.repo.list(BM, { where: `${this.repo.col(BM, 'MemberId')} = @m`, params: { m: memberId ?? null }, orderBy: '[Id] DESC', top: 1 }))[0];
    if (!latest) return crash(res);
    const member = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId ?? null });
    if (!member) return send(res, { isSuccess: false, message: NOT_MATCH2 });
    const { food, b } = await this.figures(memberId!, latest.billingMonth, latest.billingYear);
    let result: any = null;
    if (b) {
      const bal = dec(b.t) - dec(b.p), limit = b.lim === null || b.lim === undefined ? 0 : dec(b.lim);
      result = { status: member.memberShipStatus === 1, name: b.fullName, fatherName: '', cnic: b.nic, address: b.address, phoneNumber: b.phone, imagePath: await this.files.memberPhoto(b.memberId, b.img), lastBill: dec(b.t), finalBill: bal, isPaidBill: bal <= 0, isPaidFood: false, limit, totalBill: food + bal, foodBill: food, balance: bal, availableLimit: b.lim === null || b.lim === undefined ? null : dec(b.lim) - (food + bal), suplimentary: null };
      const rows = await this.db.query('gymkhana', `SELECT a.${this.repo.col(ASSOC, 'MemberName')} AS n, a.${this.repo.col(ASSOC, 'MemberDob')} AS dob, r.${this.repo.col(REL, 'RelationShipName')} AS rel, a.${this.repo.col(ASSOC, 'Cnic')} AS cnic, a.${this.repo.col(ASSOC, 'MemberPic')} AS pic, a.${this.repo.col(ASSOC, 'MemberId')} AS mid
        FROM dbo.[${this.repo.desc(ASSOC).table}] a LEFT JOIN dbo.[${this.repo.desc(REL).table}] r ON a.${this.repo.col(ASSOC, 'MemberRelationId')} = r.${this.repo.col(REL, 'RelationShipId')} WHERE a.${this.repo.col(ASSOC, 'MemberId')} = @m`, { m: memberId });
      for (const x of rows) {
        const d = x.dob as Date | null;
        const dob = d ? `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}` : '';
        (result.suplimentary ??= []).push({ sName: x.n ?? '', sdob: dob, sRelation: x.rel ?? '', scnic: x.cnic ?? '', sPicture: await this.files.resolve(x.mid, x.pic, 'associatepic') });
      }
    }
    send(res, { isSuccess: true, message: 'Record get successfully', result });
  }

  @Get('GetDashboard')
  async dashboard(@Query('memberId') memberId?: string) {
    const latest = (await this.repo.list(BM, { where: `${this.repo.col(BM, 'MemberId')} = @m`, params: { m: memberId ?? null }, orderBy: '[Id] DESC', top: 1 }))[0];
    if (!latest) return { isSuccess: false, message: 'No billing record found for this member.' };
    const member = await this.repo.first(MEM, `${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId ?? null });
    if (!member) return { isSuccess: false, message: NOT_MATCH2 };
    const { food, b } = await this.figures(memberId!, latest.billingMonth, latest.billingYear);
    if (!b) return { isSuccess: true, message: 'Record get successfully', result: null };
    const bal = dec(b.t) - dec(b.p), limit = b.lim === null || b.lim === undefined ? 0 : dec(b.lim);
    return { isSuccess: true, message: 'Record get successfully', result: { lastBill: dec(b.t), finalBill: bal, isPaidBill: bal <= 0, isPaidFood: bal <= 0, limit, totalBill: food + bal, foodBill: food, balance: bal, availableLimit: b.lim === null || b.lim === undefined ? null : dec(b.lim) - (food + bal) } };
  }

  @Get('GetPremonitions')
  async promotions(@Res() res: Response) {
    const dir = join(uploadRoot(), 'Permotions');
    if (!existsSync(dir)) return crash(res);
    const out: string[] = [];
    const walk = (d: string, rel: string) => { for (const e of readdirSync(d).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) { const p = join(d, e); if (statSync(p).isDirectory()) walk(p, rel + e + '\\'); else out.push('/Upload/Permotions/' + rel + e); } };
    walk(dir, '');
    send(res, { isSuccess: true, message: 'Record get successfully', result: out });
  }
}

@Public()
@Controller('api/Notification')
export class NotificationController {
  constructor(private repo: EntityRepo) {}
  private c = (p: string) => this.repo.col(NOTE, p);

  @Get('GetNotReadNotification')
  async unread(@Query('MemberId') m?: string) {
    const list = await this.repo.list(NOTE, { where: `${this.c('MemberId')} = @m AND ${this.c('IsRead')} = 0`, params: { m: m ?? null } });
    return { isSuccess: true, _notRead: list, count: list.length };
  }
  @Get('GetAllNotification')
  async all(@Query('MemberId') m?: string) {
    const list = await this.repo.list(NOTE, { where: `${this.c('MemberId')} = @m`, params: { m: m ?? null } });
    return { isSuccess: true, _read: list, count: list.length };
  }
  @Get('GetNotification')
  async one(@Query('id') id?: string) {
    return { isSuccess: true, _notification: await this.repo.first(NOTE, '[Id] = @i', { i: Number(id) || 0 }) };
  }
  @Post('UpdateNotification') @HttpCode(200)
  async read(@Res() res: Response, @Query('id') id?: string) {
    const n = await this.repo.first(NOTE, '[Id] = @i', { i: Number(id) || 0 });
    if (!n) return crash(res);
    await this.repo.update(NOTE, '[Id] = @i', { i: n.id }, {}, { IsRead: true }, ['IsRead']);
    res.json({ isSuccess: true, message: 'Notification Update Successfully' });
  }
}

@Public()
@Controller('api/MemberLedger')
export class MemberLedgerController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  @Get('GetMemberLedger')
  async ledger(@Query('memberId') memberId?: string, @Query('frm') frm?: string, @Query('to') to?: string) {
    try {
      const f = parseWallClock(frm), t = parseWallClock(to);
      const m = (await this.db.query('gymkhana', `SELECT TOP 1 m.${this.repo.col(MEM, 'FullName')} AS fullName, m.${this.repo.col(MEM, 'Address')} AS address, m.${this.repo.col(MEM, 'Phone')} AS phone
        FROM dbo.[${this.repo.desc(MEM).table}] m JOIN dbo.[${this.repo.desc('gymkhana.MemberType').table}] mt ON m.${this.repo.col(MEM, 'MemberType')} = mt.${this.repo.col('gymkhana.MemberType', 'MemberId')} WHERE m.${this.repo.col(MEM, 'MemberId')} = @m`, { m: memberId ?? null }))[0];
      if (!m) throw new Error(NRE);
      const pick = (r: any, k: string) => r[Object.keys(r).find((x) => x.toLowerCase() === k)!];
      const opening = await this.db.query('gymkhana', 'exec sp_memberLedgerOpening @memberId, @fromDate, @toDate', { memberId: memberId ?? null, fromDate: f, toDate: t });
      const rows = await this.db.query('gymkhana', 'exec sp_getMemberLedgerRecord @memberId, @fromDate, @toDate', { memberId: memberId ?? null, fromDate: f, toDate: t });
      let dr = 0, cr = 0;
      for (const r of opening) { dr += dec(pick(r, 'dr')); cr += dec(pick(r, 'cr')); }
      const list = rows.map((r: any) => ({ cdate: pick(r, 'cdate') ?? null, cr: dec(pick(r, 'cr')), dr: dec(pick(r, 'dr')), remarks: pick(r, 'remarks') == null ? null : String(pick(r, 'remarks')) }));
      const totalDr = list.reduce((a, x) => a + x.dr, 0), totalCr = list.reduce((a, x) => a + x.cr, 0);
      list.sort((a, b) => (a.cdate ? a.cdate.getTime() : -Infinity) - (b.cdate ? b.cdate.getTime() : -Infinity));
      const opn = dr - cr;
      return { isSuccess: true, message: 'Record get successfully', result: { name: m.fullName, address: m.address, phone: m.phone, ladgerMemberBills: list, totalDr, totalCr, openingBalance: opn, closeingBalance: opn + totalDr - totalCr } };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }
}

@Public()
@Controller('api/Epool')
export class EpoolController {
  constructor(private db: DbService) {}

  @Get('GetPool')
  async pools() {
    const mains = await this.db.query('gymkhana', 'SELECT id, EventName AS eventName FROM dbo.EPoolMain WHERE Status = 1');
    const pool: any[] = [];
    for (const m of mains) pool.push({ id: m.id, eventName: m.eventName, poolDetail: (await this.db.query('gymkhana', 'SELECT Id AS id, Epoolid AS epoolid, OptionName AS optionName FROM dbo.EPoolDetail WHERE Epoolid = @i', { i: m.id })) });
    return { isSuccess: true, message: 'Record get successfully', pool };
  }

  @Post('SavePool') @HttpCode(200)
  async save(@Body() b: any) {
    try {
      const r = ci(b);
      await this.db.query('gymkhana', 'INSERT INTO dbo.MemberEPool (EPoolId, EPoolDId, MemberId) VALUES (@e, @d, @m)', { e: Number(r.epoolid) || 0, d: r.epooldid === undefined || r.epooldid === null ? null : Number(r.epooldid), m: r.memberid ?? null });
      return { isSuccess: true, message: 'Record successfully Inserted' };
    } catch { return { isSuccess: false, message: 'The member has already participated in this event' }; }
  }
}
