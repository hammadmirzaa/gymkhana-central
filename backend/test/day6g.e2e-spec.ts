// Day 6 (part G): the games and rooms dashboards, compared with the OLD API on the same data, and who may open them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, loginToken, makeUser, oldApi, sql } from './helpers.js';

let superT = '', staffT = '';
const users: number[] = [];
beforeAll(async () => {
  const s = await makeUser('d6gsuper', 1), t = await makeUser('d6gstaff', 1004); users.push(s.id, t.id);
  superT = await loginToken(s.email); staffT = await loginToken(t.email);
});
afterAll(async () => { for (const id of users) await sql('DELETE FROM UserRoleRights WHERE UserId=@i; DELETE FROM users WHERE id=@i', { i: id }); await closeDb(); });
const same = async (path: string, body: unknown) => {
  const [n, o] = [await api(path, { method: 'POST', body, token: superT }), await oldApi(path, { method: 'POST', body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path + JSON.stringify(body)).toEqual(canon(o.json));
};
describe('Dashboards', () => {
  it('the games dashboard answers like the old one', async () => {
    for (const [f, t] of [['2026-01-01', '2026-12-31'], ['2026-11-01', '2026-11-30'], ['2020-01-01', '2020-01-02'], ['2024-01-01', '2026-12-31']]) await same('/api/GameDashboard/GetGameDashboard', { fromDate: f, toDate: t });
    await same('/api/GameDashboard/GetGameDashboard', {});
  });
  it('the rooms dashboard answers like the old one (the club has no room data, so every figure is zero)', async () => {
    for (const [f, t] of [['2026-12-01', '2026-12-07'], ['2026-01-01', '2026-12-31']]) await same('/api/RoomsDashboard/GetRoomsDashboard', { FromDate: f, ToDate: t });
  });
  it('needs a login and the matching right', async () => {
    for (const p of ['/api/GameDashboard/GetGameDashboard', '/api/RoomsDashboard/GetRoomsDashboard']) { expect((await api(p, { method: 'POST', body: {} })).status, p).toBe(401); expect((await api(p, { method: 'POST', body: {}, token: staffT })).status, p).toBe(403); }
  });
});
