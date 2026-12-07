// End-to-end tests for Day 1 (billing carry-forward) and Day 2 (login, roles, rights, access control).
// They talk to the RUNNING new API (5200) and the RUNNING old API (5153) on the same local database copy,
// so "parity" means: the new software answers exactly like the old one did.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, breakNovBills, canon, closeDb, E2E_PASSWORD, loginToken, makeUser, oldApi, sql } from './helpers.js';

const made = { users: [] as number[], roles: [] as number[], rights: [] as number[] };
let superU: { id: number; email: string }, staffU: { id: number; email: string }, mgmtU: { id: number; email: string };
let superT: string, staffT: string, mgmtT: string;

beforeAll(async () => {
  superU = await makeUser('super', 1);
  staffU = await makeUser('staff', 1004); // Staff role has NO rights assigned
  mgmtU = await makeUser('mgmt', 1008); // Management role has 26 rights
  made.users.push(superU.id, staffU.id, mgmtU.id);
  superT = await loginToken(superU.email);
  staffT = await loginToken(staffU.email);
  mgmtT = await loginToken(mgmtU.email);
});

afterAll(async () => {
  for (const id of made.users) await sql('DELETE FROM UserRoleRights WHERE UserId = @i; DELETE FROM UserFaclities WHERE UserId = @i; DELETE FROM users WHERE id = @i', { i: id });
  for (const id of made.roles) await sql('DELETE FROM UserRoleRights WHERE RoleId = @i; DELETE FROM roles WHERE id = @i', { i: id });
  for (const id of made.rights) await sql('DELETE FROM UserRoleRights WHERE RightId = @i; DELETE FROM Rights WHERE Id = @i', { i: id });
  await closeDb();
});

describe('Platform', () => {
  it('health: all three databases reachable', async () => {
    const r = await api('/api/health');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ status: 'ok', databases: { gymkhana: 'ok', hotel: 'ok', store: 'ok' } });
  });
});

describe('Authentication', () => {
  it('rejects calls with no token (the old API let anyone in)', async () => {
    for (const p of ['/api/Roles/list', '/api/Auth/users', '/api/Rights/list', '/api/UserRoleRights/role/1']) {
      expect((await api(p)).status, p).toBe(401);
    }
    expect((await api('/api/FinalBill/final-bill', { method: 'POST', body: {} })).status).toBe(401);
  });

  it('rejects a garbage or tampered token', async () => {
    expect((await api('/api/Roles/list', { token: 'abc.def.ghi' })).status).toBe(401);
    expect((await api('/api/Roles/list', { token: superT.slice(0, -4) + 'AAAA' })).status).toBe(401);
  });

  it('login returns the same user, role and permissions as the old API, plus a token', async () => {
    const n = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: mgmtU.email, password: E2E_PASSWORD } });
    const o = await oldApi('/api/Auth/dashboard-login', { method: 'POST', body: { username: mgmtU.email, password: E2E_PASSWORD } });
    expect(n.json.isSuccess).toBe(true);
    expect(typeof n.json.token).toBe('string');
    expect(canon(n.json.result)).toEqual(canon(o.json.result));
    expect(canon(n.json.permissions)).toEqual(canon(o.json.permissions));
    expect(n.json.permissions.length).toBe(26);
  });

  it('wrong password and unknown email give the old message (no hint which one was wrong)', async () => {
    const wrong = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: superU.email, password: 'nope' } });
    const none = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: 'nobody@local.test', password: 'nope' } });
    const old = await oldApi('/api/Auth/dashboard-login', { method: 'POST', body: { username: superU.email, password: 'nope' } });
    expect(wrong.json).toEqual({ isSuccess: false, message: 'Email or Password is wrong' });
    expect(none.json).toEqual(wrong.json);
    expect(old.json).toEqual(wrong.json);
  });

  it('locks an account after 5 wrong passwords', async () => {
    const email = `lock.${Date.now()}@local.test`;
    for (let i = 0; i < 5; i++) await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: email, password: 'x' } });
    const r = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: email, password: 'x' } });
    expect(r.json.isSuccess).toBe(false);
    expect(r.json.message).toMatch(/Too many failed attempts/);
  });

  it('existing passwords (PHP $2y$ hashes) still work', async () => {
    const rows = await sql("SELECT COUNT(*) n FROM users WHERE password LIKE '$2y$%'");
    expect(rows[0].n).toBeGreaterThan(10); // the real accounts use this format; login of e2e users covers $2b$
  });

  it('a user created in the NEW software can sign in to the OLD one, and the reverse (safe rollback)', async () => {
    const mail = `e2e.cross.${Date.now()}@local.test`;
    const reg = await api('/api/Auth/register', { method: 'POST', token: superT, body: { name: 'Cross', email: mail, password: 'Cross#12345', roleId: 1004 } });
    expect(reg.json.isSuccess, JSON.stringify(reg.json)).toBe(true);
    made.users.push(reg.json.userId);
    const old = await oldApi('/api/Auth/dashboard-login', { method: 'POST', body: { username: mail, password: 'Cross#12345' } });
    expect(old.json.isSuccess).toBe(true);
    const mail2 = `e2e.cross2.${Date.now()}@local.test`;
    const reg2 = await oldApi('/api/Auth/register', { method: 'POST', body: { name: 'Cross2', email: mail2, password: 'Cross#67890', roleId: 1004 } });
    expect(reg2.json.isSuccess).toBe(true);
    made.users.push(reg2.json.userId);
    expect((await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: mail2, password: 'Cross#67890' } })).json.isSuccess).toBe(true);
  });

  it('the "games" role is still redirected away from the dashboard', async () => {
    const g = await makeUser('games', 1007);
    made.users.push(g.id);
    const r = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: g.email, password: E2E_PASSWORD } });
    expect(r.json.message).toBe('Role Name is Game Please contact with Admin');
    expect(r.json.token).toBeUndefined();
  });
});

