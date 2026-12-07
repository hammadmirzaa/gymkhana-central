// Day 6 (part E): the games / facility app. Reads are compared with the OLD API on the same data;
// writes are done once through the old API and once through the new one, and the rows they leave are compared.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { api, canon, closeDb, oldApi, sql, E2E_PASSWORD } from './helpers.js';

const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};
const MID = '99-D6E01-00';
const call = (who: 'old' | 'new', path: string, body?: unknown) => (who === 'old' ? oldApi(path, { method: 'POST', body }) : api(path, { method: 'POST', body }));
const users: number[] = []; let gameRole = 0;
async function wipe() {
  await sql(`DELETE FROM tblManualAttendance WHERE MemberId = @m; DELETE FROM tblInvoiceDetails WHERE InvoiceId IN (SELECT id FROM tblInvoiceMasters WHERE memberId=@m); DELETE FROM tblInvoiceMasters WHERE memberId = @m;
             DELETE FROM tblMembersFacilities WHERE MemberId = @m; DELETE FROM tblMembers WHERE memberId = @m; DELETE FROM UserFaclities WHERE UserId IN (SELECT id FROM users WHERE email LIKE 'e2e.d6e%'); DELETE FROM users WHERE email LIKE 'e2e.d6e%'; DELETE FROM roles WHERE role_name = 'games' AND created_at IS NULL AND id > 100000`, { m: MID });
}
beforeAll(async () => {
  await wipe();
  await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit], Pin) VALUES (@m, '01', 'E2E Games Member', 1, 1, 50000, '1111')`, { m: MID });
  gameRole = (await sql(`SELECT TOP 1 id FROM roles WHERE role_name = 'games'`))[0]?.id ?? 0;
});
afterAll(async () => { await wipe(); await closeDb(); });

describe('Read parity with the old API', () => {
  it('login of games staff and their facilities', async () => {
    await same('/api/FacilityAttendance/login', { method: 'POST', body: { Username: 'nobody@x.y', Password: 'x' } });
    const hash = await bcrypt.hash(E2E_PASSWORD, 10);
    // a user whose role is not "games" is refused the same way; a "games" user is let in the same way (if the club has that role)
    for (const role of [1, gameRole].filter((x) => x > 0)) {
      const e = `e2e.d6e.${role}@local.test`;
      await sql(`INSERT INTO users (name, email, password, role_id, created_at, updated_at) VALUES ('E2E', @e, @p, @r, GETDATE(), GETDATE())`, { e, p: hash, r: role });
      const id = (await sql('SELECT id FROM users WHERE email=@e', { e }))[0].id; users.push(id);
      const [n, o] = [await call('new', '/api/FacilityAttendance/login', { Username: e, Password: E2E_PASSWORD }), await call('old', '/api/FacilityAttendance/login', { Username: e, Password: E2E_PASSWORD })];
      expect(canon(n.json)).toEqual(canon(o.json));
      await same('/api/FacilityAttendance/login', { method: 'POST', body: { Username: e, Password: 'wrong' } });
      await same(`/api/FacilityAttendance/GetUserFacilities?userId=${id}`, { method: 'POST' });
    }
    const uf = (await sql('SELECT TOP 3 UserId u FROM UserFaclities GROUP BY UserId')).map((x: any) => x.u);
    for (const u of [...uf, 999999]) await same(`/api/FacilityAttendance/GetUserFacilities?userId=${u}`, { method: 'POST' });
  });
  it('fixed facilities of members and the facility list', async () => {
    const ms = (await sql(`SELECT DISTINCT TOP 4 MemberId m FROM tblMembersFacilities ORDER BY MemberId`)).map((x: any) => x.m);
    for (const m of [...ms, 'NO-ONE', MID]) await same(`/api/FacilityAttendance/GetFixedFacilities?memberId=${encodeURIComponent(m)}`);
    await same('/api/FacilityBooking/GetFacilityAttendaceList', { method: 'POST' });
  });
});

describe('Writes leave the same rows in the old and the new API', () => {
  const strip = (r: any) => { const o: any = {}; for (const [k, v] of Object.entries(r)) if (!['id', 'Id', 'InvoiceId', 'TimeIn', 'created_at', 'Created_at'].includes(k)) o[k] = v instanceof Date ? 'date' : v; return o; };
  it('attendance is marked for two facilities', async () => {
    const r: any = {};
    const body = { memberId: MID, Remarks: 'morning', AttendanceDate: '2026-12-05T00:00:00', facilitiesCode: [{ facilitiesCode: '21001', facilitiesName: 'x', rate: 100, qty: 1, amount: 100 }, { facilitiesCode: '02001', rate: 0, qty: 1, amount: 0 }] };
    const snap = async () => (await sql('SELECT * FROM tblManualAttendance WHERE MemberId=@m ORDER BY id', { m: MID })).map(strip);
    for (const who of ['old', 'new'] as const) { await sql('DELETE FROM tblManualAttendance WHERE MemberId=@m', { m: MID }); r[who] = await call(who, '/api/FacilityAttendance/CreateFacilityAttendance', body); r[who + 's'] = await snap(); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toEqual({ isSuccess: true, message: 'Record Insert successfully' });
    expect(r.news).toEqual(r.olds); expect(r.news.length).toBe(2);
    for (const who of ['old', 'new'] as const) r[who] = await call(who, '/api/FacilityAttendance/CreateFacilityAttendance', { Remarks: 'x' });
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json.message).toBe('Member ID is required.');
    await same('/api/Reservations/GetManualAttendance', { method: 'POST', body: { MemberId: MID, fromDate: '2026-12-01', toDate: '2026-12-31' } });
  });
  it('a facility is billed to the member', async () => {
    const r: any = {};
    const body = { memberId: MID, InvoiceDate: '2026-12-05T00:00:00', Total: 300, userId: 'game1', facilitiesCode: [{ facilitiesCode: '21001', rate: 100, qty: 2, amount: 200 }, { facilitiesCode: '02001', rate: 100, qty: 1, amount: 100 }] };
    const snap = async () => ({ m: (await sql('SELECT * FROM tblInvoiceMasters WHERE memberId=@m', { m: MID })).map(strip), d: (await sql('SELECT d.* FROM tblInvoiceDetails d JOIN tblInvoiceMasters m ON m.id=d.InvoiceId WHERE m.memberId=@m ORDER BY d.FacilityCode', { m: MID })).map(strip) });
    const clean = () => sql(`DELETE FROM tblInvoiceDetails WHERE InvoiceId IN (SELECT id FROM tblInvoiceMasters WHERE memberId=@m); DELETE FROM tblInvoiceMasters WHERE memberId=@m`, { m: MID });
    for (const who of ['old', 'new'] as const) { await clean(); r[who] = await call(who, '/api/FacilityAttendance/StoreFacilityInvoice', body); r[who + 's'] = await snap(); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toEqual({ isSuccess: true, message: 'Created successfully' });
    expect(r.news).toEqual(r.olds); expect(r.news.m[0]).toMatchObject({ InvoiceAmount: 300, PaymentMode: 'Credit' }); expect(r.news.d.length).toBe(2);
    await clean();
  });
});
