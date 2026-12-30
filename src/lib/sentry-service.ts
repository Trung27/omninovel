import type { Env, SessionUser } from '../types';

export interface SentrySettingsRow {
  id: number;
  dsn: string;
  environment: string;
  enabled: number;
  capture_server: number;
  capture_client: number;
  updated_at: string;
}

export interface ResolvedSentryConfig {
  dsn: string;
  dsnSource: 'db' | 'env' | 'none';
  environment: string;
  enabled: boolean;
  captureServer: boolean;
  captureClient: boolean;
}

export interface ErrorLogRow {
  id: string;
  source: 'server' | 'browser' | 'cron' | 'test';
  error_type: string;
  message: string;
  url: string;
  user_email: string;
  sentry_event_id: string;
  sentry_status: 'sent' | 'skipped' | 'failed';
  sentry_error: string;
  created_at: string;
}

export interface ParsedSentryDsn {
  dsn: string;
  publicKey: string;
  host: string;
  projectId: string;
  envelopeUrl: string;
}

export interface SentryStackFrame {
  filename: string;
  function: string;
  lineno?: number;
  colno?: number;
  in_app: boolean;
}

export interface ClientErrorInput {
  type?: string;
  message?: string;
  stack?: string;
  url?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  userAgent?: string;
}

let _sentryTablesEnsured = false;

export async function ensureSentryTables(db: D1Database): Promise<void> {
  if (_sentryTablesEnsured) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS sentry_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        dsn TEXT NOT NULL DEFAULT '',
        environment TEXT NOT NULL DEFAULT 'production',
        enabled INTEGER NOT NULL DEFAULT 1,
        capture_server INTEGER NOT NULL DEFAULT 1,
        capture_client INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO sentry_settings (
        id, dsn, environment, enabled, capture_server, capture_client
      ) VALUES (1, '', 'production', 1, 1, 1)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS error_logs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL CHECK (source IN ('server', 'browser', 'cron', 'test')),
        error_type TEXT NOT NULL DEFAULT 'Error',
        message TEXT NOT NULL,
        url TEXT NOT NULL DEFAULT '',
        user_email TEXT NOT NULL DEFAULT '',
        sentry_event_id TEXT NOT NULL DEFAULT '',
        sentry_status TEXT NOT NULL CHECK (sentry_status IN ('sent', 'skipped', 'failed')),
        sentry_error TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
  ]);
  _sentryTablesEnsured = true;
}

export function parseSentryDsn(rawDsn: string): ParsedSentryDsn | null {
  const trimmed = (rawDsn || '').trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const publicKey = u.username.trim();
    const parts = u.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    const projectId = parts[parts.length - 1] || '';
    if (!publicKey || !projectId || !u.host) return null;
    const basePath = parts.length > 1 ? '/' + parts.slice(0, -1).join('/') : '';
    const envelopeUrl = `${u.protocol}//${u.host}${basePath}/api/${encodeURIComponent(
      projectId
    )}/envelope/`;
    return {
      dsn: trimmed,
      publicKey,
      host: u.host,
      projectId,
      envelopeUrl,
    };
  } catch {
    return null;
  }
}


/**
 * Sentry environment label always follows the Worker's own APP_ENV, never
 * the DB row: staging DBs are routinely copied from production, and the
 * copied row would mislabel every staging error as "production".
 */
export function resolveSentryEnvironment(env: Env): string {
  const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
  if (appEnv === 'staging') return 'staging';
  if (appEnv === 'production' || appEnv === '') return 'production';
  if (appEnv === 'development' || appEnv === 'dev' || appEnv === 'local' || appEnv === 'test') {
    return 'development';
  }
  return appEnv.slice(0, 40);
}

export async function getSentryConfig(env: Env): Promise<ResolvedSentryConfig> {
  await ensureSentryTables(env.DB);
  const row = await env.DB.prepare('SELECT * FROM sentry_settings WHERE id = 1 LIMIT 1').first<SentrySettingsRow>();

  const dbDsn = (row?.dsn || '').trim();
  const envDsn = (env.SENTRY_DSN || '').trim();
  const dsn = dbDsn || envDsn;
  const dsnSource: ResolvedSentryConfig['dsnSource'] = dbDsn ? 'db' : envDsn ? 'env' : 'none';
  const environment = resolveSentryEnvironment(env);

  return {
    dsn,
    dsnSource,
    environment,
    enabled: row ? Boolean(row.enabled) : true,
    captureServer: row ? Boolean(row.capture_server) : true,
    captureClient: row ? Boolean(row.capture_client) : true,
  };
}

