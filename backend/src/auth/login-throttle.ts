/**
 * Slows down password guessing: after MAX failed sign-ins for the same email + address,
 * further attempts are refused for LOCK_MS. In-memory (resets when the server restarts).
 */
export class LoginThrottle {
  static readonly MAX = 5;
  static readonly LOCK_MS = 15 * 60 * 1000;
  private fails = new Map<string, { n: number; until: number; last: number }>();

  /** Seconds left on a lock, or 0 if the caller may try. */
  blockedFor(key: string): number {
    const f = this.fails.get(key);
    if (!f) return 0;
    if (f.until > Date.now()) return Math.ceil((f.until - Date.now()) / 1000);
    if (Date.now() - f.last > LoginThrottle.LOCK_MS) this.fails.delete(key);
    return 0;
  }

  fail(key: string) {
    const f = this.fails.get(key) ?? { n: 0, until: 0, last: 0 };
    f.n += 1;
    f.last = Date.now();
    if (f.n >= LoginThrottle.MAX) {
      f.until = Date.now() + LoginThrottle.LOCK_MS;
      f.n = 0;
    }
    this.fails.set(key, f);
  }

  reset(key: string) {
    this.fails.delete(key);
  }
}
