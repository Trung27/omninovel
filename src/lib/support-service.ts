import type { Env, SessionUser } from '../types';
import { createNotification } from './social-service';
import { applyWordFilters } from './advanced-service';
import { sendResendEmail } from './email-service';

export type AdminSupportKey = 'trung' | 'phuc';

export interface SupportAdminProfile {
  key: AdminSupportKey;
  name: string;
  email: string;
  initials: string;
  roleTitle: string;
  specialty: string;
  accentColor: string;
  avatarUrl: string | null;
}

export const SUPPORT_ADMINS_STATIC: Record<AdminSupportKey, Omit<SupportAdminProfile, 'avatarUrl'>> = {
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
  status: 'open' | 'resolved' | 'dismissed';
  admin_note: string;
  resolved_by: string;
  created_at: string;
  updated_at: string;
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
    const base = SUPPORT_ADMINS_STATIC[key];
    return {
      ...base,
      avatarUrl: avatarMap.get(base.email.toLowerCase()) || null,
    };
  });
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
    cta_url: row.cta_url || '',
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
      input.ctaUrl.trim().slice(0, 300),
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
        `SELECT ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title,
                s.id AS story_id, s.slug AS story_slug, s.title AS story_title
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
      }>();
    if (row) {
      return {
        chapterId: row.chapter_id,
        chapterNumber: row.chapter_number,
        chapterTitle: row.chapter_title,
        storyId: row.story_id,
        storySlug: row.story_slug,
        storyTitle: row.story_title,
      };
    }
  }

  const chNum = opts.chapterNumber && Number.isFinite(opts.chapterNumber) ? Math.floor(opts.chapterNumber) : 0;
  if (chNum > 0 && (opts.storyId || opts.storySlug)) {
    const row = opts.storyId
      ? await db
          .prepare(
            `SELECT ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title,
                    s.id AS story_id, s.slug AS story_slug, s.title AS story_title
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
          }>()
      : await db
          .prepare(
            `SELECT ch.id AS chapter_id, ch.chapter_number, ch.title AS chapter_title,
                    s.id AS story_id, s.slug AS story_slug, s.title AS story_title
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
          }>();
    if (row) {
      return {
        chapterId: row.chapter_id,
        chapterNumber: row.chapter_number,
        chapterTitle: row.chapter_title,
        storyId: row.story_id,
        storySlug: row.story_slug,
        storyTitle: row.story_title,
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
  }
): Promise<FeedbackTicketRow> {
  await ensureSupportTables(env.DB);
  const cleanBody = await applyWordFilters(env.DB, input.body.trim());
  if (cleanBody.length < 5) {
    throw new Error('Nội dung góp ý / báo lỗi cần ít nhất 5 ký tự.');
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
    const st = await env.DB.prepare('SELECT id, slug, title FROM stories WHERE id = ? LIMIT 1')
      .bind(input.storyId)
      .first<{ id: string; slug: string; title: string }>();
    if (st) {
      storyOnlyId = st.id;
      storyOnlySlug = st.slug;
      storyOnlyTitle = st.title;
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

  await env.DB.prepare(
    `INSERT INTO feedback_tickets (
      id, ticket_type, assigned_admin_email, assigned_admin_name,
      category, body, page_url,
      story_id, story_slug, story_title,
      chapter_id, chapter_number, chapter_title,
      reporter_user_id, reporter_name, reporter_contact, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
  )
    .bind(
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
      chCtx?.chapterId || (input.chapterId ? input.chapterId.trim() : null),
      chCtx?.chapterNumber ?? (input.chapterNumber || null),
      chCtx?.chapterTitle || null,
      input.reporterUser?.id || null,
      reporterName,
      reporterContact
    )
    .run();

  // Notify target Admin inside the app if they have a user row
  const adminUser = await env.DB.prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1')
    .bind(adminProfile.email.toLowerCase())
    .first<{ id: string }>()
    .catch(() => null);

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
      <p style="margin:0 0 12px;">Độc giả <strong>${escapeHtmlSimple(reporterName)}</strong> ${reporterContact ? `(${escapeHtmlSimple(reporterContact)})` : ''} vừa gửi một phiếu ${isChapter ? 'báo lỗi chương truyện' : 'góp ý / báo lỗi trang web'}:</p>
      <div style="padding:14px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;margin-bottom:14px;">
        <div><strong>Phân loại:</strong> ${escapeHtmlSimple(category)}</div>
        ${storyOnlyTitle ? `<div><strong>Tác phẩm:</strong> ${escapeHtmlSimple(storyOnlyTitle)}</div>` : ''}
        ${chCtx ? `<div><strong>Chương:</strong> Chương ${chCtx.chapterNumber}: ${escapeHtmlSimple(chCtx.chapterTitle)}</div>` : ''}
        ${chCtx?.chapterId ? `<div><strong>Mã chương:</strong> <code>${escapeHtmlSimple(chCtx.chapterId)}</code></div>` : ''}
        ${pageUrl ? `<div><strong>Trang:</strong> ${escapeHtmlSimple(pageUrl)}</div>` : ''}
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
    status?: 'all' | 'open' | 'resolved' | 'dismissed';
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
  if (opts?.status === 'open' || opts?.status === 'resolved' || opts?.status === 'dismissed') {
    where.push('status = ?');
    binds.push(opts.status);
  }
  const limit = Math.min(Math.max(opts?.limit || 50, 1), 150);
  const sql = `SELECT * FROM feedback_tickets ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END ASC, created_at DESC LIMIT ?`;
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
    status: 'resolved' | 'dismissed' | 'open';
    resolvedBy: string;
    adminNote?: string;
  }
): Promise<FeedbackTicketRow | null> {
  await ensureSupportTables(db);
  const existing = await getFeedbackTicketById(db, input.id);
  if (!existing) return null;

  await db
    .prepare(
      `UPDATE feedback_tickets
       SET status = ?,
           resolved_by = ?,
           admin_note = CASE WHEN ? != '' THEN ? ELSE admin_note END,
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(
      input.status,
      input.resolvedBy,
      (input.adminNote || '').trim(),
      (input.adminNote || '').trim(),
      input.id
    )
    .run();

  if (input.status === 'resolved' && existing.reporter_user_id) {
    const linkUrl =
      existing.story_slug && existing.chapter_number
        ? `/story/${existing.story_slug}/chapter/${existing.chapter_number}`
        : '/feedback';
    await createNotification(db, {
      userId: existing.reporter_user_id,
      type: 'feedback_resolved',
      title:
        existing.ticket_type === 'chapter'
          ? `✓ Đã sửa lỗi Chương ${existing.chapter_number || ''} (${existing.story_title || ''})`
          : `✓ Góp ý trang web của bạn đã được xử lý`,
      body: input.adminNote
        ? `Phản hồi từ Quản trị viên: ${input.adminNote}`
        : `Cảm ơn đạo hữu đã đóng góp cho Thế Giới Mới!`,
      linkUrl,
    }).catch(() => {});
  }

  return getFeedbackTicketById(db, input.id);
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
