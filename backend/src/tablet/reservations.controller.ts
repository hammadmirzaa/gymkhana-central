// The member app's room reservations, table reservations, help desk and manual-attendance list.
// Same addresses and answers as the old Reservations controller (the apps call these without a login token, as before).
// The WhatsApp / push messages the old code sent after each change are not sent (messaging is left out for now).
import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { ci, localNow, parseWallClock, toDotNetJson } from '../common/dotnet-json.js';
import { Public } from '../auth/auth.decorators.js';

const HRS = 'hotel.Restaurant';
const msg = (e: any) => String(e?.message ?? e);
const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v));
const crash = (res: Response) => res.status(500).send();
const send = (res: Response, v: unknown) => res.json(toDotNetJson(v));
const p2 = (n: number) => String(n).padStart(2, '0');
const T = (col: string, alias: string) => `CONVERT(varchar(16), ${col}, 108) AS ${alias}`;

/** DateTime.Parse(...).Date as the old code read it (US style text the apps send: 12/05/2026, 2026-12-05, 5 Dec 2026). */
function parseDate(s: unknown): Date {
  const str = String(s ?? '').trim();
  const w = parseWallClock(str);
  if (w) return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()));
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(str);
  if (m) return new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
  const d = new Date(str);
  if (!str || Number.isNaN(d.getTime())) throw new Error(`The string '${str}' was not recognized as a valid DateTime.`);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}
