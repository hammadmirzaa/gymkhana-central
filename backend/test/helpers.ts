import { createRequire } from 'node:module';
import bcrypt from 'bcryptjs';

const require = createRequire(import.meta.url);
const mssql = require('mssql/msnodesqlv8');

export const NEW_API = process.env.NEW_API ?? 'http://localhost:5200';
export const OLD_API = process.env.OLD_API ?? 'http://localhost:5153';
export const E2E_PASSWORD = 'E2e-Test#2026';

export interface Resp { status: number; json: any }

async function call(base: string, path: string, method = 'GET', body?: unknown, token?: string): Promise<Resp> {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}
export const api = (path: string, o: { method?: string; body?: unknown; token?: string } = {}) => call(NEW_API, path, o.method, o.body, o.token);
export const oldApi = (path: string, o: { method?: string; body?: unknown } = {}) => call(OLD_API, path, o.method, o.body);

let pool: any;
export async function db() {
  pool ??= await new mssql.ConnectionPool({
    connectionString: 'Driver={SQL Server Native Client 11.0};Server=localhost\\SQLEXPRESS;Database=gymkhana;Trusted_Connection=Yes;',
  }).connect();
  return pool;
}
export async function sql<T = any>(text: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const req = (await db()).request();
  for (const [k, v] of Object.entries(params)) req.input(k, v);
  return (await req.query(text)).recordset ?? [];
}
let hpool: any;
/** Same as sql(), against the restaurant database (Hotel). */
export async function hsql<T = any>(text: string, params: Record<string, unknown> = {}): Promise<T[]> {
  hpool ??= await new mssql.ConnectionPool({ connectionString: 'Driver={SQL Server Native Client 11.0};Server=localhost\\SQLEXPRESS;Database=Hotel;Trusted_Connection=Yes;' }).connect();
  const req = hpool.request();
  for (const [k, v] of Object.entries(params)) req.input(k, v);
  return (await req.query(text)).recordset ?? [];
}
export async function closeDb() { await pool?.close(); pool = undefined; await hpool?.close(); hpool = undefined; }

/** Creates a throw-away login (tracked so tests can delete it afterwards). */
export async function makeUser(label: string, roleId: number): Promise<{ id: number; email: string }> {
  const email = `e2e.${label}.${Date.now()}@local.test`;
  const hash = await bcrypt.hash(E2E_PASSWORD, 10);
  const rows = await sql(
    `INSERT INTO users (name, email, password, role_id, created_at, updated_at)
     OUTPUT INSERTED.id AS id VALUES (@n, @e, @p, @r, GETDATE(), GETDATE())`,
    { n: `E2E ${label}`, e: email, p: hash, r: roleId },
  );
  return { id: rows[0].id, email };
}

export async function loginToken(email: string, password = E2E_PASSWORD): Promise<string> {
  const r = await api('/api/Auth/dashboard-login', { method: 'POST', body: { username: email, password } });
  if (!r.json?.token) throw new Error('login failed for ' + email + ': ' + JSON.stringify(r.json));
  return r.json.token;
}

/** Numbers compare by value, arrays compare ignoring order - the old API gave no ordering guarantee. */
export function canon(v: any): any {
  if (Array.isArray(v)) return v.map(canon).map((x) => JSON.stringify(x)).sort().map((s) => JSON.parse(s));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)]));
  return v;
}

/** Puts the 48 new-member November bills back into their pre-fix state for a test, and returns a function that restores the corrected values exactly. */
export async function breakNovBills(): Promise<() => Promise<void>> {
  const ids = (await sql(`SELECT n.id FROM tblBillingMains n WHERE n.billingMonth = 11 AND n.billingYear = 2026
      AND n.memberId IN (SELECT memberId FROM tblBillingMains WHERE billingMonth = 10 AND billingYear = 2026 AND isbill = 0)`)).map((r: any) => r.id);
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
}
