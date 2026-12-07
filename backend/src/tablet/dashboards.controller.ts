// The web dashboards for games, rooms and store. Same addresses and answers as the old GameDashboard / RoomsDashboard / StoreDashboard controllers.
// (The old ones had no login check at all; here they need the matching right: GAMES, ROOM, STORE.)
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { ci, parseWallClock } from '../common/dotnet-json.js';
import { Act, RightFor } from '../auth/auth.decorators.js';

const msg = (e: any) => String(e?.message ?? e);
const dec = (v: unknown) => Number(v ?? 0) || 0;
/** .NET decimal Math.Round(x, 2) (halves go to the even digit). */
export const round2 = (v: number) => { const s = v * 100, f = Math.floor(s), d = s - f; return (Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(s)) / 100; };

@RightFor('GAMES')
@Controller('api/GameDashboard')
export class GameDashboardController {
  constructor(private db: DbService) {}

  @Act('view') @Post('GetGameDashboard') @HttpCode(200)
  async get(@Body() b: any) {
    const r = ci(b);
    const p = { f: parseWallClock(r.fromdate), t: parseWallClock(r.todate) };
    const roomInfos = await this.db.query('gymkhana', `SELECT f.facility_description AS name, COUNT(*) AS count FROM dbo.tblManualAttendance ma JOIN dbo.tblFacilitySegmentMasters fsm ON ma.FacilityCode = fsm.FacilityCode JOIN dbo.facilities f ON fsm.MainFacilityCode = f.facility_code
      WHERE fsm.IsAttendenceBase = 1 AND ma.AttendanceDate >= @f AND ma.AttendanceDate <= @t GROUP BY f.facility_description ORDER BY COUNT(*) DESC`, p);
    const sales = await this.db.query('gymkhana', `SELECT f.facility_description AS name, COUNT(*) AS count, SUM(invd.Amount) AS sales FROM dbo.facilities f JOIN dbo.tblFacilitySegmentMasters fsm ON f.facility_code = fsm.MainFacilityCode JOIN dbo.tblInvoiceDetails invd ON fsm.FacilityCode = invd.FacilityCode
      JOIN dbo.tblInvoiceMasters inv ON invd.InvoiceId = inv.id WHERE fsm.IsAttendenceBase = 1 AND inv.InvoiceDate >= @f AND inv.InvoiceDate <= @t GROUP BY f.facility_description`, p);
    const total = sales.reduce((a: number, x: any) => a + x.count, 0);
    const pct = (c: number) => (total === 0 ? 0 : (c / total) * 100).toFixed(2);
    const roomSalesList = sales.map((g: any) => ({ id: 0, name: g.name, capacity: pct(g.count), percentageUsed: pct(g.count), count: g.count, sales: g.sales }));
    return { isSuccess: true, message: 'Record retrieved successfully', details: { roomInfos, roomSalesList } };
  }
}

@RightFor('ROOM')
@Controller('api/RoomsDashboard')
export class RoomsDashboardController {
  constructor(private db: DbService) {}
  private h = (t: string, p?: Record<string, unknown>) => this.db.query('hotel', t, p);
  private one = async (t: string, p?: Record<string, unknown>) => Number((await this.h(t, p))[0]?.n ?? 0);