/** TimeSpan.Parse(DateTime.Parse(text).ToString("HH:mm")) -> "HH:mm:00". */
function parseTime(s: unknown): string {
  const str = String(s ?? '').trim();
  const m = /(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(AM|PM)?/i.exec(str);
  if (!m) throw new Error(`The string '${str}' was not recognized as a valid DateTime.`);
  let h = +m[1];
  if (m[3]) { const pm = m[3].toUpperCase() === 'PM'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return `${p2(h)}:${m[2]}:00`;
}

@Public()
@Controller('api/Reservations')
export class ReservationsController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private q = (text: string, p?: Record<string, unknown>) => this.db.query('gymkhana', text, p);
  private member = async (id: unknown) => (await this.q('SELECT TOP 1 MemberId FROM dbo.tblMembers WHERE MemberId = @m', { m: id ?? null }))[0] ?? null;

  @Get('GetResturent')
  async restaurants() {
    const list = await this.repo.list(HRS, {});
    return { isSuccess: true, message: 'Record get successfully', result: list };
  }

  @Post('GetManualAttendance') @HttpCode(200)
  async manual(@Body() b: any) {
    const r = ci(b);
    const none = new Date(Date.UTC(1, 0, 1));
    const rows = await this.q(`SELECT m.DocDate AS documentDate, m.created_at AS createdAt, f.FacilityName AS facilityName FROM dbo.tblManualAttendance m JOIN dbo.tblFacilitySegmentMasters f ON m.FacilityCode = f.FacilityCode
      WHERE m.MemberId = @m AND m.DocDate > @f AND m.DocDate < @t`, { m: r.memberid ?? null, f: parseWallClock(r.fromdate) ?? none, t: parseWallClock(r.todate) ?? none });
    return { isSuccess: true, message: 'Record get successfully', result: rows };
  }

  @Get('GetRoomReservation')
  async rooms(@Query('memberId') memberId?: string) {
    const rows = await this.q(`SELECT Id AS id, BDate AS bdate, ${T('BTime', 'btime')}, NoofRooms AS noofRooms, NoofDays AS noofDays, Remarks AS remarks, Status AS status FROM dbo.RoomReservation WHERE Memberid = @m`, { m: memberId ?? null });
    return { isSuccess: true, message: 'Record get successfully', result: rows };
  }

  @Post('UpdateRoomReservation') @HttpCode(200)
  async updateRoom(@Query('id') id?: string, @Query('Status') status?: string) {
    try {
      const n = Number(id);
      const row = (await this.q('SELECT Id FROM dbo.RoomReservation WHERE Id = @i', { i: n }))[0];
      if (!row) return { isSuccess: false, message: 'Reservation not found.' };
      await this.q('UPDATE dbo.RoomReservation SET Status = @s WHERE Id = @i', { s: status ?? null, i: n });
      return { isSuccess: true, message: 'Record Updated Successfully' };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Post('RoomReservation') @HttpCode(200)
  async addRoom(@Body() b: any) {
    try {
      const r = ci(b);
      const bdate = parseDate(r.bdate), btime = parseTime(r.btime), now = localNow();
      const id = Number(r.id) || 0;
      await this.q(`INSERT INTO dbo.RoomReservation (${id ? 'Id, ' : ''}Memberid, BDate, BTime, NoofRooms, NoofDays, Remarks, Advance, Created_Date, Created_Time, Status) VALUES (${id ? '@id, ' : ''}@m, @bd, CAST(@bt AS time), @nr, @nd, @rm, @ad, @cd, CAST(@ct AS time), 'Pending')`,
        { id, m: r.memberid ?? null, bd: bdate, bt: btime, nr: num(r.noofrooms), nd: num(r.noofdays), rm: r.remarks ?? null, ad: num(r.advance), cd: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), ct: `${p2(now.getUTCHours())}:${p2(now.getUTCMinutes())}:${p2(now.getUTCSeconds())}` });
      if (!(await this.member(r.memberid))) return { isSuccess: false, message: 'Member not found.' };
      return { isSuccess: true, message: 'Record successfully Inserted', result: { id, memberid: r.memberid ?? null, bdate: r.bdate ?? null, btime: r.btime ?? null, noofRooms: num(r.noofrooms), noofDays: num(r.noofdays), remarks: r.remarks ?? null, advance: num(r.advance) } };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Get('GetTableReservation')
  async tables(@Query('memberId') memberId?: string) {
    const rows = await this.q(`SELECT ID AS id, CDate AS cdate, ${T('CTime', 'ctime')}, NoPerson AS noPerson, Resturant AS resturant, Remarks AS remarks, status FROM dbo.TableReservation WHERE Memberid = @m`, { m: memberId ?? null });
    return { isSuccess: true, message: 'Record get successfully', result: rows };
  }

  @Get('TabGetTableReservation')
  async tabTables(@Res() res: Response, @Query('date') date?: string, @Query('resid') resid?: string) {
    const rest = await this.repo.first(HRS, `${this.repo.col(HRS, 'ResId')} = @r`, { r: Number(resid) || 0 });
    if (!rest) return crash(res);
    const day = parseDate(date);
    const rows = await this.q(`SELECT r.ID AS id, r.CDate AS cdate, ${T('r.CTime', 'ctime')}, r.NoPerson AS noPerson, r.Resturant AS resturant, r.Remarks AS remarks, r.status AS status, m.FullName AS fullName FROM dbo.TableReservation r JOIN dbo.tblMembers m ON r.Memberid = m.MemberId
      WHERE r.Resturant = @n AND CAST(r.CDate AS date) = @d`, { n: rest.name, d: day });
    const count = (s: string) => rows.filter((x: any) => x.status === s).length;
    send(res, { isSuccess: true, message: 'Record get successfully', result: rows, summary: { pending: count('Pending'), confirm: count('Confirm'), cancel: count('Cancel') } });
  }

  @Post('UpdateTableReservation') @HttpCode(200)
  async updateTable(@Query('id') id?: string, @Query('Status') status?: string) {
    try {
      const n = Number(id);
      const row = (await this.q('SELECT TOP 1 ID FROM dbo.TableReservation WHERE ID = @i', { i: n }))[0];
      if (!row) return { isSuccess: false, message: 'Reservation not found.' };
      await this.q('UPDATE dbo.TableReservation SET status = @s WHERE ID = @i', { s: status ?? null, i: n });
      return { isSuccess: true, message: 'Record Updated Successfully' };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Post('TableReservation') @HttpCode(200)
  async addTable(@Body() b: any) {
    try {
      const r = ci(b);
      const cdate = parseDate(r.cdate), ctime = parseTime(r.ctime), now = localNow();
      const id = Number(r.id) || 0;
      await this.q(`INSERT INTO dbo.TableReservation (${id ? 'ID, ' : ''}Memberid, CDate, CTime, NoPerson, Remarks, Resturant, Created_Date, status, Created_Time) VALUES (${id ? '@id, ' : ''}@m, @cd, CAST(@ct AS time), @np, @rm, @rs, @cr, 'Pending', CAST(@crt AS time))`,
        { id, m: r.memberid ?? null, cd: cdate, ct: ctime, np: num(r.noperson), rm: r.remarks ?? null, rs: r.resturant ?? null, cr: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), crt: `${p2(now.getUTCHours())}:${p2(now.getUTCMinutes())}:${p2(now.getUTCSeconds())}` });
      if (!(await this.member(r.memberid))) return { isSuccess: false, message: 'Member not found.' };
      return { isSuccess: true, message: 'Record successfully Inserted', result: { id, memberid: r.memberid ?? null, cdate: r.cdate ?? null, ctime: r.ctime ?? null, noPerson: num(r.noperson), remarks: r.remarks ?? null, resturant: r.resturant ?? null } };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Get('GeAlltHelpDesk')
  async allHelp() {
    const rows = await this.q(`SELECT Id AS id, Memberid AS memberid, CDate AS cdate, ${T('CTime', 'ctime')}, ComplaintType AS complaintType, Remarks AS remarks, Status AS status, Reply AS reply FROM dbo.HelpDesk`);
    return { isSuccess: true, message: 'Record get successfully', result: rows };
  }

  @Get('GetHelpDesk')
  async help(@Query('memberId') memberId?: string) {
    const rows = await this.q(`SELECT Id AS id, CDate AS cdate, ${T('CTime', 'ctime')}, ComplaintType AS complaintType, Remarks AS remarks, Status AS status FROM dbo.HelpDesk WHERE Memberid = @m`, { m: memberId ?? null });
    return { isSuccess: true, message: 'Record get successfully', result: rows };
  }

  @Post('UpdateHelpDesk') @HttpCode(200)
  async reply(@Query('id') id?: string, @Query('Reply') reply?: string) {
    try {
      const n = Number(id);
      const row = (await this.q('SELECT TOP 1 Memberid FROM dbo.HelpDesk WHERE Id = @i', { i: n }))[0];
      if (!row) return { isSuccess: false, message: 'Helpdesk not found.' };
      await this.q('UPDATE dbo.HelpDesk SET Status = 1, Reply = @r WHERE Id = @i', { r: reply ?? null, i: n });
      if (!(await this.member(row.Memberid))) return { isSuccess: false, message: 'Member not found.' };
      return { isSuccess: true, message: 'Record Updated Successfully' };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }

  @Post('HelpDesk') @HttpCode(200)
  async addHelp(@Body() b: any) {
    try {
      const r = ci(b), now = localNow();
      const id = Number(r.id) || 0;
      await this.q(`INSERT INTO dbo.HelpDesk (${id ? 'Id, ' : ''}Memberid, CDate, CTime, ComplaintType, Remarks, Status, Reply) VALUES (${id ? '@id, ' : ''}@m, @cd, CAST(@ct AS time), @ty, @rm, 0, '')`,
        { id, m: r.memberid ?? null, cd: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), ct: `${p2(now.getUTCHours())}:${p2(now.getUTCMinutes())}:${p2(now.getUTCSeconds())}`, ty: r.complainttype ?? null, rm: r.remarks ?? null });
      if (!(await this.member(r.memberid))) return { isSuccess: false, message: 'Member not found.' };
      return { isSuccess: true, message: 'Record successfully Inserted', result: { id, memberid: r.memberid ?? null, complaintType: r.complainttype ?? null, remarks: r.remarks ?? null } };
    } catch (e) { return { isSuccess: false, message: msg(e) }; }
  }
}
