import type { Env, SessionUser } from '../types';
import { schemaSentinelExists } from './d1-resilience';

export interface PostHogSettingsRow {
  id: number;
  project_api_key: string;
  api_host: string;
  enabled: number;
  capture_edge: number;
  enable_web_sdk: number;
  updated_at: string;
}

export interface ResolvedPostHogConfig {
  projectApiKey: string;
  keySource: 'db' | 'env' | 'none';
  apiHost: string;
  uiHost: string;
  enabled: boolean;
  captureEdge: boolean;
  enableWebSdk: boolean;
  isReady: boolean;
}

export interface AnalyticsLogRow {
  id: string;
  source: 'browser' | 'server' | 'test';
  event_name: string;
  distinct_id: string;
  user_email: string;
  path: string;
  properties_summary: string;
  posthog_status: 'sent' | 'skipped' | 'failed';
  posthog_error: string;
  created_at: string;
}

export interface ClientPostHogInput {
  event?: string;
  deviceId?: string;
  url?: string;
  path?: string;
  title?: string;
  referrer?: string;
  theme?: string;
  screenWidth?: number;
  screenHeight?: number;
  properties?: Record<string, unknown>;
}

let _posthogTablesEnsured = false;
let _posthogConfigCache: { expiresAt: number; value: ResolvedPostHogConfig } | null = null;

export async function ensurePostHogTables(db: D1Database): Promise<void> {
  if (_posthogTablesEnsured) return;
  // Migrated DB (production): one cheap sentinel read instead of a DDL
  // write batch on every cold isolate. Sentinel null = the check itself
  // failed (e.g. D1 busy with a long-running import): do NOT pile DDL on
  // top; callers degrade (telemetry is non-essential) and a later isolate
  // retries. Only a genuinely missing table runs the self-healing DDL.
  const sentinel = await schemaSentinelExists(db, ['posthog_settings', 'analytics_logs', 'utm_events']);
  if (sentinel === null) return;
  if (sentinel) {
    _posthogTablesEnsured = true;
    return;
  }
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS posthog_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        project_api_key TEXT NOT NULL DEFAULT '',
        api_host TEXT NOT NULL DEFAULT 'https://us.i.posthog.com',
        enabled INTEGER NOT NULL DEFAULT 1,
        capture_edge INTEGER NOT NULL DEFAULT 1,
        enable_web_sdk INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO posthog_settings (
        id, project_api_key, api_host, enabled, capture_edge, enable_web_sdk
      ) VALUES (1, '', 'https://us.i.posthog.com', 1, 1, 0)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS analytics_logs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL CHECK (source IN ('browser', 'server', 'test')),
        event_name TEXT NOT NULL,
        distinct_id TEXT NOT NULL DEFAULT '',
        user_email TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL DEFAULT '',
        properties_summary TEXT NOT NULL DEFAULT '',
        posthog_status TEXT NOT NULL CHECK (posthog_status IN ('sent', 'skipped', 'failed')),
        posthog_error TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS utm_events (
        id TEXT PRIMARY KEY,
        event_date_vn TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        source TEXT NOT NULL CHECK (source IN ('browser', 'server', 'test')),
        event_name TEXT NOT NULL,
        path TEXT NOT NULL DEFAULT '',
        utm_source TEXT NOT NULL DEFAULT '',
        utm_medium TEXT NOT NULL DEFAULT '',
        utm_campaign TEXT NOT NULL DEFAULT '',
        utm_content TEXT NOT NULL DEFAULT '',
        utm_term TEXT NOT NULL DEFAULT '',
        story_slug TEXT NOT NULL DEFAULT '',
        chapter_number INTEGER,
        is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1)),
        measurement_status TEXT NOT NULL DEFAULT 'measured'
          CHECK (measurement_status IN ('measured', 'excluded_test')),
        posthog_status TEXT NOT NULL CHECK (posthog_status IN ('sent', 'skipped', 'failed'))
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_utm_events_date_test_created
       ON utm_events(event_date_vn, is_test, created_at, id)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_utm_events_date_content
       ON utm_events(event_date_vn, utm_content, created_at)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_utm_events_date_story_chapter
       ON utm_events(event_date_vn, story_slug, chapter_number, created_at)`
    ),
  ]);
  _posthogTablesEnsured = true;
}

/**
 * Normalizes user-entered PostHog host URLs (e.g. converting dashboard URLs
 * `https://us.posthog.com` or `https://app.posthog.com` to ingestion host `https://us.i.posthog.com`).
 */
