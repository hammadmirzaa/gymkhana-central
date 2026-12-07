// Day 3: master setup and directories. Reads are compared with the OLD API on the same data;
// writes are exercised through the NEW API (and read back through the OLD one), then removed again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, loginToken, makeUser, oldApi, sql } from './helpers.js';

let superT: string, staffT: string;
const users: number[] = [];

beforeAll(async () => {
  const s = await makeUser('d3super', 1), t = await makeUser('d3staff', 1004);
  users.push(s.id, t.id);
  superT = await loginToken(s.email);
  staffT = await loginToken(t.email);
});
afterAll(async () => {
  for (const id of users) await sql('DELETE FROM UserRoleRights WHERE UserId=@i; DELETE FROM users WHERE id=@i', { i: id });
  await closeDb();
});

const get = (p: string) => api(p, { token: superT });
const same = async (path: string, opts: { method?: string } = {}) => {
  const [n, o] = [await api(path, { token: superT, method: opts.method }), await oldApi(path, { method: opts.method })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path).toEqual(canon(o.json));
};

describe('Read parity with the old API', () => {
  const paths = [
    // generic CRUD screens
    ...['Halls', 'TableNos', 'Departments', 'DClossingsController'].flatMap((c) => [`/api/${c}`, `/api/${c}/count`, `/api/${c}?page=1&pageSize=2`, `/api/${c}/0`]),
    ...['Halls', 'TableNos'].flatMap((c) => [`/api/${c}/1`, `/api/${c}/999999`]),
    // banks, member types, professions, application types, cancel reasons, clubs
    '/api/ManageBanks/get-all-banks', '/api/ManageBanks/get-bank/1', '/api/ManageBanks/get-bank/999999', '/api/ManageBanks/get-bank-logs', '/api/ManageBanks/get-bank-logs/1',
    '/api/MemberTypes/get-all-member-types', '/api/MemberTypes/get-member-type?id=24', '/api/MemberTypes/get-member-type?id=0', '/api/MemberTypes/get-membertype-logs',
    '/api/Professions', '/api/Professions?includeDeleted=true', '/api/Professions/1',
    '/api/ApplicationTypes/All-List', '/api/ApplicationTypes/active-list', '/api/ApplicationTypes/By-Id/1', '/api/ApplicationTypes/By-Id/999999',
    '/api/CancelReasons/All-List', '/api/CancelReasons/active-list', '/api/CancelReasons/By-Id/3', '/api/CancelReasons/By-Id/999999',
    '/api/AffiliatedClubs/Get-All', '/api/AffiliatedClubs/1', '/api/AffiliatedClubs/999999', '/api/AffiliatedClubs/GetContactDoc', '/api/AffiliatedClubs/GetAffiliationDoc', '/api/AffiliatedClubs/GetClubSOP',
    // facilities, menus, items
    '/api/Facilities/get-all-facilities', '/api/Facilities/get-facility?id=1', '/api/Facilities/get-facility?id=0', '/api/Facilities/get-facility-logs', '/api/Facilities/get-facility-logs-by-id?Id=1',
    '/api/FacilityDetails/get-all-facility-details', '/api/FacilityDetails/get-facility-segment-logs',
    '/api/Mcates/list', '/api/Mcates/list?search=a', '/api/GeneralStoreItems/list', '/api/GeneralStoreItems/list?search=a',
    '/api/Items/list', '/api/Items/list?resId=1', '/api/Items/list?search=a',
  ];
  for (const p of paths) it(p, () => same(p));

  it('Departments and day-closings: lookup by id now WORKS (the old API always answered with an internal error for these two)', async () => {
    const old = await oldApi('/api/Departments/1');
    expect(old.json.responseCode).toBe(500); // documents the old behaviour
    const r = await get('/api/Departments/1');
    expect(r.json).toMatchObject({ responseCode: 200, data: { id: 1 } });
    expect((await get('/api/Departments/999999')).json.responseCode).toBe(404);
    expect((await get('/api/DClossingsController/1')).json).toMatchObject({ responseCode: 200, data: { sno: 1 } });
  });

  it('facility detail by id, category single, item single / store-items / recipe (ids taken from the data)', async () => {
    const seg = await sql('SELECT TOP 3 id FROM tblFacilitySegmentMasters WHERE is_deleted = 0 ORDER BY id DESC');
    for (const r of seg) await same(`/api/FacilityDetails/get-detail?id=${r.id}`);
    const cat = await sql('SELECT TOP 2 [MCate] n FROM [Hotel].dbo.MCate');
    for (const r of cat) await same(`/api/Mcates/single?name=${encodeURIComponent(r.n)}`);
    const items = await sql('SELECT TOP 4 [ResId] r, [MenuId] m, [Code] c FROM [Hotel].dbo.Item ORDER BY newid()');
    for (const it of items) {
      await same(`/api/Items/single?resId=${it.r}&menuId=${it.m}&code=${it.c}`);
      await same(`/api/Items/store-items?resId=${it.r}&menuId=${it.m}`);
      const rp = `/api/Items/recipe?code=${it.c}&resId=${it.r}&menuId=${it.m}`;
      const old = await oldApi(rp);
      if (old.json.responseCode === 200) await same(rp); // the old recipe lookup crashes for any item that has ingredients
      else expect((await get(rp)).json.responseCode).toBe(200);
    }
  });

  it('GL accounts: same outcome as the old API (the accounts database is not in this local copy)', async () => {
    const [n, o] = [await get('/api/Facilities/get-gl-accounts'), await oldApi('/api/Facilities/get-gl-accounts')];
    expect(n.json.responseCode).toBe(o.json.responseCode);
  });
});

