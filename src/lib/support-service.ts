import type { Env, SessionUser } from '../types';
import { createNotification } from './social-service';
import { applyWordFilters } from './advanced-service';
import { sendResendEmail } from './email-service';
import { ensureDot5Schema, safeLocalPath } from './dot5-schema';
import { extractParagraphAnchors, resolveParagraphAnchor } from './markdown';
import { hydrateChapterContent } from './shard-service';

export type AdminSupportKey = 'trung' | 'phuc';

export interface SupportAdminProfile {
  key: AdminSupportKey;
  name: string;
  initials: string;
  roleTitle: string;
  specialty: string;
  accentColor: string;
  avatarUrl: string | null;
}

interface SupportAdminInternalProfile extends Omit<SupportAdminProfile, 'avatarUrl'> {
  email: string;
}

// Internal routing only: admin emails must never be serialized into public pages.
export const SUPPORT_ADMINS_STATIC: Record<AdminSupportKey, SupportAdminInternalProfile> = {
  trung: {
    key: 'trung',
    name: 'Hoàng Ngọc Trung',
    email: 'trungykh2017@gmail.com',
    initials: 'HT',
    roleTitle: 'Admin Kỹ thuật & Trang web',
    specialty: 'Góp ý tính năng, lỗi giao diện, tài khoản & hệ thống web',
    accentColor: '#e5b869',
  },
  phuc: {
    key: 'phuc',
    name: 'Phạm Anh Phúc',
    email: 'phamanhphuc1vt123@gmail.com',
    initials: 'AP',
    roleTitle: 'Admin Nội dung & Chương truyện',
    specialty: 'Góp ý & sửa lỗi chương truyện 1 chạm (chính tả, thiếu chữ, nhầm chương)',
    accentColor: '#2dd4bf',
  },
};

export interface SiteAnnouncementConfig {
  id: number;
  enabled: boolean;
  badge: string;
  style: 'gold' | 'jade' | 'event' | 'urgent';
  content: string;
  cta_label: string;
  cta_url: string;
  updated_by: string;
  updated_at: string;
}

export interface FeedbackTicketRow {
  id: string;
  ticket_type: 'web' | 'chapter';
  assigned_admin_email: string;
  assigned_admin_name: string;
  category: string;
  body: string;
  page_url: string;
  story_id: string | null;
  story_slug: string | null;
  story_title: string | null;
  chapter_id: string | null;
  chapter_number: number | null;
  chapter_title: string | null;
  reporter_user_id: string | null;
  reporter_name: string;
  reporter_contact: string;
  status: 'open' | 'in_progress' | 'resolved' | 'dismissed';
  admin_note: string;
  resolved_by: string;
  error_type: string;
  severity: 'low' | 'normal' | 'high' | 'critical';
  paragraph_index: number | null;
  paragraph_id: string | null;
  paragraph_excerpt: string;
  suggested_fix: string;
  attachment_r2_key: string | null;
  attachment_name: string;
  attachment_type: string;
  attachment_size: number;
  dedupe_key: string | null;
  assigned_user_id: string | null;
  duplicate_count: number;
  first_response_at: string | null;
  closed_at: string | null;
  deduplicated?: boolean;
  created_at: string;
  updated_at: string;
}

export interface FeedbackTicketEventRow {
  id: string;
  ticket_id: string;
  actor_user_id: string | null;
  actor_name: string;
  event_type: string;
  from_status: string;
  to_status: string;
  note: string;
  created_at: string;
}

export interface AdminChatMessageRow {
  id: string;
  admin_key: AdminSupportKey;
  thread_key: string;
  visitor_user_id: string | null;
  visitor_name: string;
  sender_role: 'visitor' | 'admin';
  sender_name: string;
  body: string;
  is_read_by_admin: number;
  is_read_by_visitor: number;
  created_at: string;
}

export interface AdminChatThreadSummary {
  admin_key: AdminSupportKey;
  thread_key: string;
  visitor_user_id: string | null;
  visitor_name: string;
  last_body: string;
  last_sender_role: 'visitor' | 'admin';
  last_at: string;
  unread_count: number;
}

let _supportTablesEnsured = false;