export function normalizePostHogHost(rawHost?: string): { apiHost: string; uiHost: string } {
  const trimmed = (rawHost || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { apiHost: 'https://us.i.posthog.com', uiHost: 'https://us.posthog.com' };
  }
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    const h = u.hostname.toLowerCase();
    if (h === 'us.posthog.com' || h === 'app.posthog.com' || h === 'us.i.posthog.com') {
      return { apiHost: 'https://us.i.posthog.com', uiHost: 'https://us.posthog.com' };
    }
    if (h === 'eu.posthog.com' || h === 'eu.i.posthog.com') {
      return { apiHost: 'https://eu.i.posthog.com', uiHost: 'https://eu.posthog.com' };
    }
    const base = `${u.protocol}//${u.host}`;
    return { apiHost: base, uiHost: base };
  } catch {
    return { apiHost: 'https://us.i.posthog.com', uiHost: 'https://us.posthog.com' };
  }
}


function resolvePostHogConfig(env: Env, row: PostHogSettingsRow | null): ResolvedPostHogConfig {
  const dbKey = (row?.project_api_key || '').trim();
  const envKey = (env.POSTHOG_API_KEY || '').trim();
  const projectApiKey = dbKey || envKey;
  const keySource: ResolvedPostHogConfig['keySource'] = dbKey ? 'db' : envKey ? 'env' : 'none';

  const rawHost = (row?.api_host || '').trim() || (env.POSTHOG_HOST || '').trim() || 'https://us.i.posthog.com';
  const { apiHost, uiHost } = normalizePostHogHost(rawHost);

  const enabled = row ? Boolean(row.enabled) : true;
  const captureEdge = row ? Boolean(row.capture_edge) : true;
  const enableWebSdk = row ? Boolean(row.enable_web_sdk) : false;
  const isReady = Boolean(enabled && projectApiKey.startsWith('phc_'));

  return { projectApiKey, keySource, apiHost, uiHost, enabled, captureEdge, enableWebSdk, isReady };
}

/**
 * Telemetry config must never take a request down. Incident 2027-01-01
 * 06:49 VN: POST /api/telemetry/posthog 500'd to Sentry with
 * "D1_ERROR: Currently processing a long-running import" from here when
 * the 60s cache had expired on a cold isolate while a bulk chapter
 * import held D1. Fail open instead: serve the stale cached config when
 * we have one, else fall back to env-only config (no env key = telemetry
 * simply skipped for that window). A short negative-cache window stops
 * every beacon from re-hitting a busy D1 until it recovers.
 */
export async function getPostHogConfig(env: Env): Promise<ResolvedPostHogConfig> {
  if (_posthogConfigCache && Date.now() < _posthogConfigCache.expiresAt) {
    return _posthogConfigCache.value;
  }

  try {
    await ensurePostHogTables(env.DB);
    const row = await env.DB.prepare('SELECT * FROM posthog_settings WHERE id = 1 LIMIT 1').first<PostHogSettingsRow>();
    const resolved = resolvePostHogConfig(env, row || null);
    _posthogConfigCache = { expiresAt: Date.now() + 60_000, value: resolved };
    return resolved;
  } catch {
    const fallback = _posthogConfigCache?.value ?? resolvePostHogConfig(env, null);
    _posthogConfigCache = { expiresAt: Date.now() + 30_000, value: fallback };
    return fallback;
  }
}