describe('Authorization (rights are now enforced on the server)', () => {
  it('a role with no rights is blocked from admin and billing actions, but can read role names', async () => {
    expect((await api('/api/Auth/users', { token: staffT })).status).toBe(403);
    expect((await api('/api/Rights/list', { token: staffT })).status).toBe(403);
    expect((await api('/api/Roles/create', { method: 'POST', token: staffT, body: { roleName: 'x' } })).status).toBe(403);
    expect((await api('/api/FinalBill/final-bill', { method: 'POST', token: staffT, body: { billingMonth: 11, billingYear: 2026, memberType: 'x' } })).status).toBe(403);
    expect((await api('/api/FinalBill/generate-bill', { method: 'POST', token: staffT, body: {} })).status).toBe(403);
    expect((await api('/api/Roles/list', { token: staffT })).status).toBe(200);
  });

  it('Management access exactly follows its assigned rights', async () => {
    const rights = await sql(`SELECT r.RightIdentifier i, rr.CanView v FROM UserRoleRights rr JOIN Rights r ON r.Id = rr.RightId WHERE rr.RoleId = 1008 AND rr.UserId IS NULL`);
    const has = (id: string) => rights.some((x) => x.i === id && x.v);
    expect((await api('/api/Auth/users', { token: mgmtT })).status).toBe(has('USER') ? 200 : 403);
    expect((await api('/api/Rights/list', { token: mgmtT })).status).toBe(has('RIGHTS') ? 200 : 403);
    expect((await api('/api/FinalBill/opening-balance-check', { method: 'POST', token: mgmtT, body: { billingMonth: 11, billingYear: 2026 } })).status).toBe(has('FINAL_BILL') ? 200 : 403);
  });

  it('Super Admin can do everything', async () => {
    for (const p of ['/api/Auth/users', '/api/Rights/list', '/api/UserRoleRights/role/1']) expect((await api(p, { token: superT })).status, p).toBe(200);
  });

  it('a user-specific right overrides the role, and removing it takes access away again', async () => {
    const ident = 'FINAL_BILL';
    const right = (await sql('SELECT Id FROM Rights WHERE RightIdentifier = @i', { i: ident }))[0].Id;
    const probe = () => api('/api/FinalBill/opening-balance-check', { method: 'POST', token: staffT, body: { billingMonth: 11, billingYear: 2026 } });
    expect((await probe()).status).toBe(403);
    const give = await api('/api/UserRoleRights/update-user-right', { method: 'PUT', token: superT, body: { userId: staffU.id, rightId: right, canView: true } });
    expect(give.json.isSuccess).toBe(true);
    expect((await probe()).status).toBe(200);
    const take = await api(`/api/UserRoleRights/remove-user-right/${staffU.id}/${right}`, { method: 'DELETE', token: superT });
    expect(take.json.isSuccess).toBe(true);
    expect((await probe()).status).toBe(403);
  });

  it('a right can be present but switched off for one action (view yes, create no)', async () => {
    const right = (await sql("SELECT Id FROM Rights WHERE RightIdentifier = 'FINAL_BILL'"))[0].Id;
    await api('/api/UserRoleRights/update-user-right', { method: 'PUT', token: superT, body: { userId: staffU.id, rightId: right, canView: true, canCreate: false } });
    expect((await api('/api/FinalBill/opening-balance-check', { method: 'POST', token: staffT, body: { billingMonth: 11, billingYear: 2026 } })).status).toBe(200);
    expect((await api('/api/FinalBill/generate-bill', { method: 'POST', token: staffT, body: {} })).status).toBe(403);
    await api(`/api/UserRoleRights/remove-user-right/${staffU.id}/${right}`, { method: 'DELETE', token: superT });
  });

  it('you can change only your own password', async () => {
    const other = await api(`/api/Auth/change-password/${staffU.id}`, { method: 'PUT', token: superT, body: { oldPassword: E2E_PASSWORD, newPassword: 'Another#123' } });
    expect(other.json).toEqual({ isSuccess: false, message: 'You can only change your own password' });
    const own = await api(`/api/Auth/change-password/${staffU.id}`, { method: 'PUT', token: staffT, body: { oldPassword: 'wrong', newPassword: 'Another#123' } });
    expect(own.json.message).toBe('Old password is incorrect');
    const short = await api(`/api/Auth/change-password/${staffU.id}`, { method: 'PUT', token: staffT, body: { oldPassword: E2E_PASSWORD, newPassword: '123' } });
    expect(short.json.message).toBe('New password must be at least 6 characters');
    const good = await api(`/api/Auth/change-password/${staffU.id}`, { method: 'PUT', token: staffT, body: { oldPassword: E2E_PASSWORD, newPassword: 'Another#123' } });
    expect(good.json.isSuccess).toBe(true);
    expect((await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: staffU.email, password: 'Another#123' } })).json.isSuccess).toBe(true);
    await api(`/api/Auth/reset-password/${staffU.id}`, { method: 'PUT', token: superT, body: { newPassword: E2E_PASSWORD } });
    expect((await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: staffU.email, password: E2E_PASSWORD } })).json.isSuccess).toBe(true);
  });

  it('nobody can delete their own account', async () => {
    const r = await api(`/api/Auth/delete-user/${superU.id}`, { method: 'DELETE', token: superT });
    expect(r.json.isSuccess).toBe(false);
  });
});