export async function ensureSupportTables(db: D1Database): Promise<void> {
  if (_supportTablesEnsured) return;
  await ensureDot5Schema(db);
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS site_announcement (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        enabled INTEGER NOT NULL DEFAULT 1,
        badge TEXT NOT NULL DEFAULT '📢 Thông báo',
        style TEXT NOT NULL DEFAULT 'gold',
        content TEXT NOT NULL DEFAULT 'Chào mừng đạo hữu đến với Thế Giới Mới! Nếu gặp lỗi trang web hoặc lỗi chương truyện, hãy gửi Góp ý hoặc nhắn trực tiếp cho 2 Quản trị viên ở góc phải trang chủ.',
        cta_label TEXT NOT NULL DEFAULT 'Góp ý / Báo lỗi →',
        cta_url TEXT NOT NULL DEFAULT '/feedback',
        updated_by TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO site_announcement (id, enabled, badge, style, content, cta_label, cta_url)
       VALUES (1, 1, '📢 Thông báo', 'gold', 'Chào mừng đạo hữu đến với Thế Giới Mới! Nếu gặp lỗi trang web hoặc lỗi chương truyện, hãy gửi Góp ý hoặc nhắn trực tiếp cho 2 Quản trị viên ở góc phải trang chủ.', 'Góp ý / Báo lỗi →', '/feedback')`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS feedback_tickets (
        id TEXT PRIMARY KEY,
        ticket_type TEXT NOT NULL DEFAULT 'web',
        assigned_admin_email TEXT NOT NULL,
        assigned_admin_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL,
        page_url TEXT NOT NULL DEFAULT '',
        story_id TEXT,
        story_slug TEXT,
        story_title TEXT,
        chapter_id TEXT,
        chapter_number INTEGER,
        chapter_title TEXT,
        reporter_user_id TEXT,
        reporter_name TEXT NOT NULL DEFAULT 'Độc giả',
        reporter_contact TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open',
        admin_note TEXT NOT NULL DEFAULT '',
        resolved_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_feedback_tickets_status ON feedback_tickets(status, created_at DESC)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS admin_chat_messages (
        id TEXT PRIMARY KEY,
        admin_key TEXT NOT NULL,
        thread_key TEXT NOT NULL,
        visitor_user_id TEXT,
        visitor_name TEXT NOT NULL DEFAULT 'Độc giả',
        sender_role TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        body TEXT NOT NULL,
        is_read_by_admin INTEGER NOT NULL DEFAULT 0,
        is_read_by_visitor INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_admin_chat_thread ON admin_chat_messages(admin_key, thread_key, created_at ASC)`
    ),
  ]);
  _supportTablesEnsured = true;
}

export async function getSupportAdminProfiles(db: D1Database): Promise<SupportAdminProfile[]> {
  const rows = await db
    .prepare(
      `SELECT LOWER(email) AS email_lc, avatar_url
       FROM users
       WHERE LOWER(email) IN ('trungykh2017@gmail.com', 'phamanhphuc1vt123@gmail.com')`
    )
    .all<{ email_lc: string; avatar_url: string | null }>()
    .catch(() => ({ results: [] as { email_lc: string; avatar_url: string | null }[] }));

  const avatarMap = new Map<string, string | null>();
  for (const r of rows.results || []) {
    if (r.avatar_url) avatarMap.set(r.email_lc, r.avatar_url);
  }

  return (['trung', 'phuc'] as AdminSupportKey[]).map((key) => {
    const { email, ...publicProfile } = SUPPORT_ADMINS_STATIC[key];
    return {
      ...publicProfile,
      avatarUrl: avatarMap.get(email.toLowerCase()) || null,
    };
  });
}

/**
 * Announcement CTA may only point at an internal path, an http(s) URL, or a
 * mailto: address. Anything else (javascript:, data:, protocol-relative
 * //host, backslash tricks) is dropped so a stored value can never become
 * a dangerous href on the homepage.
 */
export function sanitizeAnnouncementCtaUrl(raw: unknown): string {
  const value = String(raw || '').trim().slice(0, 300);
  if (!value) return '';
  if (value.startsWith('/')) return safeLocalPath(value, '');
  if (/^https?:\/\/[^\s]+$/i.test(value)) {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:' ? value : '';
    } catch {
      return '';
    }
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value)) return value;
  return '';
}

export async function getSiteAnnouncement(db: D1Database): Promise<SiteAnnouncementConfig> {
  await ensureSupportTables(db);
  const row = await db
    .prepare('SELECT * FROM site_announcement WHERE id = 1 LIMIT 1')
    .first<{
      id: number;
      enabled: number;
      badge: string;
      style: string;
      content: string;
      cta_label: string;
      cta_url: string;
      updated_by: string;
      updated_at: string;
    }>();

  if (!row) {
    return {
      id: 1,
      enabled: true,
      badge: '📢 Thông báo',
      style: 'gold',
      content:
        'Chào mừng đạo hữu đến với Thế Giới Mới! Nếu gặp lỗi trang web hoặc lỗi chương truyện, hãy gửi Góp ý hoặc nhắn trực tiếp cho 2 Quản trị viên ở góc phải trang chủ.',
      cta_label: 'Góp ý / Báo lỗi →',
      cta_url: '/feedback',
      updated_by: '',
      updated_at: '',
    };
  }

  const validStyle = (['gold', 'jade', 'event', 'urgent'].includes(row.style)
    ? row.style
    : 'gold') as SiteAnnouncementConfig['style'];

  return {
    id: 1,
    enabled: Boolean(row.enabled),
    badge: row.badge || '📢 Thông báo',
    style: validStyle,
    content: row.content || '',
    cta_label: row.cta_label || '',
    cta_url: sanitizeAnnouncementCtaUrl(row.cta_url || ''),
    updated_by: row.updated_by || '',
    updated_at: row.updated_at || '',
  };
}

