import { Injectable } from '@nestjs/common';
import { DbService, type DbName, type Params, type Tx } from '../database/db.service.js';
import { ci, dateOnly, formatDate, parseWallClock } from '../common/dotnet-json.js';
import { ENTITIES, type EntityDesc, type Prop } from './descriptors.generated.js';

const q = (n: string) => `[${n.replace(/]/g, ']]')}]`;

/** What ASP.NET would put in a property the JSON body did not mention. */
const dflt = (p: Prop): unknown => (p.nullable ? null : p.kind === 'int' || p.kind === 'num' ? 0 : p.kind === 'bool' ? false : null);

function coerce(p: Prop, v: unknown): unknown {
  if (v === undefined || v === null) return dflt(p);
  switch (p.kind) {
    case 'int': return typeof v === 'boolean' ? (v ? 1 : 0) : Math.trunc(Number(v));
    case 'num': return Number(v);
    case 'bool': return v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true';
    case 'date': return parseWallClock(v) ?? dflt(p);
    case 'dateonly': { const d = parseWallClock(v); return d ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) : null; }
    case 'str': return String(v);
    default: return v;
  }
}

/** Generic data access for the old-API entities, returning exactly the old JSON property names. */
@Injectable()
export class EntityRepo {
  private identity = new Map<string, Set<string>>();
  private defaults = new Map<string, Set<string>>();
  constructor(private readonly db: DbService) {}

  desc(key: string): EntityDesc {
    const d = ENTITIES[key];
    if (!d) throw new Error('Unknown entity ' + key);
    return d;
  }

  private async identityCols(d: EntityDesc): Promise<Set<string>> {
    const k = `${d.db}.${d.table}`;
    let s = this.identity.get(k);
    if (!s) {
      const rows = await this.db.query(d.db, `SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID(@t) AND c.is_identity = 1`, { t: 'dbo.' + d.table });
      s = new Set(rows.map((r) => String(r.name).toLowerCase()));
      this.identity.set(k, s);
      // columns that carry a database default: EF left such a column out of the INSERT when the value was still null
      const dr = await this.db.query(d.db, `SELECT c.name FROM sys.columns c JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id WHERE c.object_id = OBJECT_ID(@t)`, { t: 'dbo.' + d.table });
      this.defaults.set(k, new Set(dr.map((r) => String(r.name).toLowerCase())));
    }
    return s;
  }

  selectList(d: EntityDesc, alias = ''): string {
    const a = alias ? alias + '.' : '';
    return d.props.map((p) => `${a}${q(p.column)} AS ${q(p.json)}`).join(', ');
  }

  private norm(d: EntityDesc, row: any) {
    for (const p of d.props) {
      const v = row[p.json];
      if (p.kind === 'bin' && v) row[p.json] = Buffer.from(v).toString('base64');
      else if (p.kind === 'dateonly' && v instanceof Date) row[p.json] = dateOnly(v);
      // 64-bit integers (bigint ids) arrive from the driver as strings; the old API sent numbers
      else if ((p.kind === 'int' || p.kind === 'num') && typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) row[p.json] = Number(v);
    }
    return row;
  }

  async list<T = any>(key: string, o: { where?: string; params?: Params; orderBy?: string; top?: number } = {}): Promise<T[]> {
    const d = this.desc(key);
    const rows = await this.db.query(d.db, `SELECT ${o.top ? `TOP ${o.top} ` : ''}${this.selectList(d)} FROM dbo.${q(d.table)} ${o.where ? 'WHERE ' + o.where : ''} ${o.orderBy ? 'ORDER BY ' + o.orderBy : ''}`, o.params);
    return rows.map((r) => this.norm(d, r)) as T[];
  }

  async first<T = any>(key: string, where: string, params: Params = {}): Promise<T | null> {
    return (await this.list<T>(key, { where, params, top: 1 }))[0] ?? null;
  }

  async exists(key: string, where: string, params: Params = {}): Promise<boolean> {
    const d = this.desc(key);
    return (await this.db.query(d.db, `SELECT TOP 1 1 AS x FROM dbo.${q(d.table)} WHERE ${where}`, params)).length > 0;
  }

  async count(key: string, where?: string, params?: Params): Promise<number> {
    const d = this.desc(key);
    return (await this.db.query(d.db, `SELECT COUNT(*) AS n FROM dbo.${q(d.table)} ${where ? 'WHERE ' + where : ''}`, params))[0].n;
  }

  /** Column name for a property (pascal) of an entity. */
  col(key: string, pascal: string): string {
    const p = this.desc(key).props.find((x) => x.pascal === pascal);
    if (!p) throw new Error(`No property ${pascal} on ${key}`);
    return q(p.column);
  }