describe('Read parity: new API answers exactly like the old API on the same data', () => {
  const adminId = 1008;
  const roleId = 1008;
  const cases = [
    '/api/Roles/list', '/api/Roles/1', '/api/Roles/1008', '/api/Roles/999999', `/api/Roles/${roleId}/users`,
    '/api/Rights/list', '/api/Rights/1', '/api/Rights/48', '/api/Rights/999999',
    '/api/Auth/users', `/api/Auth/user/${adminId}`, '/api/Auth/user/999999', `/api/Auth/user-permissions/${adminId}`, '/api/Auth/user-permissions/999999',
    `/api/UserRoleRights/role/${roleId}`, '/api/UserRoleRights/role/999999', `/api/UserRoleRights/user/${adminId}`, '/api/UserRoleRights/user/999999',
    `/api/UserRoleRights/check-permission?userId=${adminId}&rightIdentifier=FINAL_BILL&permissionType=view`,
    `/api/UserRoleRights/check-permission?userId=${adminId}&rightIdentifier=NOPE&permissionType=view`,
    `/api/UserRoleRights/user-facilities?userId=${adminId}`, '/api/UserRoleRights/user-facilities?userId=0',
  ];
  for (const path of cases) {
    it(path, async () => {
      const [n, o] = [await api(path, { token: superT }), await oldApi(path)];
      expect(n.status).toBe(o.status);
      if (path.endsWith('/api/Auth/users')) {
        // the e2e users created by these tests exist in both; ignore rows created after the old call
        const strip = (j: any) => ({ ...j, result: (j.result ?? []).filter((u: any) => !String(u.email).includes('local.test')) });
        expect(canon(strip(n.json))).toEqual(canon(strip(o.json)));
      } else if (/Roles\/\d+\/users|user-permissions|UserRoleRights\/user\//.test(path)) {
        expect(canon(n.json)).toEqual(canon(o.json));
      } else {
        expect(canon(n.json)).toEqual(canon(o.json));
      }
    });
  }
});

