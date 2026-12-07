// Day 6 (part F): the member app's account, notification, statement and poll calls. Reads are compared with the OLD API on the same data;
// writes are done once through the old API and once through the new one, and the rows they leave are compared.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, oldApi, sql } from './helpers.js';

const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path + JSON.stringify(opts.body ?? '')).toEqual(canon(o.json));
};
const MID = '99-D6F01-00';
const call = (who: 'old' | 'new', method: string, path: string, body?: unknown) => (who === 'old' ? oldApi(path, { method, body }) : api(path, { method, body }));
async function wipe() {
  await sql(`DELETE FROM Notification WHERE MemberId = @m; DELETE FROM MemberEPool WHERE MemberId = @m; DELETE FROM EPoolDetail WHERE Epoolid IN (SELECT id FROM EPoolMain WHERE EventName LIKE 'E2E poll%'); DELETE FROM EPoolMain WHERE EventName LIKE 'E2E poll%';
             DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId=@m); DELETE FROM tblBillingMains WHERE memberId=@m; DELETE FROM tblMembers WHERE memberId = @m`, { m: MID });
}
beforeAll(async () => { await wipe(); await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage, [Limit], Pin, Phone, Address) VALUES (@m, '01', 'E2E App Account', 1, 0, 50000, '4321', '03001234567', 'Street 1')`, { m: MID }); });
afterAll(async () => { await wipe(); await closeDb(); });

describe('Read parity with the old API', () => {
  it('base address, profile, dashboard and verification of real members', async () => {
    await same('/api/Account/GetBaseUrl');
    const ms = (await sql(`SELECT TOP 4 b.memberId m, m.phone p FROM tblBillingMains b JOIN tblMembers m ON m.memberId = b.memberId GROUP BY b.memberId, m.phone ORDER BY NEWID()`));
    for (const x of ms) { await same(`/api/Account/GetMemberProfile?memberId=${x.m}`); await same(`/api/Account/GetDashboard?memberId=${x.m}`); await same(`/api/Account/GetVerficationCode?memberId=${x.m}&phoneNumber=${String(x.p).replace(/^0/, '')}`); }
    await same('/api/Account/GetDashboard?memberId=NO-ONE'); await same(`/api/Account/GetDashboard?memberId=${MID}`);
    await same('/api/Account/GetMemberProfile?memberId=NO-ONE'); await same('/api/Account/GetVerficationCode?memberId=NO-ONE&phoneNumber=3001234567');
    await same('/api/Account/GetPremonitions');
  });
  it('member statements', async () => {
    const ms = (await sql(`SELECT DISTINCT TOP 3 memberId m FROM tblBillingMains ORDER BY memberId`)).map((x: any) => x.m);
    for (const m of ms) { await same(`/api/MemberLedger/GetMemberLedger?memberId=${m}&frm=2026-01-01&to=2026-12-31`); await same(`/api/MemberLedger/GetMemberLedger?memberId=${m}&frm=2025-01-01&to=2025-02-01`); }
    await same('/api/MemberLedger/GetMemberLedger?memberId=NO-ONE&frm=2026-01-01&to=2026-12-31');
  });
  it('polls and notifications (nothing there yet)', async () => {
    await same('/api/Epool/GetPool');
    for (const p of ['GetNotReadNotification', 'GetAllNotification']) await same(`/api/Notification/${p}?MemberId=NO-ONE`);
    await same('/api/Notification/GetNotification?id=999999999'); await same('/api/Notification/UpdateNotification?id=999999999', { method: 'POST' });
  });
});

describe('Writes leave the same rows in the old and the new API', () => {
  it('a phone is linked to the member and unlinked; the answers say "false" like before', async () => {
    const r: any = {};
    const dev = async () => (await sql('SELECT Deviceid d, DeviceType t FROM tblMembers WHERE memberId=@m', { m: MID }))[0];
    for (const who of ['old', 'new'] as const) { r[who] = await call(who, 'POST', `/api/Account/UpdateDevice?memberId=${MID}&DeviceId=abc123&DeviceType=Android`); r[who + 'd'] = await dev(); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toEqual({ isSuccess: false, message: 'Record SuccessFully Updated' }); expect(r.newd).toEqual({ d: 'abc123', t: 'Android' }); expect(r.oldd).toEqual(r.newd);
    // a second phone is refused at verification, the other way round when the member has no phone linked
    await same(`/api/Account/GetVerficationCode?memberId=${MID}&phoneNumber=3001234567`);
    for (const [who, verb, path] of [['old', 'POST', 'ClearDevice'], ['new', 'DELETE', 'logOut']] as const) { await call('old', 'POST', `/api/Account/UpdateDevice?memberId=${MID}&DeviceId=x&DeviceType=y`); r[who] = await call(who, verb, `/api/Account/${path}?memberId=${MID}`); r[who + 'd'] = await dev(); }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.newd).toEqual({ d: null, t: null });
    await same('/api/Account/ClearDevice?memberId=NO-ONE', { method: 'POST' }); await same('/api/Account/logOut?memberId=NO-ONE', { method: 'DELETE' }); await same('/api/Account/UpdateDevice?memberId=NO-ONE&DeviceId=a&DeviceType=b', { method: 'POST' });
    await same(`/api/Account/GetVerficationCode?memberId=${MID}&phoneNumber=3001234567`);
  });
  it('notifications are listed, opened and marked read', async () => {
    for (let i = 0; i < 3; i++) await sql(`INSERT INTO Notification (MemberId, N_subject, N_description, IsRead, NotificationStatus, SendDate) VALUES (@m, @s, 'body', 0, '1', GETDATE())`, { m: MID, s: `S${i}` });
    await same(`/api/Notification/GetNotReadNotification?MemberId=${MID}`); await same(`/api/Notification/GetAllNotification?MemberId=${MID}`);
    const id = (await sql('SELECT TOP 1 Id i FROM Notification WHERE MemberId=@m ORDER BY Id', { m: MID }))[0].i;
    await same(`/api/Notification/GetNotification?id=${id}`);
    const n = await call('new', 'POST', `/api/Notification/UpdateNotification?id=${id}`); expect(n.json).toEqual({ isSuccess: true, message: 'Notification Update Successfully' });
    expect((await sql('SELECT IsRead r FROM Notification WHERE Id=@i', { i: id }))[0].r).toBe(true);
    await same(`/api/Notification/GetNotReadNotification?MemberId=${MID}`);
    const o = await call('old', 'POST', `/api/Notification/UpdateNotification?id=${id}`); expect(o.json).toEqual(n.json);
  });
  it('a poll is shown and a member answers it once', async () => {
    await sql(`INSERT INTO EPoolMain (Cdate, EventName, Status) VALUES ('2026-12-05', 'E2E poll', 1)`);
    const pid = (await sql(`SELECT TOP 1 id i FROM EPoolMain WHERE EventName='E2E poll'`))[0].i;
    for (const o of ['Yes', 'No']) await sql(`INSERT INTO EPoolDetail (Epoolid, OptionName) VALUES (@p, @o)`, { p: pid, o });
    await same('/api/Epool/GetPool');
    const did = (await sql('SELECT TOP 1 Id i FROM EPoolDetail WHERE Epoolid=@p', { p: pid }))[0].i;
    const r: any = {};
    for (const who of ['old', 'new'] as const) { await sql('DELETE FROM MemberEPool WHERE MemberId=@m', { m: MID }); r[who] = await call(who, 'POST', '/api/Epool/SavePool', { EpoolId: pid, EpoolDid: did, MemberId: MID }); r[who + 'n'] = (await sql('SELECT COUNT(*) n FROM MemberEPool WHERE MemberId=@m', { m: MID }))[0].n; }
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json.isSuccess).toBe(true); expect(r.newn).toBe(1); expect(r.oldn).toBe(1);
    for (const who of ['old', 'new'] as const) r[who] = await call(who, 'POST', '/api/Epool/SavePool', { EpoolId: pid, EpoolDid: did, MemberId: MID });
    expect(canon(r.new.json)).toEqual(canon(r.old.json)); expect(r.new.json).toEqual({ isSuccess: false, message: 'The member has already participated in this event' });
  });
});
