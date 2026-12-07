// The old ASP.NET API wrote dates as local ISO strings WITHOUT a timezone, e.g. "2023-02-18T12:47:07.413",
// with trailing zeros trimmed ("...07.03" for 30 ms, no fraction at all when 0). We keep that exact shape so
// every screen and report that reads dates keeps working.
const p2 = (n: number) => String(n).padStart(2, '0');

export function formatDate(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null;
  // Both database drivers hand back wall-clock values as if they were UTC, so read them with the UTC getters.
  const ms = d.getUTCMilliseconds();
  const frac = ms ? '.' + String(ms).padStart(3, '0').replace(/0+$/, '') : '';
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}${frac}`;
}

export function toDotNetJson(v: any): any {
  if (v instanceof Date) return formatDate(v);
  if (Array.isArray(v)) return v.map(toDotNetJson);
  if (v && typeof v === 'object') {
    const out: any = {};
    for (const [k, val] of Object.entries(v)) out[k] = toDotNetJson(val);
    return out;
  }
  if (typeof v === 'bigint') return Number(v);
  return v;
}

/** Case-insensitive view of a request body (ASP.NET binds JSON properties case-insensitively). */
export function ci(body: any): Record<string, any> {
  const out: Record<string, any> = {};
  if (body && typeof body === 'object') for (const [k, v] of Object.entries(body)) out[k.toLowerCase()] = v;
  return out;
}

export const blank = (v: any) => v === undefined || v === null || String(v).trim() === '';

/**
 * "Now" as the old API wrote it (DateTime.Now = the server's wall clock). The database drivers store a JS Date's
 * UTC clock, so shift by the server's offset to keep the stored value equal to the local wall-clock time.
 */
export const localNow = (): Date => new Date(Date.now() - new Date().getTimezoneOffset() * 60000);

/** A .NET DateOnly / DATE column value: "2026-12-01". */
export const dateOnly = (d: Date | null | undefined): string | null => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null);

/** Parses what the dashboard sends for a date: wall-clock ISO text (no zone) is kept as written; text with a zone is converted. */
export function parseWallClock(v: unknown): Date | null {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const s = String(v).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?$/.exec(s);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), Math.round(+('0.' + (m[7] ?? '0')) * 1000)));
  const d = new Date(s); // other formats (12/01/2026, text with a zone): read the way .NET would, as the server's local time
  return Number.isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()));
}

/** "dd-MM-yyyy" and "hh:mm tt" of a wall-clock Date (the old status-history screens). */
export const ddMMyyyy = (d: Date): string => `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
export const hhmmTt = (d: Date): string => { const h = d.getUTCHours(); return `${String(h % 12 === 0 ? 12 : h % 12).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
