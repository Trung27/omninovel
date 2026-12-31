import type { Env } from '../types';
import { schemaSentinelExists } from './d1-resilience';

export interface UpstashSettingsRow {
  id: number;
  rest_url: string;
  rest_token: string;
  enabled: number;
  enable_cache: number;
  enable_ratelimit: number;
  enable_view_cooldown: number;
  enable_presence: number;
  updated_at: string;
}

export interface ResolvedUpstashConfig {
  restUrl: string;
  restToken: string;
  hostLabel: string;
  keySource: 'db' | 'env' | 'none';
  enabled: boolean;
  enableCache: boolean;
  enableRateLimit: boolean;
  enableViewCooldown: boolean;
  enablePresence: boolean;
  isReady: boolean;
}

export interface UpstashLiveMetrics {
  reachable: boolean;
  pingMs: number | null;
  totalKeys: number | null;
  onlineReaders5m: number | null;
  cachedKeysCount: number | null;
  error?: string;
}

interface UpstashPipelineItem<T = unknown> {
  result?: T;
  error?: string;
}

export const OMNI_REDIS_CACHE_KEYS = {
  HOME_SHARED: 'omni:cache:home:shared:v10',
  HOME_GUEST_LATEST: 'omni:cache:home:guest_latest:v6',
  CATEGORIES: 'omni:cache:categories:v2',
  TROLLBOX: 'omni:cache:trollbox:v1',
} as const;

const PRESENCE_ZSET_KEY = 'omni:presence:online';

let _upstashTablesEnsured = false;
let _upstashConfigCache: { expiresAt: number; value: ResolvedUpstashConfig } | null = null;
const _l1JsonCache = new Map<string, { expiresAt: number; data: unknown }>();

export async function ensureUpstashTables(db: D1Database): Promise<void> {
  if (_upstashTablesEnsured) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS upstash_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        rest_url TEXT NOT NULL DEFAULT '',
        rest_token TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        enable_cache INTEGER NOT NULL DEFAULT 1,
        enable_ratelimit INTEGER NOT NULL DEFAULT 1,
        enable_view_cooldown INTEGER NOT NULL DEFAULT 1,
        enable_presence INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO upstash_settings (
        id, rest_url, rest_token, enabled, enable_cache, enable_ratelimit, enable_view_cooldown, enable_presence
      ) VALUES (1, '', '', 1, 1, 1, 1, 1)`
    ),
  ]);
  _upstashTablesEnsured = true;
}

export function normalizeUpstashRestUrl(rawUrl?: string): { url: string; host: string } | null {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (/^rediss?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return {
      url: `${parsed.protocol}//${parsed.host}`,
      host: parsed.host,
    };
  } catch {
    return null;
  }
}


export async function getUpstashConfig(env: Env): Promise<ResolvedUpstashConfig> {
  if (_upstashConfigCache && Date.now() < _upstashConfigCache.expiresAt) {
    return _upstashConfigCache.value;
  }

  await ensureUpstashTables(env.DB);
  const row = await env.DB.prepare('SELECT * FROM upstash_settings WHERE id = 1 LIMIT 1').first<UpstashSettingsRow>();

  const dbUrl = (row?.rest_url || '').trim();
  const dbToken = (row?.rest_token || '').trim();
  const envUrl = (env.UPSTASH_REDIS_REST_URL || '').trim();
  const envToken = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();

  const rawUrl = dbUrl || envUrl;
  const restToken = dbToken || envToken;
  const keySource: ResolvedUpstashConfig['keySource'] =
    dbUrl || dbToken ? 'db' : envUrl || envToken ? 'env' : 'none';

  const parsedUrl = normalizeUpstashRestUrl(rawUrl);
  const restUrl = parsedUrl?.url || '';
  const hostLabel = parsedUrl?.host || '';

  const enabled = row ? Boolean(row.enabled) : true;
  const enableCache = row ? Boolean(row.enable_cache) : true;
  const enableRateLimit = row ? Boolean(row.enable_ratelimit) : true;
  const enableViewCooldown = row ? Boolean(row.enable_view_cooldown) : true;
  const enablePresence = row ? Boolean(row.enable_presence) : true;
  const isReady = Boolean(enabled && restUrl && restToken.length >= 12);

  const resolved: ResolvedUpstashConfig = {
    restUrl,
    restToken,
    hostLabel,
    keySource,
    enabled,
    enableCache,
    enableRateLimit,
    enableViewCooldown,
    enablePresence,
    isReady,
  };
  _upstashConfigCache = { expiresAt: Date.now() + 60_000, value: resolved };
  return resolved;
}

