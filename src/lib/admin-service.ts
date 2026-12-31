import type { ChapterRow, Env, SessionUser, UserRole } from '../types';
import { normalizeSearchText, scoreSearchFields, searchTokens } from './search-text';
import { invalidateStoryEpubCache, recalculateStoryStats } from './novel-service';
import { slugify } from './markdown';
import { resolveFeedbackTicket } from './support-service';
import { ensureDot5Schema } from './dot5-schema';
import {
  computePackIndex,
  hydrateChapterContent,
  pickBestWriteShard,
  rebuildChapterPack,
  writeChapterContentToShard,
} from './shard-service';
import { purgeStoryPublicArtifacts } from './studio-service';

export type AdminActor = Pick<SessionUser, 'id' | 'email' | 'display_name' | 'role'>;

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function clampPage(raw: unknown, fallback = 1): number {
  const n = Math.floor(Number(raw) || fallback);
  return Math.min(100000, Math.max(1, n));
}

export function clampPageSize(raw: unknown, fallback = 25): number {
  const n = Math.floor(Number(raw) || fallback);
  return Math.min(100, Math.max(5, n));
}

export function paginate<T>(items: T[], pageRaw: unknown, pageSizeRaw: unknown): PageResult<T> {
  const pageSize = clampPageSize(pageSizeRaw);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(clampPage(pageRaw), totalPages);
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total,
    page,
    pageSize,
    totalPages,
  };
}

export function parseIdList(raw: unknown, limit = 100): string[] {
  const values = Array.isArray(raw) ? raw : String(raw || '').split(',');
  return Array.from(new Set(values.map((v) => String(v).trim()).filter(Boolean))).slice(0, limit);
}