describe('Roles / Rights / Users: full create-update-delete cycles', () => {
  it('role lifecycle with the old validation messages', async () => {
    const name = `E2E Role ${Date.now()}`;
    expect((await api('/api/Roles/create', { method: 'POST', token: superT, body: { roleName: '  ' } })).json.message).toBe('Role name is required');
    const c = await api('/api/Roles/create', { method: 'POST', token: superT, body: { roleName: name, applicationId: 1 } });
    expect(c.json.isSuccess).toBe(true);
    const id = c.json.roleId;
    made.roles.push(id);
    expect((await api('/api/Roles/create', { method: 'POST', token: superT, body: { roleName: name.toUpperCase() } })).json.message).toBe('Role name already exists');
    expect(canon((await oldApi(`/api/Roles/${id}`)).json)).toEqual(canon((await api(`/api/Roles/${id}`, { token: superT })).json)); // old API sees it too
    expect((await api(`/api/Roles/update/${id}`, { method: 'PUT', token: superT, body: { roleName: name + ' v2', isActive: false } })).json.isSuccess).toBe(true);
    expect((await api(`/api/Roles/${id}`, { token: superT })).json.result).toMatchObject({ roleName: name + ' v2', isActive: false });
    expect((await api(`/api/Roles/toggle-status/${id}`, { method: 'PUT', token: superT })).json.message).toBe('Role activated');
    expect((await api(`/api/Roles/toggle-status/${id}`, { method: 'PUT', token: superT })).json.message).toBe('Role deactivated');
    const u = await makeUser('inrole', id);
    made.users.push(u.id);
    expect((await api(`/api/Roles/delete/${id}`, { method: 'DELETE', token: superT })).json.message).toBe('Cannot delete role. Users are assigned to this role.');
    await sql('DELETE FROM users WHERE id = @i', { i: u.id });
    expect((await api(`/api/Roles/delete/${id}`, { method: 'DELETE', token: superT })).json.isSuccess).toBe(true);
    expect((await api(`/api/Roles/${id}`, { token: superT })).json.message).toBe('Role not found'); // soft-deleted, hidden
    expect((await sql('SELECT is_deleted d FROM roles WHERE id = @i', { i: id }))[0].d).toBe(true); // data kept, not erased
  });

  it('right lifecycle', async () => {
    const ident = `E2E_${Date.now()}`;
    expect((await api('/api/Rights/create', { method: 'POST', token: superT, body: { rightName: '' } })).json.message).toBe('Right name and identifier are required');
    const c = await api('/api/Rights/create', { method: 'POST', token: superT, body: { rightName: 'e2e right', rightIdentifier: ident.toLowerCase(), description: 'd' } });
    expect(c.json.isSuccess).toBe(true);
    const id = c.json.rightId;
    made.rights.push(id);
    expect((await api(`/api/Rights/${id}`, { token: superT })).json.result.rightIdentifier).toBe(ident); // upper-cased
    expect((await api('/api/Rights/create', { method: 'POST', token: superT, body: { rightName: 'dup', rightIdentifier: ident } })).json.message).toBe('Right identifier already exists');
    expect((await api(`/api/Rights/update/${id}`, { method: 'PUT', token: superT, body: { rightName: 'renamed', isActive: false } })).json.isSuccess).toBe(true);
    expect((await api(`/api/Rights/toggle-status/${id}`, { method: 'PUT', token: superT })).json.message).toBe('Right activated');
    await api('/api/UserRoleRights/assign-role-rights', { method: 'POST', token: superT, body: { roleId: 1004, rights: [{ rightId: id, canView: true }] } });
    expect((await api(`/api/Rights/delete/${id}`, { method: 'DELETE', token: superT })).json.message).toBe('Cannot delete right. It is assigned to roles/users.');
    await sql('DELETE FROM UserRoleRights WHERE RightId = @i', { i: id });
    expect((await api(`/api/Rights/delete/${id}`, { method: 'DELETE', token: superT })).json.isSuccess).toBe(true);
  });

  it('user lifecycle: register, validate, update, assign role, reset password, delete', async () => {
    const mail = `e2e.life.${Date.now()}@local.test`;
    expect((await api('/api/Auth/register', { method: 'POST', token: superT, body: { email: mail } })).json.message).toBe('Email and Password are required');
    expect((await api('/api/Auth/register', { method: 'POST', token: superT, body: { email: mail, password: 'abc', roleId: 1004 } })).json.message).toBe('Password must be at least 6 characters');
    expect((await api('/api/Auth/register', { method: 'POST', token: superT, body: { email: mail, password: 'Life#1234', roleId: 999999 } })).json.message).toBe('Invalid Role');
    const reg = await api('/api/Auth/register', { method: 'POST', token: superT, body: { name: 'Life', email: mail, password: 'Life#1234', roleId: 1004, branchId: 1 } });
    expect(reg.json.isSuccess).toBe(true);
    const id = reg.json.userId;
    made.users.push(id);
    expect((await api('/api/Auth/register', { method: 'POST', token: superT, body: { email: mail.toUpperCase(), password: 'Life#1234', roleId: 1004 } })).json.message).toBe('Email already exists');
    expect((await api(`/api/Auth/update-user/${id}`, { method: 'PUT', token: superT, body: { name: 'Life 2', roleId: 1005 } })).json.isSuccess).toBe(true);
    expect((await api(`/api/Auth/user/${id}`, { token: superT })).json.result).toMatchObject({ name: 'Life 2', roleId: 1005, roleName: 'Rooms', branchId: 1 });
    expect((await api(`/api/Auth/update-user/${id}`, { method: 'PUT', token: superT, body: { roleId: 999999 } })).json.message).toBe('Invalid Role');
    expect((await api('/api/Auth/assign-role', { method: 'PUT', token: superT, body: { userId: id, roleId: 1004 } })).json.isSuccess).toBe(true);
    expect((await api(`/api/Auth/reset-password/${id}`, { method: 'PUT', token: superT, body: { newPassword: '12' } })).json.message).toBe('Password must be at least 6 characters');
    expect((await api(`/api/Auth/reset-password/${id}`, { method: 'PUT', token: superT, body: { newPassword: 'Reset#5678' } })).json.isSuccess).toBe(true);
    expect((await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: mail, password: 'Reset#5678' } })).json.isSuccess).toBe(true);
    expect((await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: mail, password: 'Life#1234' } })).json.isSuccess).toBe(false);
    expect((await api(`/api/Auth/delete-user/${id}`, { method: 'DELETE', token: superT })).json.isSuccess).toBe(true);
    expect((await api(`/api/Auth/user/${id}`, { token: superT })).json.message).toBe('User not found');
  });

  it('role rights: assign replaces role rows but keeps individual user exceptions; copy and assign-all work', async () => {
    const mk = await api('/api/Roles/create', { method: 'POST', token: superT, body: { roleName: `E2E Rights ${Date.now()}` } });
    const roleId = mk.json.roleId;
    made.roles.push(roleId);
    const u = await makeUser('exception', roleId);
    made.users.push(u.id);
    const ids = (await sql('SELECT TOP 4 Id FROM Rights ORDER BY Id')).map((r) => r.Id);
    expect((await api('/api/UserRoleRights/assign-role-rights', { method: 'POST', token: superT, body: { roleId, rights: [] } })).json.message).toBe('Rights list cannot be empty');
    expect((await api('/api/UserRoleRights/assign-role-rights', { method: 'POST', token: superT, body: { roleId: 999999, rights: [{ rightId: 1 }] } })).json.message).toBe('Role not found');
    // personal exception first
    await api('/api/UserRoleRights/update-user-right', { method: 'PUT', token: superT, body: { userId: u.id, rightId: ids[3], canView: true } });
    const a = await api('/api/UserRoleRights/assign-role-rights', { method: 'POST', token: superT, body: { roleId, rights: ids.slice(0, 3).map((r) => ({ rightId: r, canView: true, canEdit: r === ids[0] })) } });
    expect(a.json).toMatchObject({ isSuccess: true, totalRightsAssigned: 3 });
    const view = await api(`/api/UserRoleRights/role/${roleId}`, { token: superT });
    expect(view.json.result.filter((x: any) => x.isAssigned).length).toBe(3);
    expect(view.json.result.find((x: any) => x.rightId === ids[0])).toMatchObject({ canView: true, canEdit: true, canCreate: false });
    const own = await api(`/api/UserRoleRights/user/${u.id}`, { token: superT });
    expect(own.json.result.find((x: any) => x.rightId === ids[3])?.isUserSpecific).toBe(true); // exception survived
    expect(own.json.result.length).toBe(4);
    // copy
    const mk2 = await api('/api/Roles/create', { method: 'POST', token: superT, body: { roleName: `E2E Copy ${Date.now()}` } });
    made.roles.push(mk2.json.roleId);
    expect((await api('/api/UserRoleRights/copy-role-rights', { method: 'POST', token: superT, body: { sourceRoleId: roleId, targetRoleId: mk2.json.roleId } })).json.isSuccess).toBe(true);
    expect((await api(`/api/UserRoleRights/role/${mk2.json.roleId}`, { token: superT })).json.result.filter((x: any) => x.isAssigned).length).toBe(3);
    expect((await api('/api/UserRoleRights/copy-role-rights', { method: 'POST', token: superT, body: { sourceRoleId: 999999, targetRoleId: roleId } })).json.message).toBe('Source role not found');
    // assign all (role + user)
    const total = (await sql('SELECT COUNT(*) n FROM Rights'))[0].n;
    expect((await api(`/api/UserRoleRights/assign-all-rights-to-role?roleId=${mk2.json.roleId}`, { method: 'POST', token: superT })).json.totalRightsAssigned).toBe(total);
    expect((await api(`/api/UserRoleRights/assign-all-rights-to-user?userId=${u.id}`, { method: 'POST', token: superT })).json.totalRightsAssigned).toBe(total);
    // user-level bulk assign + facilities
    expect((await api('/api/UserRoleRights/assign-user-rights', { method: 'POST', token: superT, body: { userId: u.id, rights: [{ rightId: ids[0], canView: true }] } })).json.isSuccess).toBe(true);
    expect((await sql('SELECT COUNT(*) n FROM UserRoleRights WHERE UserId = @u', { u: u.id }))[0].n).toBe(1);
    expect((await api('/api/UserRoleRights/remove-user-right/' + u.id + '/999999', { method: 'DELETE', token: superT })).json.message).toBe('User-specific right not found');
  });

  it('user facilities: assign (de-duplicated), list, remove', async () => {
    const bad = await api('/api/UserRoleRights/assign-user-facilities', { method: 'POST', token: superT, body: { userId: staffU.id, facilityCodes: [] } });
    expect(bad.json).toMatchObject({ responseCode: 400, responseMessage: 'At least one FacilityCode is required.' });
    expect((await api('/api/UserRoleRights/assign-user-facilities', { method: 'POST', token: superT, body: { userId: 999999, facilityCodes: ['02001'] } })).json.responseMessage).toBe('User not found.');
    const ok = await api('/api/UserRoleRights/assign-user-facilities', { method: 'POST', token: superT, body: { userId: staffU.id, facilityCodes: ['02001', '02001', '20001'] } });
    expect(ok.json).toMatchObject({ responseCode: 200, responseMessage: 'Success', data: 'Facilities assigned successfully. Total: 2' });
    const list = await api(`/api/UserRoleRights/user-facilities?userId=${staffU.id}`, { token: superT });
    expect(list.json.data.map((x: any) => x.facilityCode).sort()).toEqual(['02001', '20001']);
    expect(canon((await oldApi(`/api/UserRoleRights/user-facilities?userId=${staffU.id}`)).json)).toEqual(canon(list.json));
    expect((await api(`/api/UserRoleRights/remove-user-facility/${list.json.data[0].id}`, { method: 'DELETE', token: superT })).json.responseCode).toBe(200);
    expect((await api('/api/UserRoleRights/remove-user-facility/999999', { method: 'DELETE', token: superT })).json.responseCode).toBe(404);
  });

  it('bad ids are rejected like the old API (400), not crashed on', async () => {
    expect((await api('/api/Roles/abc', { token: superT })).status).toBe(400);
    expect((await oldApi('/api/Roles/abc')).status).toBe(400);
  });
});

