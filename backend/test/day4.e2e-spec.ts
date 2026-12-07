// Day 4: membership and registration. Reads are compared with the OLD API on the same data;
// writes go through the NEW API (and are read back through the OLD one where the old one can show them), then removed again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, loginToken, makeUser, oldApi, sql } from './helpers.js';

let superT: string, staffT: string;
const users: number[] = [];
const TAG = '99-E2E';          // member ids made by these tests start with this
const MID = `${TAG}001-00`;

beforeAll(async () => {
  const s = await makeUser('d4super', 1), t = await makeUser('d4staff', 1004);
  users.push(s.id, t.id);
  superT = await loginToken(s.email);
  staffT = await loginToken(t.email);
  await cleanData();
});
async function cleanData() {
  await sql(`DELETE FROM tblBankDetails WHERE memberId LIKE '${TAG}%'; DELETE FROM tblMembersAssociates WHERE memberId LIKE '${TAG}%'; DELETE FROM MemberDocument WHERE memberId LIKE '${TAG}%';
             DELETE FROM tblMembersFacilities WHERE memberId LIKE '${TAG}%'; DELETE FROM MembershipLogs WHERE memberId LIKE '${TAG}%'; DELETE FROM MemberRegistrationProgresses WHERE memberId LIKE '${TAG}%';
             DELETE FROM IntorductoryLetter WHERE memberid LIKE '${TAG}%'; DELETE FROM tblMembers WHERE memberId LIKE '${TAG}%';
             DELETE FROM TblLogs WHERE LogDescription LIKE '%"MemberId":"${TAG}%'`);
  await sql(`DELETE FROM [Hotel].dbo.DiscountCards WHERE CardType LIKE 'E2E%'; DELETE FROM [Hotel].dbo.DiscountBanks WHERE BankName LIKE 'E2E%'`);
}
afterAll(async () => {
  await cleanData();
  for (const id of users) await sql('DELETE FROM UserRoleRights WHERE UserId=@i; DELETE FROM users WHERE id=@i', { i: id });
  await closeDb();
});

const get = (p: string) => api(p, { token: superT });
const post = (p: string, body: unknown, token = superT) => api(p, { token, method: 'POST', body });
const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { token: superT, method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path).toEqual(canon(o.json));
};