export function csvEscape(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Chống CSV/formula injection khi mở bằng spreadsheet.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function rowsToCsv(rows: Array<Record<string, unknown>>, columns: string[]): string {
  return [
    columns.map(csvEscape).join(','),
    ...rows.map((row) => columns.map((col) => csvEscape(row[col])).join(',')),
  ].join('\r\n');
}

function safeJson(value: unknown): string {
  if (value === undefined) return '';
  try {
    return JSON.stringify(value).slice(0, 4000);
  } catch {
    return String(value).slice(0, 1000);
  }
}

// Vietnamese letters that normalizeSearchText folds onto one ASCII base.
// A GLOB character class per letter lets SQL match "ban quyen" against
// "bản quyền" (and any case) without a normalized column, so search can
// filter in SQL before LIMIT instead of after fetching a candidate cap.
const SEARCH_LETTER_VARIANTS: Record<string, string> = {
  a: 'aàáảãạăằắẳẵặâầấẩẫậ',
  e: 'eèéẻẽẹêềếểễệ',
  i: 'iìíỉĩị',
  o: 'oòóỏõọôồốổỗộơờớởỡợ',
  u: 'uùúủũụưừứửữự',
  y: 'yỳýỷỹỵ',
  d: 'dđ',
};

function searchGlobBody(token: string): string {
  let pattern = '';
  for (const ch of token) {
    const variants = SEARCH_LETTER_VARIANTS[ch];
    if (variants) {
      pattern += `[${variants}${variants.toUpperCase()}]`;
    } else if (/[a-z]/.test(ch)) {
      pattern += `[${ch}${ch.toUpperCase()}]`;
    } else {
      pattern += ch;
    }
  }
  return pattern;
}

function searchGlobPattern(token: string): string {
  return `*${searchGlobBody(token)}*`;
}

/**
 * SQL pre-filter mirroring scoreSearchFields' token rule: every query
 * token must appear (diacritic/case-insensitively) in at least one of
 * the given columns. Callers keep the JS scoring pass for ranking; the
 * one-edit fuzzy match for long tokens is the only JS behaviour this
 * pre-filter does not reproduce.
 */
function sqlSearchCondition(
  columns: string[],
  query: string
): { sql: string; binds: string[] } | null {
  const tokens = searchTokens(query);
  if (!columns.length) return null;
  // A query with no searchable tokens (pure punctuation) matches nothing,
  // exactly like scoreSearchFields returning -1 for it.
  if (!tokens.length) return { sql: '1 = 0', binds: [] };
  const binds: string[] = [];
  const perToken = tokens.map((token) => {
    const pattern = searchGlobPattern(token);
    const alternatives = columns.map((column) => {
      binds.push(pattern);
      return `COALESCE(${column}, '') GLOB ?`;
    });
    return `(${alternatives.join(' OR ')})`;
  });
  return { sql: `(${perToken.join(' AND ')})`, binds };
}

export async function writeAdminAudit(
  db: D1Database,
  actor: AdminActor,
  input: {
    action: string;
    targetType: string;
    targetId: string;
    targetLabel?: string;
    before?: unknown;
    after?: unknown;
    reason?: string;
    result?: 'success' | 'failed' | 'partial';
    requestId?: string;
    details?: string;
  }
): Promise<void> {
  const target = `${input.targetType}:${input.targetId}${input.targetLabel ? ` ${input.targetLabel}` : ''}`.slice(0, 500);
  const details = (input.details || input.reason || '').slice(0, 1000);
  // One id across attempts: if the first insert actually landed but its
  // response was lost, the retry collides on the PK instead of writing
  // a duplicate audit row.
  const auditId = `aud-${crypto.randomUUID().slice(0, 12)}`;
  const insertFull = () =>
    db
      .prepare(
        `INSERT INTO audit_logs
         (id, actor_email, action, target, details, actor_id, actor_role, target_type, target_id,
          before_json, after_json, reason, result, request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        auditId,
        actor.email,
        input.action.slice(0, 120),
        target,
        details,
        actor.id,
        actor.role,
        input.targetType.slice(0, 80),
        input.targetId.slice(0, 200),
        safeJson(input.before),
        safeJson(input.after),
        String(input.reason || '').slice(0, 1000),
        input.result || 'success',
        String(input.requestId || '').slice(0, 120)
      )
      .run();
  const describe = (err: unknown) => (err instanceof Error ? err.message : String(err));
  try {
    await insertFull();
    return;
  } catch (firstError) {
    console.warn(
      `[admin-audit] write failed for ${input.action} ${target}, retrying once: ${describe(firstError)}`
    );
  }
  try {
    await insertFull();
    return;
  } catch (secondError) {
    console.warn(
      `[admin-audit] retry failed for ${input.action} ${target}: ${describe(secondError)}`
    );
  }
  try {
    // Tương thích khi code chạy trước migration 0027 trong môi trường cũ.
    await db
      .prepare('INSERT INTO audit_logs (id, actor_email, action, target, details) VALUES (?, ?, ?, ?, ?)')
      .bind(auditId, actor.email, input.action.slice(0, 120), target, details)
      .run();
  } catch (legacyError) {
    // Audit must never take the admin action down with it, but the loss
    // is logged loudly instead of swallowed silently.
    console.error(
      `[admin-audit] AUDIT LOST for ${input.action} ${target} by ${actor.email}: ${describe(legacyError)}`
    );
  }
}

export interface AuditFilters {
  q?: string;
  action?: string;
  actorId?: string;
  targetType?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export async function listAdminAuditLogs(db: D1Database, filters: AuditFilters = {}) {
  // Search and pagination happen in SQL: previously the newest 2000 rows
  // were fetched and only then filtered, so older matches were invisible
  // and `total` silently capped at 2000.
  const pageSize = clampPageSize(filters.pageSize);
  const requestedPage = clampPage(filters.page);
  const q = String(filters.q || '').trim();

  const runQuery = async (legacy: boolean) => {
    const where: string[] = [];
    const binds: unknown[] = [];
    if (filters.action) { where.push('a.action = ?'); binds.push(filters.action); }
    if (!legacy && filters.actorId) { where.push('a.actor_id = ?'); binds.push(filters.actorId); }
    if (!legacy && filters.targetType) { where.push('a.target_type = ?'); binds.push(filters.targetType); }
    if (filters.from) { where.push('date(a.created_at) >= date(?)'); binds.push(filters.from); }
    if (filters.to) { where.push('date(a.created_at) <= date(?)'); binds.push(filters.to); }
    if (q) {
      const search = sqlSearchCondition(
        legacy
          ? ['a.action', 'a.target', 'a.details']
          : ['u.display_name', 'a.action', 'a.target', 'a.details', 'a.reason'],
        q
      );
      if (search) { where.push(search.sql); binds.push(...search.binds); }
    }
    const from = legacy
      ? 'FROM audit_logs a'
      : 'FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id';
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = await db
      .prepare(`SELECT COUNT(*) AS cnt ${from} ${whereSql}`)
      .bind(...binds)
      .first<{ cnt: number }>();
    const total = Number(countRow?.cnt || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const select = legacy
      ? `SELECT a.id, NULL AS actor_id, 'Quản trị viên' AS actor_name, '' AS actor_role,
                a.action, a.target, '' AS target_type, '' AS target_id, a.details,
                '' AS before_json, '' AS after_json, '' AS reason, 'success' AS result, a.created_at`
      : `SELECT a.id, a.actor_id, COALESCE(u.display_name, 'Quản trị viên') AS actor_name,
                COALESCE(a.actor_role, u.role, '') AS actor_role, a.action, a.target,
                COALESCE(a.target_type, '') AS target_type, COALESCE(a.target_id, '') AS target_id,
                a.details, COALESCE(a.before_json, '') AS before_json,
                COALESCE(a.after_json, '') AS after_json, COALESCE(a.reason, '') AS reason,
                COALESCE(a.result, 'success') AS result, a.created_at`;
    const res = await db
      .prepare(
        `${select} ${from} ${whereSql}
         ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`
      )
      .bind(...binds, pageSize, (page - 1) * pageSize)
      .all<Record<string, unknown>>();
    return { items: res.results || [], total, page, pageSize, totalPages };
  };

  try {
    return await runQuery(false);
  } catch {
    // Pre-migration-0027 audit_logs shape.
    return runQuery(true);
  }
}

export type ModerationType =
  | 'report'
  | 'dmca'
  | 'chapter_error'
  | 'feedback'
  | 'comment'
  | 'story'
  | 'chapter';

export interface ModerationItem {
  key: string;
  source: 'report' | 'feedback' | 'comment' | 'story' | 'chapter';
  id: string;
  type: ModerationType;
  status: string;
  priority: number;
  title: string;
  body: string;
  reporter_id: string | null;
  reporter_name: string;
  story_id: string | null;
  story_slug: string | null;
  story_title: string | null;
  chapter_id: string | null;
  chapter_number: number | null;
  chapter_title: string | null;
  paragraph_index: number | null;
  target_type: string;
  target_id: string;
  admin_note: string;
  error_type?: string;
  severity?: string;
  paragraph_id?: string | null;
  paragraph_excerpt?: string;
  suggested_fix?: string;
  attachment_name?: string;
  duplicate_count?: number;
  created_at: string;
  updated_at: string;
  history?: Array<Record<string, unknown>>;
  notes?: Array<Record<string, unknown>>;
}

export interface ModerationFilters {
  type?: string;
  status?: string;
  q?: string;
  reporter?: string;
  story?: string;
  from?: string;
  to?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

function isDmcaText(value: string): boolean {
  const n = normalizeSearchText(value);
  return n.includes('dmca') || n.includes('ban quyen') || n.includes('copyright');
}

async function fetchModerationCandidates(
  db: D1Database,
  filters: ModerationFilters = {}
): Promise<ModerationItem[]> {
  await ensureDot5Schema(db);
  const items: ModerationItem[] = [];
  // Every filter is pushed into SQL before the per-source LIMIT 1000.
  // Previously each source fetched its newest 1000 rows unfiltered and
  // type/status/search filtering happened afterwards, so a matching
  // older item was invisible whenever a source had >1000 newer rows.
  // listModerationQueue still re-applies the exact JS semantics on the
  // (now pre-filtered) candidates.
  const type = String(filters.type || 'all');
  const status = String(filters.status || 'open');
  const q = String(filters.q || '').trim();

  interface WhereBuilder {
    add(sql: string, binds?: unknown[]): void;
    sql(): string;
    binds: unknown[];
  }
  const makeWhere = (): WhereBuilder => {
    const parts: string[] = [];
    const binds: unknown[] = [];
    return {
      binds,
      add(sql, extra = []) {
        parts.push(sql);
        binds.push(...extra);
      },
      sql: () => (parts.length ? `WHERE ${parts.join(' AND ')}` : ''),
    };
  };
  const dmcaCondition = (columns: string[]): { sql: string; binds: string[] } => {
    // "bản quyền" with a 1-3 char separator (space, " - ", double space):
    // normalizeSearchText folds all of those to the phrase 'ban quyen'.
    const phrases = [1, 2, 3].map(
      (sep) => `*${searchGlobBody('ban')}${'?'.repeat(sep)}${searchGlobBody('quyen')}*`
    );
    const binds: string[] = [];
    const alternatives = columns.map((column) => {
      binds.push(...phrases);
      const globs = phrases.map(() => `COALESCE(${column}, '') GLOB ?`).join(' OR ');
      return `(LOWER(COALESCE(${column}, '')) LIKE '%dmca%' OR LOWER(COALESCE(${column}, '')) LIKE '%copyright%' OR ${globs})`;
    });
    return { sql: `(${alternatives.join(' OR ')})`, binds };
  };
  const addCommon = (
    where: WhereBuilder,
    config: {
      createdAt: string;
      reporterColumns: string[];
      storyColumns: string[];
      searchColumns: string[];
      fixedSearchText: string;
    }
  ) => {
    if (filters.from) where.add(`date(${config.createdAt}) >= date(?)`, [filters.from]);
    if (filters.to) where.add(`date(${config.createdAt}) <= date(?)`, [filters.to]);
    if (filters.reporter) {
      const search = sqlSearchCondition(config.reporterColumns, filters.reporter);
      if (search) where.add(search.sql, search.binds);
    }
    if (filters.story) {
      const search = sqlSearchCondition(config.storyColumns, filters.story);
      if (search) where.add(search.sql, search.binds);
    }
    // If the query already matches the item's fixed title/body text,
    // every row of this source is a JS match, so SQL must not narrow it.
    if (q && scoreSearchFields(q, [{ text: config.fixedSearchText, weight: 1 }]) < 0) {
      const search = sqlSearchCondition(config.searchColumns, q);
      if (search) where.add(search.sql, search.binds);
    }
  };
  const addTicketStatus = (where: WhereBuilder, column: string) => {
    if (status === 'open') where.add(`${column} = 'open'`);
    else if (status !== 'all') where.add(`${column} = ?`, [status]);
  };
  const derivedVisibilityStatus = (alias: string) =>
    `(CASE WHEN COALESCE(${alias}.moderation_status, 'visible') = 'deleted' THEN 'deleted' ` +
    `WHEN ${alias}.is_published = 0 THEN 'pending' ` +
    `ELSE COALESCE(${alias}.moderation_status, 'visible') END)`;

  const reportWhere = makeWhere();
  if (!['all', 'report', 'dmca'].includes(type)) reportWhere.add('1 = 0');
  if (type === 'dmca' || type === 'report') {
    const dmca = dmcaCondition(['r.reason', 'r.target_type']);
    reportWhere.add(type === 'dmca' ? dmca.sql : `NOT ${dmca.sql}`, dmca.binds);
  }
  addTicketStatus(reportWhere, 'r.status');
  addCommon(reportWhere, {
    createdAt: 'r.created_at',
    reporterColumns: ['u.display_name', 'r.reporter_id'],
    storyColumns: ['s.title', 's.slug', 's.id'],
    searchColumns: ['r.reason', 'c.body', 'u.display_name', 's.title', 'ch.title', 'r.target_id', 'r.target_type'],
    fixedSearchText: 'Khiếu nại bản quyền DMCA Báo cáo',
  });

  const feedbackWhere = makeWhere();
  if (!['all', 'dmca', 'feedback', 'chapter_error'].includes(type)) feedbackWhere.add('1 = 0');
  if (type === 'dmca' || type === 'feedback' || type === 'chapter_error') {
    const dmca = dmcaCondition(['f.category', 'f.body']);
    const chapterError = `((f.chapter_id IS NOT NULL AND f.chapter_id != '') OR f.ticket_type = 'chapter')`;
    if (type === 'dmca') feedbackWhere.add(dmca.sql, dmca.binds);
    else if (type === 'chapter_error') feedbackWhere.add(`${chapterError} AND NOT ${dmca.sql}`, dmca.binds);
    else feedbackWhere.add(`NOT ${chapterError} AND NOT ${dmca.sql}`, dmca.binds);
  }
  addTicketStatus(feedbackWhere, 'f.status');
  addCommon(feedbackWhere, {
    createdAt: 'f.created_at',
    reporterColumns: ['u.display_name', 'f.reporter_name', 'f.reporter_user_id'],
    storyColumns: ['f.story_title', 'f.story_slug', 'f.story_id'],
    searchColumns: ['f.category', 'f.body', 'f.paragraph_excerpt', 'f.suggested_fix', 'u.display_name', 'f.reporter_name', 'f.story_title', 'f.chapter_id', 'f.id'],
    fixedSearchText: '',
  });

  const commentWhere = makeWhere();
  if (!['all', 'comment'].includes(type)) commentWhere.add('1 = 0');
  commentWhere.add(`(COALESCE(c.moderation_status, 'visible') != 'visible' OR c.is_deleted = 1)`);
  const commentStatus =
    `(CASE WHEN COALESCE(c.moderation_status, '') != '' THEN c.moderation_status ` +
    `WHEN c.is_deleted = 1 THEN 'deleted' ELSE 'pending' END)`;
  if (status === 'open') commentWhere.add(`${commentStatus} = 'pending'`);
  else if (status !== 'all') commentWhere.add(`${commentStatus} = ?`, [status]);
  addCommon(commentWhere, {
    createdAt: 'c.created_at',
    reporterColumns: ['u.display_name', 'c.user_id'],
    storyColumns: ['s.title', 's.slug', 'c.story_id'],
    searchColumns: ['c.body', 'u.display_name', 's.title', 'ch.title', 'c.id'],
    fixedSearchText: 'Bình luận đoạn đang ẩn chờ duyệt',
  });

  const storyWhere = makeWhere();
  // With status=open and no explicit type, draft stories are not queue
  // items at all (see listModerationQueue), so don't fetch them.
  if (!['all', 'story'].includes(type) || (status === 'open' && type !== 'story')) {
    storyWhere.add('1 = 0');
  }
  storyWhere.add(`(s.is_published = 0 OR COALESCE(s.moderation_status, 'visible') != 'visible')`);
  if (status === 'open') storyWhere.add(`${derivedVisibilityStatus('s')} = 'pending'`);
  else if (status !== 'all') storyWhere.add(`${derivedVisibilityStatus('s')} = ?`, [status]);
  addCommon(storyWhere, {
    createdAt: 's.created_at',
    reporterColumns: ['p.name', 'u.display_name', 's.author_id'],
    storyColumns: ['s.title', 's.slug', 's.id'],
    searchColumns: ['s.title', 's.summary', 's.slug', 'p.name', 'u.display_name', 's.id'],
    fixedSearchText: 'Truyện nháp đang ẩn',
  });

  const chapterWhere = makeWhere();
  if (!['all', 'chapter'].includes(type) || (status === 'open' && type !== 'chapter')) {
    chapterWhere.add('1 = 0');
  }
  chapterWhere.add(`(ch.is_published = 0 OR COALESCE(ch.moderation_status, 'visible') != 'visible')`);
  if (status === 'open') chapterWhere.add(`${derivedVisibilityStatus('ch')} = 'pending'`);
  else if (status !== 'all') chapterWhere.add(`${derivedVisibilityStatus('ch')} = ?`, [status]);
  addCommon(chapterWhere, {
    createdAt: 'ch.created_at',
    reporterColumns: ['p.name', 'u.display_name', 's.author_id'],
    storyColumns: ['s.title', 's.slug', 'ch.story_id'],
    searchColumns: ['ch.title', 'CAST(ch.chapter_number AS TEXT)', 's.title', 'p.name', 'u.display_name', 'ch.id'],
    fixedSearchText: 'Chương nháp đang ẩn chờ kiểm tra',
  });

  const [reports, feedback, comments, stories, chapters] = await Promise.all([
    db.prepare(
      `SELECT r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.status,
              COALESCE(r.priority, 50) AS priority, COALESCE(r.admin_note, '') AS admin_note,
              r.created_at, COALESCE(r.updated_at, r.created_at) AS updated_at,
              COALESCE(u.display_name, 'Ẩn danh') AS reporter_name,
              s.id AS story_id, s.slug AS story_slug, s.title AS story_title,
              ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title,
              c.paragraph_index, c.body AS comment_body
       FROM reports r
       LEFT JOIN users u ON u.id = r.reporter_id
       LEFT JOIN comments c ON r.target_type = 'comment' AND c.id = r.target_id
       LEFT JOIN stories s ON s.id = CASE WHEN r.target_type = 'story' THEN r.target_id ELSE c.story_id END
       LEFT JOIN chapters ch ON ch.id = CASE WHEN r.target_type = 'chapter' THEN r.target_id ELSE c.chapter_id END
       ${reportWhere.sql()}
       ORDER BY r.created_at DESC LIMIT 1000`
    ).bind(...reportWhere.binds).all<any>().catch(() => ({ results: [] as any[] })),
    db.prepare(
      `SELECT f.*, COALESCE(u.display_name, f.reporter_name, 'Độc giả') AS reporter_display
       FROM feedback_tickets f
       LEFT JOIN users u ON u.id = f.reporter_user_id
       ${feedbackWhere.sql()}
       ORDER BY f.created_at DESC LIMIT 1000`
    ).bind(...feedbackWhere.binds).all<any>().catch(() => ({ results: [] as any[] })),
    db.prepare(
      `SELECT c.id, c.story_id, c.chapter_id, c.paragraph_index, c.user_id, c.body,
              c.is_deleted, COALESCE(c.moderation_status, CASE WHEN c.is_deleted = 1 THEN 'deleted' ELSE 'visible' END) AS moderation_status,
              c.created_at, u.display_name AS reporter_name,
              s.slug AS story_slug, s.title AS story_title,
              ch.chapter_number, ch.title AS chapter_title
       FROM comments c
       JOIN users u ON u.id = c.user_id
       JOIN stories s ON s.id = c.story_id
       LEFT JOIN chapters ch ON ch.id = c.chapter_id
       ${commentWhere.sql()}
       ORDER BY c.created_at DESC LIMIT 1000`
    ).bind(...commentWhere.binds).all<any>().catch(() => ({ results: [] as any[] })),
    db.prepare(
      `SELECT s.id, s.slug, s.title, s.summary, s.is_published,
              COALESCE(s.moderation_status, 'visible') AS moderation_status,
              s.author_id, s.created_at, s.updated_at,
              COALESCE(p.name, u.display_name) AS reporter_name
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       ${storyWhere.sql()}
       ORDER BY s.updated_at DESC LIMIT 1000`
    ).bind(...storyWhere.binds).all<any>().catch(() => ({ results: [] as any[] })),
    db.prepare(
      `SELECT ch.id, ch.story_id, ch.chapter_number, ch.title, ch.is_published,
              COALESCE(ch.moderation_status, 'visible') AS moderation_status,
              ch.created_at, ch.updated_at, s.slug AS story_slug, s.title AS story_title,
              s.author_id, COALESCE(p.name, u.display_name) AS reporter_name
       FROM chapters ch
       JOIN stories s ON s.id = ch.story_id
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       ${chapterWhere.sql()}
       ORDER BY ch.updated_at DESC LIMIT 1000`
    ).bind(...chapterWhere.binds).all<any>().catch(() => ({ results: [] as any[] })),
  ]);

  for (const r of reports.results || []) {
    const dmca = isDmcaText(`${r.reason} ${r.target_type}`);
    items.push({
      key: `report:${r.id}`, source: 'report', id: r.id, type: dmca ? 'dmca' : 'report',
      status: r.status, priority: dmca ? Math.max(100, Number(r.priority || 0)) : Number(r.priority || 80),
      title: dmca ? 'Khiếu nại bản quyền / DMCA' : `Báo cáo ${r.target_type}`,
      body: [r.reason, r.comment_body ? `Nội dung bị báo cáo: ${r.comment_body}` : ''].filter(Boolean).join('\n'),
      reporter_id: r.reporter_id || null, reporter_name: r.reporter_name,
      story_id: r.story_id || null, story_slug: r.story_slug || null, story_title: r.story_title || null,
      chapter_id: r.chapter_id || null, chapter_number: r.chapter_number ?? null,
      chapter_title: r.chapter_title || null, paragraph_index: r.paragraph_index ?? null,
      target_type: r.target_type, target_id: r.target_id, admin_note: r.admin_note || '',
      created_at: r.created_at, updated_at: r.updated_at,
    });
  }
  for (const f of feedback.results || []) {
    const dmca = isDmcaText(`${f.category} ${f.body}`);
    const chapterError = Boolean(f.chapter_id || f.ticket_type === 'chapter');
    items.push({
      key: `feedback:${f.id}`, source: 'feedback', id: f.id,
      type: dmca ? 'dmca' : chapterError ? 'chapter_error' : 'feedback',
      status: f.status,
      priority: dmca ? 100 : f.severity === 'critical' ? 95 : f.severity === 'high' ? 85 : chapterError ? 70 + Math.min(10, f.duplicate_count || 0) : 50,
      title: f.category || (chapterError ? 'Báo lỗi chương' : 'Góp ý / hỗ trợ'),
      body: [f.body || '', f.paragraph_excerpt ? `Đoạn: ${f.paragraph_excerpt}` : '', f.suggested_fix ? `Đề xuất sửa: ${f.suggested_fix}` : ''].filter(Boolean).join('\n\n'),
      reporter_id: f.reporter_user_id || null,
      reporter_name: f.reporter_display || f.reporter_name || 'Độc giả',
      story_id: f.story_id || null, story_slug: f.story_slug || null, story_title: f.story_title || null,
      chapter_id: f.chapter_id || null, chapter_number: f.chapter_number ?? null,
      chapter_title: f.chapter_title || null, paragraph_index: f.paragraph_index ?? null, paragraph_id: f.paragraph_id || null, paragraph_excerpt: f.paragraph_excerpt || '', suggested_fix: f.suggested_fix || '', error_type: f.error_type || '', severity: f.severity || 'normal', attachment_name: f.attachment_name || '', duplicate_count: f.duplicate_count || 0,
      target_type: chapterError ? 'chapter' : 'feedback', target_id: f.chapter_id || f.id,
      admin_note: f.admin_note || '', created_at: f.created_at, updated_at: f.updated_at || f.created_at,
    });
  }
  for (const c of comments.results || []) {
    items.push({
      key: `comment:${c.id}`, source: 'comment', id: c.id, type: 'comment',
      status: c.moderation_status || (c.is_deleted ? 'deleted' : 'pending'), priority: 60,
      title: c.paragraph_index !== null && c.paragraph_index !== undefined ? 'Bình luận đoạn đang ẩn/chờ duyệt' : 'Bình luận đang ẩn/chờ duyệt',
      body: c.body || '', reporter_id: c.user_id, reporter_name: c.reporter_name,
      story_id: c.story_id, story_slug: c.story_slug, story_title: c.story_title,
      chapter_id: c.chapter_id || null, chapter_number: c.chapter_number ?? null,
      chapter_title: c.chapter_title || null, paragraph_index: c.paragraph_index ?? null,
      target_type: 'comment', target_id: c.id, admin_note: '',
      created_at: c.created_at, updated_at: c.created_at,
    });
  }
  for (const s of stories.results || []) {
    items.push({
      key: `story:${s.id}`, source: 'story', id: s.id, type: 'story',
      status: s.moderation_status === 'deleted' ? 'deleted' : s.is_published ? s.moderation_status : 'pending',
      priority: 20, title: 'Truyện nháp/đang ẩn', body: s.summary || '',
      reporter_id: s.author_id, reporter_name: s.reporter_name,
      story_id: s.id, story_slug: s.slug, story_title: s.title,
      chapter_id: null, chapter_number: null, chapter_title: null, paragraph_index: null,
      target_type: 'story', target_id: s.id, admin_note: '',
      created_at: s.created_at, updated_at: s.updated_at,
    });
  }
  for (const ch of chapters.results || []) {
    items.push({
      key: `chapter:${ch.id}`, source: 'chapter', id: ch.id, type: 'chapter',
      status: ch.moderation_status === 'deleted' ? 'deleted' : ch.is_published ? ch.moderation_status : 'pending',
      priority: 20, title: ch.title ? `Chương ${ch.chapter_number}: ${ch.title}` : `Chương ${ch.chapter_number}`, body: 'Chương nháp/đang ẩn chờ kiểm tra.',
      reporter_id: ch.author_id, reporter_name: ch.reporter_name,
      story_id: ch.story_id, story_slug: ch.story_slug, story_title: ch.story_title,
      chapter_id: ch.id, chapter_number: ch.chapter_number, chapter_title: ch.title,
      paragraph_index: null, target_type: 'chapter', target_id: ch.id, admin_note: '',
      created_at: ch.created_at, updated_at: ch.updated_at,
    });
  }
  return items;
}

export async function listModerationQueue(db: D1Database, filters: ModerationFilters = {}) {
  let items = await fetchModerationCandidates(db, filters);
  const type = String(filters.type || 'all');
  const status = String(filters.status || 'open');
  if (type !== 'all') items = items.filter((i) => i.type === type);
  if (status === 'open') {
    items = items.filter((i) =>
      i.status === 'open' ||
      (i.source === 'comment' && i.status === 'pending') ||
      ((type === 'story' || type === 'chapter') && i.status === 'pending')
    );
  } else if (status !== 'all') {
    items = items.filter((i) => i.status === status);
  }
  if (filters.from) items = items.filter((i) => String(i.created_at).slice(0, 10) >= filters.from!);
  if (filters.to) items = items.filter((i) => String(i.created_at).slice(0, 10) <= filters.to!);
  if (filters.reporter) {
    const q = filters.reporter;
    items = items.filter((i) => scoreSearchFields(q, [{ text: i.reporter_name, weight: 8 }, { text: i.reporter_id, weight: 4 }]) >= 0);
  }
  if (filters.story) {
    const q = filters.story;
    items = items.filter((i) => scoreSearchFields(q, [
      { text: i.story_title, weight: 10 }, { text: i.story_slug, weight: 8 }, { text: i.story_id, weight: 4 },
    ]) >= 0);
  }
  const q = String(filters.q || '').trim();
  if (q) {
    items = items
      .map((item) => ({
        item,
        score: scoreSearchFields(q, [
          { text: item.title, weight: 10 }, { text: item.body, weight: 6 },
          { text: item.reporter_name, weight: 6 }, { text: item.story_title, weight: 8 },
          { text: item.chapter_title, weight: 6 }, { text: item.target_id, weight: 3 },
        ]),
      }))
      .filter((x) => x.score >= 0)
      .map((x) => x.item);
  }
  const sort = String(filters.sort || 'priority');
  items.sort((a, b) => {
    if (sort === 'oldest') return String(a.created_at).localeCompare(String(b.created_at));
    if (sort === 'newest') return String(b.created_at).localeCompare(String(a.created_at));
    return b.priority - a.priority || String(a.created_at).localeCompare(String(b.created_at));
  });
  const page = paginate(items, filters.page, filters.pageSize);
  // Gắn ghi chú + lịch sử audit cho trang hiện tại.
  for (const item of page.items) {
    const [notes, history] = await Promise.all([
      db.prepare(
        `SELECT n.id, n.note, n.created_at, COALESCE(u.display_name, 'Quản trị viên') AS author_name
         FROM moderation_notes n LEFT JOIN users u ON u.id = n.author_id
         WHERE n.item_type = ? AND n.item_id = ? ORDER BY n.created_at DESC LIMIT 10`
      ).bind(item.source, item.id).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] })),
      db.prepare(
        `SELECT a.id, a.action, a.details, COALESCE(a.reason, '') AS reason,
                COALESCE(a.result, 'success') AS result, a.created_at,
                COALESCE(u.display_name, 'Quản trị viên') AS actor_name
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
         WHERE a.target_type = ? AND a.target_id = ?
         ORDER BY a.created_at DESC LIMIT 10`
      ).bind(item.source, item.id).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] })),
    ]);
    item.notes = notes.results || [];
    item.history = history.results || [];
  }
  return page;
}

export type ModerationAction =
  | 'approve' | 'restore' | 'hide' | 'soft_delete' | 'resolve' | 'dismiss' | 'reopen' | 'note';

async function setChapterVisibilitySafely(
  db: D1Database,
  chapterId: string,
  visible: boolean,
  deleted: boolean,
  affectedPacks?: Map<string, { storyId: string; packIndex: number }>,
  env?: Env
) {
  const full = await db.prepare('SELECT * FROM chapters WHERE id = ?').bind(chapterId).first<ChapterRow & { moderation_status?: string }>();
  if (!full) throw new Error('Không tìm thấy chương.');
  const before = {
    id: full.id,
    story_id: full.story_id,
    chapter_number: full.chapter_number,
    title: full.title,
    is_published: full.is_published,
    moderation_status: full.moderation_status || 'visible',
  };

  let nextContentMd = full.content_md || '';
  let nextContentShard = Number(full.content_shard || 0);
  let nextPackShard = Number(full.pack_shard || 0);

  // When hiding or soft-deleting a packed chapter, hydrate its text from the pack first
  // so rebuilding the public pack removes it from public CDN without losing its text!
  if (!visible && nextPackShard >= 1 && nextContentShard < 1 && !nextContentMd && env) {
    const hydrated = await hydrateChapterContent(env, { ...full }).catch(() => full);
    const preservedMd = hydrated?.content_md || '';
    if (preservedMd) {
      if (env.PRIVATE_BUCKET || env.MEDIA_BUCKET) {
        const writtenR2 = await writeChapterContentToShard(env, {
          shardId: 0,
          chapterId: full.id,
          storyId: full.story_id,
          contentMd: preservedMd,
          isNew: true,
        }).catch(() => ({ ok: false }));
        if (!writtenR2.ok) {
          nextContentMd = preservedMd;
        }
      } else {
        const targetShard = await pickBestWriteShard(env).catch(() => 0);
        if (targetShard >= 1) {
          const written = await writeChapterContentToShard(env, {
            shardId: targetShard,
            chapterId: full.id,
            storyId: full.story_id,
            contentMd: preservedMd,
            isNew: true,
          }).catch(() => ({ ok: false }));
          if (written.ok) {
            nextContentShard = targetShard;
            nextContentMd = '';
          } else {
            nextContentMd = preservedMd;
          }
        } else {
          nextContentMd = preservedMd;
        }
      }
      nextPackShard = 0;
    }
  } else if (!visible && (nextContentMd || nextContentShard >= 1)) {
    nextPackShard = 0;
  }

  const nextModStatus = visible ? 'visible' : deleted ? 'deleted' : 'hidden';
  const hasShardCols = 'pack_shard' in full && 'content_md' in full && 'content_shard' in full;
  if (hasShardCols) {
    await db
      .prepare(
        `UPDATE chapters
         SET is_published = ?,
             moderation_status = ?,
             content_md = ?,
             content_shard = ?,
             pack_shard = ?,
             deleted_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(visible ? 1 : 0, nextModStatus, nextContentMd, nextContentShard, nextPackShard, deleted ? 1 : 0, chapterId)
      .run();
  } else {
    await db
      .prepare(
        `UPDATE chapters
         SET is_published = ?,
             moderation_status = ?,
             deleted_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(visible ? 1 : 0, nextModStatus, deleted ? 1 : 0, chapterId)
      .run();
  }

  if (full.story_id) {
    await recalculateStoryStats(db, full.story_id).catch(() => {});
    if (affectedPacks && env) {
      const packIndex = computePackIndex(Number(full.chapter_number || 1));
      affectedPacks.set(`${full.story_id}:${packIndex}`, { storyId: full.story_id, packIndex });
    }
  }
  return {
    before,
    after: { is_published: visible ? 1 : 0, moderation_status: nextModStatus },
  };
}

async function flushAffectedChapterPacks(
  env: Env | undefined,
  affectedPacks: Map<string, { storyId: string; packIndex: number }>
) {
  if (!env || affectedPacks.size === 0) return;
  const touchedStories = new Set<string>();
  for (const { storyId, packIndex } of affectedPacks.values()) {
    touchedStories.add(storyId);
    await rebuildChapterPack(env, storyId, packIndex, { purgePlainAfterPack: true }).catch(() => {});
  }
  for (const storyId of touchedStories) {
    await invalidateStoryEpubCache(env, storyId).catch(() => {});
  }
}

async function setTargetVisibility(
  db: D1Database,
  targetType: string,
  targetId: string,
  action: ModerationAction,
  affectedPacks?: Map<string, { storyId: string; packIndex: number }>,
  env?: Env
): Promise<Record<string, unknown>> {
  const visible = action === 'approve' || action === 'restore';
  const deleted = action === 'soft_delete';
  if (targetType === 'comment') {
    const before = await db.prepare('SELECT id, story_id, is_deleted, moderation_status FROM comments WHERE id = ?').bind(targetId).first<any>();
    if (!before) throw new Error('Không tìm thấy bình luận.');
    await db.prepare('UPDATE comments SET is_deleted = ?, moderation_status = ? WHERE id = ?')
      .bind(visible ? 0 : 1, visible ? 'visible' : deleted ? 'deleted' : 'hidden', targetId).run();
    if (before.story_id) await recalculateStoryStats(db, before.story_id).catch(() => {});
    return { before, after: { is_deleted: visible ? 0 : 1, moderation_status: visible ? 'visible' : deleted ? 'deleted' : 'hidden' } };
  }
  if (targetType === 'story') {
    const before = await db.prepare('SELECT id, is_published, moderation_status FROM stories WHERE id = ?').bind(targetId).first<any>();
    if (!before) throw new Error('Không tìm thấy truyện.');
    await db.prepare(
      `UPDATE stories SET is_published = ?, moderation_status = ?,
       deleted_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END, updated_at = datetime('now') WHERE id = ?`
    ).bind(visible ? 1 : 0, visible ? 'visible' : deleted ? 'deleted' : 'hidden', deleted ? 1 : 0, targetId).run();
    if (!visible && env) {
      // Hiding/soft-deleting a story must also pull its public R2 packs,
      // TOC and EPUB cache, or the CDN keeps serving every chapter.
      await purgeStoryPublicArtifacts(env, targetId).catch(() => {});
    }
    return { before, after: { is_published: visible ? 1 : 0, moderation_status: visible ? 'visible' : deleted ? 'deleted' : 'hidden' } };
  }
  if (targetType === 'chapter') {
    return setChapterVisibilitySafely(db, targetId, visible, deleted, affectedPacks, env);
  }
  return { before: null, after: { skipped: 'target không hỗ trợ ẩn/hiện trực tiếp' } };
}

export async function performModerationActions(
  db: D1Database,
  actor: AdminActor,
  input: { keys: string[]; action: ModerationAction; note?: string; reason?: string; requestId?: string },
  env?: Env
) {
  const keys = parseIdList(input.keys, 100);
  const results: Array<{ key: string; ok: boolean; message: string }> = [];
  const affectedPacks = new Map<string, { storyId: string; packIndex: number }>();
  for (const key of keys) {
    const [source, ...rest] = key.split(':');
    const id = rest.join(':');
    try {
      if (!source || !id) throw new Error('Mã mục kiểm duyệt không hợp lệ.');
      let before: unknown = null;
      let after: unknown = null;
      if (input.action === 'note') {
        const note = String(input.note || input.reason || '').trim().slice(0, 2000);
        if (!note) throw new Error('Thiếu nội dung ghi chú.');
        await db.prepare('INSERT INTO moderation_notes (id, item_type, item_id, author_id, note) VALUES (?, ?, ?, ?, ?)')
          .bind(`modn-${crypto.randomUUID().slice(0, 12)}`, source, id, actor.id, note).run();
        after = { note_added: true };
      } else if (source === 'report') {
        const row = await db.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy báo cáo.');
        before = { status: row.status, target_type: row.target_type, target_id: row.target_id };
        if (['hide', 'soft_delete', 'approve', 'restore'].includes(input.action)) {
          after = await setTargetVisibility(db, row.target_type, row.target_id, input.action, affectedPacks, env);
        }
        const nextStatus = input.action === 'reopen' ? 'open' : input.action === 'dismiss' ? 'dismissed' : 'resolved';
        await db.prepare(
          `UPDATE reports SET status = ?, admin_note = CASE WHEN ? != '' THEN ? ELSE admin_note END,
           resolved_by = ?, updated_at = datetime('now') WHERE id = ?`
        ).bind(nextStatus, String(input.note || '').trim(), String(input.note || '').trim(), actor.id, id).run();
        after = { ...((after && typeof after === 'object' ? after : {}) as Record<string, unknown>), status: nextStatus };
      } else if (source === 'feedback') {
        const row = await db.prepare('SELECT * FROM feedback_tickets WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy ticket.');
        before = { status: row.status, story_id: row.story_id, chapter_id: row.chapter_id };
        if (['hide', 'soft_delete', 'approve', 'restore'].includes(input.action)) {
          if (row.chapter_id) after = await setTargetVisibility(db, 'chapter', row.chapter_id, input.action, affectedPacks, env);
          else if (row.story_id) after = await setTargetVisibility(db, 'story', row.story_id, input.action, affectedPacks, env);
        }
        const nextStatus = input.action === 'reopen' ? 'open' : input.action === 'dismiss' ? 'dismissed' : 'resolved';
        await resolveFeedbackTicket(db, {
          id,
          status: nextStatus,
          resolvedBy: actor.display_name || actor.email || actor.id,
          actorUserId: actor.id,
          adminNote: String(input.note || '').trim() || undefined,
        });
        after = { ...((after && typeof after === 'object' ? after : {}) as Record<string, unknown>), status: nextStatus };
      } else if (source === 'comment' || source === 'story' || source === 'chapter') {
        if (['resolve', 'dismiss'].includes(input.action)) {
          after = { status: input.action === 'resolve' ? 'resolved' : 'dismissed', visibility_unchanged: true };
        } else if (input.action === 'reopen') {
          after = await setTargetVisibility(db, source, id, 'hide', affectedPacks, env);
        } else {
          after = await setTargetVisibility(db, source, id, input.action, affectedPacks, env);
        }
        before = (after as any)?.before ?? null;
      } else {
        throw new Error('Loại mục kiểm duyệt không hỗ trợ.');
      }
      await writeAdminAudit(db, actor, {
        action: `moderation.${input.action}`, targetType: source, targetId: id,
        before, after, reason: input.reason || input.note || '', result: 'success', requestId: input.requestId,
      });
      results.push({ key, ok: true, message: 'Đã xử lý.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Xử lý thất bại.';
      await writeAdminAudit(db, actor, {
        action: `moderation.${input.action}`, targetType: source || 'unknown', targetId: id || key,
        reason: input.reason || input.note || '', result: 'failed', requestId: input.requestId, details: message,
      }).catch(() => {});
      results.push({ key, ok: false, message });
    }
  }
  await flushAffectedChapterPacks(env, affectedPacks);
  return {
    results,
    success: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
  };
}

export type AdminEntity =
  | 'stories' | 'chapters' | 'users' | 'categories' | 'tags'
  | 'collections' | 'challenges' | 'news' | 'audit';

export interface AdminTableFilters {
  q?: string;
  status?: string;
  workType?: string;
  categoryId?: string;
  uploaderId?: string;
  storyId?: string;
  role?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  actorRole?: UserRole;
}

function sortRows<T extends Record<string, unknown>>(rows: T[], sort: string, allowed: Record<string, string>, fallback: string) {
  const key = allowed[sort] || fallback;
  const desc = sort.endsWith('_desc') || ['newest', 'views', 'chapters', 'usage'].includes(sort);
  return [...rows].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    const cmp = typeof av === 'number' && typeof bv === 'number'
      ? av - bv
      : String(av || '').localeCompare(String(bv || ''), 'vi');
    return desc ? -cmp : cmp;
  });
}

function filterBySearch<T extends Record<string, unknown>>(
  rows: T[],
  q: string,
  fields: Array<[string, number]>
): T[] {
  if (!q.trim()) return rows;
  return rows
    .map((row) => ({
      row,
      score: scoreSearchFields(q, fields.map(([key, weight]) => ({ text: String(row[key] || ''), weight }))),
    }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.row);
}

export function maskEmail(email: string): string {
  const [name, domain] = String(email || '').split('@');
  if (!name || !domain) return '';
  return `${name.slice(0, 2)}***@${domain}`;
}

export async function listAdminTable(db: D1Database, entity: AdminEntity, filters: AdminTableFilters = {}) {
  const q = String(filters.q || '').trim();
  let rows: Array<Record<string, unknown>> = [];
  if (entity === 'stories') {
    const res = await db.prepare(
      `SELECT s.id, s.slug, s.title, s.work_type, COALESCE(s.original_author, '') AS original_author,
              COALESCE(p.name, u.display_name) AS uploader_name, u.username AS uploader_username,
              s.author_id AS uploader_id, s.category_id, COALESCE(c.name, '') AS category_name,
              s.status, s.is_published, COALESCE(s.moderation_status, 'visible') AS moderation_status,
              s.is_featured, s.chapter_count, s.word_count, s.views, s.rating_avg,
              CASE WHEN s.cover_url IS NOT NULL AND s.cover_url != '' THEN 1 ELSE 0 END AS has_cover,
              s.created_at, s.updated_at, s.last_chapter_at
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       ORDER BY s.updated_at DESC LIMIT 2000`
    ).all<Record<string, unknown>>();
    rows = res.results || [];
    if (filters.status === 'published') rows = rows.filter((r) => Number(r.is_published) === 1);
    else if (filters.status === 'hidden') rows = rows.filter((r) => Number(r.is_published) === 0);
    else if (filters.status && filters.status !== 'all') rows = rows.filter((r) => r.status === filters.status);
    if (filters.workType && filters.workType !== 'all') rows = rows.filter((r) => r.work_type === filters.workType);
    if (filters.categoryId) rows = rows.filter((r) => r.category_id === filters.categoryId);
    if (filters.uploaderId) rows = rows.filter((r) => r.uploader_id === filters.uploaderId);
    rows = filterBySearch(rows, q, [['title', 10], ['slug', 8], ['original_author', 7], ['uploader_name', 7], ['category_name', 5]]);
    rows = sortRows(rows, String(filters.sort || 'newest'), {
      newest: 'updated_at', oldest: 'updated_at', title: 'title', views: 'views', chapters: 'chapter_count',
    }, 'updated_at');
  } else if (entity === 'chapters') {
    if (!filters.storyId) return paginate([], filters.page, filters.pageSize);
    const res = await db.prepare(
      `SELECT ch.id, ch.story_id, ch.chapter_number, ch.title, ch.is_published, ch.is_vip,
              CASE WHEN ch.password_hash IS NOT NULL AND ch.password_hash != '' THEN 1 ELSE 0 END AS has_password,
              COALESCE(ch.moderation_status, 'visible') AS moderation_status,
              ch.word_count, ch.views, ch.published_at, ch.created_at, ch.updated_at,
              s.title AS story_title, s.slug AS story_slug
       FROM chapters ch JOIN stories s ON s.id = ch.story_id
       WHERE ch.story_id = ? ORDER BY ch.chapter_number ASC LIMIT 10000`
    ).bind(filters.storyId).all<Record<string, unknown>>();
    rows = res.results || [];
    if (filters.status === 'published') rows = rows.filter((r) => Number(r.is_published) === 1);
    else if (filters.status === 'hidden') rows = rows.filter((r) => Number(r.is_published) === 0 && r.moderation_status !== 'deleted');
    else if (filters.status === 'deleted') rows = rows.filter((r) => r.moderation_status === 'deleted');
    else if (filters.status === 'vip') rows = rows.filter((r) => Number(r.is_vip) === 1);
    else if (filters.status === 'password') rows = rows.filter((r) => Number(r.has_password) === 1);
    rows = filterBySearch(rows, q, [['title', 10], ['chapter_number', 8], ['story_title', 5]]);
    rows = sortRows(rows, String(filters.sort || 'chapter_asc'), {
      chapter_asc: 'chapter_number', chapter_desc: 'chapter_number', newest: 'updated_at', views: 'views', title: 'title',
    }, 'chapter_number');
    if (filters.sort === 'chapter_desc') rows.reverse();
  } else if (entity === 'users') {
    const res = await db.prepare(
      `SELECT u.id, u.username, u.display_name, u.email, u.role, u.is_banned,
              COALESCE(u.banned_reason, '') AS banned_reason, u.created_at, u.updated_at,
              (SELECT COUNT(*) FROM stories s WHERE s.author_id = u.id) AS story_count,
              (SELECT COUNT(*) FROM comments c WHERE c.user_id = u.id) AS comment_count,
              (SELECT COUNT(*) FROM reports r WHERE r.reporter_id = u.id) AS report_count
       FROM users u ORDER BY u.created_at DESC LIMIT 2000`
    ).all<Record<string, unknown>>();
    rows = (res.results || []).map((row) => ({
      ...row,
      email: filters.actorRole === 'super_admin' ? row.email : maskEmail(String(row.email || '')),
    }));
    if (filters.role && filters.role !== 'all') rows = rows.filter((r) => r.role === filters.role);
    if (filters.status === 'banned') rows = rows.filter((r) => Number(r.is_banned) === 1);
    else if (filters.status === 'active') rows = rows.filter((r) => Number(r.is_banned) === 0);
    rows = filterBySearch(rows, q, [['display_name', 10], ['username', 8], ['email', 5], ['role', 4]]);
    rows = sortRows(rows, String(filters.sort || 'newest'), {
      newest: 'created_at', oldest: 'created_at', name: 'display_name', stories: 'story_count',
    }, 'created_at');
  } else if (entity === 'categories') {
    const res = await db.prepare(
      `SELECT c.id, c.slug, c.name, c.description, COALESCE(c.audience_group, 'male') AS audience_group,
              c.sort_order, (SELECT COUNT(*) FROM stories s WHERE s.category_id = c.id) AS story_count
       FROM categories c ORDER BY c.sort_order ASC, c.name ASC LIMIT 1000`
    ).all<Record<string, unknown>>();
    rows = filterBySearch(res.results || [], q, [['name', 10], ['slug', 8], ['description', 4]]);
    rows = sortRows(rows, String(filters.sort || 'sort_order'), {
      sort_order: 'sort_order', name: 'name', usage: 'story_count',
    }, 'sort_order');
  } else if (entity === 'tags') {
    const res = await db.prepare(
      `SELECT t.id, t.slug, t.name, t.tag_type, t.canonical_tag_id,
              COALESCE(ct.name, '') AS canonical_name,
              (SELECT COUNT(*) FROM story_tags st WHERE st.tag_id = t.id) AS actual_usage_count,
              t.usage_count, t.created_at
       FROM tags t LEFT JOIN tags ct ON ct.id = t.canonical_tag_id
       ORDER BY actual_usage_count DESC, t.name ASC LIMIT 2000`
    ).all<Record<string, unknown>>();
    rows = res.results || [];
    if (filters.status === 'canonical') rows = rows.filter((r) => !r.canonical_tag_id);
    else if (filters.status === 'merged') rows = rows.filter((r) => Boolean(r.canonical_tag_id));
    rows = filterBySearch(rows, q, [['name', 10], ['slug', 8], ['canonical_name', 5]]);
    rows = sortRows(rows, String(filters.sort || 'usage'), {
      usage: 'actual_usage_count', name: 'name', newest: 'created_at',
    }, 'actual_usage_count');
  } else if (entity === 'collections') {
    const res = await db.prepare(
      `SELECT col.id, col.slug, col.title, col.description, col.owner_id,
              COALESCE(u.display_name, '') AS owner_name, col.collection_type,
              col.is_public, COALESCE(col.is_featured, 0) AS is_featured,
              COALESCE(col.likes_count, 0) AS likes_count,
              (SELECT COUNT(*) FROM collection_items ci WHERE ci.collection_id = col.id) AS item_count,
              col.created_at, col.updated_at
       FROM collections col LEFT JOIN users u ON u.id = col.owner_id
       ORDER BY col.updated_at DESC LIMIT 2000`
    ).all<Record<string, unknown>>();
    rows = res.results || [];
    if (filters.status === 'public') rows = rows.filter((r) => Number(r.is_public) === 1);
    else if (filters.status === 'private') rows = rows.filter((r) => Number(r.is_public) === 0);
    else if (filters.status === 'featured') rows = rows.filter((r) => Number(r.is_featured) === 1);
    rows = filterBySearch(rows, q, [['title', 10], ['slug', 8], ['owner_name', 6], ['description', 4]]);
    rows = sortRows(rows, String(filters.sort || 'newest'), { newest: 'updated_at', title: 'title', usage: 'item_count' }, 'updated_at');
  } else if (entity === 'challenges') {
    const res = await db.prepare(
      `SELECT ch.id, ch.slug, ch.title, ch.prompt, ch.creator_id,
              COALESCE(u.display_name, '') AS creator_name, ch.deadline, ch.is_open, ch.created_at,
              (SELECT COUNT(*) FROM challenge_entries ce WHERE ce.challenge_id = ch.id) AS entry_count
       FROM challenges ch LEFT JOIN users u ON u.id = ch.creator_id
       ORDER BY ch.created_at DESC LIMIT 1000`
    ).all<Record<string, unknown>>();
    rows = res.results || [];
    if (filters.status === 'open') rows = rows.filter((r) => Number(r.is_open) === 1);
    else if (filters.status === 'closed') rows = rows.filter((r) => Number(r.is_open) === 0);
    rows = filterBySearch(rows, q, [['title', 10], ['slug', 8], ['creator_name', 6], ['prompt', 4]]);
    rows = sortRows(rows, String(filters.sort || 'newest'), { newest: 'created_at', title: 'title', usage: 'entry_count' }, 'created_at');
  } else if (entity === 'news') {
    const res = await db.prepare(
      `SELECT n.id, n.slug, n.title, n.author_id, COALESCE(u.display_name, 'Ban Quản Trị') AS author_name,
              n.is_published, n.created_at
       FROM news_posts n LEFT JOIN users u ON u.id = n.author_id
       ORDER BY n.created_at DESC LIMIT 1000`
    ).all<Record<string, unknown>>();
    rows = res.results || [];
    if (filters.status === 'published') rows = rows.filter((r) => Number(r.is_published) === 1);
    else if (filters.status === 'hidden') rows = rows.filter((r) => Number(r.is_published) === 0);
    rows = filterBySearch(rows, q, [['title', 10], ['slug', 8], ['author_name', 6]]);
    rows = sortRows(rows, String(filters.sort || 'newest'), { newest: 'created_at', title: 'title' }, 'created_at');
  } else if (entity === 'audit') {
    return listAdminAuditLogs(db, { q, page: filters.page, pageSize: filters.pageSize });
  }
  return paginate(rows, filters.page, filters.pageSize);
}

export async function bulkAdminAction(
  db: D1Database,
  actor: AdminActor,
  input: {
    entity: AdminEntity;
    ids: string[];
    action: string;
    value?: string;
    reason?: string;
    requestId?: string;
    protectedEmails?: Set<string>;
  },
  env?: Env
) {
  const ids = parseIdList(input.ids, 100);
  const results: Array<{ id: string; ok: boolean; message: string }> = [];
  const affectedPacks = new Map<string, { storyId: string; packIndex: number }>();
  for (const id of ids) {
    try {
      let before: unknown = null;
      let after: unknown = null;
      if (input.entity === 'stories') {
        const row = await db.prepare('SELECT id, title, status, is_published, is_featured, moderation_status FROM stories WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy truyện.');
        before = row;
        if (input.action === 'publish') {
          await db.prepare("UPDATE stories SET is_published = 1, moderation_status = 'visible', deleted_at = NULL, updated_at = datetime('now') WHERE id = ?").bind(id).run();
        } else if (input.action === 'hide') {
          await db.prepare("UPDATE stories SET is_published = 0, moderation_status = 'hidden', updated_at = datetime('now') WHERE id = ?").bind(id).run();
          if (env) await purgeStoryPublicArtifacts(env, id).catch(() => {});
        } else if (input.action === 'feature' || input.action === 'unfeature') {
          await db.prepare("UPDATE stories SET is_featured = ?, updated_at = datetime('now') WHERE id = ?")
            .bind(input.action === 'feature' ? 1 : 0, id).run();
        } else if (input.action === 'status') {
          const status = String(input.value || '');
          if (!['ongoing', 'completed', 'hiatus', 'oneshot'].includes(status)) throw new Error('Trạng thái truyện không hợp lệ.');
          await db.prepare("UPDATE stories SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id).run();
        } else if (input.action === 'recalculate') {
          await recalculateStoryStats(db, id);
        } else throw new Error('Hành động truyện không hỗ trợ.');
        after = await db.prepare('SELECT id, status, is_published, is_featured, moderation_status, chapter_count, word_count FROM stories WHERE id = ?').bind(id).first<any>();
      } else if (input.entity === 'chapters') {
        const map: Record<string, [boolean, boolean]> = {
          publish: [true, false],
          restore: [true, false],
          hide: [false, false],
          delete_soft: [false, true],
        };
        const next = map[input.action];
        if (!next) throw new Error('Hành động chương không hỗ trợ.');
        const updated = await setChapterVisibilitySafely(db, id, next[0], next[1], affectedPacks, env);
        before = updated.before;
        after = { ...updated.before, ...updated.after };
      } else if (input.entity === 'users') {
        const row = await db.prepare('SELECT id, email, username, display_name, role, is_banned FROM users WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy thành viên.');
        before = { id: row.id, username: row.username, role: row.role, is_banned: row.is_banned };
        const protectedUser = input.protectedEmails?.has(String(row.email || '').toLowerCase());
        if (input.action === 'role') {
          const role = String(input.value || '') as UserRole;
          if (!['reader', 'author', 'moderator', 'admin', 'super_admin'].includes(role)) throw new Error('Vai trò không hợp lệ.');
          if (id === actor.id && role !== actor.role) throw new Error('Không thể tự thay đổi vai trò của chính mình.');
          if (protectedUser) throw new Error('Tài khoản quản trị gốc trong cấu hình hệ thống được bảo vệ.');
          if (row.role === 'super_admin' && actor.role !== 'super_admin') throw new Error('Chỉ quản trị tối cao mới sửa được quản trị tối cao.');
          if (role === 'super_admin' && actor.role !== 'super_admin') throw new Error('Chỉ quản trị tối cao mới cấp quyền tối cao.');
          await db.batch([
            db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").bind(role, id),
            ...(role === 'moderator' || role === 'admin' || role === 'super_admin'
              ? [db.prepare(
                  `INSERT INTO admin_whitelist (email, role, note, added_by_email)
                   VALUES (?, ?, 'Cấp từ bảng quản trị Đợt 4', ?)
                   ON CONFLICT(email) DO UPDATE SET role = excluded.role`
                ).bind(row.email, role, actor.email)]
              : [db.prepare('DELETE FROM admin_whitelist WHERE email = ?').bind(row.email)]),
          ]);
          after = { ...(before as Record<string, unknown>), role };
        } else if (input.action === 'ban' || input.action === 'unban') {
          if (id === actor.id) throw new Error('Không thể tự khóa/mở khóa chính mình qua hàng loạt.');
          if (protectedUser) throw new Error('Tài khoản quản trị gốc trong cấu hình hệ thống được bảo vệ.');
          if (row.role === 'super_admin' && actor.role !== 'super_admin') throw new Error('Chỉ quản trị tối cao mới khóa được quản trị tối cao.');
          const banned = input.action === 'ban' ? 1 : 0;
          await db.prepare(
            `UPDATE users SET is_banned = ?, banned_reason = ?, banned_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END,
             banned_by = ?, updated_at = datetime('now') WHERE id = ?`
          ).bind(banned, banned ? String(input.reason || '').slice(0, 500) : '', banned, banned ? actor.id : '', id).run();
          after = { ...(before as Record<string, unknown>), is_banned: banned };
        } else throw new Error('Hành động thành viên không hỗ trợ.');
      } else if (input.entity === 'collections') {
        const row = await db.prepare('SELECT id, title, is_public, is_featured FROM collections WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy bộ sưu tập.');
        before = row;
        const sql: Record<string, string> = {
          publish: "UPDATE collections SET is_public = 1, updated_at = datetime('now') WHERE id = ?",
          hide: "UPDATE collections SET is_public = 0, updated_at = datetime('now') WHERE id = ?",
          feature: "UPDATE collections SET is_featured = 1, updated_at = datetime('now') WHERE id = ?",
          unfeature: "UPDATE collections SET is_featured = 0, updated_at = datetime('now') WHERE id = ?",
        };
        if (!sql[input.action]) throw new Error('Hành động bộ sưu tập không hỗ trợ.');
        await db.prepare(sql[input.action]).bind(id).run();
        after = { action: input.action };
      } else if (input.entity === 'challenges') {
        const row = await db.prepare('SELECT id, title, is_open FROM challenges WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy thử thách.');
        before = row;
        if (!['open', 'close'].includes(input.action)) throw new Error('Hành động thử thách không hỗ trợ.');
        await db.prepare('UPDATE challenges SET is_open = ? WHERE id = ?').bind(input.action === 'open' ? 1 : 0, id).run();
        after = { is_open: input.action === 'open' ? 1 : 0 };
      } else if (input.entity === 'news') {
        const row = await db.prepare('SELECT id, title, is_published FROM news_posts WHERE id = ?').bind(id).first<any>();
        if (!row) throw new Error('Không tìm thấy tin tức.');
        before = row;
        if (!['publish', 'hide'].includes(input.action)) throw new Error('Hành động tin tức không hỗ trợ.');
        await db.prepare('UPDATE news_posts SET is_published = ? WHERE id = ?').bind(input.action === 'publish' ? 1 : 0, id).run();
        after = { is_published: input.action === 'publish' ? 1 : 0 };
      } else {
        throw new Error('Bảng này không hỗ trợ hành động hàng loạt trực tiếp.');
      }
      await writeAdminAudit(db, actor, {
        action: `admin.${input.entity}.${input.action}`, targetType: input.entity, targetId: id,
        before, after, reason: input.reason || '', result: 'success', requestId: input.requestId,
      });
      results.push({ id, ok: true, message: 'Đã xử lý.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Xử lý thất bại.';
      await writeAdminAudit(db, actor, {
        action: `admin.${input.entity}.${input.action}`, targetType: input.entity, targetId: id,
        reason: input.reason || '', result: 'failed', requestId: input.requestId, details: message,
      }).catch(() => {});
      results.push({ id, ok: false, message });
    }
  }
  await flushAffectedChapterPacks(env, affectedPacks);
  return { results, success: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length };
}

export async function saveTaxonomyItem(
  db: D1Database,
  actor: AdminActor,
  input: {
    entity: 'categories' | 'tags';
    id?: string;
    name: string;
    slug?: string;
    description?: string;
    audienceGroup?: string;
    sortOrder?: number;
    tagType?: string;
    delete?: boolean;
    reason?: string;
  }
) {
  const name = String(input.name || '').trim().slice(0, 120);
  const slug = slugify(String(input.slug || name)).slice(0, 120);
  if (!input.delete && (!name || !slug)) throw new Error('Thiếu tên hoặc slug hợp lệ.');
  const table = input.entity;
  const existing = input.id
    ? await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(input.id).first<any>()
    : null;
  if (input.id && !existing) throw new Error('Không tìm thấy mục phân loại.');
  if (input.delete) {
    if (!existing) throw new Error('Thiếu mục cần xóa.');
    const usage = table === 'categories'
      ? await db.prepare('SELECT COUNT(*) AS cnt FROM stories WHERE category_id = ?').bind(input.id).first<{ cnt: number }>()
      : await db.prepare('SELECT COUNT(*) AS cnt FROM story_tags WHERE tag_id = ?').bind(input.id).first<{ cnt: number }>();
    if ((usage?.cnt || 0) > 0) throw new Error('Mục đang được dùng; hãy chuyển/gộp trước khi xóa.');
    await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(input.id).run();
    await writeAdminAudit(db, actor, {
      action: `admin.${table}.delete`, targetType: table, targetId: input.id!, before: existing,
      after: { deleted: true }, reason: input.reason || '',
    });
    return { id: input.id, deleted: true };
  }
  const duplicate = await db.prepare(`SELECT id, name FROM ${table} WHERE slug = ? AND id != ? LIMIT 1`)
    .bind(slug, input.id || '').first<any>();
  if (duplicate) throw new Error(`Slug đã trùng với “${duplicate.name}”.`);
  const id = input.id || `${table === 'categories' ? 'cat' : 'tag'}-${crypto.randomUUID().slice(0, 10)}`;
  if (table === 'categories') {
    const audience = input.audienceGroup === 'female' ? 'female' : 'male';
    if (existing) {
      await db.prepare('UPDATE categories SET slug = ?, name = ?, description = ?, audience_group = ?, sort_order = ? WHERE id = ?')
        .bind(slug, name, String(input.description || '').slice(0, 500), audience, Math.floor(Number(input.sortOrder) || 0), id).run();
    } else {
      await db.prepare('INSERT INTO categories (id, slug, name, description, audience_group, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, slug, name, String(input.description || '').slice(0, 500), audience, Math.floor(Number(input.sortOrder) || 0)).run();
    }
  } else {
    const tagType = ['fandom', 'genre', 'relationship', 'character', 'warning', 'freeform'].includes(String(input.tagType))
      ? String(input.tagType) : 'freeform';
    if (existing) {
      await db.prepare('UPDATE tags SET slug = ?, name = ?, tag_type = ? WHERE id = ?')
        .bind(slug, name, tagType, id).run();
    } else {
      await db.prepare('INSERT INTO tags (id, slug, name, tag_type, usage_count) VALUES (?, ?, ?, ?, 0)')
        .bind(id, slug, name, tagType).run();
    }
  }
  const after = await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first<any>();
  await writeAdminAudit(db, actor, {
    action: `admin.${table}.${existing ? 'update' : 'create'}`, targetType: table, targetId: id,
    before: existing, after, reason: input.reason || '',
  });
  return after;
}

export async function previewTagMerge(db: D1Database, sourceTagId: string, targetTagId: string) {
  if (!sourceTagId || !targetTagId || sourceTagId === targetTagId) throw new Error('Chọn hai thẻ khác nhau để gộp.');
  const [source, target, sourceStories, overlap] = await Promise.all([
    db.prepare('SELECT id, slug, name, canonical_tag_id FROM tags WHERE id = ?').bind(sourceTagId).first<any>(),
    db.prepare('SELECT id, slug, name, canonical_tag_id FROM tags WHERE id = ?').bind(targetTagId).first<any>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM story_tags WHERE tag_id = ?').bind(sourceTagId).first<{ cnt: number }>(),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM story_tags a
       JOIN story_tags b ON b.story_id = a.story_id AND b.tag_id = ?
       WHERE a.tag_id = ?`
    ).bind(targetTagId, sourceTagId).first<{ cnt: number }>(),
  ]);
  if (!source || !target) throw new Error('Không tìm thấy thẻ nguồn hoặc thẻ đích.');
  return {
    source, target,
    affectedStories: sourceStories?.cnt || 0,
    alreadyHasTarget: overlap?.cnt || 0,
    willMove: Math.max(0, (sourceStories?.cnt || 0) - (overlap?.cnt || 0)),
  };
}