export async function updateUpstashConfig(
  db: D1Database,
  input: {
    newRestUrl?: string;
    newRestToken?: string;
    clearDbKeys?: boolean;
    enabled: boolean;
    enableCache: boolean;
    enableRateLimit: boolean;
    enableViewCooldown: boolean;
    enablePresence: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  await ensureUpstashTables(db);
  const current = await db
    .prepare('SELECT rest_url, rest_token FROM upstash_settings WHERE id = 1 LIMIT 1')
    .first<{ rest_url: string; rest_token: string }>();

  let nextUrl = current?.rest_url || '';
  let nextToken = current?.rest_token || '';

  if (input.clearDbKeys) {
    nextUrl = '';
    nextToken = '';
  } else {
    if (input.newRestUrl && input.newRestUrl.trim().length > 0) {
      const rawCandidate = input.newRestUrl.trim();
      if (/^rediss?:\/\//i.test(rawCandidate)) {
        return {
          ok: false,
          error:
            'Bạn đang dán TCP URL (redis://...). Hãy chuyển sang tab REST API trên Upstash và copy UPSTASH_REDIS_REST_URL bắt đầu bằng https://...upstash.io',
        };
      }
      const parsed = normalizeUpstashRestUrl(rawCandidate);
      if (!parsed) {
        return {
          ok: false,
          error: 'UPSTASH_REDIS_REST_URL không hợp lệ. Định dạng chuẩn: https://xxxx.upstash.io',
        };
      }
      nextUrl = parsed.url;
    }
    if (input.newRestToken && input.newRestToken.trim().length > 0) {
      const candidateToken = input.newRestToken.trim().replace(/^Bearer\s+/i, '');
      if (candidateToken.length < 12 || /\s/.test(candidateToken)) {
        return {
          ok: false,
          error: 'UPSTASH_REDIS_REST_TOKEN không hợp lệ.',
        };
      }
      nextToken = candidateToken;
    }
  }

  await db
    .prepare(
      `UPDATE upstash_settings
       SET rest_url = ?,
           rest_token = ?,
           enabled = ?,
           enable_cache = ?,
           enable_ratelimit = ?,
           enable_view_cooldown = ?,
           enable_presence = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(
      nextUrl,
      nextToken,
      input.enabled ? 1 : 0,
      input.enableCache ? 1 : 0,
      input.enableRateLimit ? 1 : 0,
      input.enableViewCooldown ? 1 : 0,
      input.enablePresence ? 1 : 0
    )
    .run();

  _upstashConfigCache = null;
  _l1JsonCache.clear();
  return { ok: true };
}

async function fetchUpstashWithTimeout(
  url: string,
  restToken: string,
  body: unknown,
  timeoutMs = 2200
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${restToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function upstashCommand<T = unknown>(
  cfg: Pick<ResolvedUpstashConfig, 'restUrl' | 'restToken'>,
  command: (string | number)[],
  timeoutMs = 2200
): Promise<{ ok: boolean; result?: T; error?: string }> {
  if (!cfg.restUrl || !cfg.restToken) {
    return { ok: false, error: 'Thiếu cấu hình Upstash REST URL hoặc REST Token.' };
  }
  try {
    const res = await fetchUpstashWithTimeout(cfg.restUrl, cfg.restToken, command, timeoutMs);
    const data = (await res.json().catch(() => ({}))) as UpstashPipelineItem<T>;
    if (!res.ok || data.error) {
      return { ok: false, error: data.error || `Upstash HTTP ${res.status}` };
    }
    return { ok: true, result: data.result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi kết nối Upstash Redis.' };
  }
}

export async function upstashPipeline(
  cfg: Pick<ResolvedUpstashConfig, 'restUrl' | 'restToken'>,
  commands: (string | number)[][],
  timeoutMs = 2200
): Promise<{ ok: boolean; results?: UpstashPipelineItem[]; error?: string }> {
  if (!cfg.restUrl || !cfg.restToken) {
    return { ok: false, error: 'Thiếu cấu hình Upstash REST URL hoặc REST Token.' };
  }
  try {
    const res = await fetchUpstashWithTimeout(`${cfg.restUrl}/pipeline`, cfg.restToken, commands, timeoutMs);
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: errJson.error || `Upstash Pipeline HTTP ${res.status}` };
    }
    const items = (await res.json()) as UpstashPipelineItem[];
    return { ok: true, results: Array.isArray(items) ? items : [] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi kết nối Upstash Pipeline.' };
  }
}

// --- 1. EDGE DATA CACHING (L1 Isolate Memory + L2 Upstash Redis) ---
export async function getOrSetOmniCache<T>(
  env: Env,
  cacheKey: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
  l1TtlMs = 4000,
  opts: { shouldCache?: (value: T) => boolean } = {}
): Promise<T> {
  // Degraded payloads (e.g. a homepage block that fell back to empty during
  // a D1 hiccup) must never be stored or served from cache: shouldCache
  // rejects them on both the read and write side.
  const cacheable = (value: T): boolean => {
    try {
      return !opts.shouldCache || opts.shouldCache(value);
    } catch {
      return false;
    }
  };
  const nowMs = Date.now();
  const l1Hit = _l1JsonCache.get(cacheKey);
  if (l1Hit && l1Hit.expiresAt > nowMs) {
    if (cacheable(l1Hit.data as T)) return l1Hit.data as T;
    _l1JsonCache.delete(cacheKey);
  }

  const cfg = await getUpstashConfig(env);
  if (cfg.isReady && cfg.enableCache) {
    const hit = await upstashCommand<string | null>(cfg, ['GET', cacheKey], 1200);
    if (hit.ok && typeof hit.result === 'string' && hit.result.length > 0) {
      try {
        const parsed = JSON.parse(hit.result) as T;
        if (cacheable(parsed)) {
          _l1JsonCache.set(cacheKey, { expiresAt: nowMs + l1TtlMs, data: parsed });
          return parsed;
        }
      } catch {}
    }
  }

  const fresh = await loader();
  if (!cacheable(fresh)) return fresh;
  if (_l1JsonCache.size > 200) _l1JsonCache.clear();
  _l1JsonCache.set(cacheKey, { expiresAt: Date.now() + l1TtlMs, data: fresh });

  if (cfg.isReady && cfg.enableCache) {
    // Non-blocking background write-through if possible; awaited safely with short timeout
    await upstashCommand(cfg, ['SET', cacheKey, JSON.stringify(fresh), 'EX', Math.max(5, ttlSeconds)], 1200).catch(
      () => {}
    );
  }
  return fresh;
}

export async function invalidateOmniRedisCache(env: Env, extraKeys: string[] = []): Promise<number> {
  _l1JsonCache.clear();
  const cfg = await getUpstashConfig(env);
  if (!cfg.isReady) return 0;

  const keys = [
    OMNI_REDIS_CACHE_KEYS.HOME_SHARED,
    OMNI_REDIS_CACHE_KEYS.HOME_GUEST_LATEST,
    OMNI_REDIS_CACHE_KEYS.CATEGORIES,
    OMNI_REDIS_CACHE_KEYS.TROLLBOX,
    ...extraKeys,
  ];
  const res = await upstashCommand<number>(cfg, ['DEL', ...keys], 1500);
  return typeof res.result === 'number' ? res.result : 0;
}

// --- 2. ATOMIC EDGE RATE LIMITING (Brute-force & Spam Shield) ---
// Sensitive scopes must never fail open just because Upstash is not
// configured: they fall back to a simple D1 fixed-window counter
// (migration 0035_rate_limit_buckets.sql), and fail closed with a warning
// log if even that is unavailable (e.g. migration not applied yet).
export const SENSITIVE_RATE_LIMIT_SCOPES = new Set([
  'auth_login',
  'forgot_pw',
  'chapter_unlock',
]);

let _rateLimitTableReady = false;

async function ensureRateLimitTable(env: Env): Promise<boolean> {
  if (_rateLimitTableReady) return true;
  const sentinel = await schemaSentinelExists(env.DB, ['rate_limit_buckets']);
  if (sentinel === true) {
    _rateLimitTableReady = true;
    return true;
  }
  if (sentinel === null) return false;
  // Missing table: production handlers must not run ensure-DDL (the
  // migration is applied out of band), so only self-heal elsewhere.
  if (String(env.APP_ENV || '').toLowerCase() === 'production') return false;
  try {
    await env.DB.batch([
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS rate_limit_buckets (
          bucket_key TEXT PRIMARY KEY,
          hit_count INTEGER NOT NULL DEFAULT 0,
          window_start INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL DEFAULT 0
        )`
      ),
      env.DB.prepare(
        'CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires ON rate_limit_buckets(expires_at)'
      ),
    ]);
    _rateLimitTableReady = true;
    return true;
  } catch {
    return false;
  }
}