describe('Read parity with the old API', () => {
  let members: { id: number; memberId: string; memberType: string }[] = [];
  beforeAll(async () => {
    // a spread of real members: with associates, documents, bank details, facilities, and a few at random
    const a = await sql(`SELECT TOP 2 m.id, m.memberId, m.memberType FROM tblMembers m WHERE m.memberId IN (SELECT memberId FROM tblMembersAssociates WHERE isDelete = 0) AND m.memberId IN (SELECT memberId FROM tblBankDetails)`);
    const b = await sql(`SELECT TOP 2 m.id, m.memberId, m.memberType FROM tblMembers m WHERE m.memberId IN (SELECT memberId FROM MemberDocument)`);
    const c = await sql(`SELECT TOP 4 id, memberId, memberType FROM tblMembers ORDER BY NEWID()`);
    members = [...a, ...b, ...c];
  });

  it('lookups: member types, cities, relationships', async () => {
    for (const p of ['/api/RegisterMembers/get-member-type', '/api/RegisterMembers/get-cities', '/api/RegisterMembers/get-member-relationships']) await same(p);
  });
  it('member list and search', async () => {
    for (const p of ['/api/RegisterMembers/get-all-members', '/api/RegisterMembers/get-all-members?search=ali', '/api/RegisterMembers/get-all-members?search=01-0000', '/api/RegisterMembers/get-all-members?search=zzzzqqq']) await same(p);
  });
  it('paged member list (page contents and size)', async () => {
    const n = await get('/api/RegisterMembers/get-members?page=1&pageSize=5'), o = await oldApi('/api/RegisterMembers/get-members?page=1&pageSize=5');
    expect(n.json.responseCode).toBe(200);
    expect(n.json.data.length).toBe(o.json.data.length);
    expect(Object.keys(n.json.data[0]).sort()).toEqual(Object.keys(o.json.data[0]).sort());
  });
  it('member by id (full profile), including a missing one', async () => {
    for (const m of members) await same(`/api/RegisterMembers/get-member/${m.id}`);
    await same('/api/RegisterMembers/get-member/999999');
  });
  it('facilities for every member type, and a member\'s own facilities', async () => {
    const types = await sql('SELECT member_id AS memberId FROM member_types');
    for (const t of types) await same(`/api/RegisterMembers/facilities/member-type/${encodeURIComponent(t.memberId)}`);
    for (const m of members) await same(`/api/RegisterMembers/get-member-facilities?memberId=${encodeURIComponent(m.memberId)}`);
  });
  it('history: update logs, status history, status in the profile', async () => {
    for (const m of members) {
      await same(`/api/RegisterMembers/get-member-update-logs/${encodeURIComponent(m.memberId)}`);
      await same(`/api/RegisterMembers/get-status-history/${encodeURIComponent(m.memberId)}`);
    }
  });
  it('registration progress (known member, unknown member)', async () => {
    await same(`/api/MemberRegistration/progress/${encodeURIComponent(members[0].memberId)}`);
    await same('/api/MemberRegistration/progress/NO-SUCH-MEMBER');
  });
  it('member dashboard: occupations and counters', async () => {
    await same('/api/MemberDashboard/occupation-members-all');
    const n = await post('/api/MemberDashboard/getMemberInfo', { selectType: 0 }), o = await oldApi('/api/MemberDashboard/getMemberInfo', { method: 'POST', body: { selectType: 0 } });
    expect(canon(n.json)).toEqual(canon(o.json));
  });
  it('discount banks and cards (lists, filters, by id)', async () => {
    for (const p of ['/api/DiscountCards/discount-banks-list', '/api/DiscountCards/discount-banks-list?activeOnly=true', '/api/DiscountCards/discount-cards', '/api/DiscountCards/discount-cards?bankId=1', '/api/DiscountCards/discount-cards?activeOnly=true',
      '/api/DiscountCards/discount-cards/active', '/api/DiscountCards/discount-cards/1', '/api/DiscountCards/discount-cards/999999', '/api/DiscountCards/discount-banks-with-cards']) await same(p);
  });
  it('discount calculation, including the cap and an unknown card', async () => {
    const cards = await sql('SELECT id FROM [Hotel].dbo.DiscountCards');
    for (const c of cards) for (const amt of [100, 1234.5, 5000, 25000, 99999.99]) await same('/api/DiscountCards/calculate-discount', { method: 'POST', body: { discountCardId: c.id, billAmount: amt } });
    await same('/api/DiscountCards/calculate-discount', { method: 'POST', body: { discountCardId: 999999, billAmount: 100 } });
    await same('/api/DiscountCards/calculate-discount', { method: 'POST', body: { discountCardId: 1, billAmount: 0 } });
  });
  it('introductory letters: club list, member list, admin list', async () => {
    await same('/api/IntroductoryLetter/GetAffiliatedClubsList', { method: 'POST' });
    await same(`/api/IntroductoryLetter/GetIntroductoryLettersList?memberId=${encodeURIComponent(members[0].memberId)}`, { method: 'POST' });
    const n = await get('/api/IntroductoryLetter/admin/list'), o = await oldApi('/api/IntroductoryLetter/admin/list');
    expect(n.json.responseCode).toBe(o.json.responseCode);
  });
});

describe('Who may do what', () => {
  it('needs a login', async () => {
    for (const p of ['/api/RegisterMembers/get-member/1', '/api/RegisterMembers/get-all-members', '/api/DiscountCards/discount-cards', '/api/IntroductoryLetter/admin/list', '/api/FileUpload/get-uploaded-files']) expect((await api(p)).status, p).toBe(401);
  });
  it('a user with no rights is refused the member screens but may use the shared lookups', async () => {
    for (const p of ['/api/RegisterMembers/get-member/1', '/api/RegisterMembers/get-members', '/api/DiscountCards/discount-cards', '/api/IntroductoryLetter/admin/list', '/api/MemberDashboard/occupation-members-all']) expect((await api(p, { token: staffT })).status, p).toBe(403);
    for (const p of ['/api/RegisterMembers/get-all-members', '/api/RegisterMembers/get-member-type', '/api/RegisterMembers/get-cities']) expect((await api(p, { token: staffT })).status, p).toBe(200);
    expect((await post('/api/RegisterMembers/update-membership-status', { memberId: 'x', membershipStatus: 1 }, staffT)).status).toBe(403);
    expect((await post('/api/MemberRegistration/step1', { memberId: MID, fullName: 'X' }, staffT)).status).toBe(403);
    expect((await api(`/api/RegisterMembers/delete-member/1`, { token: staffT, method: 'DELETE' })).status).toBe(403);
  });
  it('the apps\' open routes need no login', async () => {
    for (const [p, m] of [['/api/DiscountCards/discount-cards/active', 'GET'], ['/api/DiscountCards/discount-banks-with-cards', 'GET'], ['/api/IntroductoryLetter/GetAffiliatedClubsList', 'POST']] as const) expect((await api(p, { method: m })).status, p).toBe(200);
  });
});