export async function mergeTags(
  db: D1Database,
  actor: AdminActor,
  sourceTagId: string,
  targetTagId: string,
  reason = ''
) {
  const preview = await previewTagMerge(db, sourceTagId, targetTagId);
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO story_tags (story_id, tag_id)
       SELECT story_id, ? FROM story_tags WHERE tag_id = ?`
    ).bind(targetTagId, sourceTagId),
    db.prepare('DELETE FROM story_tags WHERE tag_id = ?').bind(sourceTagId),
    db.prepare('UPDATE tags SET canonical_tag_id = ?, usage_count = 0 WHERE id = ?').bind(targetTagId, sourceTagId),
    db.prepare(
      `UPDATE tags SET usage_count = (SELECT COUNT(*) FROM story_tags WHERE tag_id = ?)
       WHERE id = ?`
    ).bind(targetTagId, targetTagId),
  ]);
  await writeAdminAudit(db, actor, {
    action: 'admin.tags.merge', targetType: 'tags', targetId: sourceTagId,
    before: preview, after: { canonical_tag_id: targetTagId, moved: preview.willMove }, reason,
  });
  return preview;
}

export async function getChapterIntegrity(db: D1Database, storyId: string) {
  const story = await db.prepare('SELECT id, slug, title, chapter_count FROM stories WHERE id = ?')
    .bind(storyId).first<any>();
  if (!story) throw new Error('Không tìm thấy truyện.');
  const res = await db.prepare(
    `SELECT id, chapter_number, title, is_published,
            COALESCE(moderation_status, 'visible') AS moderation_status, word_count, created_at
     FROM chapters WHERE story_id = ? ORDER BY chapter_number ASC, created_at ASC LIMIT 20000`
  ).bind(storyId).all<any>();
  const rows = res.results || [];
  const numbers = rows.map((r) => Number(r.chapter_number));
  const counts = new Map<number, number>();
  for (const n of numbers) counts.set(n, (counts.get(n) || 0) + 1);
  const duplicates = [...counts.entries()].filter(([, c]) => c > 1).map(([n, c]) => ({ chapter_number: n, count: c }));
  const max = numbers.length ? Math.max(...numbers) : 0;
  const present = new Set(numbers);
  const missingRanges: Array<{ from: number; to: number }> = [];
  let rangeStart: number | null = null;
  for (let n = 1; n <= max; n++) {
    if (!present.has(n) && rangeStart === null) rangeStart = n;
    if (present.has(n) && rangeStart !== null) {
      missingRanges.push({ from: rangeStart, to: n - 1 });
      rangeStart = null;
    }
  }
  if (rangeStart !== null) missingRanges.push({ from: rangeStart, to: max });
  const titleMismatches = rows
    .map((r) => {
      const match = String(r.title || '').match(/(?:chương|chuong|chapter)\s*(\d+)/i);
      return match && Number(match[1]) !== Number(r.chapter_number)
        ? { id: r.id, chapter_number: r.chapter_number, title: r.title, title_number: Number(match[1]) }
        : null;
    })
    .filter(Boolean)
    .slice(0, 200);
  const unpublished = rows.filter((r) => !r.is_published).map((r) => ({
    id: r.id, chapter_number: r.chapter_number, title: r.title, moderation_status: r.moderation_status,
  })).slice(0, 500);
  const publishedCount = rows.filter((r) => r.is_published).length;
  return {
    story,
    metadataRows: rows.length,
    publishedCount,
    storedChapterCount: Number(story.chapter_count || 0),
    countMismatch: rows.length > 0 && publishedCount !== Number(story.chapter_count || 0),
    r2Only: rows.length === 0 && Number(story.chapter_count || 0) > 0,
    maxChapterNumber: max,
    missingRanges: missingRanges.slice(0, 200),
    missingCount: missingRanges.reduce((sum, r) => sum + r.to - r.from + 1, 0),
    duplicates,
    titleMismatches,
    unpublished,
  };
}

function normalizeDateRange(fromRaw?: string, toRaw?: string) {
  const today = new Date();
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(toRaw || '')) ? String(toRaw) : today.toISOString().slice(0, 10);
  const fromDate = new Date(`${to}T00:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - 29);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(fromRaw || '')) ? String(fromRaw) : fromDate.toISOString().slice(0, 10);
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const days = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1);
  const prevEndDate = new Date(`${start}T00:00:00Z`);
  prevEndDate.setUTCDate(prevEndDate.getUTCDate() - 1);
  const prevStartDate = new Date(prevEndDate);
  prevStartDate.setUTCDate(prevStartDate.getUTCDate() - days + 1);
  return {
    from: start, to: end, days,
    prevFrom: prevStartDate.toISOString().slice(0, 10),
    prevTo: prevEndDate.toISOString().slice(0, 10),
  };
}