  /**
   * INSERT from a request body the way ASP.NET model binding + EF would: every non-identity column is written,
   * missing properties get the C# default. `force` overrides (server-set values such as CreatedAt).
   */
  async insert(key: string, body: any, force: Record<string, unknown> = {}, tx?: Tx): Promise<any> {
    const d = this.desc(key);
    const idn = await this.identityCols(d);
    const withDefault = this.defaults.get(`${d.db}.${d.table}`) ?? new Set<string>();
    const b = ci(body);
    const cols: string[] = [], vals: string[] = [], params: Params = {};
    d.props.forEach((p, i) => {
      if (idn.has(p.column.toLowerCase())) return;
      const v = p.pascal in force ? force[p.pascal] : coerce(p, b[p.pascal.toLowerCase()]);
      if ((v === null || v === undefined) && withDefault.has(p.column.toLowerCase())) return; // let the database default apply
      cols.push(q(p.column)); vals.push('@v_' + i); params['v_' + i] = v;
    });
    const sql = `INSERT INTO dbo.${q(d.table)} (${cols.join(', ')}) VALUES (${vals.join(', ')}); SELECT SCOPE_IDENTITY() AS newId`;
    const run = tx ? tx.query.bind(tx) : (t: string, p?: Params) => this.db.query(d.db, t, p);
    const r = await run(sql, params);
    const newId = r[0]?.newId;
    const keyProp = d.props.find((p) => p.pascal === d.key[0]);
    const where = newId != null && keyProp && idn.has(keyProp.column.toLowerCase()) ? `${q(keyProp.column)} = @k_id` : null;
    if (where) return this.norm(d, (await run(`SELECT ${this.selectList(d)} FROM dbo.${q(d.table)} WHERE ${where}`, { k_id: Number(newId) }))[0]);
    // no identity: re-read by the key values we just wrote
    const kv = d.key.map((k, i) => `${this.col(key, k)} = @k_${i}`).join(' AND ');
    const kp: Params = {}; d.key.forEach((k, i) => (kp['k_' + i] = params['v_' + d.props.findIndex((p) => p.pascal === k)]));
    return this.norm(d, (await run(`SELECT ${this.selectList(d)} FROM dbo.${q(d.table)} WHERE ${kv}`, kp))[0]);
  }

  /**
   * UPDATE of every non-key, non-identity column from the body (what EF's SetValues(entity) did): fields the body
   * leaves out are reset to their default - kept on purpose so existing screens behave the same.
   * `only` restricts to a few properties (for controllers that patch specific fields).
   */
  async update(key: string, where: string, whereParams: Params, body: any, force: Record<string, unknown> = {}, only?: string[], tx?: Tx): Promise<any> {
    const d = this.desc(key);
    const idn = await this.identityCols(d);
    const b = ci(body);
    const sets: string[] = [], params: Params = { ...whereParams };
    d.props.forEach((p, i) => {
      if (idn.has(p.column.toLowerCase())) return; // identity columns can never be written; callers exclude other key columns via `only`
      if (only && !only.includes(p.pascal) && !(p.pascal in force)) return;
      // safety: an update that does not mention the soft-delete flag must never reset it (that would hide the record)
      if ((p.pascal === 'IsDeleted' || p.pascal === 'IsDelete') && !(p.pascal in force) && !(p.pascal.toLowerCase() in b)) return;
      const v = p.pascal in force ? force[p.pascal] : coerce(p, b[p.pascal.toLowerCase()]);
      sets.push(`${q(p.column)} = @u_${i}`); params['u_' + i] = v;
    });
    const run = tx ? tx.query.bind(tx) : (t: string, p?: Params) => this.db.query(d.db, t, p);
    if (sets.length) await run(`UPDATE dbo.${q(d.table)} SET ${sets.join(', ')} WHERE ${where}`, params);
    const row = (await run(`SELECT ${this.selectList(d)} FROM dbo.${q(d.table)} WHERE ${where}`, whereParams))[0];
    return row ? this.norm(d, row) : row;
  }

  async remove(key: string, where: string, params: Params = {}, tx?: Tx): Promise<void> {
    const d = this.desc(key);
    const sql = `DELETE FROM dbo.${q(d.table)} WHERE ${where}`;
    if (tx) await tx.query(sql, params); else await this.db.query(d.db, sql, params);
  }

  /**
   * The row as the old LogService stored it: Newtonsoft default (PascalCase) property names, wall-clock dates.
   * The audit search looks for text like "MemberId":"01-000001-00", so the names must be PascalCase.
   */
  toLog(key: string, row: any): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const p of this.desc(key).props) {
      const v = row?.[p.json];
      out[p.pascal] = v instanceof Date ? (p.kind === 'dateonly' ? dateOnly(v) : formatDate(v)) : v === undefined ? null : v;
    }
    return out;
  }

  /** A stored log entry (PascalCase) turned back into the entity's JSON shape, missing properties as C# would default them. */
  fromLog(key: string, data: any): any {
    const out: any = {};
    const src = ci(data);
    for (const p of this.desc(key).props) {
      const v = src[p.pascal.toLowerCase()];
      out[p.json] = v === undefined || v === null ? dflt(p) : p.kind === 'int' || p.kind === 'num' ? Number(v) : v;
    }
    return out;
  }
}