export async function updateSiteAnnouncement(
  db: D1Database,
  input: {
    enabled: boolean;
    badge: string;
    style: string;
    content: string;
    ctaLabel: string;
    ctaUrl: string;
    updatedBy: string;
  }
): Promise<void> {
  await ensureSupportTables(db);
  const style = ['gold', 'jade', 'event', 'urgent'].includes(input.style) ? input.style : 'gold';
  await db
    .prepare(
      `UPDATE site_announcement
       SET enabled = ?,
           badge = ?,
           style = ?,
           content = ?,
           cta_label = ?,
           cta_url = ?,
           updated_by = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    )
    .bind(
      input.enabled ? 1 : 0,
      input.badge.trim().slice(0, 40) || '📢 Thông báo',
      style,
      input.content.trim().slice(0, 600),
      input.ctaLabel.trim().slice(0, 50),
      sanitizeAnnouncementCtaUrl(input.ctaUrl),
      input.updatedBy
    )
    .run();
}

export interface PrefilledChapterContext {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  storyId: string;
  storySlug: string;
  storyTitle: string;
  storyAuthorId?: string;
  chapterContentMd?: string;
}

export async function resolveChapterContextForFeedback(
  db: D1Database,
  opts: {
    chapterId?: string | null;
    storyId?: string | null;
    storySlug?: string | null;
    chapterNumber?: number | null;
  }
): Promise<PrefilledChapterContext | null> {
  if (opts.chapterId && opts.chapterId.trim()) {
    const row = await db
      .prepare(
        `SELECT ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title, ch.content_md,
                s.id AS story_id, s.slug AS story_slug, s.title AS story_title, s.author_id
         FROM chapters ch
         JOIN stories s ON s.id = ch.story_id
         WHERE ch.id = ? LIMIT 1`
      )
      .bind(opts.chapterId.trim())
      .first<{
        chapter_id: string;
        chapter_number: number;
        chapter_title: string;
        story_id: string;
        story_slug: string;
        story_title: string;
        author_id: string;
        content_md: string;
      }>();
    if (row) {
      return {
        chapterId: row.chapter_id,
        chapterNumber: row.chapter_number,
        chapterTitle: row.chapter_title,
        storyId: row.story_id,
        storySlug: row.story_slug,
        storyTitle: row.story_title,
        storyAuthorId: row.author_id,
        chapterContentMd: row.content_md,
      };
    }
  }

  const chNum = opts.chapterNumber && Number.isFinite(opts.chapterNumber) ? Math.floor(opts.chapterNumber) : 0;
  if (chNum > 0 && (opts.storyId || opts.storySlug)) {
    const row = opts.storyId
      ? await db
          .prepare(
            `SELECT ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title, ch.content_md,
                    s.id AS story_id, s.slug AS story_slug, s.title AS story_title, s.author_id
             FROM chapters ch
             JOIN stories s ON s.id = ch.story_id
             WHERE s.id = ? AND ch.chapter_number = ? LIMIT 1`
          )
          .bind(opts.storyId.trim(), chNum)
          .first<{
            chapter_id: string;
            chapter_number: number;
            chapter_title: string;
            story_id: string;
            story_slug: string;
            story_title: string;
            author_id: string;
            content_md: string;
          }>()
      : await db
          .prepare(
            `SELECT ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title, ch.content_md,
                    s.id AS story_id, s.slug AS story_slug, s.title AS story_title, s.author_id
             FROM chapters ch
             JOIN stories s ON s.id = ch.story_id
             WHERE s.slug = ? AND ch.chapter_number = ? LIMIT 1`
          )
          .bind((opts.storySlug || '').trim(), chNum)
          .first<{
            chapter_id: string;
            chapter_number: number;
            chapter_title: string;
            story_id: string;
            story_slug: string;
            story_title: string;
            author_id: string;
            content_md: string;
          }>();
    if (row) {
      return {
        chapterId: row.chapter_id,
        chapterNumber: row.chapter_number,
        chapterTitle: row.chapter_title,
        storyId: row.story_id,
        storySlug: row.story_slug,
        storyTitle: row.story_title,
        storyAuthorId: row.author_id,
        chapterContentMd: row.content_md,
      };
    }
  }

  return null;
}

function escapeHtmlSimple(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function createFeedbackTicket(
  env: Env,
  input: {
    ticketType: 'web' | 'chapter';
    category: string;
    body: string;
    pageUrl?: string;
    chapterId?: string | null;
    storyId?: string | null;
    storySlug?: string | null;
    chapterNumber?: number | null;
    reporterUser?: SessionUser | null;
    reporterName?: string;
    reporterContact?: string;
    errorType?: string;
    severity?: string;
    paragraphIndex?: number | null;
    paragraphId?: string | null;
    paragraphExcerpt?: string | null;
    suggestedFix?: string;
    attachment?: { key: string; name: string; type: string; size: number } | null;
  }
): Promise<FeedbackTicketRow> {
  await ensureSupportTables(env.DB);
  const cleanBody = await applyWordFilters(env.DB, input.body.trim());
  if (cleanBody.length < 5 || cleanBody.length > 3000) {
    throw new Error('Nội dung góp ý / báo lỗi cần từ 5 đến 3000 ký tự.');
  }
  if (input.reporterUser) {
    const recent = await env.DB
      .prepare(
        `SELECT COUNT(*) AS cnt FROM feedback_tickets
         WHERE reporter_user_id = ? AND created_at >= datetime('now', '-10 minutes')`
      )
      .bind(input.reporterUser.id)
      .first<{ cnt: number }>()
      .catch(() => null);
    if ((recent?.cnt || 0) >= 10) {
      throw new Error('Bạn đã gửi nhiều phiếu trong thời gian ngắn. Vui lòng đợi ít phút.');
    }
  }

  const isChapter = input.ticketType === 'chapter';
  const adminProfile = isChapter ? SUPPORT_ADMINS_STATIC.phuc : SUPPORT_ADMINS_STATIC.trung;

  const chCtx = isChapter
    ? await resolveChapterContextForFeedback(env.DB, {
        chapterId: input.chapterId,
        storyId: input.storyId,
        storySlug: input.storySlug,
        chapterNumber: input.chapterNumber,
      })
    : null;

  let storyOnlyTitle: string | null = chCtx?.storyTitle || null;
  let storyOnlySlug: string | null = chCtx?.storySlug || null;
  let storyOnlyId: string | null = chCtx?.storyId || null;

  if (isChapter && !chCtx && input.storyId) {
    const st = await env.DB.prepare('SELECT id, slug, title, author_id FROM stories WHERE id = ? LIMIT 1')
      .bind(input.storyId)
      .first<{ id: string; slug: string; title: string; author_id: string }>();
    if (st) {
      storyOnlyId = st.id;
      storyOnlySlug = st.slug;
      storyOnlyTitle = st.title;
    }
  }

  const errorTypes = new Set([
    'typo', 'missing_text', 'wrong_chapter', 'duplicate_chapter', 'formatting',
    'translation', 'broken_link', 'image', 'access', 'other',
  ]);
  const errorType = errorTypes.has(String(input.errorType || ''))
    ? String(input.errorType)
    : isChapter ? 'other' : 'other';
  const severity = ['low', 'normal', 'high', 'critical'].includes(String(input.severity || ''))
    ? String(input.severity)
    : 'normal';
  let paragraphIndex =
    typeof input.paragraphIndex === 'number' && Number.isFinite(input.paragraphIndex)
      ? Math.max(0, Math.floor(input.paragraphIndex))
      : null;
  let paragraphId = input.paragraphId ? String(input.paragraphId).slice(0, 80) : null;
  let paragraphExcerpt = String(input.paragraphExcerpt || '').trim().slice(0, 500);
  if (isChapter && chCtx && (paragraphIndex !== null || paragraphId)) {
    const hydrated = await hydrateChapterContent(env, {
      id: chCtx.chapterId,
      story_id: chCtx.storyId,
      chapter_number: chCtx.chapterNumber,
      content_md: chCtx.chapterContentMd || '',
    } as any).catch(() => null);
    const content = hydrated?.content_md || chCtx.chapterContentMd || '';
    const paragraphs = extractParagraphAnchors(content || '');
    const resolved = resolveParagraphAnchor(paragraphs, {
      paragraphId,
      paragraphIndex,
      paragraphExcerpt,
    });
    if (resolved) {
      paragraphIndex = resolved.index;
      paragraphId = resolved.id;
      paragraphExcerpt = resolved.excerpt;
    }
  }
  const dedupeKey =
    isChapter && chCtx?.chapterId
      ? `${chCtx.chapterId}:${errorType}:${paragraphId || (paragraphIndex === null ? 'chapter' : `idx-${paragraphIndex}`)}`
      : null;
  if (dedupeKey) {
    const duplicate = await env.DB
      .prepare(
        `SELECT * FROM feedback_tickets
         WHERE dedupe_key = ? AND status IN ('open', 'in_progress')
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(dedupeKey)
      .first<FeedbackTicketRow>()
      .catch(() => null);
    if (duplicate) {
      await env.DB.batch([
        env.DB
          .prepare(
            `UPDATE feedback_tickets SET duplicate_count = COALESCE(duplicate_count, 0) + 1,
                    updated_at = datetime('now') WHERE id = ?`
          )
          .bind(duplicate.id),
        env.DB
          .prepare(
            `INSERT INTO feedback_ticket_events (
               id, ticket_id, actor_user_id, actor_name, event_type, from_status, to_status, note
             ) VALUES (?, ?, ?, ?, 'duplicate_report', ?, ?, ?)`
          )
          .bind(
            `fte-${crypto.randomUUID().slice(0, 12)}`,
            duplicate.id,
            input.reporterUser?.id || null,
            input.reporterUser?.display_name || input.reporterName || 'Độc giả',
            duplicate.status,
            duplicate.status,
            'Một độc giả khác cũng báo cùng lỗi này.'
          ),
      ]).catch(() => {});
      return { ...duplicate, duplicate_count: (duplicate.duplicate_count || 0) + 1, deduplicated: true };
    }
  }

  const id = `fb-${crypto.randomUUID().slice(0, 10)}`;
  const reporterName =
    (input.reporterUser?.display_name || input.reporterName || 'Độc giả').trim().slice(0, 60) || 'Độc giả';
  const reporterContact =
    (input.reporterContact || input.reporterUser?.email || '').trim().slice(0, 120);
  const category =
    input.category.trim().slice(0, 80) ||
    (isChapter ? 'Báo lỗi nội dung chương' : 'Góp ý trang web');
  const pageUrl = (input.pageUrl || '').trim().slice(0, 300);
  const suggestedFix = (await applyWordFilters(env.DB, String(input.suggestedFix || '').trim())).slice(0, 2000);
  const attachment = input.attachment || null;
  const adminUserRow = await env.DB.prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1')
    .bind(adminProfile.email.toLowerCase())
    .first<{ id: string }>()
    .catch(() => null);

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO feedback_tickets (
        id, ticket_type, assigned_admin_email, assigned_admin_name,
        category, body, page_url,
        story_id, story_slug, story_title,
        chapter_id, chapter_number, chapter_title,
        reporter_user_id, reporter_name, reporter_contact, status,
        error_type, severity, paragraph_index, paragraph_id, paragraph_excerpt,
        suggested_fix, attachment_r2_key, attachment_name, attachment_type,
        attachment_size, dedupe_key, assigned_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open',
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id,
      isChapter ? 'chapter' : 'web',
      adminProfile.email,
      adminProfile.name,
      category,
      cleanBody.slice(0, 3000),
      pageUrl,
      storyOnlyId,
      storyOnlySlug,
      storyOnlyTitle,
      chCtx?.chapterId || null,
      chCtx?.chapterNumber ?? null,
      chCtx?.chapterTitle || null,
      input.reporterUser?.id || null,
      reporterName,
      reporterContact,
      errorType,
      severity,
      paragraphIndex,
      paragraphId,
      paragraphExcerpt,
      suggestedFix,
      attachment?.key || null,
      attachment?.name || '',
      attachment?.type || '',
      attachment?.size || 0,
      dedupeKey,
      adminUserRow?.id || chCtx?.storyAuthorId || null
    ),
    env.DB.prepare(
      `INSERT INTO feedback_ticket_events (
         id, ticket_id, actor_user_id, actor_name, event_type, from_status, to_status, note
       ) VALUES (?, ?, ?, ?, 'created', '', 'open', ?)`
    ).bind(
      `fte-${crypto.randomUUID().slice(0, 12)}`,
      id,
      input.reporterUser?.id || null,
      reporterName,
      category
    ),
  ]);
  // Notify target Admin inside the app if they have a user row
  const adminUser = adminUserRow;

  const oneTapEditPath =
    isChapter && (chCtx?.chapterId || input.chapterId)
      ? `/studio/chapter/${encodeURIComponent(chCtx?.chapterId || String(input.chapterId))}?feedback_id=${encodeURIComponent(id)}`
      : '/admin#feedback-center';

  if (adminUser) {
    await createNotification(env.DB, {
      userId: adminUser.id,
      type: isChapter ? 'chapter_feedback' : 'web_feedback',
      title: isChapter
        ? `🛠 Báo lỗi chương mới (${storyOnlyTitle || 'Truyện'}${chCtx ? ` · C.${chCtx.chapterNumber}` : ''})`
        : `🌐 Góp ý trang web mới từ ${reporterName}`,
      body: `[${category}] ${cleanBody.slice(0, 140)}`,
      linkUrl: oneTapEditPath,
    }).catch(() => {});
  }

  if (
    isChapter &&
    chCtx?.storyAuthorId &&
    chCtx.storyAuthorId !== input.reporterUser?.id &&
    chCtx.storyAuthorId !== adminUser?.id
  ) {
    await createNotification(env.DB, {
      userId: chCtx.storyAuthorId,
      type: 'chapter_feedback',
      title: `Báo lỗi mới trong "${storyOnlyTitle || 'truyện của bạn'}"`,
      body: `[${category}] ${cleanBody.slice(0, 140)}`,
      linkUrl: oneTapEditPath,
    }).catch(() => {});
  }

  // Also send email notification to the assigned Admin (Hoàng Ngọc Trung or Phạm Anh Phúc) if Resend is active
  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/+$/, '');
  const fullActionUrl = `${appUrl}${oneTapEditPath}`;
  const subject = isChapter
    ? `[Báo lỗi Chương] ${storyOnlyTitle || ''} ${chCtx ? `- Chương ${chCtx.chapterNumber}` : ''} (${id})`
    : `[Góp ý Web] ${category} — từ ${reporterName}`;

  const emailHtml = `
    <div style="font-family:system-ui,sans-serif;line-height:1.6;color:#1e293b;max-width:600px;">
      <h2 style="margin:0 0 10px;color:#0f172a;">${escapeHtmlSimple(subject)}</h2>
      <p style="margin:0 0 8px;">Xin chào <strong>${escapeHtmlSimple(adminProfile.name)}</strong>,</p>
      <p style="margin:0 0 12px;">Độc giả <strong>${escapeHtmlSimple(reporterName)}</strong> vừa gửi một phiếu ${isChapter ? 'báo lỗi chương truyện' : 'góp ý / báo lỗi trang web'}:</p>
      <div style="padding:14px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;margin-bottom:14px;">
        <div><strong>Phân loại:</strong> ${escapeHtmlSimple(category)}</div>
        ${storyOnlyTitle ? `<div><strong>Tác phẩm:</strong> ${escapeHtmlSimple(storyOnlyTitle)}</div>` : ''}
        ${chCtx ? `<div><strong>Chương:</strong> Chương ${chCtx.chapterNumber}${chCtx.chapterTitle ? `: ${escapeHtmlSimple(chCtx.chapterTitle)}` : ''}</div>` : ''}
        ${chCtx?.chapterId ? `<div><strong>Mã chương:</strong> <code>${escapeHtmlSimple(chCtx.chapterId)}</code></div>` : ''}
        ${pageUrl ? `<div><strong>Trang:</strong> ${escapeHtmlSimple(pageUrl)}</div>` : ''}
        <div><strong>Loại lỗi:</strong> ${escapeHtmlSimple(errorType)} · <strong>Mức độ:</strong> ${escapeHtmlSimple(severity)}</div>
        ${paragraphExcerpt ? `<div><strong>Đoạn liên quan:</strong> ${escapeHtmlSimple(paragraphExcerpt)}</div>` : ''}
        ${suggestedFix ? `<div><strong>Đề xuất sửa:</strong> ${escapeHtmlSimple(suggestedFix)}</div>` : ''}
        <hr style="border:none;border-top:1px dashed #cbd5e1;margin:10px 0;" />
        <div style="white-space:pre-line;">${escapeHtmlSimple(cleanBody)}</div>
      </div>
      <a href="${escapeHtmlSimple(fullActionUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#0d9488;color:#ffffff;font-weight:700;text-decoration:none;">
        ${isChapter && chCtx?.chapterId ? '⚡ Mở Sửa Chương 1 Chạm' : '🛡 Xem trong Bảng Quản Trị'}
      </a>
    </div>
  `;

  await sendResendEmail(env, {
    emailType: isChapter ? 'feedback_chapter' : 'feedback_web',
    to: adminProfile.email,
    subject,
    html: emailHtml,
  }).catch(() => {});

  const created = await getFeedbackTicketById(env.DB, id);
  return created!;
}