async function countBetween(db: D1Database, sql: string, from: string, to: string): Promise<number> {
  const row = await db.prepare(sql).bind(from, to).first<{ cnt: number }>().catch(() => ({ cnt: 0 }));
  return Number(row?.cnt || 0);
}

export async function getAdminDashboard(db: D1Database, fromRaw?: string, toRaw?: string) {
  const range = normalizeDateRange(fromRaw, toRaw);
  const specs: Array<[string, string, string]> = [
    ['users', 'Thành viên mới', "SELECT COUNT(*) AS cnt FROM users WHERE date(created_at) BETWEEN date(?) AND date(?)"],
    ['stories', 'Truyện mới', "SELECT COUNT(*) AS cnt FROM stories WHERE date(created_at) BETWEEN date(?) AND date(?)"],
    ['chapters', 'Chương mới', "SELECT COUNT(*) AS cnt FROM chapters WHERE date(created_at) BETWEEN date(?) AND date(?)"],
    ['views', 'Lượt đọc sự kiện', "SELECT COALESCE(SUM(COALESCE(view_count, 1)), 0) AS cnt FROM story_view_events WHERE date(created_at) BETWEEN date(?) AND date(?)"],
    ['comments', 'Bình luận', "SELECT COUNT(*) AS cnt FROM comments WHERE date(created_at) BETWEEN date(?) AND date(?)"],
    ['reviews', 'Đánh giá', "SELECT COUNT(*) AS cnt FROM reviews WHERE date(created_at) BETWEEN date(?) AND date(?)"],
    ['feedback', 'Góp ý/báo lỗi', "SELECT COUNT(*) AS cnt FROM feedback_tickets WHERE date(created_at) BETWEEN date(?) AND date(?)"],
  ];
  const metrics = [];
  for (const [key, label, sql] of specs) {
    const [current, previous] = await Promise.all([
      countBetween(db, sql, range.from, range.to),
      countBetween(db, sql, range.prevFrom, range.prevTo),
    ]);
    metrics.push({
      key, label, current, previous,
      change: current - previous,
      changePercent: previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : current > 0 ? 100 : 0,
      hasData: current > 0 || previous > 0,
    });
  }
  const [queue, issues, topStories, topChapters] = await Promise.all([
    db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM reports WHERE status = 'open') AS open_reports,
        (SELECT COUNT(*) FROM feedback_tickets WHERE status IN ('open', 'in_progress')) AS open_feedback,
        (SELECT COUNT(*) FROM comments WHERE COALESCE(moderation_status, 'visible') = 'pending') AS pending_comments,
        (SELECT COUNT(*) FROM stories WHERE is_published = 0) AS draft_stories,
        (SELECT COUNT(*) FROM chapters WHERE is_published = 0) AS draft_chapters`
    ).first<any>().catch(() => ({})),
    db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM stories WHERE cover_url IS NULL OR cover_url = '') AS missing_covers,
        (SELECT COUNT(*) FROM stories s WHERE EXISTS (SELECT 1 FROM chapters ch WHERE ch.story_id = s.id)
           AND s.chapter_count != (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1)) AS chapter_count_mismatch,
        (SELECT COUNT(*) FROM tags WHERE canonical_tag_id IS NOT NULL) AS merged_tags,
        (SELECT COUNT(*) FROM stories WHERE COALESCE(original_author, '') = '' AND work_type != 'original') AS missing_original_author`
    ).first<any>().catch(() => ({})),
    db.prepare(
      `SELECT s.id, s.slug, s.title, COALESCE(SUM(COALESCE(e.view_count, 1)), 0) AS period_views
       FROM story_view_events e JOIN stories s ON s.id = e.story_id
       WHERE date(e.created_at) BETWEEN date(?) AND date(?)
       GROUP BY s.id ORDER BY period_views DESC LIMIT 10`
    ).bind(range.from, range.to).all<any>().catch(() => ({ results: [] as any[] })),
    db.prepare(
      `SELECT s.id, s.slug, s.title, COUNT(ch.id) AS new_chapters
       FROM chapters ch JOIN stories s ON s.id = ch.story_id
       WHERE date(ch.created_at) BETWEEN date(?) AND date(?)
       GROUP BY s.id ORDER BY new_chapters DESC LIMIT 10`
    ).bind(range.from, range.to).all<any>().catch(() => ({ results: [] as any[] })),
  ]);
  return { range, metrics, queue: queue || {}, issues: issues || {}, topStories: topStories.results || [], topChapters: topChapters.results || [] };
}