describe('Access control on the new setup screens', () => {
  it('needs a login, and the right for the screen', async () => {
    for (const p of ['/api/ManageBanks/get-all-banks', '/api/Halls', '/api/Items/list', '/api/Mcates/list', '/api/Facilities/get-all-facilities', '/api/Professions', '/api/AffiliatedClubs/Get-All'])
      expect((await api(p)).status, p).toBe(401);
    for (const p of ['/api/ManageBanks/get-all-banks', '/api/Halls', '/api/Items/list', '/api/Mcates/list', '/api/Facilities/get-all-facilities', '/api/Professions', '/api/AffiliatedClubs/Get-All'])
      expect((await api(p, { token: staffT })).status, p).toBe(403);
    expect((await api('/api/Halls', { method: 'POST', token: staffT, body: { hall1: 'x' } })).status).toBe(403);
  });
  it('the members\' mobile app routes stay open (no staff login there)', async () => {
    expect((await api('/api/AffiliatedClubs/GetClubList', { method: 'POST' })).json.isSuccess).toBe(true);
    expect((await api('/api/AffiliatedClubs/GetContactDoc')).json.isSuccess).toBe(true);
  });
  it('lists that other screens depend on are readable by any signed-in user', async () => {
    expect((await api('/api/ApplicationTypes/active-list', { token: staffT })).json.isSuccess).toBe(true);
    expect((await api('/api/CancelReasons/active-list', { token: staffT })).json.isSuccess).toBe(true);
    expect((await api('/api/ApplicationTypes/create', { method: 'POST', token: staffT, body: { applicationName: 'x' } })).status).toBe(403);
  });
});

