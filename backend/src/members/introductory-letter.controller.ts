import { Body, Controller, Get, HttpCode, HttpException, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, dateOnly, localNow, parseWallClock } from '../common/dotnet-json.js';
import { Public, Require, type AuthUser } from '../auth/auth.decorators.js';
import { config } from '../config.js';
import { safeUploadPath, uploadRoot } from '../common/files.js';

const msg = (e: any) => String(e?.message ?? e);
const L = 'gymkhana.IntorductoryLetter', CLUB = 'gymkhana.AffiliatedClub', M = 'gymkhana.TblMember';
const STATUS = { Pending: 0, Approved: 1, Rejected: 2 } as const;
const statusName = (n: number) => (['Pending', 'Approved', 'Rejected'][n] ?? String(n));
const fmtDay = (d: string | null) => { // "dd-MMM-yyyy"
  if (!d) return 'N/A';
  const [y, m, day] = d.split('-');
  return `${day}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]}-${y}`;
};

/**
 * Introductory letters: the member asks (mobile app), the club approves or rejects (dashboard).
 * The member-app routes stay open because that app has no staff login. Letters to members by e-mail, push and WhatsApp
 * (sent on approve/reject/save in the old API) are not part of this version; the status change itself is complete.
 */
@Controller('api/IntroductoryLetter')
export class IntroductoryLetterController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  private c(key: string, p: string) { return this.repo.col(key, p); }
  private t(key: string) { return `dbo.[${this.repo.desc(key).table}]`; }

  // ------------------------------------------------------------------ member app (no staff login)
  @Public() @Post('GetAffiliatedClubsList') @HttpCode(200)
  async clubs() {
    return { isSuccess: true, message: 'Club List', affiliatedClubs: await this.repo.list(CLUB) };
  }

  @Public() @Post('GetIntroductoryLettersList') @HttpCode(200)
  async list(@Query('memberId') memberId: string) {
    const rows = await this.db.query('gymkhana', `
      SELECT l.[id] AS id, l.${this.c(L, 'ClubId')} AS clubId, c.${this.c(CLUB, 'Name')} AS clubName, l.${this.c(L, 'CreatedAt')} AS createdAt, l.${this.c(L, 'Vdate')} AS vdate,
             l.${this.c(L, 'Memberid')} AS memberId, l.${this.c(L, 'Status')} AS status, l.${this.c(L, 'Remarks')} AS remarks
      FROM ${this.t(L)} l JOIN ${this.t(CLUB)} c ON l.${this.c(L, 'ClubId')} = c.[Id]
      WHERE l.${this.c(L, 'Memberid')} = @m AND l.${this.c(L, 'Status')} = 1`, { m: memberId ?? null });
    for (const r of rows) r.vdate = r.vdate instanceof Date ? dateOnly(r.vdate) : r.vdate;
    return { isSuccess: true, message: 'member introductory letter List', introductoryLetters: rows };
  }

  private async letterInfo(memberId: string, letterId: number, onlyApproved: boolean) {
    const rows = await this.db.query('gymkhana', `
      SELECT l.[id] AS id, l.${this.c(L, 'ClubId')} AS clubId, c.${this.c(CLUB, 'Name')} AS clubName, l.${this.c(L, 'CreatedAt')} AS createdAt, l.${this.c(L, 'Vdate')} AS vdate,
             l.${this.c(L, 'Memberid')} AS memberId, m.${this.c(M, 'FullName')} AS memberName, m.${this.c(M, 'Nic')} AS cnic, l.${this.c(L, 'Status')} AS status
      FROM ${this.t(L)} l JOIN ${this.t(CLUB)} c ON l.${this.c(L, 'ClubId')} = c.[Id] JOIN ${this.t(M)} m ON l.${this.c(L, 'Memberid')} = m.${this.c(M, 'MemberId')}
      WHERE m.${this.c(M, 'MemberId')} = @m AND l.[id] = @i ${onlyApproved ? `AND l.${this.c(L, 'Status')} = 1` : ''}`, { m: memberId, i: letterId });
    const r = rows[0];
    if (r && r.vdate instanceof Date) r.vdate = dateOnly(r.vdate);
    return r;
  }

  /** Makes the letter PDF (same wording as before) and returns its link. Only approved letters can be printed. */
  @Public() @Post('GetIntroductoryLetter') @HttpCode(200)
  async letter(@Query('memberId') memberId: string, @Query('letterid') letterid: string) {
    try {
      const info = await this.letterInfo(String(memberId ?? ''), Number(letterid), true);
      if (!info) return { isSuccess: false, message: 'Member information not found' };
      const file = `${info.memberId}-${info.id}.pdf`;
      const dir = join(uploadRoot(), 'IntroductoryLetter');
      mkdirSync(dir, { recursive: true });
      await this.makePdf(join(dir, file), info);
      return { isSuccess: true, message: 'PDF Generated successfully', result: `${config.gym.publicUrl}/upload/IntroductoryLetter/${file}` };
    } catch (e) { return { isSuccess: false, message: 'Failed to create the letter: ' + msg(e) }; }
  }

  @Public() @Post('SaveIntroductoryLetter') @HttpCode(200)
  async save(@Body() body: any) {
    try {
      const b = ci(body ?? {});
      if (blank(b.memberid)) return { isSuccess: false, message: 'Memberid is required' };
      const memberId = String(b.memberid).trim();
      const member = await this.repo.first(M, `${this.c(M, 'MemberId')} = @m`, { m: memberId });
      if (!member) return { isSuccess: false, message: 'Member not found' };
      if (member.memberShipStatus !== 1) return { isSuccess: false, message: 'Member is not active' };
      const now = localNow();
      const vdate = parseWallClock(b.vdate);
      const row = await this.repo.insert(L, {}, { Memberid: memberId, Vdate: vdate ? new Date(Date.UTC(vdate.getUTCFullYear(), vdate.getUTCMonth(), vdate.getUTCDate())) : null, ClubId: b.clubid == null ? null : Number(b.clubid), Status: STATUS.Pending, Remarks: null, CreatedAt: now, UpdatedAt: now, UpdatedBy: null });
      return { isSuccess: true, message: 'Record successfully inserted', id: row.id, status: row.status, adminNotifications: [] };
    } catch (e) { return { isSuccess: false, message: 'Failed to save request: ' + msg(e) }; }
  }

  // ------------------------------------------------------------------ dashboard (staff)
  @Require('REGISTERATION', 'view') @Get('admin/list')
  async adminList(@Query('memberId') memberId?: string, @Query('clubId') clubId?: string, @Query('status') status?: string, @Query('fromDate') fromDate?: string, @Query('toDate') toDate?: string) {
    try {
      const w: string[] = [], p: Record<string, unknown> = {};
      if (!blank(memberId)) { w.push(`l.${this.c(L, 'Memberid')} = @m`); p.m = String(memberId).trim(); }
      if (!blank(clubId)) { w.push(`l.${this.c(L, 'ClubId')} = @club`); p.club = Number(clubId); }
      if (!blank(status)) {
        const n = /^\d+$/.test(String(status)) ? Number(status) : (STATUS as any)[String(status)];
        if (n === undefined) return BaseResponse.badRequest('Unknown status.');
        w.push(`l.${this.c(L, 'Status')} = @st`); p.st = n;
      }
      const fd = parseWallClock(fromDate), td = parseWallClock(toDate);
      if (fd) { w.push(`l.${this.c(L, 'Vdate')} >= @fd`); p.fd = new Date(Date.UTC(fd.getUTCFullYear(), fd.getUTCMonth(), fd.getUTCDate())); }
      if (td) { w.push(`l.${this.c(L, 'Vdate')} <= @td`); p.td = new Date(Date.UTC(td.getUTCFullYear(), td.getUTCMonth(), td.getUTCDate())); }
      const rows = await this.db.query('gymkhana', `
        SELECT l.[id] AS id, l.${this.c(L, 'Memberid')} AS memberId, m.${this.c(M, 'FullName')} AS memberName, m.${this.c(M, 'Phone')} AS phone, l.${this.c(L, 'ClubId')} AS clubId,
               c.${this.c(CLUB, 'Name')} AS clubName, l.${this.c(L, 'Vdate')} AS vdate, l.${this.c(L, 'Status')} AS status, l.${this.c(L, 'Remarks')} AS remarks,
               l.${this.c(L, 'CreatedAt')} AS createdAt, l.${this.c(L, 'UpdatedAt')} AS updatedAt, l.${this.c(L, 'UpdatedBy')} AS updatedBy
        FROM ${this.t(L)} l LEFT JOIN ${this.t(CLUB)} c ON l.${this.c(L, 'ClubId')} = c.[Id] LEFT JOIN ${this.t(M)} m ON l.${this.c(L, 'Memberid')} = m.${this.c(M, 'MemberId')}
        ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY l.[id] DESC`, p);
      for (const r of rows) r.vdate = r.vdate instanceof Date ? dateOnly(r.vdate) : r.vdate;
      return rows.length ? BaseResponse.success(rows, `Introductory letters loaded. Count: ${rows.length}`) : BaseResponse.fail(204, 'No introductory letters found matching the criteria.');
    } catch (e) { return BaseResponse.error('Failed to load administrative list: ' + msg(e)); }
  }

  @Require('REGISTERATION', 'approve') @Post('admin/:id/status') @HttpCode(200)
  async adminStatus(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: { user: AuthUser }) {
    const b = ci(body ?? {});
    const bad = (code: number, message: string) => { throw new HttpException({ isSuccess: false, message }, code); };
    if (body == null || typeof body !== 'object' || Array.isArray(body)) bad(400, 'Invalid request');
    const st = typeof b.status === 'string' && !/^\d+$/.test(b.status) ? (STATUS as any)[b.status] : Number(b.status);
    if (![0, 1, 2].includes(st)) bad(400, 'Status must be Pending (0), Approved (1) or Rejected (2).');
    const letter = await this.repo.first(L, '[id] = @i', { i: id });
    if (!letter) bad(404, 'Record not found');
    const remarks = blank(b.remarks) ? null : String(b.remarks).trim();
    if (st === STATUS.Rejected && !remarks) bad(400, 'Remarks are required when rejecting.');
    await this.repo.update(L, '[id] = @i', { i: id }, {}, { Status: st, Remarks: remarks, UpdatedAt: localNow(), UpdatedBy: b.updatedby == null ? req.user.userId : Number(b.updatedby) }, ['Status', 'Remarks', 'UpdatedAt', 'UpdatedBy']);
    const note = st === STATUS.Approved ? 'Approved.' : st === STATUS.Rejected ? 'Rejected.' : `Introductory Letter has been ${statusName(st)} successfully.`;
    return { isSuccess: true, message: st === STATUS.Pending ? note : `${note} Messages to the member are not sent by this version yet.`, whatsAppResults: [] };
  }

  /** Mail-server settings check of the old API; it exposed server details to anyone, so it now needs the settings right. */
  @Require('SETTINGS', 'view') @Get('test-email-config')
  testEmail() {
    return { enabled: false, smtpHost: null, smtpPort: null, fromEmail: null };
  }

  // ------------------------------------------------------------------ the letter itself
  private async makePdf(path: string, i: any): Promise<void> {
    const g = config.gym;
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const out = createWriteStream(path);
    doc.pipe(out);
    const logo = [safeUploadPath('LogoAndSignature', 'logo.png'), join(process.cwd(), '..', 'frontend', 'public', 'brand', 'logo.png')].find((p) => p && existsSync(p));
    if (logo) doc.image(logo, 40, 40, { height: 70 });
    doc.font('Helvetica-Bold').fontSize(22).text(g.name, 150, 45, { align: 'right', width: 405 });
    doc.font('Helvetica').fontSize(10).text(`${g.address} | ${g.number} | ${g.name}`, 150, 75, { align: 'right', width: 405 });
    doc.x = 40; doc.y = 130;
    const line = (t: string, o: PDFKit.Mixins.TextOptions = {}, bold = false) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(12).text(t, 40, doc.y, o);
    line('To', {}, true);
    line(i.clubName ?? '', {}, true);
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(12).text('Subject: ', 40, doc.y, { continued: true }).text('INTRODUCTION LETTER', { underline: true });
    doc.moveDown(); line('Dear Sir,'); line('We feel pleased to introduce,');
    const row = (k: string, v: string) => { const y = doc.y; doc.font('Helvetica').fontSize(12).text(k, 40, y, { width: 170 }); doc.text(v ?? '', 210, y, { width: 345 }); doc.y = y + 18; };
    row('Name:', i.memberName); row('CNIC No:', i.cnic); row('Membership Number:', i.memberId); row('Valid till:', fmtDay(i.vdate));
    doc.moveDown(); line('Member and his family to avail the facilities of your esteemed club on cash.');
    line('Thanking you in advance'); doc.moveDown(); line('Yours Sincerely');
    const sig = safeUploadPath('LogoAndSignature', 'signature.png');
    if (sig && existsSync(sig)) { doc.image(sig, 40, doc.y + 4, { width: 100 }); doc.y += 50; } else doc.moveDown(2);
    line('______________________'); line(g.officerName, {}, true); line(`${g.designation} ${g.name}`); line(g.officerNumber, {}, true);
    doc.font('Helvetica-Oblique').fontSize(10).text('Generated by Gymkhana Central', 40, 780, { align: 'center', width: 515 });
    doc.end();
    await new Promise<void>((res, rej) => { out.on('finish', () => res()); out.on('error', rej); });
  }
}