describe('Registration, step by step', () => {
  const member = { memberId: MID, memberType: '01', title: 'Mr', fullName: 'E2E Test Member', dateOfBirth: '1990-05-17', joiningDate: '2026-12-01', memberShipAmount: 50000, openingBalance: 0, effectiveDate: '2026-12-01', expirationDate: '2027-12-01', stopBillGeneration: 0, rowAddUser: 'e2e' };

  it('step 1 creates the member with bank details, and dates stay exactly as typed', async () => {
    const r = await post('/api/MemberRegistration/step1', { ...member, bankDetails: [{ bankName: 'HBL', chequeDate: '2026-12-05', chequeNo: 'E2E-1', amount: 1000, filePath: 'cheque_1.jpg' }] });
    expect(r.json).toMatchObject({ responseCode: 200, responseMessage: 'Step 1 completed successfully.' });
    expect(r.json.data).toMatchObject({ memberId: MID, fullName: 'E2E Test Member', memberShipAmount: 50000, rowAddUser: 'e2e', stopBillGeneration: 0 });
    expect(r.json.data.dateOfBirth).toBe('1990-05-17T00:00:00');
    expect(r.json.data.joiningDate).toBe('2026-12-01T00:00:00');
    const bank = (await sql(`SELECT bankName, chequeNo, amount, imageName, CONVERT(varchar(10), chequeDate, 120) d FROM tblBankDetails WHERE memberId = @m`, { m: MID }))[0];
    expect(bank).toMatchObject({ bankName: 'HBL', chequeNo: 'E2E-1', d: '2026-12-05', imageName: 'cheque_1.jpg' });
  });
  it('the old API can read what the new one saved', async () => {
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0].id;
    const [n, o] = [await get(`/api/RegisterMembers/get-member/${id}`), await oldApi(`/api/RegisterMembers/get-member/${id}`)];
    expect(canon(n.json.data)).toEqual(canon(o.json.data));
  });
  it('step 1 validates', async () => {
    expect((await post('/api/MemberRegistration/step1', { fullName: 'x' })).json).toMatchObject({ responseCode: 400, responseMessage: 'Member ID is required.' });
    expect((await post('/api/MemberRegistration/step1', { memberId: MID })).json).toMatchObject({ responseCode: 400, responseMessage: 'Full Name is required.' });
  });
  it('step 1 again updates in place: amount changes, other fields are kept', async () => {
    const r = await post('/api/MemberRegistration/step1', { ...member, memberShipAmount: 60000 });
    expect(r.json.data).toMatchObject({ memberShipAmount: 60000, createdAt: expect.any(String) });
    expect(await sql('SELECT COUNT(*) n FROM tblMembers WHERE memberId=@m', { m: MID })).toEqual([{ n: 1 }]);
    expect((await sql('SELECT COUNT(*) n FROM tblBankDetails WHERE memberId=@m', { m: MID }))[0].n).toBe(1); // no bank list sent: kept
  });
  it('steps 2 and 3 set status and personal details; fields not sent are kept', async () => {
    expect((await post('/api/MemberRegistration/step2', { memberId: MID, memberShipStatus: 1 })).json.responseMessage).toBe('Step 2 completed successfully.');
    const r = await post('/api/MemberRegistration/step3', { memberId: MID, fatherName: 'E2E Father', city: 'Gujranwala', gender: 'Male', nIC: '34101-1234567-1', phone: '03001234567', email: 'e2e@example.com', bOccupation: 'Engineer', limit: 25000, marriageAnniversary: '2015-03-20' });
    expect(r.json.responseCode).toBe(200);
    const m = (await sql('SELECT lastName, city, P_Gender pGender, NIC nic, phone, email, B_Occupation bOccupation, [limit] lim, memberShipStatus st, fullName, CONVERT(varchar(10), marriageAnniversary, 120) ma FROM tblMembers WHERE memberId=@m', { m: MID }))[0];
    expect(m).toMatchObject({ lastName: 'E2E Father', city: 'Gujranwala', pGender: 'Male', nic: '34101-1234567-1', phone: '03001234567', bOccupation: 'Engineer', st: 1, fullName: 'E2E Test Member', ma: '2015-03-20' });
    expect(Number(m.lim)).toBe(25000);
  });
  it('steps 2-6 refuse an unknown member', async () => {
    for (const s of [2, 3, 4, 5, 6]) expect((await post(`/api/MemberRegistration/step${s}`, { memberId: 'NO-SUCH-1', memberShipStatus: 1 })).json, `step ${s}`).toMatchObject({ responseCode: 400, responseMessage: 'Member not found. Complete Step 1 first.' });
  });
  it('step 4 replaces the supplementary members and skips blank names', async () => {
    const assoc = (n: string) => ({ memberRelationId: '1', memberName: n, relationToMainAccount: 'Wife', memberGender: 'Female', memberJoiningDate: '2026-12-01', memberDob: '1992-02-02', ageLimit: 21, memberAge: 34, cnic: '34101-0000000-0', rfcode: 'RF1', associatePhotoPath: '' });
    expect((await post('/api/MemberRegistration/step4', { memberId: MID, associates: [assoc('E2E Wife'), assoc('E2E Child'), assoc('  ')] })).json.responseMessage).toBe('Step 4 completed successfully.');
    expect((await sql('SELECT memberName, relationToMainAccount, memberType, status, isDelete FROM tblMembersAssociates WHERE memberId=@m ORDER BY id', { m: MID }))).toEqual([
      { memberName: 'E2E Wife', relationToMainAccount: 'Wife', memberType: 'Associate', status: 'Active', isDelete: 0 }, { memberName: 'E2E Child', relationToMainAccount: 'Wife', memberType: 'Associate', status: 'Active', isDelete: 0 }]);
    await post('/api/MemberRegistration/step4', { memberId: MID, associates: [assoc('E2E Wife')] });
    expect((await sql('SELECT COUNT(*) n FROM tblMembersAssociates WHERE memberId=@m', { m: MID }))[0].n).toBe(1);
  });
  it('step 5 stores documents, step 6 facilities (and finishes registration)', async () => {
    expect((await post('/api/MemberRegistration/step5', { memberId: MID, documents: [{ documentName: 'CNIC', documentPath: 'doc_1.pdf' }] })).json.responseCode).toBe(200);
    expect((await sql('SELECT documentName, documentPath FROM MemberDocument WHERE memberId=@m', { m: MID }))).toEqual([{ documentName: 'CNIC', documentPath: 'doc_1.pdf' }]);
    const fac = (await sql('SELECT TOP 1 facilityCode FROM tblFacilitySegmentMasters WHERE is_deleted = 0'))[0].facilityCode;
    const r = await post('/api/MemberRegistration/step6', { memberId: MID, facilities: [{ facilityCode: fac, facilityRate: 1000, customizeRate: 800, activeDocDate: '2026-12-01', isActive: 1, isAssociateMembers: 0 }] });
    expect(r.json).toMatchObject({ responseCode: 200, responseMessage: 'Step 6 completed. Registration finished!' });
    const f = (await sql('SELECT facilityCode, isActive, customizeRate, CONVERT(varchar(10), activeDocDate, 120) d FROM tblMembersFacilities WHERE memberId=@m', { m: MID }))[0];
    expect(f).toMatchObject({ facilityCode: fac, isActive: 1, d: '2026-12-01' });
  });
  it('progress shows all six steps done, matching the old API\'s shape', async () => {
    const r = await get(`/api/MemberRegistration/progress/${MID}`);
    expect(r.json.data).toMatchObject({ memberId: MID, totalSteps: 6, completedSteps: 6, isFullyRegistered: true });
    expect(r.json.data.steps.map((s: any) => s.stepNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    const o = await oldApi(`/api/MemberRegistration/progress/${MID}`);
    expect(Object.keys(r.json.data).sort()).toEqual(Object.keys(o.json.data).sort());
  });
  it('the profile now shows everything, and the member list finds the member', async () => {
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0].id;
    const p = (await get(`/api/RegisterMembers/get-member/${id}`)).json.data;
    expect(p.member.memberId).toBe(MID);
    expect([p.bankDetails.length, p.associates.length, p.documents.length, p.facilities.length]).toEqual([1, 1, 1, 1]);
    expect(p.membershipLogs[0]).toMatchObject({ status: 1 });
    expect((await get(`/api/RegisterMembers/get-all-members?search=${MID}`)).json.data[0]).toMatchObject({ memberId: MID, fullName: 'E2E Test Member' });
  });
  it('family package can be switched on', async () => {
    const r = await post('/api/MemberRegistration/update-family-package', { memberId: MID, familyPackage: true });
    expect(r.json.responseMessage).toContain('Family Package successfully enabled for Member ' + MID);
    expect((await sql('SELECT familyPackage fp FROM tblMembers WHERE memberId=@m', { m: MID }))[0].fp).toBe(true);
    expect((await post('/api/MemberRegistration/update-family-package', { memberId: 'NO-SUCH' })).json.responseCode).toBe(404);
  });
});

