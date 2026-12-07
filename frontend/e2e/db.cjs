// Test-only database helper (uses the backend's installed drivers). Creates throw-away logins and cleans up.
const path = require('node:path');
const be = (m) => require(path.resolve(__dirname, '../../backend/node_modules', m));
const mssql = be('mssql/msnodesqlv8');
const bcrypt = be('bcryptjs');

exports.PASSWORD = 'E2e-Test#2026';
let pool;
async function db() {
  pool ??= await new mssql.ConnectionPool({ connectionString: 'Driver={SQL Server Native Client 11.0};Server=localhost\\SQLEXPRESS;Database=gymkhana;Trusted_Connection=Yes;' }).connect();
  return pool;
}
exports.sql = async (text, params = {}) => {
  const r = (await db()).request();
  for (const [k, v] of Object.entries(params)) r.input(k, v);
  return (await r.query(text)).recordset ?? [];
};
let hpool;
/** Same as sql(), against the restaurant database (Hotel). */
exports.hsql = async (text, params = {}) => {
  hpool ??= await new mssql.ConnectionPool({ connectionString: 'Driver={SQL Server Native Client 11.0};Server=localhost\\SQLEXPRESS;Database=Hotel;Trusted_Connection=Yes;' }).connect();
  const r = hpool.request();
  for (const [k, v] of Object.entries(params)) r.input(k, v);
  return (await r.query(text)).recordset ?? [];
};
exports.makeUser = async (label, roleId) => {
  const email = `pw.${label}.${Date.now()}@local.test`;
  const rows = await exports.sql(
    'INSERT INTO users (name, email, password, role_id, created_at, updated_at) OUTPUT INSERTED.id AS id VALUES (@n, @e, @p, @r, GETDATE(), GETDATE())',
    { n: `PW ${label}`, e: email, p: await bcrypt.hash(exports.PASSWORD, 10), r: roleId },
  );
  return { id: rows[0].id, email };
};
exports.cleanup = async () => {
  await exports.sql(`DELETE FROM UserRoleRights WHERE UserId IN (SELECT id FROM users WHERE email LIKE '%@local.test');
                     DELETE FROM UserFaclities WHERE UserId IN (SELECT id FROM users WHERE email LIKE '%@local.test');
                     DELETE FROM users WHERE email LIKE '%@local.test';
                     DELETE FROM UserRoleRights WHERE RoleId IN (SELECT id FROM roles WHERE role_name LIKE 'PW %');
                     DELETE FROM roles WHERE role_name LIKE 'PW %'`);
};
exports.close = async () => { await pool?.close(); pool = undefined; await hpool?.close(); hpool = undefined; };

/** Puts the 48 new-member November bills back into their pre-fix state for a test, and returns a function that restores the corrected values exactly. */
exports.breakNovBills = async function breakNovBills() {
  const sql = exports.sql;
  const ids = (await sql(`SELECT n.id FROM tblBillingMains n WHERE n.billingMonth = 11 AND n.billingYear = 2026
      AND n.memberId IN (SELECT memberId FROM tblBillingMains WHERE billingMonth = 10 AND billingYear = 2026 AND isbill = 0)`)).map((r) => r.id);
  if (!ids.length) return async () => {};
  const idList = ids.join(',');
  const mains = await sql(`SELECT id, openingBalance o, totalBill t FROM tblBillingMains WHERE id IN (${idList})`);
  const dets = await sql(`SELECT id, opening_balance ob FROM tblBillingDetails WHERE billingId IN (${idList})`);
  await sql(`UPDATE tblBillingMains SET totalBill = totalBill - openingBalance, openingBalance = 0 WHERE id IN (${idList});
             UPDATE tblBillingDetails SET opening_balance = 0 WHERE billingId IN (${idList})`);
  return async () => {
    for (const m of mains) await sql('UPDATE tblBillingMains SET openingBalance = @o, totalBill = @t WHERE id = @i', { o: m.o, t: m.t, i: m.id });
    for (const d of dets) await sql('UPDATE tblBillingDetails SET opening_balance = @o WHERE id = @i', { o: d.ob, i: d.id });
  };
};
