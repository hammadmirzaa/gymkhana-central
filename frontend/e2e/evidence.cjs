// Collects live proof (old API :5153 vs new API :5200) for the presentation -> docs/deck/evidence.json
const path = require('node:path');
const fs = require('node:fs');
const { makeUser, cleanup, close, sql, PASSWORD } = require('./db.cjs');
const OLD = 'http://localhost:5153', NEW = 'http://localhost:5200';
const call = async (base, p, opt = {}) => {
  const r = await fetch(base + p, opt);
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
};
const brief = (o) => JSON.stringify(o, null, 1).split('\n').slice(0, 16).join('\n');
(async () => {
  await cleanup();
  const u = await makeUser('deck', 1);
  const out = {};
  try {
    const login = await call(NEW, '/api/Auth/dashboard-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u.email, password: PASSWORD }) });
    const tok = login.body.token;
    const auth = { headers: { authorization: 'Bearer ' + tok } };

    // 1. no login needed on the old API
    out.openOld = await call(OLD, '/api/ManageBanks/get-all-banks');
    out.openNew = await call(NEW, '/api/ManageBanks/get-all-banks');
    out.openOldUsers = await call(OLD, '/api/Roles');
    out.openNewUsers = await call(NEW, '/api/Roles');
    // staff user without rights
    const staff = await makeUser('staff', 1004);
    const sl = await call(NEW, '/api/Auth/dashboard-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: staff.email, password: PASSWORD }) });
    out.staffNew = await call(NEW, '/api/ManageBanks/get-all-banks', { headers: { authorization: 'Bearer ' + sl.body.token } });

    // 2. the three crashes
    out.deptOld = await call(OLD, '/api/Departments/1');
    out.deptNew = await call(NEW, '/api/Departments/1', auth);
    out.statsOld = await call(OLD, '/api/ApplicationTypes/with-stats');
    out.statsNew = await call(NEW, '/api/ApplicationTypes/with-stats', auth);
    const it = (await sql('SELECT TOP 1 d.[Code] c, d.[ResId] r, d.[Menuid] m FROM [Hotel].dbo.ItemDetail1 d INNER JOIN [Hotel].dbo.Item i ON i.Code = d.Code AND i.ResId = d.ResId AND i.MenuId = d.Menuid'))[0];
    out.recipeItem = it;
    const rp = `/api/Items/recipe?code=${it.c}&resId=${it.r}&menuId=${it.m}`;
    out.recipeOld = await call(OLD, rp);
    out.recipeNew = await call(NEW, rp, auth);

    // 3. billing: the 48 members
    out.billing = (await sql(`SELECT COUNT(*) n, SUM(openingBalance) opening, SUM(totalBill) total FROM tblBillingMains WHERE billingMonth = 11 AND billingYear = 2026
        AND memberId IN (SELECT memberId FROM tblBillingMains WHERE billingMonth = 10 AND billingYear = 2026 AND isbill = 0)`))[0];
    out.bankCount = (await sql('SELECT COUNT(*) n FROM tblBanks WHERE 1=1').catch(() => [{ n: null }]))[0];
    for (const k of Object.keys(out)) if (out[k]?.body) out[k].brief = brief(out[k].body);
    fs.mkdirSync(path.resolve(__dirname, '../../docs/deck'), { recursive: true });
    fs.writeFileSync(path.resolve(__dirname, '../../docs/deck/evidence.json'), JSON.stringify(out, null, 1));
    for (const k of Object.keys(out)) console.log(k, out[k].status ?? '', JSON.stringify(out[k].body ?? out[k]).slice(0, 140));
  } finally { await cleanup(); await close(); }
})();