export async function getFeedbackTicketById(
  db: D1Database,
  id: string
): Promise<FeedbackTicketRow | null> {
  await ensureSupportTables(db);
  return db
    .prepare('SELECT * FROM feedback_tickets WHERE id = ? LIMIT 1')
    .bind(id)
    .first<FeedbackTicketRow>();
}

export async function listFeedbackTickets(
  db: D1Database,
  opts?: {
    ticketType?: 'all' | 'web' | 'chapter';
    status?: 'all' | 'open' | 'in_progress' | 'resolved' | 'dismissed';
    limit?: number;
  }
): Promise<FeedbackTicketRow[]> {
  await ensureSupportTables(db);
  const where: string[] = [];
  const binds: unknown[] = [];

  if (opts?.ticketType === 'web' || opts?.ticketType === 'chapter') {
    where.push('ticket_type = ?');
    binds.push(opts.ticketType);
  }
  if (opts?.status === 'open' || opts?.status === 'in_progress' || opts?.status === 'resolved' || opts?.status === 'dismissed') {
    where.push('status = ?');
    binds.push(opts.status);
  }
  const limit = Math.min(Math.max(opts?.limit || 50, 1), 150);
  const sql = `SELECT * FROM feedback_tickets ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN status IN ('open', 'in_progress') THEN 0 ELSE 1 END ASC, created_at DESC LIMIT ?`;
  const res = await db
    .prepare(sql)
    .bind(...binds, limit)
    .all<FeedbackTicketRow>();
  return res.results || [];
}