export async function listStudioStories(
  db: D1Database,
  userId: string,
  filters: { q?: string; status?: string; workType?: string; sort?: string; page?: number; pageSize?: number; convertOnly?: boolean } = {}
) {
  const res = await db.prepare(
    `SELECT DISTINCT s.*, COALESCE(p.name, u.display_name) AS author_name,
            c.name AS category_name, c.slug AS category_slug,
            (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1) AS actual_published_chapters,
            (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id) AS metadata_chapters
     FROM stories s
     JOIN users u ON u.id = s.author_id
     LEFT JOIN pseuds p ON p.id = s.pseud_id
     LEFT JOIN categories c ON c.id = s.category_id
     LEFT JOIN story_coauthors sc ON sc.story_id = s.id
     WHERE (s.author_id = ? OR sc.user_id = ?)
       ${filters.convertOnly ? "AND s.work_type IN ('convert', 'translated')" : ''}
     ORDER BY s.updated_at DESC LIMIT 2000`
  ).bind(userId, userId).all<any>();
  let rows = (res.results || []).map((row: any) => ({
    ...row,
    data_issues: [
      !row.cover_url ? 'Thiếu bìa' : '',
      row.metadata_chapters > 0 && Number(row.actual_published_chapters) !== Number(row.chapter_count) ? 'Lệch số chương' : '',
      row.work_type !== 'original' && !row.original_author ? 'Thiếu tác giả gốc' : '',
    ].filter(Boolean),
  }));
  if (filters.status === 'published') rows = rows.filter((r: any) => r.is_published);
  else if (filters.status === 'hidden') rows = rows.filter((r: any) => !r.is_published);
  else if (filters.status && filters.status !== 'all') rows = rows.filter((r: any) => r.status === filters.status);
  if (filters.workType && filters.workType !== 'all') rows = rows.filter((r: any) => r.work_type === filters.workType);
  rows = filterBySearch(rows, String(filters.q || ''), [
    ['title', 10], ['slug', 8], ['original_author', 7], ['author_name', 7], ['category_name', 5],
  ]);
  rows = sortRows(rows, String(filters.sort || 'newest'), {
    newest: 'updated_at', oldest: 'updated_at', title: 'title', views: 'views', chapters: 'chapter_count',
  }, 'updated_at');
  return paginate(rows, filters.page, filters.pageSize || 20);
}

