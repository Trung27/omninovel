import type { SessionUser } from '../types';

// Only a boolean ready-flag may live at module scope. Never cache a Promise
// here: a Promise created by one request and awaited by another triggers
// Cloudflare Workers handle_cross_request_promise_resolution. Each request
// runs its own idempotent DDL with its own Promise.
const schemaReadyByDb = new WeakSet<object>();

const ALTERS = [
  "ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1",
  'ALTER TABLE users ADD COLUMN deletion_requested_at TEXT',
  'ALTER TABLE users ADD COLUMN deletion_scheduled_at TEXT',
  'ALTER TABLE users ADD COLUMN deleted_at TEXT',
  'ALTER TABLE comments ADD COLUMN paragraph_id TEXT',
  "ALTER TABLE comments ADD COLUMN paragraph_excerpt TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE comments ADD COLUMN is_spoiler INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE comments ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE comments ADD COLUMN edited_at TEXT',
  'ALTER TABLE comments ADD COLUMN updated_at TEXT',
  'ALTER TABLE reviews ADD COLUMN is_spoiler INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE reviews ADD COLUMN chapters_read_at_review INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE reviews ADD COLUMN progress_percent REAL NOT NULL DEFAULT 0',
  'ALTER TABLE reviews ADD COLUMN updated_at TEXT',
  "ALTER TABLE feedback_tickets ADD COLUMN error_type TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE feedback_tickets ADD COLUMN severity TEXT NOT NULL DEFAULT 'normal'",
  'ALTER TABLE feedback_tickets ADD COLUMN paragraph_index INTEGER',
  'ALTER TABLE feedback_tickets ADD COLUMN paragraph_id TEXT',
  "ALTER TABLE feedback_tickets ADD COLUMN paragraph_excerpt TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE feedback_tickets ADD COLUMN suggested_fix TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE feedback_tickets ADD COLUMN attachment_r2_key TEXT',
  "ALTER TABLE feedback_tickets ADD COLUMN attachment_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE feedback_tickets ADD COLUMN attachment_type TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE feedback_tickets ADD COLUMN attachment_size INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE feedback_tickets ADD COLUMN dedupe_key TEXT',
  'ALTER TABLE feedback_tickets ADD COLUMN assigned_user_id TEXT',
  'ALTER TABLE feedback_tickets ADD COLUMN duplicate_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE feedback_tickets ADD COLUMN first_response_at TEXT',
  'ALTER TABLE feedback_tickets ADD COLUMN closed_at TEXT',
  "ALTER TABLE user_prefs ADD COLUMN tts_voice TEXT NOT NULL DEFAULT 'online-vi'",
  'ALTER TABLE user_prefs ADD COLUMN tts_pitch REAL NOT NULL DEFAULT 1',
  'ALTER TABLE user_prefs ADD COLUMN tts_volume REAL NOT NULL DEFAULT 1',
  'ALTER TABLE user_prefs ADD COLUMN tts_continue_next INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE reading_history ADD COLUMN listening_chapter_id TEXT',
  'ALTER TABLE reading_history ADD COLUMN listening_chapter_number INTEGER',
  'ALTER TABLE reading_history ADD COLUMN listening_paragraph_index INTEGER',
  'ALTER TABLE reading_history ADD COLUMN listening_paragraph_id TEXT',
  'ALTER TABLE reading_history ADD COLUMN listening_updated_at TEXT',
  "ALTER TABLE stories ADD COLUMN main_characters TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE stories ADD COLUMN seo_title TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE stories ADD COLUMN seo_description TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE stories ADD COLUMN scheduled_publish_at TEXT',
  "ALTER TABLE stories ADD COLUMN cover_crop_json TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE chapters ADD COLUMN scheduled_publish_at TEXT',
  "ALTER TABLE chapters ADD COLUMN content_hash TEXT NOT NULL DEFAULT ''",
];

