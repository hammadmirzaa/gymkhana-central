import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createRequire } from 'node:module';
import { config } from '../config.js';

const require = createRequire(import.meta.url);
// Windows login (local dev) needs the native driver; SQL login (server) uses the pure-JS driver.
const mssql: typeof import('mssql') =
  config.db.auth === 'windows' ? require('mssql/msnodesqlv8') : require('mssql');

export type DbName = 'gymkhana' | 'hotel' | 'store';
/** A plain value, or { type, value } when the SQL type must be explicit (e.g. DATE). */
export type Param = unknown | { type: unknown; value: unknown };
export type Params = Record<string, Param>;
export const sqlTypes = mssql.TYPES as any;

const isTyped = (p: any): p is { type: unknown; value: unknown } =>
  p !== null && typeof p === 'object' && 'type' in p && 'value' in p && !(p instanceof Date);

function bind(req: any, params?: Params) {
  for (const [name, p] of Object.entries(params ?? {})) {
    if (isTyped(p)) req.input(name, p.type as any, p.value === undefined ? null : p.value);
    else req.input(name, p === undefined ? null : p);
  }
  return req;
}

export interface Tx {
  query<T = any>(text: string, params?: Params): Promise<T[]>;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly log = new Logger('Db');
  private pools = new Map<DbName, Promise<import('mssql').ConnectionPool>>();

  private open(db: DbName): Promise<import('mssql').ConnectionPool> {
    let p = this.pools.get(db);
    if (!p) {
      const database = config.db.names[db];
      let cfg: any;
      if (config.db.auth === 'windows') {
        cfg = {
          connectionString: `Driver={SQL Server Native Client 11.0};Server=${config.db.server};Database=${database};Trusted_Connection=Yes;`,
          requestTimeout: 180000,
        };
      } else {
        const [host, instance] = config.db.server.split('\\');
        cfg = {
          server: host,
          database,
          user: config.db.user,
          password: config.db.password,
          requestTimeout: 180000,
          options: { encrypt: false, trustServerCertificate: true, instanceName: instance, useUTC: true },
        };
      }
      p = new mssql.ConnectionPool(cfg).connect().then((pool) => {
        this.log.log(`connected to ${database}`);
        return pool;
      });
      p.catch(() => this.pools.delete(db));
      this.pools.set(db, p);
    }
    return p;
  }

  async query<T = any>(db: DbName, text: string, params?: Params): Promise<T[]> {
    const pool = await this.open(db);
    const r = await bind(pool.request(), params).query(text);
    return (r.recordset ?? []) as T[];
  }

  /** Run a stored procedure; returns every result set. */
  async exec<T = any>(db: DbName, proc: string, params?: Params, timeoutMs = 300000): Promise<T[][]> {
    const pool = await this.open(db);
    const req: any = pool.request();
    req.timeout = timeoutMs;
    const r = await bind(req, params).execute(proc);
    return (r.recordsets as unknown as T[][]) ?? [];
  }

  /** Run several statements atomically. Rolls back if the callback throws. */
  async tx<T>(db: DbName, fn: (tx: Tx) => Promise<T>): Promise<T> {
    const pool = await this.open(db);
    const t = new mssql.Transaction(pool);
    await t.begin();
    try {
      const out = await fn({
        query: async (text, params) => {
          const r = await bind(new mssql.Request(t), params).query(text);
          return (r.recordset ?? []) as any[];
        },
      });
      await t.commit();
      return out;
    } catch (e) {
      try {
        await t.rollback();
      } catch {
        /* already rolled back */
      }
      throw e;
    }
  }

  async onModuleDestroy() {
    for (const p of this.pools.values()) (await p.catch(() => null))?.close();
  }
}
