// D1 overload resilience helpers.
//
// Incident 2026-12-30: GET /story/bien-di-the-gioi/chapter/22 failed with
// "D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10
// second window." Root causes included per-isolate ensure-schema DDL storms
// (every concurrent caller re-ran the full DDL list because only a boolean
// ready-flag existed) and non-essential page queries taking the whole page
// down with them.
//
// Rules encoded here:
// - Essential queries retry a bounded number of times on overload only.
// - Non-essential queries degrade to a fallback instead of 500-ing the page.
// - Schema guards check a cheap sqlite_master sentinel first: on a migrated
//   database (production/staging) that is ONE read instead of dozens of DDL
//   writes per cold isolate. The full self-healing DDL still runs when the
//   sentinel is missing (partially migrated local DB).
// - No Promise is ever cached at module scope (cross-request Promise
//   resolution error); only resolved data / boolean flags may be global.

export function isD1OverloadError(err: unknown): boolean {
  const msg = String((err as Error)?.message || err || '');
  // Transient D1 states: overload, a long-running import holding the
  // database (Sentry 2026-12-31 20:25 VN, cron resyncFtsBatch while a
  // chapter publish/import was writing), throttling/429 and SQLite locks.
  // Callers retry briefly or skip the tick; none of these is a code bug
  // worth a Sentry exception.
  return /D1_ERROR.*overloaded|DB is overloaded|too many resources consumed|exceeded.*D1|D1.*daily row|currently processing a long-running import|\b429\b|too many requests|rate.?limit|throttl|SQLITE_BUSY|database is locked/i.test(
    msg
  );
}

function delayMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Retry an essential D1 operation on transient overload with short backoff.
 * Non-overload errors throw immediately. After the last attempt the error
 * propagates (callers that guard paid content stay fail-closed).
 */
export async function withD1Retry<T>(
  fn: () => Promise<T>,
  opts: { attempts?: number; baseDelayMs?: number; sleepFn?: (ms: number) => Promise<void> } = {}
): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const base = opts.baseDelayMs ?? 150;
  const wait = opts.sleepFn ?? delayMs;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isD1OverloadError(err) || i === attempts - 1) throw err;
      await wait(base * (i + 1) + Math.floor(Math.random() * 80));
    }
  }
  throw lastErr;
}

/**
 * Run a non-essential query; on any failure (overload included) return the
 * fallback so the page still renders without that section. Never use this
 * for access-control decisions.
 */
export async function optionalD1<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/**
 * Cheap schema sentinel: true when every named table/index exists in
 * sqlite_master, false when some are missing, null when the check itself
 * failed (e.g. D1 overloaded — in that case do NOT run DDL on top).
 */
export async function schemaSentinelExists(
  db: D1Database,
  names: string[]
): Promise<boolean | null> {
  if (!names.length) return true;
  const placeholders = names.map(() => '?').join(',');
  try {
    const row = await db
      .prepare(
        `SELECT COUNT(DISTINCT name) AS cnt FROM sqlite_master WHERE name IN (${placeholders})`
      )
      .bind(...names)
      .first<{ cnt: number }>();
    return Number(row?.cnt || 0) >= names.length;
  } catch {
    return null;
  }
}