export async function updateSentryConfig(
  db: D1Database,
  input: {
    newDsn?: string;
    clearDbDsn?: boolean;
    environment: string;
    enabled: boolean;
    captureServer: boolean;
    captureClient: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  await ensureSentryTables(db);
  const current = await db
    .prepare('SELECT dsn FROM sentry_settings WHERE id = 1 LIMIT 1')
    .first<{ dsn: string }>();

  let nextDsn = current?.dsn || '';
  if (input.clearDbDsn) {
    nextDsn = '';
  } else if (input.newDsn && input.newDsn.trim().length > 0) {
    const candidate = input.newDsn.trim();
    if (!parseSentryDsn(candidate)) {
      return {
        ok: false,
        error:
          'Định dạng SENTRY_DSN không hợp lệ. Mã DSN chuẩn phải có dạng https://<key>@o<id>.ingest.sentry.io/<project_id>',
      };
    }
    nextDsn = candidate;
  }

  const envClean = (input.environment || 'production').trim().slice(0, 40) || 'production';

  await db
    .prepare(
      `UPDATE sentry_settings
       SET dsn = ?,
           environment = ?,
           enabled = ?,
           capture_server = ?,
           capture_client = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(
      nextDsn,
      envClean,
      input.enabled ? 1 : 0,
      input.captureServer ? 1 : 0,
      input.captureClient ? 1 : 0
    )
    .run();

  return { ok: true };
}

export async function getRecentErrorLogs(db: D1Database, limit = 20): Promise<ErrorLogRow[]> {
  await ensureSentryTables(db);
  const res = await db
    .prepare('SELECT * FROM error_logs ORDER BY created_at DESC LIMIT ?')
    .bind(limit)
    .all<ErrorLogRow>();
  return res.results || [];
}

export async function clearErrorLogs(db: D1Database): Promise<void> {
  await ensureSentryTables(db);
  await db.prepare('DELETE FROM error_logs').run();
}

async function writeLocalErrorLog(
  db: D1Database,
  entry: {
    source: 'server' | 'browser' | 'cron' | 'test';
    errorType: string;
    message: string;
    url?: string;
    userEmail?: string;
    sentryEventId?: string;
    sentryStatus: 'sent' | 'skipped' | 'failed';
    sentryError?: string;
  }
): Promise<void> {
  try {
    await ensureSentryTables(db);
    await db.batch([
      db
        .prepare(
          `INSERT INTO error_logs (
            id, source, error_type, message, url, user_email, sentry_event_id, sentry_status, sentry_error
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `err-${crypto.randomUUID().slice(0, 12)}`,
          entry.source,
          (entry.errorType || 'Error').slice(0, 80),
          (entry.message || 'Unknown error').slice(0, 500),
          (entry.url || '').slice(0, 300),
          (entry.userEmail || '').slice(0, 140),
          (entry.sentryEventId || '').slice(0, 64),
          entry.sentryStatus,
          (entry.sentryError || '').slice(0, 300)
        ),
      // Auto-prune old logs beyond latest 200 entries to keep D1 clean
      db.prepare(
        `DELETE FROM error_logs
         WHERE id NOT IN (SELECT id FROM error_logs ORDER BY created_at DESC LIMIT 200)`
      ),
    ]);
  } catch {
    // Never throw inside error logger
  }
}