describe('Status updates and history', () => {
  it('rejects a status that does not exist, an unknown member', async () => {
    expect((await post('/api/RegisterMembers/update-membership-status', { memberId: MID, membershipStatus: 77 })).json.responseCode).toBe(400);
    expect((await post('/api/RegisterMembers/update-membership-status', { memberId: 'NO-SUCH', membershipStatus: 1 })).json).toMatchObject({ responseCode: 404, responseMessage: 'Member not found.' });
  });
  it('changes the status, shows it in the history with the typed time, and keeps an audit trail', async () => {
    const r = await post('/api/RegisterMembers/update-membership-status', { memberId: MID, membershipStatus: 3, rowModUser: '1', createdAt: '2026-12-03T14:30:00' });
    expect(r.json).toMatchObject({ responseCode: 200, data: 'Membership status updated successfully.' });
    expect((await sql('SELECT memberShipStatus s, CONVERT(varchar(19), updated_at, 120) u FROM tblMembers WHERE memberId=@m', { m: MID }))[0]).toEqual({ s: 3, u: '2026-12-03 14:30:00' });
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0].id;
    const h = (await get(`/api/RegisterMembers/get-member/${id}`)).json.data.membershipLogs;
    expect(h[0]).toEqual({ status: 3, date: '03-12-2026', time: '02:30 PM', user: '1' });
    // the old API reads the same history
    const o = (await oldApi(`/api/RegisterMembers/get-member/${id}`)).json.data.membershipLogs;
    expect(canon(h)).toEqual(canon(o));
  });
  it('member logs: every entry carries its own action, time and data', async () => {
    const r = (await get(`/api/RegisterMembers/get-logs/member/${MID}`)).json;
    expect(r.responseCode).toBe(200);
    const kinds = new Set(r.data.map((x: any) => x.tableName));
    for (const k of ['Member', 'BankDetails', 'Associates', 'Documents', 'Facilities', 'MembershipStatus']) expect(kinds.has(k), k).toBe(true);
    const mem = r.data.find((x: any) => x.tableName === 'Member');
    expect(mem.data.memberId).toBe(MID);
    expect(mem.action).toMatch(/Create|Update/);
    const upd = (await get(`/api/RegisterMembers/get-member-update-logs/${MID}`)).json;
    expect(upd).toMatchObject({ responseCode: 200, responseMessage: 'Member Logs have been retrieved.' });
    expect(upd.data[0].data.memberId).toBe(MID);
  });
});