export async function updatePostHogConfig(
  db: D1Database,
  input: {
    newProjectApiKey?: string;
    clearDbKey?: boolean;
    apiHost?: string;
    enabled: boolean;
    captureEdge: boolean;
    enableWebSdk: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  await ensurePostHogTables(db);
  const current = await db
    .prepare('SELECT project_api_key FROM posthog_settings WHERE id = 1 LIMIT 1')
    .first<{ project_api_key: string }>();

  let nextKey = current?.project_api_key || '';
  if (input.clearDbKey) {
    nextKey = '';
  } else if (input.newProjectApiKey && input.newProjectApiKey.trim().length > 0) {
    const candidate = input.newProjectApiKey.trim();
    if (candidate.startsWith('phx_')) {
      return {
        ok: false,
        error:
          'Bạn đang dán Personal API Key (phx_...). Hãy vào PostHog -> Project Settings và copy "Project API Key" bắt đầu bằng phc_...',
      };
    }
    if (!/^phc_[A-Za-z0-9_-]{12,}$/.test(candidate)) {
      return {
        ok: false,
        error: 'Project API Key của PostHog không hợp lệ. Mã chuẩn phải bắt đầu bằng phc_...',
      };
    }
    nextKey = candidate;
  }

  const { apiHost } = normalizePostHogHost(input.apiHost);

  await db
    .prepare(
      `UPDATE posthog_settings
       SET project_api_key = ?,
           api_host = ?,
           enabled = ?,
           capture_edge = ?,
           enable_web_sdk = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(
      nextKey,
      apiHost,
      input.enabled ? 1 : 0,
      input.captureEdge ? 1 : 0,
      input.enableWebSdk ? 1 : 0
    )
    .run();

  _posthogConfigCache = null;
  return { ok: true };
}

function summarizeProperties(props: Record<string, unknown>): string {
  // UTM attribution first: on story/chapter pages story_slug + chapter_number
  // used to fill the 5-entry summary and push utm_content out of the D1 log,
  // so per-post/per-video clicks could not be told apart in analytics_logs.
  const priority = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'measurement_test',
    'story_slug',
    'chapter_number',
  ];
  const orderedKeys = [
    ...priority.filter((k) => k in props),
    ...Object.keys(props).filter((k) => !priority.includes(k)),
  ];
  const entries: string[] = [];
  for (const k of orderedKeys) {
    const v = props[k];
    if (k.startsWith('$') || v === undefined || v === null || v === '') continue;
    const strVal = typeof v === 'object' ? JSON.stringify(v) : String(v);
    entries.push(`${k}=${strVal.slice(0, 48)}`);
    if (entries.length >= 7) break;
  }
  return entries.join(' · ').slice(0, 240);
}


export interface UtmMeasurementFields {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  utm_term: string;
  story_slug: string;
  chapter_number: number | null;
  is_test: boolean;
}

function cleanMeasurementValue(value: unknown, max = 180): string {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

function truthyMeasurementFlag(value: unknown): boolean {
  return value === true || value === 1 || /^(1|true|yes)$/i.test(String(value || '').trim());
}

/** Calendar day in Asia/Ho_Chi_Minh (UTC+7, no DST), YYYY-MM-DD. */
export function vietnamDateKey(date = new Date()): string {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Extract durable attribution columns from event properties, falling back to
 * the page URL query/path. A click is excluded from real measurement only
 * when explicitly labelled: source=test, measurement_test/is_test/test_click,
 * ?omni_test=1 (or measurement_test=1), or utm_content starting test-/test_.
 */
export function extractUtmMeasurementFields(input: {
  source: 'browser' | 'server' | 'test';
  url?: string;
  path?: string;
  properties?: Record<string, unknown>;
}): UtmMeasurementFields {
  const props = input.properties || {};
  let query = new URLSearchParams();
  let pathname = cleanMeasurementValue(input.path, 500).split('?')[0];
  const rawPath = cleanMeasurementValue(input.path, 1000);
  if (rawPath.includes('?')) query = new URLSearchParams(rawPath.slice(rawPath.indexOf('?') + 1));
  if (input.url) {
    try {
      const parsed = new URL(input.url);
      pathname = pathname || parsed.pathname;
      for (const [k, v] of parsed.searchParams) if (!query.has(k)) query.set(k, v);
    } catch {}
  }
  const field = (key: string) =>
    cleanMeasurementValue(props[key] ?? query.get(key) ?? '', key === 'story_slug' ? 180 : 180);
  const storyMatch = pathname.match(/^\/story\/([^/]+)(?:\/chapter\/(\d+))?/);
  let storySlug = field('story_slug');
  if (!storySlug && storyMatch) {
    try { storySlug = decodeURIComponent(storyMatch[1]); } catch { storySlug = storyMatch[1]; }
  }
  const chapterRaw = props.chapter_number ?? storyMatch?.[2] ?? '';
  const chapterNumber = Number(chapterRaw);
  const utmContent = field('utm_content');
  const isTest =
    input.source === 'test' ||
    truthyMeasurementFlag(props.measurement_test) ||
    truthyMeasurementFlag(props.is_test) ||
    truthyMeasurementFlag(props.test_click) ||
    truthyMeasurementFlag(query.get('omni_test')) ||
    truthyMeasurementFlag(query.get('measurement_test')) ||
    /^test[-_]/i.test(utmContent);
  return {
    utm_source: field('utm_source'),
    utm_medium: field('utm_medium'),
    utm_campaign: field('utm_campaign'),
    utm_content: utmContent,
    utm_term: field('utm_term'),
    story_slug: storySlug.slice(0, 180),
    chapter_number: Number.isInteger(chapterNumber) && chapterNumber > 0 ? chapterNumber : null,
    is_test: isTest,
  };
}

async function writeUtmEvent(
  db: D1Database,
  row: {
    source: 'browser' | 'server' | 'test';
    event_name: string;
    path: string;
    fields: UtmMeasurementFields;
    posthog_status: 'sent' | 'skipped' | 'failed';
  }
): Promise<void> {
  try {
    await ensurePostHogTables(db);
    const now = new Date();
    await db
      .prepare(
        `INSERT INTO utm_events (
          id, event_date_vn, created_at, source, event_name, path,
          utm_source, utm_medium, utm_campaign, utm_content, utm_term,
          story_slug, chapter_number, is_test, measurement_status, posthog_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `utm-${crypto.randomUUID()}`,
        vietnamDateKey(now),
        now.toISOString().replace('T', ' ').slice(0, 19),
        row.source,
        row.event_name.slice(0, 80),
        row.path.slice(0, 500),
        row.fields.utm_source,
        row.fields.utm_medium,
        row.fields.utm_campaign,
        row.fields.utm_content,
        row.fields.utm_term,
        row.fields.story_slug,
        row.fields.chapter_number,
        row.fields.is_test ? 1 : 0,
        row.fields.is_test ? 'excluded_test' : 'measured',
        row.posthog_status
      )
      .run();
  } catch {
    // Durable measurement must never fail a user request; the daily export
    // reports its covered window instead of treating a gap as zero.
  }
}

async function writeAnalyticsLog(
  db: D1Database,
  row: Omit<AnalyticsLogRow, 'id' | 'created_at'>
): Promise<void> {
  try {
    await ensurePostHogTables(db);
    const id = `phl-${crypto.randomUUID().slice(0, 12)}`;
    await db
      .prepare(
        `INSERT INTO analytics_logs (
          id, source, event_name, distinct_id, user_email, path, properties_summary, posthog_status, posthog_error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        row.source,
        row.event_name.slice(0, 80),
        row.distinct_id.slice(0, 80),
        row.user_email.slice(0, 120),
        row.path.slice(0, 180),
        row.properties_summary.slice(0, 240),
        row.posthog_status,
        row.posthog_error.slice(0, 240)
      )
      .run();

    // Lightweight probabilistic retention trim (keeps latest ~200 rows)
    if (Math.random() < 0.06) {
      await db
        .prepare(
          `DELETE FROM analytics_logs
           WHERE id NOT IN (
             SELECT id FROM analytics_logs ORDER BY created_at DESC LIMIT 200
           )`
        )
        .run();
    }
  } catch {
    // Never fail user requests due to telemetry logging
  }
}

export async function capturePostHogEvent(
  env: Env,
  input: {
    source: 'browser' | 'server' | 'test';
    event: string;
    user?: SessionUser | null;
    deviceId?: string;
    url?: string;
    path?: string;
    referrer?: string;
    ip?: string;
    userAgent?: string;
    colo?: string;
    properties?: Record<string, unknown>;
    forceSend?: boolean;
  }
): Promise<{ ok: boolean; status: 'sent' | 'skipped' | 'failed'; error?: string }> {
  const cfg = await getPostHogConfig(env);
  const eventName = (input.event || '').trim().slice(0, 80) || '$pageview';
  const distinctId = (input.user?.id || input.deviceId || 'anon_edge').trim().slice(0, 96);
  const cleanProps = input.properties || {};

  let pathname = (input.path || '').trim();
  let host = '';
  if (input.url) {
    try {
      const parsed = new URL(input.url);
      pathname = pathname || parsed.pathname;
      host = parsed.host;
    } catch {}
  }

  const summary = summarizeProperties(cleanProps);
  const measurement = extractUtmMeasurementFields({
    source: input.source,
    url: input.url,
    path: input.path,
    properties: cleanProps,
  });
  const measurementPath = (pathname || '/').split('?')[0];
  const recordMeasurement = (status: 'sent' | 'skipped' | 'failed') =>
    writeUtmEvent(env.DB, {
      source: input.source,
      event_name: eventName,
      path: measurementPath,
      fields: measurement,
      posthog_status: status,
    });

  if (!input.forceSend) {
    if (!cfg.enabled || !cfg.isReady) {
      await recordMeasurement('skipped');
      return { ok: false, status: 'skipped', error: 'PostHog chưa bật hoặc chưa có Project API Key (phc_...).' };
    }
    if (input.source === 'browser' && !cfg.captureEdge) {
      await recordMeasurement('skipped');
      return { ok: false, status: 'skipped', error: 'Đã tắt chế độ thu thập trình duyệt qua Edge.' };
    }
  } else if (!cfg.projectApiKey) {
    await recordMeasurement('failed');
    return {
      ok: false,
      status: 'failed',
      error: 'Vui lòng nhập Project API Key (phc_...) và bấm Lưu cấu hình trước khi gửi thử.',
    };
  }

  const payload: Record<string, unknown> = {
    api_key: cfg.projectApiKey,
    event: eventName,
    distinct_id: distinctId,
    timestamp: new Date().toISOString(),
    properties: {
      $lib: 'omninovel-cloudflare-edge',
      $lib_version: '1.0.0',
      $current_url: input.url || (pathname ? `${env.APP_URL || 'https://thegioimoiomninovel.id.vn'}${pathname}` : undefined),
      $pathname: pathname || '/',
      $host: host || 'thegioimoiomninovel.id.vn',
      $referrer: input.referrer || undefined,
      $ip: input.ip || undefined,
      $raw_user_agent: input.userAgent || undefined,
      edge_colo: input.colo || undefined,
      app_name: env.APP_NAME || 'Thế Giới Mới',
      is_authenticated: Boolean(input.user),
      user_role: input.user?.role || 'guest',
      ...(input.user
        ? {
            $set: {
              email: input.user.email,
              name: input.user.display_name,
              username: input.user.username,
              role: input.user.role,
            },
          }
        : {}),
      ...(input.user && input.deviceId && input.deviceId !== input.user.id
        ? { $anon_distinct_id: input.deviceId }
        : {}),
      ...cleanProps,
    },
  };

  try {
    const res = await fetch(`${cfg.apiHost}/capture/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const txt = (await res.text().catch(() => '')).slice(0, 180);
      const errMsg = `PostHog HTTP ${res.status}${txt ? ': ' + txt : ''}`;
      await writeAnalyticsLog(env.DB, {
        source: input.source,
        event_name: eventName,
        distinct_id: distinctId,
        user_email: input.user?.email || '',
        path: pathname || '/',
        properties_summary: summary,
        posthog_status: 'failed',
        posthog_error: errMsg,
      });
      await recordMeasurement('failed');
      return { ok: false, status: 'failed', error: errMsg };
    }

    await writeAnalyticsLog(env.DB, {
      source: input.source,
      event_name: eventName,
      distinct_id: distinctId,
      user_email: input.user?.email || '',
      path: pathname || '/',
      properties_summary: summary,
      posthog_status: 'sent',
      posthog_error: '',
    });
    await recordMeasurement('sent');
    return { ok: true, status: 'sent' };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Lỗi mạng khi gửi dữ liệu tới PostHog.';
    await writeAnalyticsLog(env.DB, {
      source: input.source,
      event_name: eventName,
      distinct_id: distinctId,
      user_email: input.user?.email || '',
      path: pathname || '/',
      properties_summary: summary,
      posthog_status: 'failed',
      posthog_error: errMsg,
    });
    await recordMeasurement('failed');
    return { ok: false, status: 'failed', error: errMsg };
  }
}

export async function sendPostHogTestEvent(
  env: Env,
  adminUser: SessionUser
): Promise<{ ok: boolean; apiHost?: string; error?: string }> {
  const cfg = await getPostHogConfig(env);
  const res = await capturePostHogEvent(env, {
    source: 'test',
    event: 'omninovel_admin_test',
    user: adminUser,
    path: '/admin#posthog-analytics',
    url: `${env.APP_URL || 'https://thegioimoiomninovel.id.vn'}/admin#posthog-analytics`,
    properties: {
      message: 'Kiểm tra kết nối phân tích hành vi PostHog từ Thế Giới Mới!',
      tested_by: adminUser.email,
    },
    forceSend: true,
  });

  if (!res.ok) {
    return { ok: false, error: res.error || 'Không thể gửi sự kiện kiểm tra tới PostHog.' };
  }
  return { ok: true, apiHost: cfg.apiHost };
}

export async function getRecentAnalyticsLogs(db: D1Database, limit = 20): Promise<AnalyticsLogRow[]> {
  // Non-essential admin section: a busy D1 (long-running import) must not
  // 500 the whole admin page over the analytics log tail.
  try {
    return await getRecentAnalyticsLogsInner(db, limit);
  } catch {
    return [];
  }
}

async function getRecentAnalyticsLogsInner(db: D1Database, limit = 20): Promise<AnalyticsLogRow[]> {
  await ensurePostHogTables(db);
  const res = await db
    .prepare(
      `SELECT id, source, event_name, distinct_id, user_email, path, properties_summary, posthog_status, posthog_error, created_at
       FROM analytics_logs
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .bind(limit)
    .all<AnalyticsLogRow>();
  return res.results || [];
}

export async function clearAnalyticsLogs(db: D1Database): Promise<void> {
  await ensurePostHogTables(db);
  await db.prepare('DELETE FROM analytics_logs').run();
}
