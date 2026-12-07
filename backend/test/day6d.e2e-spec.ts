// Day 6 (part D): room and table reservations, help desk and the manual-attendance list (member app). Reads are compared with the OLD API on the same data;
// writes are done once through the old API and once through the new one, and the rows they leave are compared.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, hsql, oldApi, sql } from './helpers.js';

const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};
const MID = '99-D6D01-00';
const call = (who: 'old' | 'new', path: string, body?: unknown) => (who === 'old' ? oldApi(path, { method: 'POST', body }) : api(path, { method: 'POST', body }));
async function wipe() {
  await sql(`DELETE FROM RoomReservation WHERE Memberid = @m; DELETE FROM TableReservation WHERE Memberid = @m; DELETE FROM HelpDesk WHERE Memberid = @m; DELETE FROM tblManualAttendance WHERE MemberId = @m; DELETE FROM tblMembers WHERE memberId = @m`, { m: MID });
}
beforeAll(async () => { await wipe(); await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit], Pin) VALUES (@m, '01', 'E2E Reservation Member', 1, 0, 50000, '1111')`, { m: MID }); });
afterAll(async () => { await wipe(); await closeDb(); });

describe('Read parity with the old API', () => {
  it('restaurants, existing table reservations, help desk', async () => {
    await same('/api/Reservations/GetResturent');
    const ms = (await sql(`SELECT DISTINCT TOP 3 Memberid m FROM TableReservation`)).map((r: any) => r.m);
    for (const m of [...ms, 'NO-ONE']) { await same(`/api/Reservations/GetTableReservation?memberId=${m}`); await same(`/api/Reservations/GetRoomReservation?memberId=${m}`); await same(`/api/Reservations/GetHelpDesk?memberId=${m}`); }
    await same('/api/Reservations/GeAlltHelpDesk');
    const t = (await sql(`SELECT TOP 2 Resturant r, CDate d FROM TableReservation`));
    const res = (await hsql(`SELECT ResId, Name FROM restaurant`));
    for (const x of t) { const id = res.find((y: any) => y.Name === x.r)?.ResId ?? 1; await same(`/api/Reservations/TabGetTableReservation?date=${x.d.toISOString().slice(0, 10)}&resid=${id}`); }
    await same('/api/Reservations/TabGetTableReservation?date=2020-01-01&resid=1'); await same('/api/Reservations/TabGetTableReservation?date=2020-01-01&resid=99999');
    await same('/api/Reservations/GetManualAttendance', { method: 'POST', body: { MemberId: MID, fromDate: '2020-01-01', toDate: '2030-01-01' } });
  });
});

describe('Writes leave the same rows in the old and the new API', () => {
  const strip = (r: any) => { const o: any = {}; for (const [k, v] of Object.entries(r)) if (!['Id', 'ID', 'Created_Date', 'Created_Time', 'CDate', 'CTime'].includes(k)) o[k] = v instanceof Date ? 'date' : v; return o; };
  const snap = async (t: string) => (await sql(`SELECT * FROM ${t} WHERE Memberid=@m ORDER BY 1`, { m: MID })).map(strip);
  it('a room reservation is asked for, then confirmed', async () => {
    const r: any = {};
    const body = { Id: 0, Memberid: MID, Bdate: '2026-12-20', Btime: '07:30 PM', NoofRooms: 2, NoofDays: 3, Remarks: 'quiet room', Advance: 5000 };
    for (const who of ['old', 'new'] as const) { await sql('DELETE FROM RoomReservation WHERE Memberid=@m', { m: MID }); r[who] = await call(who, '/api/Reservations/RoomReservation', body); r[who + 's'] = await snap('RoomReservation'); r[who + 'time'] = (await sql('SELECT CONVERT(varchar(8), BTime, 108) t FROM RoomReservation WHERE Memberid=@m', { m: MID }))[0].t; }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toMatchObject({ isSuccess: true, message: 'Record successfully Inserted' });
    expect(r.news).toEqual(r.olds); expect(r.newtime).toBe('19:30:00'); expect(r.news[0]).toMatchObject({ Status: 'Pending', NoofRooms: 2 });
    for (const who of ['old', 'new'] as const) r[who + 'get'] = await (who === 'old' ? oldApi : api)(`/api/Reservations/GetRoomReservation?memberId=${MID}`);
    const strId = (j: any) => { const x = JSON.parse(JSON.stringify(j)); x.result.forEach((q: any) => delete q.id); return x; };
    expect(canon(strId(r.newget.json))).toEqual(canon(strId(r.oldget.json)));
    const id = (await sql('SELECT TOP 1 Id i FROM RoomReservation WHERE Memberid=@m', { m: MID }))[0].i;
    expect((await call('old', `/api/Reservations/UpdateRoomReservation?id=${id}&Status=Confirm`)).json.message).toContain("was of type 'int', which does not match the property type of 'decimal'");
    expect((await call('new', `/api/Reservations/UpdateRoomReservation?id=${id}&Status=Confirm`)).json).toEqual({ isSuccess: true, message: 'Record Updated Successfully' });
    expect((await snap('RoomReservation'))[0].Status).toBe('Confirm');
    const miss = { ...body, Memberid: 'NO-SUCH' };
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/Reservations/RoomReservation', miss);
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toEqual({ isSuccess: false, message: 'Member not found.' });
    await sql(`DELETE FROM RoomReservation WHERE Memberid = 'NO-SUCH'`);
  });
  it('a table reservation is asked for, listed for the restaurant, then cancelled', async () => {
    const r: any = {};
    const rest = (await hsql(`SELECT TOP 1 ResId, Name FROM restaurant WHERE Status = 1`))[0];
    const body = { Id: 0, Memberid: MID, Cdate: '2026-12-21', Ctime: '08:15 PM', NoPerson: 6, Remarks: 'birthday', Resturant: rest.Name };
    for (const who of ['old', 'new'] as const) { await sql('DELETE FROM TableReservation WHERE Memberid=@m', { m: MID }); r[who] = await call(who, '/api/Reservations/TableReservation', body); r[who + 's'] = await snap('TableReservation'); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json.isSuccess).toBe(true); expect(r.news).toEqual(r.olds);
    await same(`/api/Reservations/TabGetTableReservation?date=2026-12-21&resid=${rest.ResId}`);
    const list = await api(`/api/Reservations/TabGetTableReservation?date=2026-12-21&resid=${rest.ResId}`);
    expect(list.json.summary).toEqual({ pending: 1, confirm: 0, cancel: 0 });
    for (const who of ['old', 'new'] as const) { const id = (await sql('SELECT TOP 1 ID i FROM TableReservation WHERE Memberid=@m', { m: MID }))[0].i; r[who] = await call(who, `/api/Reservations/UpdateTableReservation?id=${id}&Status=Cancel`); r[who + 's'] = await snap('TableReservation'); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.news).toEqual(r.olds); expect(r.news[0].status).toBe('Cancel');
    await same('/api/Reservations/UpdateTableReservation?id=999999999&Status=Cancel', { method: 'POST' });
  });
  it('a complaint is lodged, then answered', async () => {
    const r: any = {};
    const body = { Id: 0, Memberid: MID, ComplaintType: 'Food', Remarks: 'cold food' };
    for (const who of ['old', 'new'] as const) { await sql('DELETE FROM HelpDesk WHERE Memberid=@m', { m: MID }); r[who] = await call(who, '/api/Reservations/HelpDesk', body); r[who + 's'] = await snap('HelpDesk'); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json.isSuccess).toBe(true); expect(r.news).toEqual(r.olds); expect(r.news[0]).toMatchObject({ Status: false, Reply: '' });
    for (const who of ['old', 'new'] as const) { const id = (await sql('SELECT TOP 1 Id i FROM HelpDesk WHERE Memberid=@m', { m: MID }))[0].i; r[who] = await call(who, `/api/Reservations/UpdateHelpDesk?id=${id}&Reply=Sorry`); r[who + 's'] = await snap('HelpDesk'); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.news).toEqual(r.olds); expect(r.news[0]).toMatchObject({ Status: true, Reply: 'Sorry' });
    await same('/api/Reservations/UpdateHelpDesk?id=999999999&Reply=x', { method: 'POST' });
    await same(`/api/Reservations/GetHelpDesk?memberId=NO-ONE`);
  });
});