export async function checkD1RateLimit(
  env: Env,
  input: { scope: string; actor: string; limit: number; windowSeconds: number }
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const windowSec = Math.max(5, input.windowSeconds);
  const nowSec = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(nowSec / windowSec);
  const retryAfterSeconds = Math.max(1, (bucket + 1) * windowSec - nowSec);
  try {
    if (!(await ensureRateLimitTable(env))) {
      console.warn(
        `[rate-limit] D1 fallback unavailable for sensitive scope "${input.scope}" ` +
          '(migration 0035_rate_limit_buckets.sql applied?); failing closed.'
      );
      return { allowed: false, remaining: 0, retryAfterSeconds: 60 };
    }
    // Hash the actor so raw IPs are not stored in the bucket key.
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${input.scope}:${input.actor || 'anon'}`)
    );
    const actorHash = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32);
    const key = `rl:${input.scope}:${actorHash}:${bucket}`;
    await env.DB.prepare(
      `INSERT INTO rate_limit_buckets (bucket_key, hit_count, window_start, expires_at)
       VALUES (?, 1, ?, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET hit_count = hit_count + 1`
    )
      .bind(key, bucket * windowSec, (bucket + 1) * windowSec)
      .run();
    const row = await env.DB.prepare(
      'SELECT hit_count FROM rate_limit_buckets WHERE bucket_key = ? LIMIT 1'
    )
      .bind(key)
      .first<{ hit_count: number }>();
    const count = Number(row?.hit_count || 0);
    if (bucket % 20 === 0) {
      await env.DB.prepare('DELETE FROM rate_limit_buckets WHERE expires_at < ?')
        .bind(nowSec - 3600)
        .run()
        .catch(() => {});
    }
    if (count > input.limit) {
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    return {
      allowed: true,
      remaining: Math.max(0, input.limit - count),
      retryAfterSeconds: 0,
    };
  } catch (err) {
    console.warn(
      `[rate-limit] D1 fallback error for sensitive scope "${input.scope}"; failing closed.`,
      err instanceof Error ? err.message : err
    );
    return { allowed: false, remaining: 0, retryAfterSeconds: 60 };
  }
}

export async function checkUpstashRateLimit(
  env: Env,
  input: {
    scope: string;
    actor: string;
    limit: number;
    windowSeconds: number;
  }
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const cfg = await getUpstashConfig(env);
  if (!cfg.isReady || !cfg.enableRateLimit) {
    if (SENSITIVE_RATE_LIMIT_SCOPES.has(input.scope)) {
      return checkD1RateLimit(env, input);
    }
    return { allowed: true, remaining: input.limit, retryAfterSeconds: 0 };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const windowSec = Math.max(5, input.windowSeconds);
  const bucket = Math.floor(nowSec / windowSec);
  const safeActor = (input.actor || 'anon').replace(/[^A-Za-z0-9:._-]/g, '_').slice(0, 64);
  const key = `omni:rl:${input.scope}:${safeActor}:${bucket}`;

  const pipe = await upstashPipeline(
    cfg,
    [
      ['INCR', key],
      ['EXPIRE', key, windowSec + 5],
    ],
    1200
  );

  if (!pipe.ok || !pipe.results || pipe.results.length === 0) {
    // Sensitive scopes fall back to D1 instead of failing open; other
    // scopes fail open on transient network error so readers are never
    // locked out of ordinary actions.
    if (SENSITIVE_RATE_LIMIT_SCOPES.has(input.scope)) {
      console.warn(
        `[rate-limit] Upstash unreachable for sensitive scope "${input.scope}"; using D1 fallback.`
      );
      return checkD1RateLimit(env, input);
    }
    return { allowed: true, remaining: input.limit, retryAfterSeconds: 0 };
  }

  const count = Number(pipe.results[0]?.result || 0);
  const retryAfterSeconds = Math.max(1, (bucket + 1) * windowSec - nowSec);
  if (count > input.limit) {
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  return {
    allowed: true,
    remaining: Math.max(0, input.limit - count),
    retryAfterSeconds: 0,
  };
}

// --- 3. DISTRIBUTED L2 VIEW COOLDOWNS (Multi-key MGET + Pipelined SET EX) ---
export async function checkUpstashCooldownKeys(
  env: Env,
  keys: string[],
  nowSec: number
): Promise<{ hitKey: string; expiresAt: number } | null> {
  if (keys.length === 0) return null;
  const cfg = await getUpstashConfig(env);
  if (!cfg.isReady || !cfg.enableViewCooldown) return null;

  const redisKeys = keys.map((k) => `omni:cd:${k}`);
  const res = await upstashCommand<(string | null)[]>(cfg, ['MGET', ...redisKeys], 1100);
  if (!res.ok || !Array.isArray(res.result)) return null;

  for (let i = 0; i < res.result.length; i++) {
    const raw = res.result[i];
    if (raw) {
      const exp = Number(raw) || 0;
      if (exp > nowSec) {
        return { hitKey: keys[i], expiresAt: exp };
      }
    }
  }
  return null;
}

export async function storeUpstashCooldownKeys(
  env: Env,
  keys: string[],
  expiresAt: number,
  ttlSeconds: number
): Promise<void> {
  if (keys.length === 0) return;
  const cfg = await getUpstashConfig(env);
  if (!cfg.isReady || !cfg.enableViewCooldown) return;

  const safeTtl = Math.max(60, Math.round(ttlSeconds));
  const cmds = keys.map((k) => ['SET', `omni:cd:${k}`, String(expiresAt), 'EX', safeTtl]);
  await upstashPipeline(cfg, cmds, 1200).catch(() => {});
}

// --- 4. REAL-TIME ONLINE READERS PRESENCE (5-minute Sliding ZSET) ---
export async function touchUpstashOnlinePresence(env: Env, visitorId: string): Promise<void> {
  const cfg = await getUpstashConfig(env);
  if (!cfg.isReady || !cfg.enablePresence) return;

  const cleanId = (visitorId || '').trim().slice(0, 80);
  if (!cleanId) return;
  const nowSec = Math.floor(Date.now() / 1000);

  await upstashPipeline(
    cfg,
    [
      ['ZADD', PRESENCE_ZSET_KEY, nowSec, cleanId],
      ['ZREMRANGEBYSCORE', PRESENCE_ZSET_KEY, 0, nowSec - 300],
      ['EXPIRE', PRESENCE_ZSET_KEY, 600],
    ],
    1200
  ).catch(() => {});
}

// --- 5. ADMIN DIAGNOSTICS, PING TEST & CACHE FLUSH ---
export async function getUpstashLiveMetrics(env: Env): Promise<UpstashLiveMetrics> {
  const cfg = await getUpstashConfig(env);
  if (!cfg.restUrl || !cfg.restToken) {
    return {
      reachable: false,
      pingMs: null,
      totalKeys: null,
      onlineReaders5m: null,
      cachedKeysCount: null,
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const t0 = Date.now();
  const pipe = await upstashPipeline(
    cfg,
    [
      ['PING'],
      ['DBSIZE'],
      ['ZREMRANGEBYSCORE', PRESENCE_ZSET_KEY, 0, nowSec - 300],
      ['ZCARD', PRESENCE_ZSET_KEY],
      [
        'EXISTS',
        OMNI_REDIS_CACHE_KEYS.HOME_SHARED,
        OMNI_REDIS_CACHE_KEYS.HOME_GUEST_LATEST,
        OMNI_REDIS_CACHE_KEYS.CATEGORIES,
      ],
    ],
    2200
  );
  const pingMs = Date.now() - t0;

  if (!pipe.ok || !pipe.results || pipe.results[0]?.error) {
    return {
      reachable: false,
      pingMs: null,
      totalKeys: null,
      onlineReaders5m: null,
      cachedKeysCount: null,
      error: pipe.error || pipe.results?.[0]?.error || 'Không thể kết nối Upstash Redis.',
    };
  }

  return {
    reachable: pipe.results[0]?.result === 'PONG',
    pingMs,
    totalKeys: typeof pipe.results[1]?.result === 'number' ? Number(pipe.results[1].result) : 0,
    onlineReaders5m: typeof pipe.results[3]?.result === 'number' ? Number(pipe.results[3].result) : 0,
    cachedKeysCount: typeof pipe.results[4]?.result === 'number' ? Number(pipe.results[4].result) : 0,
  };
}

export async function testUpstashConnection(
  env: Env
): Promise<{ ok: boolean; host?: string; pingMs?: number; totalKeys?: number; onlineReaders?: number; error?: string }> {
  const cfg = await getUpstashConfig(env);
  if (!cfg.restUrl || !cfg.restToken) {
    return {
      ok: false,
      error: 'Vui lòng nhập đủ UPSTASH_REDIS_REST_URL và UPSTASH_REDIS_REST_TOKEN rồi bấm Lưu cấu hình trước.',
    };
  }

  const probeKey = 'omni:healthcheck:last_ping';
  const t0 = Date.now();
  const pipe = await upstashPipeline(
    cfg,
    [
      ['PING'],
      ['SET', probeKey, new Date().toISOString(), 'EX', 120],
      ['DBSIZE'],
      ['ZCARD', PRESENCE_ZSET_KEY],
    ],
    2500
  );
  const pingMs = Date.now() - t0;

  if (!pipe.ok || !pipe.results || pipe.results[0]?.result !== 'PONG') {
    return {
      ok: false,
      error: pipe.error || pipe.results?.[0]?.error || 'Upstash từ chối xác thực REST Token hoặc sai URL.',
    };
  }

  return {
    ok: true,
    host: cfg.hostLabel,
    pingMs,
    totalKeys: typeof pipe.results[2]?.result === 'number' ? Number(pipe.results[2].result) : 0,
    onlineReaders: typeof pipe.results[3]?.result === 'number' ? Number(pipe.results[3].result) : 0,
  };
}