  @Act('view') @Post('GetRoomsDashboard') @HttpCode(200)
  async get(@Body() b: any) {
    try {
      const r = ci(b);
      const day = (v: unknown) => { const d = parseWallClock(v) ?? new Date(Date.UTC(1, 0, 1)); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
      const bDate = day(r.todate), from = day(r.fromdate);
      const to = new Date(bDate.getTime() + 86400000 - 1), chartFrom = new Date(bDate.getTime() - 6 * 86400000), chartTo = to;
      const nc = `Status IS NOT NULL AND Status NOT LIKE 'canceled'`;
      const P = { b: bDate, f: from, t: to };
      const totalReservation = await this.one(`SELECT COUNT(*) n FROM dbo.RoomReservation WHERE ${nc} AND cdate >= @f AND cdate <= @t`, P);
      const todayReservation = await this.one(`SELECT COUNT(*) n FROM dbo.RoomReservation WHERE ${nc} AND CAST(cdate AS date) = @b`, P);
      const upcomingReserved = await this.one(`SELECT COUNT(*) n FROM dbo.RoomReservation WHERE ${nc} AND CAST(DOA AS date) > @b`, P);
      const appReservation = await this.one(`SELECT COUNT(*) n FROM dbo.RoomReservation WHERE ${nc} AND cdate >= @f AND cdate <= @t AND Ctype IS NOT NULL AND Ctype LIKE 'app'`, P);
      const appUpcomingReserved = await this.one(`SELECT COUNT(*) n FROM dbo.RoomReservation WHERE ${nc} AND CAST(DOA AS date) > @b AND Ctype IS NOT NULL AND Ctype LIKE 'app'`, P);
      const checkIn = await this.one(`SELECT COUNT(*) n FROM dbo.CheckInOut WHERE CAST(ArrivalDt AS date) = @b`, P);
      const checkOut = await this.one(`SELECT COUNT(*) n FROM dbo.CheckoutMain WHERE CAST(cdate AS date) = @b`, P);
      const checkInRange = await this.one(`SELECT COUNT(*) n FROM dbo.CheckInOut WHERE ArrivalDt >= @f AND ArrivalDt <= @t`, P);
      const checkOutRange = await this.one(`SELECT COUNT(*) n FROM dbo.CheckoutMain WHERE cdate >= @f AND cdate <= @t`, P);
      const noOfRooms = await this.one('SELECT COUNT(*) n FROM dbo.Room');
      const availableRooms = await this.one(`SELECT COUNT(*) n FROM dbo.Room WHERE OOO = '0' AND Status IS NOT NULL AND Status LIKE 'unoccupied'`);
      const occupiedRooms = await this.one(`SELECT COUNT(*) n FROM dbo.Room WHERE OOO = '0' AND Status IS NOT NULL AND Status LIKE 'occupied'`);
      const cash = await this.one(`SELECT SUM(Amount) n FROM dbo.RoomCr WHERE CDate >= @f AND CDate <= @t AND Type IS NOT NULL AND Type LIKE 'cash'`, P);
      const creditCard = await this.one(`SELECT SUM(Amount) n FROM dbo.RoomCr WHERE CDate >= @f AND CDate <= @t AND Type IS NOT NULL AND Type LIKE 'Credit card'`, P);
      const credit = await this.one(`SELECT SUM(GTotal) n FROM dbo.CheckoutMain WHERE cdate >= @f AND cdate <= @t AND RType IS NOT NULL AND RType LIKE 'Credit'`, P);
      const s = (await this.h(`SELECT SUM(Rent) AS Rent, SUM(Mini) AS Mini, SUM(Landry) AS Landry, SUM(Meal) AS Meal, SUM(Phone) AS Phone, SUM(Sundry) AS Sundry, SUM(Extra) AS Extra, SUM(Cafe) AS Cafe, SUM(Pool) AS Pool, SUM(Hall) AS Hall, SUM(Marala) AS Marala, SUM(BedTax) AS BedTax FROM dbo.RoomClos WHERE Cdate >= @f AND Cdate <= @t HAVING COUNT(*) > 0`, P))[0];
      let roomSales: any[] = [];
      if (s) {
        const rows = [['Room Rent', s.Rent], ['Mini Bar Sale', s.Mini], ['Laundry Sale', s.Landry], ['Meal', s.Meal], ['Phone', s.Phone], ['Sundry', s.Sundry], ['Extra Bed', s.Extra], ['Cafe', s.Cafe], ['Pool', s.Pool], ['Hall', s.Hall], ['Marala', s.Marala], ['Bed Tax', s.BedTax]].map(([name, v]) => ({ name, sales: dec(v) })).filter((x) => x.sales > 0);
        const tot = rows.reduce((a, x) => a + x.sales, 0);
        roomSales = rows.map((x) => ({ ...x, percentage: tot === 0 ? 0 : round2((x.sales / tot) * 100) })).sort((a, c) => c.sales - a.sales);
      }
      const todayReservations: any[] = (await this.h(`SELECT TOP 15 MemberID AS memberId, GuestName AS guestName, RoomType AS roomType FROM dbo.RoomReservation WHERE ${nc} AND CAST(cdate AS date) = @b ORDER BY RID DESC`, P)).map((x: any) => ({ ...x, guestPhone: null }));
      const inHouse: any[] = (await this.h(`SELECT TOP 15 COALESCE(rm.RoomNo, cio.Room) AS roomNo, cio.Name AS guestName, cio.MemberID AS memberId FROM dbo.CheckInOut cio LEFT JOIN dbo.Room rm ON cio.Room = rm.RoomNo WHERE ISNULL(cio.Status, 0) = 0 ORDER BY cio.SR DESC`)).map((x: any) => ({ ...x, guestPhone: null }));
      const ids = [...new Set([...todayReservations, ...inHouse].map((x) => x.memberId).filter((x: any) => x && String(x).trim() !== ''))];
      if (ids.length) {
        const phones = await this.db.query('gymkhana', 'SELECT MemberId, Phone FROM dbo.tblMembers WHERE Phone IS NOT NULL');
        const map = new Map<string, string>();
        for (const m of phones) { const k = String(m.MemberId ?? '').toLowerCase(); if (!map.has(k)) map.set(k, m.Phone ?? ''); }
        for (const x of [...todayReservations, ...inHouse]) { const v = x.memberId && map.get(String(x.memberId).toLowerCase()); if (v !== undefined && v !== false && x.memberId) x.guestPhone = v; }
      }
      const raw = await this.h(`SELECT CAST(Cdate AS date) AS d, COUNT(DISTINCT Room) AS occupied FROM dbo.RoomClos WHERE Cdate >= @cf AND Cdate <= @ct AND ISNULL(Rent, 0) > 0 GROUP BY CAST(Cdate AS date)`, { cf: chartFrom, ct: chartTo });
      const roomOccupancy = Array.from({ length: 7 }, (_, i) => { const d = new Date(chartFrom.getTime() + i * 86400000); return { date: d, occupied: raw.find((x: any) => x.d.getTime() === d.getTime())?.occupied ?? 0 }; });
      const days = bDate.getUTCDate() === 0 ? 1 : bDate.getUTCDate();
      const tonightRent = dec((await this.h('SELECT SUM(ISNULL(Rent, 0)) AS n FROM dbo.RoomClos WHERE CAST(Cdate AS date) = @b', P))[0]?.n);
      const monthRent = dec((await this.h('SELECT SUM(ISNULL(Rent, 0)) AS n FROM dbo.RoomClos WHERE MONTH(Cdate) = MONTH(@b) AND YEAR(Cdate) = YEAR(@b)', P))[0]?.n);
      const rent = { totalTonight: tonightRent, totalToday: monthRent, averageToday: round2(monthRent / days) };
      const t = (await this.h(`SELECT SUM(ISNULL(Male, 0)) AS m, SUM(ISNULL(Female, 0)) AS f, SUM(ISNULL(Kids, 0)) AS k, COUNT(*) AS o FROM dbo.CheckInOut WHERE ISNULL(Status, 0) = 0 OR (CAST(CODate AS date) = @b AND CAST(ArrivalDt AS date) = @b) HAVING COUNT(*) > 0`, P))[0];
      const d = (await this.h('SELECT SUM(ISNULL(Male, 0)) AS m, SUM(ISNULL(Female, 0)) AS f, SUM(ISNULL(Kids, 0)) AS k, SUM(TDOcc) AS o FROM dbo.vwTdocc HAVING COUNT(*) > 0'))[0];
      const tm = dec(t?.m), tf = dec(t?.f), tk = dec(t?.k), tocc = t?.o ?? 0, dm = dec(d?.m), df = dec(d?.f), dk = dec(d?.k), docc = d?.o ?? 0;
      const pax = { tonightMale: Math.round(tm), tonightFemale: Math.round(tf), tonightKids: Math.round(tk), todayMale: Math.round(dm), todayFemale: Math.round(df), todayKids: Math.round(dk), avgMale: round2(dm / days), avgFemale: round2(df / days), avgKids: round2(dk / days), avgPax: 0, tonightPax: 0, todayPax: 0 };
      pax.tonightPax = pax.tonightMale + pax.tonightFemale + pax.tonightKids; pax.todayPax = pax.todayMale + pax.todayFemale + pax.todayKids;
      const occupancy = { totalRooms: noOfRooms, tonightOccupiedRooms: tocc, todayOccupiedRooms: docc, tonightOccupancyPercent: noOfRooms === 0 ? 0 : round2((tocc / noOfRooms) * 100), todayAvgOccupied: round2(docc / days), todayOccupancyPercent: noOfRooms === 0 ? 0 : round2((docc / (noOfRooms * days)) * 100) };
      return BaseResponse.success({ totalReservation, todayReservation, upcomingReserved, appReservation, appUpcomingReserved, noOfRooms, availableRooms, occupiedRooms, checkIn, checkOut, checkInRange, checkOutRange, cash, creditCard, credit, roomSales, roomOccupancy, todayReservations, inHouseStatus: inHouse, pax, rent, occupancy }, 'Rooms dashboard loaded.');
    } catch (e) { return BaseResponse.error('Failed to load rooms dashboard: ' + msg(e)); }
  }
}
