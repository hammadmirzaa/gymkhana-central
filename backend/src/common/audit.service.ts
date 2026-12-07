import { Global, Injectable, Module } from '@nestjs/common';
import { DbService } from '../database/db.service.js';

/** Same ids as the old LogTable enum, so the existing TblLogs history stays one continuous trail. */
export enum LogTable {
  Member = 1, BankDetails, Associates, Documents, Facilities, MembershipStatus, InvoiceCharge, InvoiceBill,
  FacilitiesMaster, FacilitySegmentMaster, Banks, MemberTypes, CreditNote, Payment, Branches, Brands, ThemeSettings,
}

/** .NET writes UTC timestamps with trailing zeros trimmed ("…54.01Z"); keep that exact shape. */
function dotNetUtc(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/.exec(v);
  if (!m) return v;
  const frac = (m[2] ?? '').replace(/0+$/, '');
  return m[1] + (frac ? '.' + frac : '') + 'Z';
}

/** Writes to the existing TblLogs table in the same JSON shape the old API used. Never throws. */
@Injectable()
export class AuditService {
  constructor(private readonly db: DbService) {}

  /** Read the audit trail (newest first), optionally only entries whose data has "<key>": <id>. Old LogService.GetAllLogsAsync / GetLogsByIdAsync. */
  async getLogs(table: LogTable, entityId?: string, entityKey = 'Id'): Promise<{ tableId: number; action: string | null; performedAt: string | null; data: any }[]> {
    let sql = 'SELECT LogDescription FROM TblLogs WHERE TableId = @t';
    const params: Record<string, unknown> = { t: table };
    if (entityId !== undefined) {
      const needle = /^\d+$/.test(entityId) ? `"${entityKey}":${entityId}` : `"${entityKey}":"${entityId}"`;
      sql += ' AND LogDescription LIKE @n';
      params.n = `%${needle}%`;
    }
    const rows = await this.db.query('gymkhana', sql + ' ORDER BY Id DESC', params);
    const out: { tableId: number; action: string | null; performedAt: string | null; data: any }[] = [];
    for (const r of rows) {
      try {
        const j = JSON.parse(r.LogDescription);
        if (j.Data == null) continue;
        out.push({ tableId: table, action: j.Action ?? null, performedAt: dotNetUtc(j.PerformedAt), data: j.Data });
      } catch { /* unreadable legacy entry: skipped, as before */ }
    }
    return out;
  }

  async log(table: LogTable, data: unknown, action = 'Updated Log', by?: string | number) {
    try {
      const value = { Action: action, PerformedAt: new Date().toISOString(), By: by ?? null, Data: data };
      await this.db.query('gymkhana', 'INSERT INTO TblLogs (TableId, LogDescription) VALUES (@t, @d)', {
        t: table,
        d: JSON.stringify(value),
      });
    } catch (e) {
      console.error('Logging failed:', (e as Error).message);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