export async function getAuthorAnalyticsPeriod(
  db: D1Database,
  authorId: string,
  fromRaw?: string,
  toRaw?: string
) {
  const range = normalizeDateRange(fromRaw, toRaw);
  const periodSql = (table: string, dateCol = 'created_at') =>
    `SELECT COUNT(*) AS cnt FROM ${table} x JOIN stories s ON s.id = x.story_id
     WHERE s.author_id = ? AND date(x.${dateCol}) BETWEEN date(?) AND date(?)`;
  const countAuthor = async (sql: string, from: string, to: string) => {
    const row = await db.prepare(sql).bind(authorId, from, to).first<{ cnt: number }>().catch(() => ({ cnt: 0 }));
    return Number(row?.cnt || 0);
  };
  const specs: Array<[string, string, string]> = [
    ['views', 'Lượt đọc sự kiện', `SELECT COALESCE(SUM(COALESCE(x.view_count, 1)), 0) AS cnt FROM story_view_events x JOIN stories s ON s.id = x.story_id WHERE s.author_id = ? AND date(x.created_at) BETWEEN date(?) AND date(?)`],
    ['chapters', 'Chương mới', periodSql('chapters')],
    ['comments', 'Bình luận', periodSql('comments')],
    ['reviews', 'Đánh giá', periodSql('reviews')],
    ['kudos', 'Yêu thích', periodSql('story_kudos')],
  ];
  const metrics = [];
  for (const [key, label, sql] of specs) {
    const [current, previous] = await Promise.all([
      countAuthor(sql, range.from, range.to),
      countAuthor(sql, range.prevFrom, range.prevTo),
    ]);
    metrics.push({ key, label, current, previous, change: current - previous });
  }
  const byWorkType = await db.prepare(
    `SELECT COALESCE(work_type, 'original') AS work_type, COUNT(*) AS story_count,
            COALESCE(SUM(chapter_count), 0) AS chapter_count,
            COALESCE(SUM(word_count), 0) AS word_count,
            COALESCE(SUM(views), 0) AS views, COALESCE(SUM(kudos_count), 0) AS kudos_count
     FROM stories WHERE author_id = ? GROUP BY COALESCE(work_type, 'original')`
  ).bind(authorId).all<any>().catch(() => ({ results: [] as any[] }));
  return { range, metrics, byWorkType: byWorkType.results || [] };
}