describe('Write cycles (through the new API, checked through the old one)', () => {
  const made = { sql: [] as [string, Record<string, unknown>][] };
  afterAll(async () => { for (const [q, p] of made.sql.reverse()) await sql(q, p).catch(() => {}); });
  const tag = `Zz${Date.now() % 1000000}`;
  const post = (p: string, body: unknown) => api(p, { method: 'POST', token: superT, body });
  const put = (p: string, body?: unknown) => api(p, { method: 'PUT', token: superT, body });
  const del = (p: string) => api(p, { method: 'DELETE', token: superT });

  it('Halls / Tables / Departments: create, read both ways, update, count, delete', async () => {
    for (const [ctl, body, upd, idCol, table, db] of [
      ['Halls', { hall1: tag, sno: 99, resId: 1 }, { hall1: tag + 'b', sno: 98, resId: 1 }, 'id', 'Hall', 'Hotel'],
      ['TableNos', { tableNo1: tag, seats: 4, resId: 1, status: false, typeId: 1, hall: 'Lawn', orderBy: 999 }, { tableNo1: tag + 'b', seats: 6, resId: 1, status: false, typeId: 1, hall: 'Lawn', orderBy: 999 }, 'id', 'TableNo', 'Hotel'],
      ['Departments', { dname: tag }, { dname: tag + 'b' }, 'Id', 'Department', 'GeneralStore'],
    ] as const) {
      const before = (await get(`/api/${ctl}/count`)).json.data.count;
      const c = await post(`/api/${ctl}`, body);
      expect(c.json.responseCode, ctl + JSON.stringify(c.json)).toBe(200);
      const id = c.json.data.id;
      made.sql.push([`DELETE FROM [${db}].dbo.[${table}] WHERE [${idCol}] = @i`, { i: id }]);
      expect((await get(`/api/${ctl}/count`)).json.data.count).toBe(before + 1);
      if (ctl !== 'Departments') expect(canon((await get(`/api/${ctl}/${id}`)).json)).toEqual(canon((await oldApi(`/api/${ctl}/${id}`)).json)); // old lookup-by-id errors for Departments
      const u = await put(`/api/${ctl}/${id}`, upd);
      expect(u.json.responseCode, ctl + JSON.stringify(u.json)).toBe(200);
      if (ctl !== 'Departments') expect(canon((await get(`/api/${ctl}/${id}`)).json)).toEqual(canon((await oldApi(`/api/${ctl}/${id}`)).json));
      else expect((await get(`/api/${ctl}/${id}`)).json.data).toMatchObject({ id, dname: tag + 'b' });
      expect((await del(`/api/${ctl}/${id}`)).json.responseCode).toBe(200);
      expect((await get(`/api/${ctl}/${id}`)).json.responseCode).toBe(404);
      expect((await put(`/api/${ctl}/${id}`, upd)).json.responseCode).toBe(404);
    }
  });

  it('Banks: validation, create, update, logs, delete (blocked while payments use it)', async () => {
    expect((await post('/api/ManageBanks/create-bank', { glCode: 'x' })).json.responseMessage).toBe('Bank name is required.');
    expect((await post('/api/ManageBanks/create-bank', { bankName: 'x' })).json.responseMessage).toBe('GL Code is required.');
    const c = await post('/api/ManageBanks/create-bank', { bankName: tag + ' Bank', glCode: '99-99-9999', accountNo: '1', bankAddress: 'x', createdBy: 1 });
    expect(c.json).toMatchObject({ responseCode: 200, responseMessage: 'Bank added successfully.' });
    const id = c.json.data.id;
    made.sql.push(['DELETE FROM banks WHERE id = @i', { i: id }], ['DELETE FROM TblLogs WHERE TableId = 11 AND LogDescription LIKE @l', { l: `%${tag}%` }]);
    expect((await oldApi(`/api/ManageBanks/get-bank/${id}`)).json.data.bankName).toBe(tag + ' Bank');
    const u = await post('/api/ManageBanks/create-bank', { id, bankName: tag + ' Bank 2', glCode: '99-99-9999', accountNo: '1', bankAddress: 'x', createdBy: 1 });
    expect(u.json.responseMessage).toBe('Bank updated successfully.');
    expect((await post('/api/ManageBanks/create-bank', { id: 999999, bankName: 'x', glCode: 'y' })).json.responseCode).toBe(404);
    const logs = await get(`/api/ManageBanks/get-bank-logs/${id}`);
    expect(logs.json.data.map((l: any) => l.action).sort()).toEqual(['Added Bank', 'Updated Bank']);
    expect(logs.json.data[0].data.bankName).toBe(tag + ' Bank 2');
    expect((await del('/api/ManageBanks/delete-bank/0')).json.responseMessage).toBe('A valid Bank ID is required.');
    // a bank that has payments cannot be removed
    const used = (await sql('SELECT TOP 1 CAST(id AS varchar(20)) i FROM banks WHERE CAST(id AS varchar(20)) IN (SELECT gl_code FROM payments)'))[0];
    if (used) expect((await del(`/api/ManageBanks/delete-bank/${used.i}`)).json.responseCode).toBe(409);
    expect((await del(`/api/ManageBanks/delete-bank/${id}`)).json).toMatchObject({ responseCode: 200, data: 'Bank deleted successfully.' });
    expect((await del(`/api/ManageBanks/delete-bank/${id}`)).json.responseCode).toBe(404);
  });

  it('Member types: next id is generated, update keeps it, delete works', async () => {
    const max = (await sql("SELECT MAX(member_id) m FROM member_types WHERE member_id <> ''"))[0].m;
    const c = await post('/api/MemberTypes/create-member-type', { memberDescription: tag, shortName: 'ZZ', isActive: 1, createdBy: 1 });
    expect(c.json.responseMessage).toBe('Member type created successfully.');
    const row = (await sql('SELECT id, member_id m FROM member_types WHERE member_description = @d', { d: tag }))[0];
    made.sql.push(['DELETE FROM member_types WHERE id = @i', { i: row.id }], ['DELETE FROM TblLogs WHERE TableId = 12 AND LogDescription LIKE @l', { l: `%${tag}%` }]);
    expect(Number(row.m)).toBe(Number(max) + 1);
    const u = await post('/api/MemberTypes/create-member-type', { id: row.id, memberId: 'IGNORED', memberDescription: tag + '2', shortName: 'ZZ', isActive: 1 });
    expect(u.json.data).toMatchObject({ id: row.id, memberId: row.m, memberDescription: tag + '2' });
    expect((await post('/api/MemberTypes/create-member-type', { id: 999999, memberDescription: 'x' })).json.responseCode).toBe(204);
    expect((await del(`/api/MemberTypes/delete-member-type/${row.id}`)).json).toMatchObject({ responseCode: 200, responseMessage: 'Member type deleted successfully.' });
    expect((await del(`/api/MemberTypes/delete-member-type/${row.id}`)).json.responseCode).toBe(204);
  });

  it('Professions: real HTTP status codes, soft delete, hard delete', async () => {
    expect((await post('/api/Professions', { name: '  ' })).status).toBe(400);
    const c = await post('/api/Professions', { name: tag + ' Doctor' });
    expect(c.status).toBe(200);
    const id = c.json.data.id;
    made.sql.push(['DELETE FROM Professions WHERE Id = @i', { i: id }]);
    expect((await post('/api/Professions', { name: tag + ' Doctor' })).status).toBe(409);
    expect((await put(`/api/Professions/${id}`, { name: tag + ' Surgeon', isActive: false })).json.data).toMatchObject({ name: tag + ' Surgeon', isActive: false });
    expect(canon((await get(`/api/Professions/${id}`)).json)).toEqual(canon((await oldApi(`/api/Professions/${id}`)).json));
    expect((await del(`/api/Professions/${id}`)).json.message).toBe('Deleted');
    expect((await get('/api/Professions')).json.data.some((p: any) => p.id === id)).toBe(false);
    expect((await get('/api/Professions?includeDeleted=true')).json.data.some((p: any) => p.id === id)).toBe(true);
    expect((await del(`/api/Professions/${id}/hard`)).json.message).toBe('Permanently deleted');
    expect((await get(`/api/Professions/${id}`)).status).toBe(404);
  });

  it('Application types and cancel reasons: lists, toggle, delete rules', async () => {
    const c = await post('/api/ApplicationTypes/create', { applicationName: tag + ' App' });
    expect(c.json.isSuccess).toBe(true);
    const aid = c.json.result.id;
    made.sql.push(['DELETE FROM ApplicationTypes WHERE Id = @i', { i: aid }]);
    expect((await post('/api/ApplicationTypes/create', { applicationName: (tag + ' app').toUpperCase() })).json.message).toBe('Application type with this name already exists');
    expect((await put(`/api/ApplicationTypes/toggle-status/${aid}`)).json.message).toBe('Application type deactivated successfully');
    // the old with-stats answered with a database-context concurrency error; the new one works and counts users/roles
    expect((await oldApi('/api/ApplicationTypes/with-stats')).json.isSuccess).toBe(false);
    const stats = (await get('/api/ApplicationTypes/with-stats')).json;
    expect(stats.isSuccess).toBe(true);
    expect(stats.result.find((x: any) => x.id === 1)).toMatchObject({ userCount: (await sql('SELECT COUNT(*) n FROM users WHERE application_id = 1'))[0].n });
    expect((await del('/api/ApplicationTypes/delete/1')).json.message).toBe('Cannot delete. This application type is being used in Users or Roles.');
    expect((await del(`/api/ApplicationTypes/delete/${aid}`)).json.isSuccess).toBe(true);

    const r = await post('/api/CancelReasons/create', { reasonDescription: tag + ' reason' });
    expect(r.json.isSuccess).toBe(true);
    const rid = r.json.result.id;
    made.sql.push(['DELETE FROM [Hotel].dbo.CancelReasons WHERE Id = @i', { i: rid }]);
    expect((await post('/api/CancelReasons/create', { reasonDescription: (tag + ' REASON') })).json.message).toBe('Cancel reason already exists');
    expect((await put(`/api/CancelReasons/toggle-status/${rid}`)).json.isActive).toBe(false);
    expect((await put(`/api/CancelReasons/update/${rid}`, { reasonDescription: tag + ' r2' })).json.result).toMatchObject({ reasonDescription: tag + ' r2', isActive: false });
    expect((await get('/api/CancelReasons/active-list')).json.result.some((x: any) => x.id === rid)).toBe(false);
    expect((await del(`/api/CancelReasons/delete/${rid}`)).json.isSuccess).toBe(true);
  });

  it('Affiliated clubs: create, duplicate, partial update, delete', async () => {
    expect((await post('/api/AffiliatedClubs', { name: ' ' })).json.responseMessage).toBe('Club name is required.');
    const c = await post('/api/AffiliatedClubs', { name: ` ${tag} Club `, city: ' Lahore ' });
    expect(c.json.data).toMatchObject({ name: `${tag} Club`, city: 'Lahore' });
    const id = c.json.data.id;
    made.sql.push(['DELETE FROM AffiliatedClub WHERE id = @i', { i: id }]);
    expect((await post('/api/AffiliatedClubs', { name: `${tag} CLUB` })).json.responseMessage).toBe('A club with this name already exists.');
    expect((await put(`/api/AffiliatedClubs/${id}`, { phone: '0300' })).json.data).toMatchObject({ name: `${tag} Club`, city: 'Lahore', phone: '0300' });
    expect(canon((await get(`/api/AffiliatedClubs/${id}`)).json)).toEqual(canon((await oldApi(`/api/AffiliatedClubs/${id}`)).json));
    expect((await del(`/api/AffiliatedClubs/${id}`)).json.responseCode).toBe(200);
    expect((await del(`/api/AffiliatedClubs/${id}`)).json.responseCode).toBe(400);
  });

  it('Facilities: category check, generated code, update keeps code, logs', async () => {
    expect((await post('/api/Facilities/create-facility', { facilityDescription: 'x', category: 99 })).json.responseMessage).toBe('Invalid facility category provided.');
    const c = await post('/api/Facilities/create-facility', { facilityDescription: tag + ' Fac', category: 3, facilityRate: 100 });
    expect(c.json.responseMessage).toBe('Facility created successfully.');
    const f = c.json.data;
    made.sql.push(['DELETE FROM facilities WHERE id = @i', { i: f.id }], ['DELETE FROM TblLogs WHERE TableId = 9 AND LogDescription LIKE @l', { l: `%${tag}%` }]);
    expect(f.facilityCode).toMatch(/^\d{2,}$/);
    const u = await post('/api/Facilities/create-facility', { id: f.id, facilityCode: 'IGNORED', facilityDescription: tag + ' Fac2', category: 3, facilityRate: 120 });
    expect(u.json.data).toMatchObject({ id: f.id, facilityCode: f.facilityCode, facilityDescription: tag + ' Fac2' });
    expect(canon((await get(`/api/Facilities/get-facility?id=${f.id}`)).json)).toEqual(canon((await oldApi(`/api/Facilities/get-facility?id=${f.id}`)).json));
    const logs = await get(`/api/Facilities/get-facility-logs-by-id?Id=${f.id}`);
    expect(logs.json.data.map((l: any) => l.action).sort()).toEqual(['Create', 'Update']);
    expect((await del(`/api/Facilities/delete-facility/${f.id}`)).json.responseCode).toBe(200);
    expect((await del(`/api/Facilities/delete-facility/${f.id}`)).json.responseCode).toBe(404);
  });

  it('Facility details: master + rate lines created together, replaced on update, soft-deleted', async () => {
    const main = (await sql('SELECT TOP 1 facility_code c FROM facilities')) [0].c;
    const c = await post('/api/FacilityDetails/create-facility', { tblFacilitySegmentMaster: { mainFacilityCode: main, facilityRate: 50 }, tblFacilitySegmentDetails: [{ facilityRate: 10 }, { facilityRate: 20 }] });
    expect(c.json.responseMessage, JSON.stringify(c.json)).toBe('Facility segment created successfully.');
    const m = c.json.data;
    made.sql.push(['DELETE FROM tblFacilitySegmentDetails WHERE FacilityCode = @c', { c: m.facilityCode }], ['DELETE FROM tblFacilitySegmentMasters WHERE Id = @i', { i: m.id }], ['DELETE FROM TblLogs WHERE TableId = 10 AND LogDescription LIKE @l', { l: `%${m.facilityCode}%` }]);
    expect(m.facilityCode).toMatch(new RegExp(`^${main}\\d{3}$`));
    expect(canon((await get(`/api/FacilityDetails/get-detail?id=${m.id}`)).json)).toEqual(canon((await oldApi(`/api/FacilityDetails/get-detail?id=${m.id}`)).json));
    expect((await get(`/api/FacilityDetails/get-detail?id=${m.id}`)).json.data.segmentDetails.length).toBe(2);
    const u = await post('/api/FacilityDetails/create-facility', { tblFacilitySegmentMaster: { id: m.id, mainFacilityCode: main, facilityRate: 60 }, tblFacilitySegmentDetails: [{ facilityRate: 30 }] });
    expect(u.json.responseMessage).toBe('Facility segment updated successfully.');
    expect((await get(`/api/FacilityDetails/get-detail?id=${m.id}`)).json.data.segmentDetails.length).toBe(1);
    expect((await post('/api/FacilityDetails/create-facility', { tblFacilitySegmentMaster: { id: 999999 } })).json.responseMessage).toBe('Facility segment not found for update.');
    expect((await post('/api/FacilityDetails/create-facility', {})).json.responseCode).toBe(400);
    expect((await del(`/api/FacilityDetails/delete/${m.facilityCode}`)).json.responseCode).toBe(200);
    expect((await get(`/api/FacilityDetails/get-detail?id=${m.id}`)).json.responseCode).toBe(204);
    expect((await sql('SELECT COUNT(*) n FROM tblFacilitySegmentMasters WHERE Id = @i', { i: m.id }))[0].n).toBe(1); // soft: row still there
  });

  it('Menu categories and items, with a recipe', async () => {
    const name = `${tag} Cat`;
    expect((await post('/api/Mcates/create', { name: ' ' })).json.responseMessage).toBe('Name is required.');
    expect((await post('/api/Mcates/create', { name })).json.responseMessage).toBe('Category created.');
    made.sql.push(['DELETE FROM [Hotel].dbo.MCate WHERE MCate IN (@a, @b)', { a: name, b: name + '2' }]);
    expect((await post('/api/Mcates/create', { name })).json.responseMessage).toBe('Category already exists.');
    expect((await put(`/api/Mcates/update?name=${encodeURIComponent(name)}`, { imageUrl: ' /img.png ' })).json.data.imageUrl).toBe('/img.png');
    expect((await put(`/api/Mcates/rename?name=${encodeURIComponent(name)}`, { newName: name })).json.responseMessage).toBe('Old name and new name are the same.');
    expect((await put(`/api/Mcates/rename?name=${encodeURIComponent(name)}`, { newName: name + '2' })).json.responseMessage).toBe('Category renamed.');
    expect((await get(`/api/Mcates/single?name=${encodeURIComponent(name + '2')}`)).json.data.imageUrl).toBe('/img.png');
    expect((await del(`/api/Mcates/delete?name=${encodeURIComponent(name + '2')}`)).json.responseMessage).toBe('Category deleted.');

    const code = 99000 + (Date.now() % 900);
    const base = `resId=1&menuId=4&code=${code}`;
    expect((await post('/api/Items/create', { resId: 1, menuId: 4, code, name: ' ' })).json.responseMessage).toBe('Name is required.');
    const ic = await post('/api/Items/create', { resId: 1, menuId: 4, code, name: ` ${tag} Dish `, mainHead: 'Test', dept: 'Kitchen', priceF: 500, priceH: 300, costF: 200 });
    expect(ic.json.responseMessage, JSON.stringify(ic.json)).toBe('Item created.');
    made.sql.push(['DELETE FROM [Hotel].dbo.ItemDetail1 WHERE Code = @c AND ResID = 1', { c: code }], ['DELETE FROM [Hotel].dbo.Item WHERE Code = @c AND ResID = 1 AND MenuID = 4', { c: code }]);
    expect((await post('/api/Items/create', { resId: 1, menuId: 4, code, name: 'dup' })).json.responseMessage).toBe('Item already exists with same ResId/MenuId/Code.');
    expect(canon((await get(`/api/Items/single?${base}`)).json)).toEqual(canon((await oldApi(`/api/Items/single?${base}`)).json));
    const up = await put(`/api/Items/update?${base}`, { priceF: 550, name: ' ' });
    expect(up.json.data).toMatchObject({ priceF: 550, name: `${tag} Dish` }); // blank name is ignored, as before
    // recipe: unknown-store ingredient falls back to "Unknown Item"; item code 0 rows are skipped; serial numbers auto-fill
    const store = (await sql('SELECT TOP 1 itemcode c FROM [GeneralStore].dbo.Item'))[0];
    const rs = await post('/api/Items/recipe/save', { code, resId: 1, menuId: 4, ingredients: [{ itemCode: store.c, consType: ' kg ', usagef: 2 }, { itemCode: 0 }, { itemCode: 987654321, usagef: 1 }] });
    expect(rs.json.responseMessage, JSON.stringify(rs.json)).toBe('Recipe saved successfully.');
    expect(rs.json.data.ingredientCount).toBe(2);
    expect((await oldApi(`/api/Items/recipe?code=${code}&resId=1&menuId=4`)).json.responseCode).toBe(500); // old recipe lookup crashes when an item has ingredients
    const rg = (await get(`/api/Items/recipe?code=${code}&resId=1&menuId=4`)).json.data;
    expect(rg).toMatchObject({ itemCode: code, itemName: `${tag} Dish`, ingredientCount: 2 });
    expect(rg.ingredients.map((i: any) => i.ingredientName)).toEqual([expect.not.stringMatching(/^Unknown Item$/), 'Unknown Item']);
    expect((await get(`/api/Items/recipe?code=${code}&resId=1&menuId=4`)).json.data.ingredients.map((i: any) => i.sno)).toEqual([1, 2]);
    expect((await post('/api/Items/recipe/save', { code: 1, resId: 1, menuId: 999 })).json.responseMessage).toMatch(/Parent item/);
    expect((await del(`/api/Items/recipe?code=${code}&resId=1&menuId=4`)).json.responseMessage).toBe('Deleted 2 recipe ingredients.');
    expect((await del(`/api/Items/recipe?code=${code}&resId=1&menuId=4`)).json.responseMessage).toBe('No recipe found to delete.');
    expect((await del(`/api/Items/delete?${base}`)).json.responseMessage).toBe('Item deleted.');
    expect((await del(`/api/Items/delete?${base}`)).json.responseMessage).toBe('Item not found.');
  });
});