export function parseStackFrames(
  stack?: string,
  fallback?: { filename?: string; lineno?: number; colno?: number }
): SentryStackFrame[] {
  const frames: SentryStackFrame[] = [];
  if (stack) {
    const lines = stack.split('\n').map((l) => l.trim());
    for (const line of lines) {
      // 1) V8 / Chrome / Cloudflare Workers: "at async fnName (file:line:col)" or "at file:line:col"
      const v8WithFn = line.match(/^at\s+(?:async\s+)?([^\s(]+)\s+\((.+):(\d+):(\d+)\)$/);
      if (v8WithFn) {
        frames.push({
          function: v8WithFn[1],
          filename: v8WithFn[2],
          lineno: Number(v8WithFn[3]),
          colno: Number(v8WithFn[4]),
          in_app: !v8WithFn[2].includes('node_modules'),
        });
        continue;
      }
      const v8NoFn = line.match(/^at\s+(?:async\s+)?(.+):(\d+):(\d+)$/);
      if (v8NoFn) {
        frames.push({
          function: '<anonymous>',
          filename: v8NoFn[1],
          lineno: Number(v8NoFn[2]),
          colno: Number(v8NoFn[3]),
          in_app: !v8NoFn[1].includes('node_modules'),
        });
        continue;
      }
      // 2) Safari / iOS WebKit / Firefox: "fnName@https://...:line:col"
      const safariMatch = line.match(/^(.*)@(.+):(\d+):(\d+)$/);
      if (safariMatch) {
        frames.push({
          function: safariMatch[1] || '<anonymous>',
          filename: safariMatch[2],
          lineno: Number(safariMatch[3]),
          colno: Number(safariMatch[4]),
          in_app: !safariMatch[2].includes('node_modules'),
        });
      }
    }
  }

  if (frames.length === 0 && fallback?.filename) {
    frames.push({
      function: '<anonymous>',
      filename: fallback.filename,
      lineno: fallback.lineno || 1,
      colno: fallback.colno || 1,
      in_app: true,
    });
  }

  // Sentry protocol expects oldest frame first and crash site frame last
  return frames.slice(0, 35).reverse();
}

async function dispatchSentryEnvelope(
  dsnRaw: string,
  eventPayload: Record<string, unknown>
): Promise<{ ok: boolean; eventId: string; error?: string }> {
  const parsed = parseSentryDsn(dsnRaw);
  const eventId = String(eventPayload.event_id || crypto.randomUUID().replace(/-/g, ''));
  if (!parsed) {
    return { ok: false, eventId, error: 'SENTRY_DSN chưa được cấu hình hoặc sai định dạng.' };
  }

  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
    dsn: parsed.dsn,
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const itemBody = JSON.stringify({ ...eventPayload, event_id: eventId });
  const envelopeBody = `${envelopeHeader}\n${itemHeader}\n${itemBody}`;

  try {
    const res = await fetch(parsed.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=omninovel-edge/1.0, sentry_key=${parsed.publicKey}`,
      },
      body: envelopeBody,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        ok: false,
        eventId,
        error: `Sentry HTTP ${res.status}${txt ? ': ' + txt.slice(0, 140) : ''}`,
      };
    }

    return { ok: true, eventId };
  } catch (err) {
    return {
      ok: false,
      eventId,
      error: err instanceof Error ? err.message : 'Lỗi kết nối tới máy chủ Sentry.',
    };
  }
}

export async function captureServerException(
  env: Env,
  err: unknown,
  context?: {
    source?: 'server' | 'cron';
    url?: string;
    method?: string;
    userAgent?: string;
    ip?: string;
    colo?: string;
    user?: SessionUser | null;
  }
): Promise<void> {
  const source = context?.source || 'server';
  const errorType = err instanceof Error ? err.name || 'Error' : 'ServerError';
  const message = err instanceof Error ? err.message : String(err || 'Unknown server error');
  const stack = err instanceof Error ? err.stack : undefined;

  const cfg = await getSentryConfig(env);
  if (!cfg.dsn || !cfg.enabled || !cfg.captureServer) {
    await writeLocalErrorLog(env.DB, {
      source,
      errorType,
      message,
      url: context?.url,
      userEmail: context?.user?.email,
      sentryStatus: 'skipped',
      sentryError: !cfg.dsn ? 'Chưa cấu hình SENTRY_DSN' : 'Đang tắt bắt lỗi Server',
    });
    return;
  }

  const eventId = crypto.randomUUID().replace(/-/g, '');
  const frames = parseStackFrames(stack);
  let pathname = context?.url || '';
  try {
    if (pathname.startsWith('http')) pathname = new URL(pathname).pathname;
  } catch {}

  const eventPayload: Record<string, unknown> = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: cfg.environment,
    release: 'omninovel@1.0.0',
    server_name: 'thegioimoiomninovel.id.vn',
    logger: source === 'cron' ? 'cloudflare-worker-cron' : 'cloudflare-worker',
    transaction: context?.method && pathname ? `${context.method} ${pathname}` : source,
    tags: {
      source,
      colo: context?.colo || 'edge',
      role: context?.user?.role || 'guest',
    },
    exception: {
      values: [
        {
          type: errorType,
          value: message,
          ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
        },
      ],
    },
  };

  if (context?.url) {
    eventPayload.request = {
      url: context.url,
      method: context.method || 'GET',
      headers: context.userAgent ? { 'User-Agent': context.userAgent } : {},
    };
  }
  if (context?.user) {
    eventPayload.user = {
      id: context.user.id,
      email: context.user.email,
      username: context.user.username,
    };
  }

  const sent = await dispatchSentryEnvelope(cfg.dsn, eventPayload);
  await writeLocalErrorLog(env.DB, {
    source,
    errorType,
    message,
    url: context?.url,
    userEmail: context?.user?.email,
    sentryEventId: sent.eventId,
    sentryStatus: sent.ok ? 'sent' : 'failed',
    sentryError: sent.error,
  });
}

export async function captureClientBrowserError(
  env: Env,
  input: ClientErrorInput,
  context?: {
    user?: SessionUser | null;
    userAgent?: string;
    ip?: string;
  }
): Promise<{ accepted: boolean; eventId?: string }> {
  const message = String(input.message || '').trim();
  if (!message) return { accepted: false };

  // Ignore benign browser/extension noise
  if (
    /ResizeObserver loop|Script error\.?$|extension:\/\/|moz-extension:\/\/|webkit-masked-url/i.test(message) ||
    /extension:\/\//i.test(String(input.filename || ''))
  ) {
    return { accepted: false };
  }

  const errorType = String(input.type || 'BrowserError').trim().slice(0, 80) || 'BrowserError';
  const pageUrl = String(input.url || '').trim().slice(0, 300);

  const cfg = await getSentryConfig(env);
  if (!cfg.dsn || !cfg.enabled || !cfg.captureClient) {
    await writeLocalErrorLog(env.DB, {
      source: 'browser',
      errorType,
      message,
      url: pageUrl,
      userEmail: context?.user?.email,
      sentryStatus: 'skipped',
      sentryError: !cfg.dsn ? 'Chưa cấu hình SENTRY_DSN' : 'Đang tắt bắt lỗi Trình duyệt',
    });
    return { accepted: true };
  }

  const eventId = crypto.randomUUID().replace(/-/g, '');
  const frames = parseStackFrames(input.stack, {
    filename: input.filename || pageUrl,
    lineno: input.lineno,
    colno: input.colno,
  });

  let pathname = pageUrl;
  try {
    if (pathname.startsWith('http')) pathname = new URL(pathname).pathname;
  } catch {}

  const ua = context?.userAgent || input.userAgent || '';
  const eventPayload: Record<string, unknown> = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: cfg.environment,
    release: 'omninovel@1.0.0',
    logger: 'browser-client',
    transaction: pathname || 'browser',
    tags: {
      source: 'browser',
      role: context?.user?.role || 'guest',
    },
    request: {
      url: pageUrl,
      headers: ua ? { 'User-Agent': ua } : {},
    },
    exception: {
      values: [
        {
          type: errorType,
          value: message,
          ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
        },
      ],
    },
  };

  if (context?.user) {
    eventPayload.user = {
      id: context.user.id,
      email: context.user.email,
      username: context.user.username,
    };
  } else if (context?.ip) {
    eventPayload.user = { ip_address: context.ip };
  }

  const sent = await dispatchSentryEnvelope(cfg.dsn, eventPayload);
  await writeLocalErrorLog(env.DB, {
    source: 'browser',
    errorType,
    message,
    url: pageUrl,
    userEmail: context?.user?.email,
    sentryEventId: sent.eventId,
    sentryStatus: sent.ok ? 'sent' : 'failed',
    sentryError: sent.error,
  });

  return { accepted: true, eventId: sent.eventId };
}

export async function sendSentryTestError(
  env: Env,
  adminUser: SessionUser
): Promise<{ ok: boolean; eventId?: string; error?: string }> {
  const cfg = await getSentryConfig(env);
  if (!cfg.dsn) {
    return { ok: false, error: 'Vui lòng dán mã SENTRY_DSN và bấm Lưu cấu hình trước khi gửi thử.' };
  }

  const eventId = crypto.randomUUID().replace(/-/g, '');
  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/$/, '');
  const testMessage = `Kiểm tra kết nối Sentry thành công từ Bảng Quản Trị Thế Giới Mới (${new Date().toISOString()})`;

  const eventPayload: Record<string, unknown> = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'info',
    environment: cfg.environment,
    release: 'omninovel@1.0.0',
    server_name: 'thegioimoiomninovel.id.vn',
    logger: 'sentry-admin-test',
    transaction: 'POST /api/admin/sentry/test',
    tags: {
      source: 'admin_test',
      role: adminUser.role,
    },
    user: {
      id: adminUser.id,
      email: adminUser.email,
      username: adminUser.username,
    },
    request: {
      url: `${appUrl}/admin#sentry-monitoring`,
      method: 'POST',
    },
    exception: {
      values: [
        {
          type: 'SentryConnectionTest',
          value: testMessage,
          stacktrace: {
            frames: [
              {
                filename: 'src/routes/api.ts',
                function: 'adminSentryTestHandler',
                lineno: 1,
                colno: 1,
                in_app: true,
              },
            ],
          },
        },
      ],
    },
  };

  const sent = await dispatchSentryEnvelope(cfg.dsn, eventPayload);
  await writeLocalErrorLog(env.DB, {
    source: 'test',
    errorType: 'SentryConnectionTest',
    message: testMessage,
    url: `${appUrl}/admin`,
    userEmail: adminUser.email,
    sentryEventId: sent.eventId,
    sentryStatus: sent.ok ? 'sent' : 'failed',
    sentryError: sent.error,
  });

  if (!sent.ok) {
    return { ok: false, error: sent.error };
  }
  return { ok: true, eventId: sent.eventId };
}