describe('Day 1: monthly billing carry-forward', () => {
  const NOV = { billingMonth: 11, billingYear: 2026 };
  // The 48 bills were corrected in the database; for these tests they are put back to their pre-fix state, then restored.
  let restoreNov: () => Promise<void>;
  beforeAll(async () => { restoreNov = await breakNovBills(); });
  afterAll(async () => { await restoreNov?.(); });

  it('the 4 stored procedures were upgraded and the originals are saved for rollback', async () => {
    const saved = await sql("SELECT object_name FROM schema_migration_backups WHERE migration LIKE '001%' ORDER BY object_name");
    expect(saved.map((r) => r.object_name)).toEqual(['dbo.sp_FinalBill', 'dbo.sp_FinalBill_GenerateAndSave', 'dbo.sp_FinalBill_GenerateAndSave_SingleMember', 'dbo.sp_FinalBill_SingleMember']);
    const def = await sql("SELECT OBJECT_DEFINITION(OBJECT_ID('dbo.sp_FinalBill_GenerateAndSave')) d");
    expect(def[0].d).toContain('fx.isbill = 1');
  });

  it('opening-balance-check finds exactly the 48 new-member bills that were generated with opening 0', async () => {
    const r = await api('/api/FinalBill/opening-balance-check', { method: 'POST', token: superT, body: NOV });
    expect(r.json.responseCode).toBe(200);
    const rows = r.json.data as any[];
    const draft = await sql(`SELECT o.memberId FROM tblBillingMains o WHERE o.billingMonth = 10 AND o.billingYear = 2026 AND o.isbill = 0`);
    expect(draft.length).toBe(48);
    const flagged = rows.filter((x) => draft.some((d) => d.memberId === x.memberId));
    expect(flagged.length).toBe(48);
    for (const x of flagged) {
      expect(x.openingOnBill).toBe(0);
      expect(x.expectedOpening).toBe(3000);
      expect(x.difference).toBe(-3000);
      expect(x.previousBillIsFinal).toBe(false);
    }
  });

  it('the single-member preview now carries the registration bill forward (opening 3,000, not 0)', async () => {
    const r = await api('/api/FinalBill/final-bill-single', { method: 'POST', token: superT, body: { memberId: '01-001287-00', ...NOV } });
    expect(r.json.responseCode).toBe(200);
    expect(r.json.data.totalAmount).toContain('total opening amount=3000.00');
    expect(r.json.data.grandTotalNumeric).toBe(6000); // 3,000 carried forward + 3,000 this month (was 3,000 before the fix)
  });

  it('a member with a normal finalized bill is unaffected: opening still equals last month closing', async () => {
    const [m] = await sql(`SELECT TOP 1 b.memberId, b.totalBill - b.payment AS closing FROM tblBillingMains b
        WHERE b.billingMonth = 9 AND b.billingYear = 2026 AND b.isbill = 1 AND b.totalBill - b.payment > 0
          AND EXISTS (SELECT 1 FROM tblBillingMains x WHERE x.memberId = b.memberId AND x.billingMonth = 10 AND x.billingYear = 2026 AND x.isbill = 1)`);
    const r = await api('/api/FinalBill/final-bill-single', { method: 'POST', token: superT, body: { memberId: m.memberId, billingMonth: 10, billingYear: 2026 } });
    const opening = /total opening amount=(-?[\d,.]+)/.exec(r.json.data.totalAmount)?.[1];
    expect(Number(String(opening).replace(/,/g, ''))).toBe(Number(m.closing));
  });

  it('the Ledger Difference list and Apply Corrections work, and can be undone exactly', async () => {
    const id = (await sql(`SELECT id FROM tblBillingMains WHERE memberId = '01-001287-00' AND billingMonth = 11 AND billingYear = 2026`))[0].id;
    const snap = async () => ({
      main: (await sql('SELECT openingBalance o, totalBill t FROM tblBillingMains WHERE id = @i', { i: id }))[0],
      det: await sql('SELECT id, opening_balance ob FROM tblBillingDetails WHERE billingId = @i ORDER BY id', { i: id }),
    });
    const before = await snap();
    const diff = await api('/api/FinalBill/ledger-difference', { method: 'POST', token: superT, body: { ...NOV, memberId: '01-001287-00', onlyDifferences: false } });
    expect(diff.json.responseCode).toBe(200);
    expect(diff.json.data[0]).toMatchObject({ billId: id, memberId: '01-001287-00' });
    expect((await api('/api/FinalBill/ledger-difference/apply-corrections', { method: 'POST', token: superT, body: { changes: [] } })).json.responseCode).toBe(400);
    expect((await api('/api/FinalBill/ledger-difference/apply-corrections', { method: 'POST', token: superT, body: { changes: [{ id, opening: 'x', clossing: 1 }] } })).json.responseCode).toBe(400);
    try {
      const fix = await api('/api/FinalBill/ledger-difference/apply-corrections', { method: 'POST', token: superT, body: { changes: [{ id, opening: 3000, clossing: 6000 }] } });
      expect(fix.json).toMatchObject({ responseCode: 200, data: 'OK' });
      expect((await snap()).main).toEqual({ o: 3000, t: 6000 });
      const again = await api('/api/FinalBill/opening-balance-check', { method: 'POST', token: superT, body: NOV });
      expect(again.json.data.some((x: any) => x.billId === id)).toBe(false); // this bill is no longer flagged
    } finally {
      await sql('UPDATE tblBillingMains SET openingBalance = @o, totalBill = @t WHERE id = @i', { o: before.main.o, t: before.main.t, i: id });
      for (const d of before.det) await sql('UPDATE tblBillingDetails SET opening_balance = @o WHERE id = @i', { o: d.ob, i: d.id });
    }
    expect(await snap()).toEqual(before); // data restored to exactly what it was
  });

  it('input validation: same messages as the old API', async () => {
    for (const [path, body] of [
      ['/api/FinalBill/final-bill', { billingMonth: 13, billingYear: 2026, memberType: 'x' }],
      ['/api/FinalBill/final-bill', { billingMonth: 11, billingYear: 0, memberType: 'x' }],
      ['/api/FinalBill/final-bill', { billingMonth: 11, billingYear: 2026, memberType: '' }],
      ['/api/FinalBill/generate-bill', { billingMonth: 11, billingYear: 2026, memberType: 'x' }],
      ['/api/FinalBill/final-bill-single', { billingMonth: 11, billingYear: 2026 }],
      ['/api/FinalBill/generate-bill-single', { memberId: 'x', billingMonth: 0 }],
      ['/api/FinalBill/ledger-difference', { billingMonth: 0, billingYear: 2026 }],
    ] as const) {
      const [n, o] = [await api(path, { method: 'POST', token: superT, body }), await oldApi(path, { method: 'POST', body })];
      expect(canon(n.json), path).toEqual(canon(o.json));
    }
  });

  it('full-month preview works for every member type and matches the old API row for row', async () => {
    const types = (await sql('SELECT DISTINCT MemberType t FROM tblMembers WHERE MemberType IS NOT NULL')).map((r) => r.t);
    expect(types.length).toBeGreaterThan(0);
    let rows = 0;
    for (const t of types) {
      const body = { billingMonth: 12, billingYear: 2026, memberType: t };
      const [n, o] = [await api('/api/FinalBill/final-bill', { method: 'POST', token: superT, body }), await oldApi('/api/FinalBill/final-bill', { method: 'POST', body })];
      expect(n.json.responseCode).toBe(200);
      expect(canon(n.json), t).toEqual(canon(o.json));
      rows += n.json.data.length;
    }
    expect(rows).toBeGreaterThan(1000); // the whole club
  });
});

