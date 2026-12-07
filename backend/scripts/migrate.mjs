// Applies database/migrations/*.sql, in order, to the gymkhana database - each file once.
//
//   node scripts/migrate.mjs            apply everything that is pending
//   node scripts/migrate.mjs --status   show applied / pending, change nothing
//   node scripts/migrate.mjs --dry-run  list what WOULD run, change nothing
//
// Safety rules: each file runs in ONE transaction (all or nothing); applied files are recorded in
// dbo.schema_migrations with a checksum; any `-- @backup dbo.some_proc` line in a file saves that
// object's current definition into dbo.schema_migration_backups BEFORE the file changes it.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const envFile = resolve(here, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const require = createRequire(import.meta.url);

const auth = process.env.DB_AUTH ?? 'windows';
const server = process.env.DB_SERVER ?? 'localhost\\SQLEXPRESS';
const database = process.env.DB_GYMKHANA ?? 'gymkhana';
const mssql = auth === 'windows' ? require('mssql/msnodesqlv8') : require('mssql');

const args = new Set(process.argv.slice(2));
const migDir = resolve(here, '../../database/migrations');

function poolConfig() {
  if (auth === 'windows')
    return { connectionString: `Driver={SQL Server Native Client 11.0};Server=${server};Database=${database};Trusted_Connection=Yes;`, requestTimeout: 300000 };
  const [host, instance] = server.split('\\');
  return {
    server: host, database, user: process.env.DB_USER, password: process.env.DB_PASSWORD, requestTimeout: 300000,
    options: { encrypt: false, trustServerCertificate: true, instanceName: instance },
  };
}

const splitBatches = (sql) =>
  sql.split(/^\s*GO\s*$/gim).map((s) => s.trim()).filter((s) => s && !/^(--[^\n]*\s*)+$/.test(s));

const pool = await new mssql.ConnectionPool(poolConfig()).connect();
const run = (text, params = {}, tx) => {
  const req = tx ? new mssql.Request(tx) : pool.request();
  for (const [k, v] of Object.entries(params)) req.input(k, v);
  return req.query(text);
};

try {
  const files = readdirSync(migDir).filter((f) => /^\d+.*\.sql$/.test(f)).sort();
  const hasTable = (await run(`SELECT OBJECT_ID('dbo.schema_migrations') AS id`)).recordset[0].id !== null;
  const applied = new Map();
  if (hasTable) for (const r of (await run('SELECT name, checksum FROM dbo.schema_migrations')).recordset) applied.set(r.name, r.checksum);

  const sha = (f) => createHash('sha256').update(readFileSync(resolve(migDir, f))).digest('hex');
  const pending = files.filter((f) => !applied.has(f));
  console.log(`Database: ${database} on ${server}`);
  for (const f of files) {
    const state = applied.has(f) ? (applied.get(f) === sha(f) ? 'applied' : 'applied (FILE CHANGED since it was applied!)') : 'PENDING';
    console.log(`  ${state.padEnd(10)} ${f}`);
  }
  if (args.has('--status') || args.has('--dry-run')) process.exit(0);
  if (!pending.length) { console.log('Nothing to do.'); process.exit(0); }

  for (const f of pending) {
    const text = readFileSync(resolve(migDir, f), 'utf8').replace(/^﻿/, '');
    const tx = new mssql.Transaction(pool);
    await tx.begin();
    try {
      for (const m of text.matchAll(/^--\s*@backup\s+(\S+)/gim)) {
        const obj = m[1];
        const def = (await run(`SELECT OBJECT_DEFINITION(OBJECT_ID(@o)) AS d`, { o: obj }, tx)).recordset[0].d;
        if (def && (hasTable || f !== files[0]))
          await run(`INSERT INTO dbo.schema_migration_backups (migration, object_name, definition) VALUES (@m, @o, @d)`, { m: f, o: obj, d: def }, tx).catch(async () => {
            // first run: the backup table does not exist yet (migration 000 creates it) - nothing to back up then.
          });
      }
      for (const batch of splitBatches(text)) await run(batch, {}, tx);
      await run(`IF OBJECT_ID('dbo.schema_migrations') IS NOT NULL
                   INSERT INTO dbo.schema_migrations (name, checksum, applied_by) VALUES (@n, @c, SUSER_SNAME())`, { n: f, c: sha(f) }, tx);
      await tx.commit();
      console.log(`  -> applied ${f}`);
    } catch (e) {
      await tx.rollback().catch(() => {});
      console.error(`  !! FAILED ${f}: ${e.message}\n     Nothing from this file was kept. Fix it and run again.`);
      process.exit(1);
    }
  }
  console.log('Done.');
} finally {
  await pool.close();
}