const CREATES = [
  `CREATE TABLE IF NOT EXISTS feedback_tickets (
    id TEXT PRIMARY KEY, ticket_type TEXT NOT NULL DEFAULT 'web',
    assigned_admin_email TEXT NOT NULL DEFAULT '', assigned_admin_name TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, page_url TEXT NOT NULL DEFAULT '',
    story_id TEXT, story_slug TEXT, story_title TEXT, chapter_id TEXT, chapter_number INTEGER,
    chapter_title TEXT, reporter_user_id TEXT, reporter_name TEXT NOT NULL DEFAULT 'Độc giả',
    reporter_contact TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open',
    admin_note TEXT NOT NULL DEFAULT '', resolved_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    notify_comments INTEGER NOT NULL DEFAULT 1, notify_replies INTEGER NOT NULL DEFAULT 1,
    notify_likes INTEGER NOT NULL DEFAULT 1, notify_chapters INTEGER NOT NULL DEFAULT 1,
    notify_requests INTEGER NOT NULL DEFAULT 1, notify_tickets INTEGER NOT NULL DEFAULT 1,
    email_notifications INTEGER NOT NULL DEFAULT 1, profile_public INTEGER NOT NULL DEFAULT 1,
    show_library INTEGER NOT NULL DEFAULT 0, show_following INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS account_action_tokens (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL CHECK (action_type IN ('email_change')), token_hash TEXT NOT NULL UNIQUE,
    new_email TEXT NOT NULL DEFAULT '', expires_at TEXT NOT NULL, used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS comment_likes (
    comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (comment_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS feedback_ticket_events (
    id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES feedback_tickets(id) ON DELETE CASCADE,
    actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT '', event_type TEXT NOT NULL,
    from_status TEXT NOT NULL DEFAULT '', to_status TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS story_categories (
    story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    is_primary INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (story_id, category_id)
  )`,
  `CREATE TABLE IF NOT EXISTS chapter_drafts (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_id TEXT REFERENCES stories(id) ON DELETE CASCADE,
    chapter_id TEXT REFERENCES chapters(id) ON DELETE CASCADE, draft_key TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '', content_md TEXT NOT NULL DEFAULT '',
    author_note_top TEXT NOT NULL DEFAULT '', author_note_bottom TEXT NOT NULL DEFAULT '',
    settings_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, draft_key)
  )`,
  `CREATE TABLE IF NOT EXISTS convert_glossaries (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_id TEXT REFERENCES stories(id) ON DELETE CASCADE, source_term TEXT NOT NULL,
    target_term TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, story_id, source_term)
  )`,
  `CREATE TABLE IF NOT EXISTS story_requests (
    id TEXT PRIMARY KEY, requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_title TEXT NOT NULL, vietnamese_title TEXT NOT NULL DEFAULT '',
    original_author TEXT NOT NULL DEFAULT '', work_type TEXT NOT NULL DEFAULT 'convert'
      CHECK (work_type IN ('convert', 'translated', 'original')),
    description TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled', 'expired')),
    assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    completed_story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
    duplicate_key TEXT NOT NULL, escrow_total INTEGER NOT NULL DEFAULT 0 CHECK (escrow_total >= 0),
    deadline_at TEXT NOT NULL, claimed_at TEXT, completed_at TEXT, closed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS story_request_ledger (
    id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES story_requests(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, delta INTEGER NOT NULL,
    entry_type TEXT NOT NULL CHECK (entry_type IN ('escrow_hold', 'escrow_refund', 'escrow_release')),
    note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS import_jobs (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
    target_story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'preview'
      CHECK (status IN ('preview', 'committing', 'completed', 'failed', 'rolled_back', 'expired')),
    source_name TEXT NOT NULL DEFAULT '', source_type TEXT NOT NULL DEFAULT '',
    source_size INTEGER NOT NULL DEFAULT 0, source_hash TEXT NOT NULL DEFAULT '',
    options_json TEXT NOT NULL DEFAULT '{}', payload_json TEXT NOT NULL DEFAULT '',
    report_json TEXT NOT NULL DEFAULT '{}', chapter_count INTEGER NOT NULL DEFAULT 0,
    imported_count INTEGER NOT NULL DEFAULT 0, skipped_count INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_story_requests_open_duplicate
     ON story_requests(duplicate_key) WHERE status IN ('pending', 'in_progress')`,
  'CREATE INDEX IF NOT EXISTS idx_comments_anchor ON comments(chapter_id, paragraph_id, paragraph_index, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_feedback_tickets_dedupe ON feedback_tickets(dedupe_key, status, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_feedback_tickets_reporter ON feedback_tickets(reporter_user_id, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_story_requests_status_deadline ON story_requests(status, deadline_at, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_import_jobs_owner_created ON import_jobs(owner_id, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_chapters_scheduled_publish ON chapters(is_published, scheduled_publish_at)',
  'CREATE INDEX IF NOT EXISTS idx_stories_scheduled_publish ON stories(is_published, scheduled_publish_at)',
  // listCommentsPage joins vip_entitlements for the author VIP badge;
  // migration 0031 is canonical, this only self-heals partial DBs.
  `CREATE TABLE IF NOT EXISTS vip_entitlements (
    user_id TEXT PRIMARY KEY, plan_id TEXT NOT NULL,
    vip_until TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
];

/**
 * Migration 0028 is canonical. This self-healing guard only fills a partially
 * migrated local/staging database; it never drops or rewrites existing data.
 */
export async function ensureDot5Schema(db: D1Database): Promise<void> {
  if (schemaReadyByDb.has(db)) return;
  const sentinel = await db
    .prepare(
      "SELECT COUNT(DISTINCT name) AS cnt FROM sqlite_master WHERE type = 'table' AND name IN ('import_jobs', 'vip_entitlements')"
    )
    .first<{ cnt: number }>()
    .catch(() => null);
  const commentCols = await db
    .prepare('PRAGMA table_info(comments)')
    .all<{ name: string }>()
    .catch(() => ({ results: [] as { name: string }[] }));
  const hasAnchor = (commentCols.results || []).some((c) => c.name === 'paragraph_id');
  if (!sentinel || Number(sentinel.cnt || 0) < 2 || !hasAnchor) {
    for (const sql of CREATES.slice(0, 1)) await db.prepare(sql).run().catch(() => {});
    for (const sql of ALTERS) await db.prepare(sql).run().catch(() => {});
    for (const sql of CREATES.slice(1)) await db.prepare(sql).run().catch(() => {});
    await db
      .prepare(
        `INSERT OR IGNORE INTO story_categories (story_id, category_id, is_primary)
         SELECT id, category_id, 1 FROM stories WHERE category_id IS NOT NULL AND category_id != ''`
      )
      .run()
      .catch(() => {});
  }
  schemaReadyByDb.add(db);
}

/**
 * Only same-site paths may be used as redirect targets. Absolute URLs,
 * protocol-relative //host and backslash tricks fall back to a safe path.
 * (Middleware cannot do this: Hono merges prepared headers like Location
 * only at finalization, after middleware post-processing.)
 */
export function safeLocalPath(value: unknown, fallback = '/'): string {
  const raw = String(value || '').trim();
  // Block protocol-relative //host and backslash variants (/\host, \/host)
  // that browsers normalize into an off-site redirect.
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(raw.slice(0, 2))) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw;
}

export function isSameOriginRequest(req: {
  url: string;
  header(name: string): string | undefined;
}): boolean {
  let requestUrl: URL;
  try {
    requestUrl = new URL(req.url);
  } catch {
    return false;
  }
  for (const header of ['origin', 'referer']) {
    const raw = req.header(header);
    if (!raw) continue;
    try {
      if (new URL(raw).host !== requestUrl.host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function writeDot5Audit(
  db: D1Database,
  actor: Pick<SessionUser, 'id' | 'email' | 'role'> | null,
  input: {
    action: string;
    targetType: string;
    targetId: string;
    details?: string;
    reason?: string;
    result?: 'success' | 'failed';
    before?: unknown;
    after?: unknown;
    requestId?: string;
  }
): Promise<void> {
  const id = `aud-${crypto.randomUUID().slice(0, 12)}`;
  const details = String(input.details || '').slice(0, 2000);
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_email, action, target, details, actor_id, actor_role,
           target_type, target_id, before_json, after_json, reason, result, request_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        actor?.email || '',
        input.action,
        input.targetId,
        details,
        actor?.id || null,
        actor?.role || '',
        input.targetType,
        input.targetId,
        input.before === undefined ? '' : JSON.stringify(input.before).slice(0, 4000),
        input.after === undefined ? '' : JSON.stringify(input.after).slice(0, 4000),
        String(input.reason || '').slice(0, 1000),
        input.result || 'success',
        input.requestId || ''
      )
      .run();
  } catch {
    await db
      .prepare('INSERT INTO audit_logs (id, actor_email, action, target, details) VALUES (?, ?, ?, ?, ?)')
      .bind(id, actor?.email || '', input.action, input.targetId, details)
      .run()
      .catch(() => {});
  }
}

interface DateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  offsetMinutes: number;
}

/**
 * Strict calendar validation: Date.parse silently rolls 31/02 over to
 * 03/03 in ISO formats, so every component is range-checked and the
 * day/month/year must round-trip through Date.UTC unchanged.
 */
function dateTimePartsToMs(parts: DateTimeParts): number | null {
  const { year, month, day, hour, minute, second, offsetMinutes } = parts;
  if (
    month < 1 || month > 12 || day < 1 || day > 31 ||
    hour > 23 || minute > 59 || second > 59 ||
    Math.abs(offsetMinutes) > 14 * 60
  ) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) return null;
  return Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60_000;
}

const VN_OFFSET_MINUTES = 7 * 60;

/**
 * Parse an author-facing schedule input into the stored UTC format
 * "YYYY-MM-DD HH:MM:SS". Accepted shapes (anything else -> null):
 *  - Vietnamese masked input dd/mm/yyyy hh:mm (studio schedule fields),
 *    with the time part optional
 *  - ISO date yyyy-mm-dd, ISO/datetime-local yyyy-mm-dd[T ]hh:mm[:ss]
 *    with an optional Z / ±hh:mm / ±hhmm timezone suffix
 * Naive values (including date-only, which means local midnight) are
 * Asia/Ho_Chi_Minh wall time (+07:00, no DST) in every format, so
 * "31/12/2026" and "2026-12-31" mean the same instant.
 */
export function normalizeDateTimeInput(raw: unknown): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  let parts: DateTimeParts | null = null;
  const vn = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (vn) {
    const [, d, m, y, hh = '0', mm = '0', ss = '0'] = vn;
    parts = {
      year: Number(y), month: Number(m), day: Number(d),
      hour: Number(hh), minute: Number(mm), second: Number(ss),
      offsetMinutes: VN_OFFSET_MINUTES,
    };
  } else {
    const iso = value.match(
      /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i
    );
    if (!iso) return null;
    const [, y, m, d, hh = '0', mm = '0', ss = '0', tz] = iso;
    let offsetMinutes = VN_OFFSET_MINUTES;
    if (tz) {
      if (/^z$/i.test(tz)) {
        offsetMinutes = 0;
      } else {
        const sign = tz.startsWith('-') ? -1 : 1;
        const digits = tz.slice(1).replace(':', '');
        const tzHour = Number(digits.slice(0, 2));
        const tzMinute = Number(digits.slice(2, 4));
        if (tzMinute > 59) return null;
        offsetMinutes = sign * (tzHour * 60 + tzMinute);
      }
    }
    parts = {
      year: Number(y), month: Number(m), day: Number(d),
      hour: Number(hh), minute: Number(mm), second: Number(ss),
      offsetMinutes,
    };
  }
  const ms = dateTimePartsToMs(parts);
  if (ms === null) return null;
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

/**
 * Stored schedule values are UTC "YYYY-MM-DD HH:MM:SS" (naive = UTC, the
 * SQLite datetime('now') convention). ISO values with an explicit
 * timezone are honoured as written; invalid calendar dates are never
 * "future" (no silent 31/02 -> 03/03 rollover).
 */
export function isFutureDateTime(value: string | null | undefined): boolean {
  if (!value) return false;
  const raw = String(value).trim();
  const iso = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i
  );
  if (!iso) return false;
  const [, y, m, d, hh = '0', mm = '0', ss = '0', tz] = iso;
  let offsetMinutes = 0;
  if (tz && !/^z$/i.test(tz)) {
    const sign = tz.startsWith('-') ? -1 : 1;
    const digits = tz.slice(1).replace(':', '');
    if (Number(digits.slice(2, 4)) > 59) return false;
    offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
  }
  const ms = dateTimePartsToMs({
    year: Number(y), month: Number(m), day: Number(d),
    hour: Number(hh), minute: Number(mm), second: Number(ss),
    offsetMinutes,
  });
  return ms !== null && ms > Date.now();
}

/**
 * Validate a schedule the author actually typed. Empty input means "no
 * schedule" (null); a non-empty value that is malformed or not in the
 * future is a hard error instead of being silently dropped, which used
 * to publish immediately or strand the story/chapter as a forever-draft
 * while the UI reported success. Returns the stored UTC value.
 */
export function requireFutureScheduledPublishAt(
  raw: unknown,
  label = 'Lịch đăng'
): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  const normalized = normalizeDateTimeInput(value);
  if (!normalized) {
    throw new Error(
      `${label} không hợp lệ: "${value.slice(0, 40)}". Hãy nhập theo định dạng ngày/tháng/năm giờ:phút (ví dụ 31/12/2026 20:30) với ngày có thật, hoặc để trống nếu muốn đăng ngay/lưu nháp.`
    );
  }
  if (!isFutureDateTime(normalized)) {
    throw new Error(
      `${label} phải ở tương lai (giờ Việt Nam). Thời điểm đã nhập đã qua; hãy chọn thời điểm khác hoặc để trống nếu muốn đăng ngay/lưu nháp.`
    );
  }
  return normalized;
}