describe('Whole-member save (register-member)', () => {
  const ID2 = `${TAG}002-00`;
  it('creates, then updates keeping the lists that were not sent', async () => {
    const full = { member: { memberId: ID2, memberType: '01', fullName: 'E2E Whole', memberShipAmount: 1, createdAt: '2026-11-01T10:00:00' }, bankDetails: [{ bankName: 'UBL', chequeNo: 'W1', amount: 5 }], associates: [{ memberName: 'E2E Kid', relationToMainAccount: 'Son' }], documents: [{ documentName: 'Photo', documentPath: 'p.jpg' }], facilities: [] };
    const c = await post('/api/RegisterMembers/register-member', full);
    expect(c.json).toMatchObject({ responseCode: 200, responseMessage: 'Member registered successfully.', data: { memberId: ID2, fullName: 'E2E Whole', createdAt: '2026-11-01T10:00:00' } });
    const u = await post('/api/RegisterMembers/register-member', { member: { memberId: ID2, memberType: '01', fullName: 'E2E Whole Renamed', memberShipAmount: 2 } });
    expect(u.json.responseMessage).toBe('Member registered successfully.'); expect(u.json.data).toMatchObject({ fullName: 'E2E Whole Renamed', memberShipAmount: 2, createdAt: '2026-11-01T10:00:00' });
    expect((await sql('SELECT COUNT(*) n FROM tblBankDetails WHERE memberId=@m', { m: ID2 }))[0].n).toBe(1);
    expect((await sql('SELECT COUNT(*) n FROM tblMembersAssociates WHERE memberId=@m', { m: ID2 }))[0].n).toBe(1);
    // an explicit empty list does clear it
    expect((await post('/api/RegisterMembers/register-member', { member: { memberId: ID2, fullName: 'E2E Whole Renamed' }, associates: [] })).json.responseMessage).toBe('Member registered successfully.');
    expect((await sql('SELECT COUNT(*) n FROM tblMembersAssociates WHERE memberId=@m', { m: ID2 }))[0].n).toBe(0);
    expect((await sql('SELECT COUNT(*) n FROM tblBankDetails WHERE memberId=@m', { m: ID2 }))[0].n).toBe(1);
  });
  it('validates', async () => {
    expect((await post('/api/RegisterMembers/register-member', {})).json).toMatchObject({ responseCode: 400, responseMessage: 'Invalid request.' });
    expect((await post('/api/RegisterMembers/register-member', { member: { fullName: 'x' } })).json).toMatchObject({ responseCode: 400, responseMessage: 'Member ID is required.' });
  });
  it('removes single children and refuses to delete a member that has bills', async () => {
    const d = (await sql('SELECT TOP 1 id FROM MemberDocument WHERE memberId=@m', { m: MID }))[0].id;
    expect((await api(`/api/RegisterMembers/delete-document/${d}`, { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 200, data: 'Document deleted successfully.' });
    expect((await api('/api/RegisterMembers/delete-document/999999', { token: superT, method: 'DELETE' })).json.responseCode).toBe(404);
    const a = (await sql('SELECT TOP 1 id FROM tblMembersAssociates WHERE memberId=@m', { m: MID }))[0].id;
    expect((await api(`/api/RegisterMembers/delete-associate/${a}`, { token: superT, method: 'DELETE' })).json.responseCode).toBe(200);
    const f = (await sql('SELECT TOP 1 id FROM tblMembersFacilities WHERE memberId=@m', { m: MID }))[0].id;
    expect((await api(`/api/RegisterMembers/remove-facility/${f}`, { token: superT, method: 'DELETE' })).json.responseCode).toBe(200);
    const billed = (await sql('SELECT TOP 1 m.id FROM tblMembers m WHERE m.memberId IN (SELECT memberId FROM tblBillingMains)'))[0].id;
    expect((await api(`/api/RegisterMembers/delete-member/${billed}`, { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 500, responseMessage: 'This Member cannot be deleted because billing records exist.' });
    expect((await sql('SELECT COUNT(*) n FROM tblMembers WHERE id=@i', { i: billed }))[0].n).toBe(1);
  });
  it('deletes a member with no bills together with everything attached to it', async () => {
    const id = (await sql('SELECT id FROM tblMembers WHERE memberId=@m', { m: MID }))[0].id;
    expect((await api(`/api/RegisterMembers/delete-member/${id}`, { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 200, data: 'Member and all related data deleted successfully.' });
    for (const t of ['tblMembers', 'tblBankDetails', 'tblMembersAssociates', 'MemberDocument', 'tblMembersFacilities', 'MemberRegistrationProgresses']) expect((await sql(`SELECT COUNT(*) n FROM ${t} WHERE memberId=@m`, { m: MID }))[0].n, t).toBe(0);
    expect((await api('/api/RegisterMembers/delete-member/999999', { token: superT, method: 'DELETE' })).json.responseCode).toBe(404);
  });
});

describe('Discount banks and cards', () => {
  let bankId = 0, cardId = 0;
  it('creates a bank (name required, no duplicates) and a card (percent 0.01 to 100)', async () => {
    expect((await post('/api/DiscountCards/create-discount-banks', { bankName: '  ' })).json).toMatchObject({ responseCode: 400, responseMessage: 'Bank name is required.' });
    const b = await post('/api/DiscountCards/create-discount-banks', { bankName: ' E2E Bank ', logo: '/Upload/x.png' });
    expect(b.json).toMatchObject({ responseCode: 200, responseMessage: 'Discount bank created successfully.', data: { bankName: 'E2E Bank', isActive: true, discountCards: [] } });
    bankId = b.json.data.id;
    expect((await post('/api/DiscountCards/create-discount-banks', { bankName: 'E2E Bank' })).json.responseMessage).toBe('A discount bank with this name already exists.');
    expect((await post('/api/DiscountCards/discount-cards', { bankId, cardType: 'E2E Credit', discountPercent: 101 })).json.responseMessage).toBe('DiscountPercent must be between 0.01 and 100.');
    expect((await post('/api/DiscountCards/discount-cards', { bankId: 999999, cardType: 'E2E Credit', discountPercent: 10 })).json.responseMessage).toBe('Selected bank does not exist.');
    const c = await post('/api/DiscountCards/discount-cards', { bankId, cardType: 'E2E Credit', cardNetwork: 'Visa', discountPercent: 12.5, maxDiscountCap: 400 });
    expect(c.json).toMatchObject({ responseCode: 200, data: { bankId, cardType: 'E2E Credit', discountPercent: 12.5, maxDiscountCap: 400, isActive: true, bank: null } });
    cardId = c.json.data.id;
  });
  it('the old API sees the new bank and card, and works out the same discount', async () => {
    const o = await oldApi('/api/DiscountCards/discount-cards');
    expect(o.json.data.some((x: any) => x.id === cardId && x.bankName === 'E2E Bank')).toBe(true);
    for (const amt of [100, 1000, 5000, 9999.99]) await same('/api/DiscountCards/calculate-discount', { method: 'POST', body: { discountCardId: cardId, billAmount: amt } });
  });
  it('the cap applies and an inactive card gives no discount', async () => {
    const r = await post('/api/DiscountCards/calculate-discount', { discountCardId: cardId, billAmount: 10000 }, '');
    expect(r.json.data).toMatchObject({ calculatedDiscount: 1250, actualDiscount: 400, netPayableAmount: 9600, isEligible: true });
    await api(`/api/DiscountCards/discount-cards/${cardId}`, { token: superT, method: 'PUT', body: { isActive: false } });
    expect((await post('/api/DiscountCards/calculate-discount', { discountCardId: cardId, billAmount: 10000 }, '')).json.data).toMatchObject({ isEligible: false, actualDiscount: 0, netPayableAmount: 10000, message: 'This card discount is currently inactive.' });
  });
  it('edits a bank, and a bank with cards cannot be deleted', async () => {
    expect((await api(`/api/DiscountCards/discount-banks/${bankId}`, { token: superT, method: 'PUT', body: { bankName: 'E2E Bank 2' } })).json.data.bankName).toBe('E2E Bank 2');
    expect((await api(`/api/DiscountCards/discount-banks/${bankId}`, { token: superT, method: 'DELETE' })).json.responseMessage).toBe('Cannot delete bank with linked discount cards. Remove cards first.');
  });
  it('deletes the card, then the bank', async () => {
    expect((await api(`/api/DiscountCards/discount-cards/${cardId}`, { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 200, data: 'OK' });
    expect((await api(`/api/DiscountCards/discount-banks/${bankId}`, { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 200, data: 'OK' });
    expect((await api(`/api/DiscountCards/discount-cards/${cardId}`, { token: superT, method: 'DELETE' })).json.responseCode).toBe(400);
  });
});

describe('Introductory letters', () => {
  let letterId = 0;
  const letterMember = `${TAG}003-00`;
  it('the member app can request a letter only for an active member', async () => {
    await post('/api/MemberRegistration/step1', { memberId: letterMember, memberType: '01', fullName: 'E2E Letter', memberShipAmount: 0, openingBalance: 0 });
    const club = (await sql('SELECT TOP 1 id FROM AffiliatedClub'))[0]?.id;
    if (!club) return; // no club in this copy of the data: the request cannot be tested
    expect((await api('/api/IntroductoryLetter/SaveIntroductoryLetter', { method: 'POST', body: { memberid: letterMember, vdate: '2026-12-31', clubId: club } })).json).toMatchObject({ isSuccess: false, message: 'Member is not active' });
    await post('/api/MemberRegistration/step2', { memberId: letterMember, memberShipStatus: 1 });
    const r = await api('/api/IntroductoryLetter/SaveIntroductoryLetter', { method: 'POST', body: { memberid: letterMember, vdate: '2026-12-31', clubId: club } });
    expect(r.json).toMatchObject({ isSuccess: true, message: 'Record successfully inserted', status: 0 });
    letterId = r.json.id;
    expect((await api('/api/IntroductoryLetter/SaveIntroductoryLetter', { method: 'POST', body: { vdate: '2026-12-31' } })).json).toMatchObject({ isSuccess: false, message: 'Memberid is required' });
    expect((await api('/api/IntroductoryLetter/SaveIntroductoryLetter', { method: 'POST', body: { memberid: 'NO-SUCH' } })).json).toMatchObject({ isSuccess: false, message: 'Member not found' });
  });
  it('staff see it as pending; the date is kept as a plain day', async () => {
    if (!letterId) return;
    const l = (await get('/api/IntroductoryLetter/admin/list?status=0')).json;
    const mine = l.data.find((x: any) => x.id === letterId);
    expect(mine).toMatchObject({ memberId: letterMember, memberName: 'E2E Letter', vdate: '2026-12-31', status: 0 });
    expect(canon((await get(`/api/IntroductoryLetter/admin/list?memberId=${letterMember}`)).json)).toEqual(canon((await oldApi(`/api/IntroductoryLetter/admin/list?memberId=${letterMember}`)).json));
  });
  it('rejecting needs a reason; approving works; a pending letter cannot be printed, an approved one can', async () => {
    if (!letterId) return;
    const st = (body: unknown, token = superT) => api(`/api/IntroductoryLetter/admin/${letterId}/status`, { token, method: 'POST', body });
    expect(await st({ status: 2 })).toMatchObject({ status: 400, json: { isSuccess: false, message: 'Remarks are required when rejecting.' } });
    expect((await st({ status: 1 }, staffT)).status).toBe(403);
    expect((await api('/api/IntroductoryLetter/admin/999999/status', { token: superT, method: 'POST', body: { status: 1 } })).status).toBe(404);
    expect((await api(`/api/IntroductoryLetter/GetIntroductoryLetter?memberId=${letterMember}&letterid=${letterId}`, { method: 'POST' })).json).toMatchObject({ isSuccess: false });
    expect((await st({ status: 1, updatedBy: 1 })).json).toMatchObject({ isSuccess: true });
    expect((await sql('SELECT status, updatedBy FROM IntorductoryLetter WHERE id=@i', { i: letterId }))[0]).toEqual({ status: 1, updatedBy: 1 });
    const pdf = await api(`/api/IntroductoryLetter/GetIntroductoryLetter?memberId=${letterMember}&letterid=${letterId}`, { method: 'POST' });
    expect(pdf.json).toMatchObject({ isSuccess: true, message: 'PDF Generated successfully' });
    const file = await fetch(pdf.json.result);
    expect(file.status).toBe(200);
    expect(new TextDecoder().decode((await file.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
    const mine = (await api(`/api/IntroductoryLetter/GetIntroductoryLettersList?memberId=${letterMember}`, { method: 'POST' })).json;
    expect(mine.introductoryLetters).toHaveLength(1);
    expect(canon(mine)).toEqual(canon((await oldApi(`/api/IntroductoryLetter/GetIntroductoryLettersList?memberId=${letterMember}`, { method: 'POST' })).json));
  });
});

describe('File uploads', () => {
  const up = async (path: string, name: string, bytes: Uint8Array, token = superT) => {
    const f = new FormData(); f.append('file', new Blob([bytes as BlobPart]), name);
    const res = await fetch('http://localhost:5200' + path, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: f });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  let url = '';
  it('stores a member photo and serves it back', async () => {
    const r = await up(`/api/FileUpload/upload-member-file?memberId=${MID}&category=memberpic`, 'me.png', PNG);
    expect(r.json).toMatchObject({ responseCode: 200, data: 'File uploaded successfully.' });
    url = r.json.responseMessage;
    expect(url).toMatch(new RegExp(`^/Upload/MemberPhotos/${MID}/member_\\d+\\.png$`));
    const img = await fetch('http://localhost:5200' + url);
    expect([img.status, (await img.arrayBuffer()).byteLength]).toEqual([200, PNG.length]);
  });
  it('lists and deletes it; paths outside the upload folder are refused', async () => {
    expect((await get(`/api/FileUpload/get-uploaded-files?memberId=${MID}&category=memberpic`)).json.data).toContain(url);
    expect((await api('/api/FileUpload/delete-file?filePath=' + encodeURIComponent('..\\..\\package.json'), { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 400 });
    expect((await api('/api/FileUpload/delete-file?filePath=' + encodeURIComponent(url), { token: superT, method: 'DELETE' })).json).toMatchObject({ responseCode: 200 });
    expect((await fetch('http://localhost:5200' + url)).status).toBe(404);
    expect((await api('/api/FileUpload/delete-file?filePath=' + encodeURIComponent(url), { token: superT, method: 'DELETE' })).json.responseCode).toBe(404);
  });
  it('refuses programs, empty files and unsafe member ids; needs the right', async () => {
    expect((await up(`/api/FileUpload/upload-member-file?memberId=${MID}&category=document`, 'virus.exe', PNG)).json.responseCode).toBe(400);
    expect((await up(`/api/FileUpload/upload-member-file?memberId=${encodeURIComponent('..\\..\\x')}&category=document`, 'a.png', PNG)).json.responseCode).toBe(400);
    expect((await up(`/api/FileUpload/upload-member-file?memberId=${MID}&category=document`, 'a.png', new Uint8Array(0))).json.responseCode).toBe(400);
    expect((await up(`/api/FileUpload/upload-member-file?memberId=${MID}&category=document`, 'a.png', PNG, staffT)).status).toBe(403);
  });
  it('a logo upload lands in its folder', async () => {
    const r = await up('/api/FileUpload/upload-logo/card-file?category=discountbank', 'logo.png', PNG);
    expect(r.json.responseMessage).toMatch(/^\/Upload\/DiscountCards\/BankLogos\/file_\d+\.png$/);
    await api('/api/FileUpload/delete-file?filePath=' + encodeURIComponent(r.json.responseMessage), { token: superT, method: 'DELETE' });
  });
});