export async function resolveFeedbackTicket(
  db: D1Database,
  input: {
    id: string;
    status: 'resolved' | 'dismissed' | 'open' | 'in_progress';
    resolvedBy: string;
    actorUserId?: string | null;
    adminNote?: string;
  }
): Promise<FeedbackTicketRow | null> {
  await ensureSupportTables(db);
  const existing = await getFeedbackTicketById(db, input.id);
  if (!existing) return null;
  const note = (input.adminNote || '').trim().slice(0, 2000);
  const closed = input.status === 'resolved' || input.status === 'dismissed';
  await db.batch([
    db
      .prepare(
        `UPDATE feedback_tickets
         SET status = ?,
             resolved_by = CASE WHEN ? IN ('resolved', 'dismissed') THEN ? ELSE resolved_by END,
             admin_note = CASE WHEN ? != '' THEN ? ELSE admin_note END,
             first_response_at = COALESCE(first_response_at, datetime('now')),
             closed_at = CASE WHEN ? THEN datetime('now') ELSE NULL END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(input.status, input.status, input.resolvedBy, note, note, closed ? 1 : 0, input.id),
    db
      .prepare(
        `INSERT INTO feedback_ticket_events (
           id, ticket_id, actor_user_id, actor_name, event_type, from_status, to_status, note
         ) VALUES (?, ?, ?, ?, 'status_changed', ?, ?, ?)`
      )
      .bind(
        `fte-${crypto.randomUUID().slice(0, 12)}`,
        input.id,
        input.actorUserId || null,
        input.resolvedBy,
        existing.status,
        input.status,
        note
      ),
  ]);

  if (existing.reporter_user_id && existing.status !== input.status) {
    const statusLabel =
      input.status === 'in_progress'
        ? 'đang được xử lý'
        : input.status === 'resolved'
          ? 'đã được xử lý'
          : input.status === 'dismissed'
            ? 'đã đóng'
            : 'đã mở lại';
    await createNotification(db, {
      userId: existing.reporter_user_id,
      type: 'feedback_ticket_status',
      title: `Phiếu báo lỗi ${existing.id} ${statusLabel}`,
      body: note || `Trạng thái mới: ${statusLabel}.`,
      linkUrl: `/feedback/tickets/${encodeURIComponent(existing.id)}`,
    }).catch(() => {});
  }
  return getFeedbackTicketById(db, input.id);
}

export async function listReporterFeedbackTickets(
  db: D1Database,
  reporterUserId: string,
  limit = 50
): Promise<Array<Record<string, unknown>>> {
  await ensureSupportTables(db);
  const res = await db
    .prepare(
      `SELECT id, ticket_type, category, body, page_url, story_id, story_slug, story_title,
              chapter_id, chapter_number, chapter_title, status, admin_note,
              error_type, severity, paragraph_index, paragraph_id, paragraph_excerpt,
              suggested_fix, attachment_name, attachment_size, duplicate_count,
              created_at, updated_at, closed_at
       FROM feedback_tickets
       WHERE reporter_user_id = ?
       ORDER BY created_at DESC LIMIT ?`
    )
    .bind(reporterUserId, Math.max(1, Math.min(100, limit)))
    .all<Record<string, unknown>>();
  return res.results || [];
}

export async function getReporterFeedbackTicket(
  db: D1Database,
  ticketId: string,
  reporterUserId: string
): Promise<{ ticket: Record<string, unknown>; events: FeedbackTicketEventRow[] } | null> {
  await ensureSupportTables(db);
  const ticket = await db
    .prepare(
      `SELECT id, ticket_type, category, body, page_url, story_id, story_slug, story_title,
              chapter_id, chapter_number, chapter_title, status, admin_note,
              error_type, severity, paragraph_index, paragraph_id, paragraph_excerpt,
              suggested_fix, attachment_name, attachment_size, duplicate_count,
              created_at, updated_at, closed_at
       FROM feedback_tickets
       WHERE id = ? AND reporter_user_id = ? LIMIT 1`
    )
    .bind(ticketId, reporterUserId)
    .first<Record<string, unknown>>();
  if (!ticket) return null;
  const events = await db
    .prepare(
      `SELECT id, ticket_id, actor_user_id, actor_name, event_type,
              from_status, to_status, note, created_at
       FROM feedback_ticket_events WHERE ticket_id = ? ORDER BY created_at ASC LIMIT 100`
    )
    .bind(ticketId)
    .all<FeedbackTicketEventRow>();
  return { ticket, events: events.results || [] };
}

// --- 2-ADMIN DIRECT AVATAR CHAT ---
export async function listChatMessagesForThread(
  db: D1Database,
  adminKey: AdminSupportKey,
  threadKey: string,
  viewerIsAdmin = false
): Promise<AdminChatMessageRow[]> {
  await ensureSupportTables(db);
  if (viewerIsAdmin) {
    await db
      .prepare(
        'UPDATE admin_chat_messages SET is_read_by_admin = 1 WHERE admin_key = ? AND thread_key = ? AND is_read_by_admin = 0'
      )
      .bind(adminKey, threadKey)
      .run()
      .catch(() => {});
  } else {
    await db
      .prepare(
        'UPDATE admin_chat_messages SET is_read_by_visitor = 1 WHERE admin_key = ? AND thread_key = ? AND is_read_by_visitor = 0'
      )
      .bind(adminKey, threadKey)
      .run()
      .catch(() => {});
  }

  const res = await db
    .prepare(
      `SELECT * FROM admin_chat_messages
       WHERE admin_key = ? AND thread_key = ?
       ORDER BY created_at ASC
       LIMIT 100`
    )
    .bind(adminKey, threadKey)
    .all<AdminChatMessageRow>();
  return res.results || [];
}

export async function postAdminChatMessage(
  db: D1Database,
  input: {
    adminKey: AdminSupportKey;
    threadKey: string;
    visitorUserId?: string | null;
    visitorName: string;
    senderRole: 'visitor' | 'admin';
    senderName: string;
    body: string;
  }
): Promise<AdminChatMessageRow> {
  await ensureSupportTables(db);
  const cleanBody = await applyWordFilters(db, input.body.trim());
  if (!cleanBody) {
    throw new Error('Vui lòng nhập nội dung tin nhắn.');
  }

  const id = `msg-${crypto.randomUUID().slice(0, 10)}`;
  const adminProfile = SUPPORT_ADMINS_STATIC[input.adminKey];
  const isFromAdmin = input.senderRole === 'admin';
  const vName = input.visitorName.trim().slice(0, 60) || 'Độc giả';

  await db
    .prepare(
      `INSERT INTO admin_chat_messages (
        id, admin_key, thread_key, visitor_user_id, visitor_name,
        sender_role, sender_name, body, is_read_by_admin, is_read_by_visitor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      input.adminKey,
      input.threadKey,
      input.visitorUserId || null,
      vName,
      input.senderRole,
      input.senderName.trim().slice(0, 60) || (isFromAdmin ? adminProfile.name : vName),
      cleanBody.slice(0, 1500),
      isFromAdmin ? 1 : 0,
      isFromAdmin ? 0 : 1
    )
    .run();

  if (!isFromAdmin) {
    const adminUser = await db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1')
      .bind(adminProfile.email.toLowerCase())
      .first<{ id: string }>()
      .catch(() => null);
    if (adminUser) {
      await createNotification(db, {
        userId: adminUser.id,
        type: 'admin_chat',
        title: `💬 Tin nhắn chat mới từ ${vName}`,
        body: cleanBody.slice(0, 120),
        linkUrl: '/admin#admin-chat-center',
      }).catch(() => {});
    }
  } else {
    const targetUserId =
      input.visitorUserId ||
      (input.threadKey.startsWith('user:') ? input.threadKey.slice(5) : null);
    if (targetUserId) {
      await createNotification(db, {
        userId: targetUserId,
        type: 'admin_chat_reply',
        title: `💬 ${adminProfile.name} vừa trả lời tin nhắn của bạn`,
        body: cleanBody.slice(0, 120),
        linkUrl: `/?open_chat=${input.adminKey}`,
      }).catch(() => {});
    }
  }

  const row = await db
    .prepare('SELECT * FROM admin_chat_messages WHERE id = ? LIMIT 1')
    .bind(id)
    .first<AdminChatMessageRow>();
  return row!;
}

export async function listAdminChatThreads(
  db: D1Database,
  adminKey?: AdminSupportKey | 'all',
  limit = 40
): Promise<AdminChatThreadSummary[]> {
  await ensureSupportTables(db);
  const filterClause = adminKey === 'trung' || adminKey === 'phuc' ? 'WHERE m.admin_key = ?' : '';
  const binds: unknown[] = [];
  if (filterClause) binds.push(adminKey);
  binds.push(Math.min(Math.max(limit, 1), 100));

  const res = await db
    .prepare(
      `SELECT m.admin_key,
              m.thread_key,
              MAX(m.visitor_user_id) AS visitor_user_id,
              MAX(m.visitor_name) AS visitor_name,
              (SELECT m2.body FROM admin_chat_messages m2
               WHERE m2.admin_key = m.admin_key AND m2.thread_key = m.thread_key
               ORDER BY m2.created_at DESC, m2.rowid DESC LIMIT 1) AS last_body,
              (SELECT m2.sender_role FROM admin_chat_messages m2
               WHERE m2.admin_key = m.admin_key AND m2.thread_key = m.thread_key
               ORDER BY m2.created_at DESC, m2.rowid DESC LIMIT 1) AS last_sender_role,
              MAX(m.created_at) AS last_at,
              SUM(CASE WHEN m.is_read_by_admin = 0 AND m.sender_role = 'visitor' THEN 1 ELSE 0 END) AS unread_count
       FROM admin_chat_messages m
       ${filterClause}
       GROUP BY m.admin_key, m.thread_key
       ORDER BY unread_count DESC, last_at DESC
       LIMIT ?`
    )
    .bind(...binds)
    .all<AdminChatThreadSummary>();

  return res.results || [];
}