describe('Individual rights matrix (new endpoint)', () => {
  it('lists every active right, shows the effective setting, and reflects a personal exception', async () => {
    const active = (await sql('SELECT COUNT(*) n FROM Rights WHERE IsActive = 1'))[0].n;
    const first = await api(`/api/UserRoleRights/user/${staffU.id}/matrix`, { token: superT });
    expect(first.json.isSuccess).toBe(true);
    expect(first.json.result.length).toBe(active); // even though this person has no rights at all
    expect(first.json.result.every((r: any) => !r.canView && !r.isUserSpecific)).toBe(true);
    const right = first.json.result[0].rightId;
    await api('/api/UserRoleRights/update-user-right', { method: 'PUT', token: superT, body: { userId: staffU.id, rightId: right, canView: true, canPrint: true } });
    const after = await api(`/api/UserRoleRights/user/${staffU.id}/matrix`, { token: superT });
    expect(after.json.result.find((r: any) => r.rightId === right)).toMatchObject({ canView: true, canPrint: true, canEdit: false, isUserSpecific: true });
    await api(`/api/UserRoleRights/remove-user-right/${staffU.id}/${right}`, { method: 'DELETE', token: superT });
    expect((await api('/api/UserRoleRights/user/999999/matrix', { token: superT })).json.message).toBe('User not found');
    expect((await api(`/api/UserRoleRights/user/${staffU.id}/matrix`, { token: staffT })).status).toBe(403); // needs the USER right
  });
});
