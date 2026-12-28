import type { Env, SessionUser } from '../types';
import { hashPassword, normalizeEmail, verifyPassword } from './auth';
import { ensureDot5Schema, writeDot5Audit } from './dot5-schema';
import { sendResendEmail } from './email-service';
import { normalizeSearchText } from './search-text';
import { createNotification } from './social-service';
import { ensureNominationTablesOnce } from './nomination-service';

export interface UserSettings {
  notify_comments: number;
  notify_replies: number;
  notify_likes: number;
  notify_chapters: number;
  notify_requests: number;
  notify_tickets: number;
  email_notifications: number;
  profile_public: number;
  show_library: number;
  show_following: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  notify_comments: 1,
  notify_replies: 1,
  notify_likes: 1,
  notify_chapters: 1,
  notify_requests: 1,
  notify_tickets: 1,
  email_notifications: 1,
  profile_public: 1,
  show_library: 0,
  show_following: 0,
};

export async function getUserSettings(db: D1Database, userId: string): Promise<UserSettings> {
  await ensureDot5Schema(db);
  const row = await db
    .prepare('SELECT * FROM user_settings WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<Record<string, number>>()
    .catch(() => null);
  return { ...DEFAULT_USER_SETTINGS, ...(row || {}) };
}

export async function saveUserSettings(
  db: D1Database,
  userId: string,
  input: Partial<Record<keyof UserSettings, boolean | number>>
): Promise<UserSettings> {
  await ensureDot5Schema(db);
  const current = await getUserSettings(db, userId);
  const next = { ...current };
  for (const key of Object.keys(DEFAULT_USER_SETTINGS) as Array<keyof UserSettings>) {
    if (input[key] !== undefined) next[key] = input[key] ? 1 : 0;
  }
  await db
    .prepare(
      `INSERT INTO user_settings (
         user_id, notify_comments, notify_replies, notify_likes, notify_chapters,
         notify_requests, notify_tickets, email_notifications, profile_public,
         show_library, show_following, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         notify_comments = excluded.notify_comments,
         notify_replies = excluded.notify_replies,
         notify_likes = excluded.notify_likes,
         notify_chapters = excluded.notify_chapters,
         notify_requests = excluded.notify_requests,
         notify_tickets = excluded.notify_tickets,
         email_notifications = excluded.email_notifications,
         profile_public = excluded.profile_public,
         show_library = excluded.show_library,
         show_following = excluded.show_following,
         updated_at = datetime('now')`
    )
    .bind(
      userId,
      next.notify_comments,
      next.notify_replies,
      next.notify_likes,
      next.notify_chapters,
      next.notify_requests,
      next.notify_tickets,
      next.email_notifications,
      next.profile_public,
      next.show_library,
      next.show_following
    )
    .run();
  return next;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function requestEmailChange(
  env: Env,
  user: SessionUser,
  newEmailRaw: string,
  currentPassword: string
): Promise<void> {
  await ensureDot5Schema(env.DB);
  const newEmail = normalizeEmail(newEmailRaw);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) throw new Error('Email mới không hợp lệ.');
  if (newEmail === normalizeEmail(user.email)) throw new Error('Email mới trùng email hiện tại.');
  const account = await env.DB
    .prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first<{ password_hash: string | null }>();
  if (account?.password_hash) {
    if (!(await verifyPassword(currentPassword, account.password_hash))) {
      throw new Error('Mật khẩu hiện tại không đúng.');
    }
  }
  const existing = await env.DB
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ? LIMIT 1')
    .bind(newEmail, user.id)
    .first();
  if (existing) throw new Error('Email này đã được dùng cho tài khoản khác.');
  const recent = await env.DB
    .prepare(
      `SELECT COUNT(*) AS cnt FROM account_action_tokens
       WHERE user_id = ? AND action_type = 'email_change'
         AND created_at >= datetime('now', '-1 hour')`
    )
    .bind(user.id)
    .first<{ cnt: number }>();
  if ((recent?.cnt || 0) >= 3) throw new Error('Bạn đã yêu cầu đổi email quá nhiều lần trong một giờ.');

  const rawToken = randomToken();
  const tokenId = `aat-${crypto.randomUUID().slice(0, 12)}`;
  await env.DB
    .prepare(
      `INSERT INTO account_action_tokens (
         id, user_id, action_type, token_hash, new_email, expires_at
       ) VALUES (?, ?, 'email_change', ?, ?, datetime('now', '+30 minutes'))`
    )
    .bind(tokenId, user.id, await sha256Hex(rawToken), newEmail)
    .run();
  const appUrl = (env.APP_URL || 'https://thegioimoiomninovel.id.vn').replace(/\/+$/, '');
  const link = `${appUrl}/settings/email/confirm?token=${encodeURIComponent(rawToken)}`;
  const sent = await sendResendEmail(env, {
    emailType: 'email_change_verification',
    to: newEmail,
    subject: 'Xác minh đổi email tài khoản Thế Giới Mới',
    html: `<p>Bạn vừa yêu cầu dùng địa chỉ này cho tài khoản Thế Giới Mới.</p><p><a href="${link}">Xác minh đổi email</a> (hiệu lực 30 phút).</p><p>Nếu không phải bạn, hãy bỏ qua email này.</p>`,
    text: `Xác minh đổi email (hiệu lực 30 phút): ${link}`,
  });
  if (!sent.ok) {
    await env.DB.prepare('DELETE FROM account_action_tokens WHERE id = ?').bind(tokenId).run().catch(() => {});
    throw new Error('Chưa thể gửi email xác minh. Email tài khoản chưa thay đổi.');
  }
  await writeDot5Audit(env.DB, user, {action: 'settings.email_change_requested',
    targetType: 'user',
    targetId: user.id,
    details: 'Đã gửi email xác minh tới địa chỉ mới.',
  });
}

export async function confirmEmailChange(
  db: D1Database,
  rawToken: string
): Promise<{ userId: string; sessionVersion: number }> {
  await ensureDot5Schema(db);
  if (!rawToken || rawToken.length < 32) throw new Error('Liên kết xác minh không hợp lệ.');
  const token = await db
    .prepare(
      `SELECT id, user_id, new_email FROM account_action_tokens
       WHERE token_hash = ? AND action_type = 'email_change' AND used_at IS NULL
         AND expires_at > datetime('now') LIMIT 1`
    )
    .bind(await sha256Hex(rawToken.trim()))
    .first<{ id: string; user_id: string; new_email: string }>();
  if (!token) throw new Error('Liên kết xác minh đã hết hạn hoặc đã được dùng.');
  const existing = await db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ? LIMIT 1')
    .bind(token.new_email, token.user_id)
    .first();
  if (existing) throw new Error('Email này đã được dùng cho tài khoản khác.');
  await db.batch([
    db
      .prepare(
        `UPDATE users SET email = ?, session_version = COALESCE(session_version, 1) + 1,
                updated_at = datetime('now') WHERE id = ?`
      )
      .bind(token.new_email, token.user_id),
    db
      .prepare("UPDATE account_action_tokens SET used_at = datetime('now') WHERE id = ?")
      .bind(token.id),
    db
      .prepare(
        `UPDATE account_action_tokens SET used_at = datetime('now')
         WHERE user_id = ? AND action_type = 'email_change' AND used_at IS NULL`
      )
      .bind(token.user_id),
  ]);
  const user = await db
    .prepare('SELECT session_version FROM users WHERE id = ? LIMIT 1')
    .bind(token.user_id)
    .first<{ session_version: number }>();
  await writeDot5Audit(db, { id: token.user_id, email: '', role: 'reader' }, {
    action: 'settings.email_changed',
    targetType: 'user',
    targetId: token.user_id,
    details: 'Email đã được xác minh và thay đổi; các phiên cũ đã bị thu hồi.',
  });
  return { userId: token.user_id, sessionVersion: user?.session_version || 1 };
}

export async function changeOwnPassword(
  db: D1Database,
  user: SessionUser,
  currentPassword: string,
  newPassword: string
): Promise<number> {
  await ensureDot5Schema(db);
  if (newPassword.length < 8 || newPassword.length > 200) {
    throw new Error('Mật khẩu mới cần từ 8 đến 200 ký tự.');
  }
  const account = await db
    .prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first<{ password_hash: string | null }>();
  if (!account?.password_hash) {
    throw new Error('Tài khoản đăng nhập bằng nhà cung cấp bên ngoài chưa có mật khẩu riêng. Hãy dùng luồng đặt lại mật khẩu qua email nếu được bật.');
  }
  if (!(await verifyPassword(currentPassword, account.password_hash))) {
    throw new Error('Mật khẩu hiện tại không đúng.');
  }
  if (await verifyPassword(newPassword, account.password_hash)) {
    throw new Error('Mật khẩu mới cần khác mật khẩu hiện tại.');
  }
  await db
    .prepare(
      `UPDATE users SET password_hash = ?, session_version = COALESCE(session_version, 1) + 1,
              updated_at = datetime('now') WHERE id = ?`
    )
    .bind(await hashPassword(newPassword), user.id)
    .run();
  const row = await db
    .prepare('SELECT session_version FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ session_version: number }>();
  await writeDot5Audit(db, user, {action: 'settings.password_changed',
    targetType: 'user',
    targetId: user.id,
    details: 'Mật khẩu đã đổi; các phiên cũ đã bị thu hồi.',
  });
  return row?.session_version || 1;
}

export async function revokeAllSessions(db: D1Database, user: SessionUser): Promise<number> {
  await ensureDot5Schema(db);
  await db
    .prepare(
      `UPDATE users SET session_version = COALESCE(session_version, 1) + 1,
              updated_at = datetime('now') WHERE id = ?`
    )
    .bind(user.id)
    .run();
  const row = await db
    .prepare('SELECT session_version FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ session_version: number }>();
  await writeDot5Audit(db, user, {action: 'settings.sessions_revoked',
    targetType: 'user',
    targetId: user.id,
    details: 'Đã thu hồi mọi phiên đăng nhập cũ.',
  });
  return row?.session_version || 1;
}

export async function requestAccountDeletion(
  db: D1Database,
  user: SessionUser,
  currentPassword: string
): Promise<string> {
  await ensureDot5Schema(db);
  const account = await db
    .prepare('SELECT password_hash, deletion_scheduled_at FROM users WHERE id = ? LIMIT 1')
    .bind(user.id)
    .first<{ password_hash: string | null; deletion_scheduled_at: string | null }>();
  if (account?.deletion_scheduled_at) return account.deletion_scheduled_at;
  if (account?.password_hash && !(await verifyPassword(currentPassword, account.password_hash))) {
    throw new Error('Mật khẩu hiện tại không đúng.');
  }
  await db
    .prepare(
      `UPDATE users SET deletion_requested_at = datetime('now'),
              deletion_scheduled_at = datetime('now', '+30 days'),
              updated_at = datetime('now') WHERE id = ?`
    )
    .bind(user.id)
    .run();
  const row = await db
    .prepare('SELECT deletion_scheduled_at FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ deletion_scheduled_at: string }>();
  await writeDot5Audit(db, user, {action: 'settings.deletion_requested',
    targetType: 'user',
    targetId: user.id,
    details: 'Yêu cầu xóa tài khoản sau 30 ngày.',
  });
  return row?.deletion_scheduled_at || '';
}

export async function cancelAccountDeletion(db: D1Database, user: SessionUser): Promise<void> {
  await ensureDot5Schema(db);
  await db
    .prepare(
      `UPDATE users SET deletion_requested_at = NULL, deletion_scheduled_at = NULL,
              updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`
    )
    .bind(user.id)
    .run();
  await writeDot5Audit(db, user, {action: 'settings.deletion_cancelled',
    targetType: 'user',
    targetId: user.id,
    details: 'Đã hủy yêu cầu xóa tài khoản.',
  });
}

export async function processDueAccountDeletions(db: D1Database, limit = 20): Promise<number> {
  await ensureDot5Schema(db);
  const due = await db
    .prepare(
      `SELECT id, username FROM users
       WHERE deletion_scheduled_at IS NOT NULL AND deletion_scheduled_at <= datetime('now')
         AND deleted_at IS NULL LIMIT ?`
    )
    .bind(Math.max(1, Math.min(100, limit)))
    .all<{ id: string; username: string }>();
  let processed = 0;
  for (const user of due.results || []) {
    const anonymousName = `Người dùng đã xóa ${user.id.slice(-6)}`;
    const statements = [
      db
        .prepare(
          `UPDATE users SET email = ?, username = ?, display_name = ?, password_hash = NULL,
                  google_sub = NULL, clerk_user_id = NULL, avatar_url = NULL, bio = '',
                  session_version = COALESCE(session_version, 1) + 1,
                  deleted_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ? AND deleted_at IS NULL`
        )
        .bind(
          `deleted-${user.id}@deleted.invalid`,
          `deleted-${user.id}`.slice(0, 60),
          anonymousName,
          user.id
        ),
      db.prepare('DELETE FROM user_settings WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM user_prefs WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM notifications WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM bookmarks WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM follows WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM reading_history WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM chapter_reads WHERE user_id = ?').bind(user.id),
      db.prepare('DELETE FROM account_action_tokens WHERE user_id = ?').bind(user.id),
    ];
    try {
      await db.batch(statements);
      processed++;
    } catch {
      // A missing optional table must not block anonymization of the account row.
      await statements[0].run().catch(() => {});
      processed++;
    }
  }
  return processed;
}

async function safeAll<T>(db: D1Database, sql: string, binds: unknown[]): Promise<T[]> {
  const res = await db.prepare(sql).bind(...binds).all<T>().catch(() => ({ results: [] as T[] }));
  return res.results || [];
}

export async function exportOwnData(db: D1Database, user: SessionUser): Promise<Record<string, unknown>> {
  await ensureDot5Schema(db);
  await ensureNominationTablesOnce(db).catch(() => {});
  const [profile, settings, stories, bookmarks, follows, history, comments, reviews, tickets, requests, ledger] =
    await Promise.all([
      db
        .prepare(
          `SELECT id, email, username, display_name, avatar_url, bio, role, is_verified,
                  created_at, deletion_requested_at, deletion_scheduled_at
           FROM users WHERE id = ? LIMIT 1`
        )
        .bind(user.id)
        .first(),
      getUserSettings(db, user.id),
      safeAll(db, 'SELECT id, slug, title, status, is_published, created_at, updated_at FROM stories WHERE author_id = ? LIMIT 1000', [user.id]),
      safeAll(db, 'SELECT * FROM bookmarks WHERE user_id = ? LIMIT 1000', [user.id]),
      safeAll(db, 'SELECT * FROM follows WHERE user_id = ? LIMIT 1000', [user.id]),
      safeAll(db, 'SELECT * FROM reading_history WHERE user_id = ? LIMIT 1000', [user.id]),
      safeAll(
        db,
        `SELECT id, story_id, chapter_id, paragraph_index, paragraph_id, body, is_private,
                is_spoiler, likes_count, created_at, edited_at
         FROM comments WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000`,
        [user.id]
      ),
      safeAll(db, 'SELECT * FROM reviews WHERE user_id = ? LIMIT 1000', [user.id]),
      safeAll(
        db,
        `SELECT id, ticket_type, category, body, story_title, chapter_number, status,
                error_type, severity, paragraph_excerpt, suggested_fix, created_at, updated_at
         FROM feedback_tickets WHERE reporter_user_id = ? LIMIT 1000`,
        [user.id]
      ),
      safeAll(db, 'SELECT * FROM story_requests WHERE requester_id = ? OR assignee_id = ? LIMIT 1000', [user.id, user.id]),
      safeAll(db, 'SELECT * FROM story_request_ledger WHERE user_id = ? LIMIT 1000', [user.id]),
    ]);
  return {
    exported_at: new Date().toISOString(),
    profile,
    settings,
    stories,
    bookmarks,
    follows,
    reading_history: history,
    comments,
    reviews,
    feedback_tickets: tickets,
    story_requests: requests,
    story_request_ledger: ledger,
  };
}

export interface PublicUploaderStats {
  storyCount: number;
  chapterCount: number;
  wordCount: number;
  viewCount: number;
  nominationCount: number;
  followerCount: number;
}

export async function getPublicUploaderStats(
  db: D1Database,
  userId: string
): Promise<PublicUploaderStats> {
  const row = await db
    .prepare(
      `SELECT
         COUNT(DISTINCT s.id) AS story_count,
         COALESCE(SUM(s.chapter_count), 0) AS chapter_count,
         COALESCE(SUM(s.word_count), 0) AS word_count,
         COALESCE(SUM(s.views), 0) AS view_count,
         COALESCE(SUM(s.nominations_count), 0) AS nomination_count,
         (SELECT COUNT(*) FROM follows WHERE target_type = 'author' AND target_id = ?) AS follower_count
       FROM stories s
       WHERE s.author_id = ? AND s.is_published = 1
         AND COALESCE(s.moderation_status, 'visible') = 'visible'`
    )
    .bind(userId, userId)
    .first<any>()
    .catch(() => null);
  return {
    storyCount: Number(row?.story_count) || 0,
    chapterCount: Number(row?.chapter_count) || 0,
    wordCount: Number(row?.word_count) || 0,
    viewCount: Number(row?.view_count) || 0,
    nominationCount: Number(row?.nomination_count) || 0,
    followerCount: Number(row?.follower_count) || 0,
  };
}

export async function listRecentUploaderNominations(db: D1Database, userId: string, limit = 8) {
  return safeAll(
    db,
    `SELECT e.id, e.ticket_count, e.note, e.created_at,
            u.display_name AS nominator_name, u.username AS nominator_username,
            s.slug AS story_slug, s.title AS story_title
     FROM story_nomination_events e
     JOIN stories s ON s.id = e.story_id
     JOIN users u ON u.id = e.user_id
     WHERE s.author_id = ? AND s.is_published = 1
     ORDER BY e.created_at DESC LIMIT ?`,
    [userId, Math.max(1, Math.min(30, limit))]
  );
}

export async function toggleUploaderFollow(
  db: D1Database,
  follower: SessionUser,
  uploaderId: string
): Promise<{ following: boolean; followerCount: number }> {
  if (follower.id === uploaderId) throw new Error('Bạn không thể tự theo dõi chính mình.');
  const target = await db
    .prepare('SELECT id, display_name FROM users WHERE id = ? AND is_banned = 0 LIMIT 1')
    .bind(uploaderId)
    .first<{ id: string; display_name: string }>();
  if (!target) throw new Error('Không tìm thấy người đăng.');
  const existing = await db
    .prepare("SELECT 1 FROM follows WHERE user_id = ? AND target_type = 'author' AND target_id = ? LIMIT 1")
    .bind(follower.id, uploaderId)
    .first();
  if (existing) {
    await db
      .prepare("DELETE FROM follows WHERE user_id = ? AND target_type = 'author' AND target_id = ?")
      .bind(follower.id, uploaderId)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO follows (user_id, target_type, target_id, notify_updates)
         VALUES (?, 'author', ?, 1)`
      )
      .bind(follower.id, uploaderId)
      .run();
    await createNotification(db, {
      userId: uploaderId,
      type: 'uploader_followed',
      title: `${follower.display_name} đã theo dõi bạn`,
      body: 'Họ sẽ nhận thông báo khi bạn đăng chương mới.',
      linkUrl: `/u/${encodeURIComponent(follower.username)}`,
    }).catch(() => {});
  }
  const count = await db
    .prepare("SELECT COUNT(*) AS cnt FROM follows WHERE target_type = 'author' AND target_id = ?")
    .bind(uploaderId)
    .first<{ cnt: number }>();
  return { following: !existing, followerCount: count?.cnt || 0 };
}

export type StoryRequestStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled' | 'expired';
export type StoryRequestWorkType = 'convert' | 'translated' | 'original';

export function storyRequestDuplicateKey(input: {
  originalTitle: string;
  vietnameseTitle?: string;
  originalAuthor?: string;
  workType: string;
}): string {
  return [
    normalizeSearchText(input.originalTitle),
    normalizeSearchText(input.vietnameseTitle || ''),
    normalizeSearchText(input.originalAuthor || ''),
    input.workType,
  ].join('|').slice(0, 500);
}

export async function expireStoryRequests(db: D1Database, limit = 50): Promise<number> {
  await ensureDot5Schema(db);
  const due = await db
    .prepare(
      `SELECT id FROM story_requests
       WHERE status IN ('pending', 'in_progress') AND deadline_at IS NOT NULL
         AND deadline_at <= datetime('now') LIMIT ?`
    )
    .bind(Math.max(1, Math.min(200, limit)))
    .all<{ id: string }>();
  let expired = 0;
  for (const row of due.results || []) {
    if (await transitionStoryRequest(db, row.id, 'expired', null, 'Quá hạn xử lý.')) expired++;
  }
  return expired;
}

export async function createStoryRequest(
  db: D1Database,
  requester: SessionUser,
  input: {
    originalTitle: string;
    vietnameseTitle?: string;
    originalAuthor?: string;
    workType: string;
    description?: string;
    sourceUrl?: string;
    deadlineDays?: number;
  }
): Promise<Record<string, unknown>> {
  await ensureDot5Schema(db);
  await expireStoryRequests(db, 20).catch(() => 0);
  const originalTitle = input.originalTitle.trim().slice(0, 240);
  const vietnameseTitle = String(input.vietnameseTitle || '').trim().slice(0, 240);
  const originalAuthor = String(input.originalAuthor || '').trim().slice(0, 160);
  const workType = ['convert', 'translated', 'original'].includes(input.workType)
    ? input.workType
    : 'convert';
  if (originalTitle.length < 2 && vietnameseTitle.length < 2) {
    throw new Error('Cần nhập tên gốc hoặc tên tiếng Việt của truyện.');
  }
  const sourceUrl = String(input.sourceUrl || '').trim().slice(0, 500);
  if (sourceUrl && !/^https:\/\//i.test(sourceUrl)) throw new Error('Liên kết nguồn phải bắt đầu bằng https://.');
  const recent = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM story_requests
       WHERE requester_id = ? AND created_at >= datetime('now', '-1 day')`
    )
    .bind(requester.id)
    .first<{ cnt: number }>();
  if ((recent?.cnt || 0) >= 5) throw new Error('Mỗi ngày chỉ tạo tối đa 5 yêu cầu truyện.');
  const duplicateKey = storyRequestDuplicateKey({ originalTitle, vietnameseTitle, originalAuthor, workType });
  const duplicate = await db
    .prepare(
      `SELECT id, status FROM story_requests
       WHERE duplicate_key = ? AND status IN ('pending', 'in_progress') LIMIT 1`
    )
    .bind(duplicateKey)
    .first<{ id: string; status: string }>();
  if (duplicate) {
    throw new Error(`Đã có yêu cầu tương tự đang mở (${duplicate.id}). Hãy ủng hộ yêu cầu đó thay vì tạo trùng.`);
  }
  const deadlineDays = Math.max(7, Math.min(90, Math.floor(Number(input.deadlineDays) || 30)));
  const id = `req-${crypto.randomUUID().slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO story_requests (
         id, requester_id, original_title, vietnamese_title, original_author,
         work_type, description, source_url, status, duplicate_key, deadline_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, datetime('now', ?))`
    )
    .bind(
      id,
      requester.id,
      originalTitle,
      vietnameseTitle,
      originalAuthor,
      workType,
      String(input.description || '').trim().slice(0, 3000),
      sourceUrl,
      duplicateKey,
      `+${deadlineDays} days`
    )
    .run();
  await writeDot5Audit(db, requester, {action: 'story_request.created',
    targetType: 'story_request',
    targetId: id,
    details: `${workType}: ${vietnameseTitle || originalTitle}`,
  });
  return (await getStoryRequest(db, id))!;
}

export async function listStoryRequests(
  db: D1Database,
  opts: { status?: string; workType?: string; query?: string; page?: number; pageSize?: number } = {}
): Promise<{ requests: Array<Record<string, unknown>>; total: number; page: number; totalPages: number }> {
  await ensureDot5Schema(db);
  await expireStoryRequests(db, 20).catch(() => 0);
  const where: string[] = [];
  const binds: unknown[] = [];
  if (['pending', 'in_progress', 'completed', 'cancelled', 'expired'].includes(String(opts.status))) {
    where.push('r.status = ?');
    binds.push(opts.status);
  }
  if (['convert', 'translated', 'original'].includes(String(opts.workType))) {
    where.push('r.work_type = ?');
    binds.push(opts.workType);
  }
  const page = Math.max(1, Math.floor(Number(opts.page) || 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(opts.pageSize) || 20)));
  const res = await db
    .prepare(
      `SELECT r.id, r.original_title, r.vietnamese_title, r.original_author, r.work_type,
              r.description, r.source_url, r.status, r.escrow_total, r.deadline_at,
              r.created_at, r.updated_at, r.completed_story_id,
              requester.display_name AS requester_name, requester.username AS requester_username,
              assignee.display_name AS assignee_name, assignee.username AS assignee_username,
              story.slug AS completed_story_slug, story.title AS completed_story_title
       FROM story_requests r
       JOIN users requester ON requester.id = r.requester_id
       LEFT JOIN users assignee ON assignee.id = r.assignee_id
       LEFT JOIN stories story ON story.id = r.completed_story_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
                r.escrow_total DESC, r.created_at DESC
       LIMIT 500`
    )
    .bind(...binds)
    .all<Record<string, unknown>>();
  let rows = res.results || [];
  const query = normalizeSearchText(opts.query || '');
  if (query) {
    rows = rows.filter((row) =>
      normalizeSearchText(
        `${row.original_title} ${row.vietnamese_title} ${row.original_author} ${row.requester_name}`
      ).includes(query)
    );
  }
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  return {
    requests: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    total,
    page: safePage,
    totalPages,
  };
}

export async function getStoryRequest(
  db: D1Database,
  id: string
): Promise<Record<string, unknown> | null> {
  await ensureDot5Schema(db);
  await expireStoryRequests(db, 20).catch(() => 0);
  return db
    .prepare(
      `SELECT r.*, requester.display_name AS requester_name,
              requester.username AS requester_username,
              assignee.display_name AS assignee_name,
              assignee.username AS assignee_username,
              story.slug AS completed_story_slug, story.title AS completed_story_title
       FROM story_requests r
       JOIN users requester ON requester.id = r.requester_id
       LEFT JOIN users assignee ON assignee.id = r.assignee_id
       LEFT JOIN stories story ON story.id = r.completed_story_id
       WHERE r.id = ? LIMIT 1`
    )
    .bind(id)
    .first<Record<string, unknown>>();
}

export async function donateToStoryRequest(
  db: D1Database,
  donor: SessionUser,
  requestId: string,
  amountRaw: number
): Promise<{ escrowTotal: number; balance: number }> {
  await ensureDot5Schema(db);
  await ensureNominationTablesOnce(db);
  await expireStoryRequests(db, 20).catch(() => 0);
  const amount = Math.floor(Number(amountRaw) || 0);
  if (amount < 1 || amount > 500) throw new Error('Số phiếu ủng hộ phải từ 1 đến 500.');
  const request = await db
    .prepare('SELECT id, status, requester_id, assignee_id FROM story_requests WHERE id = ? LIMIT 1')
    .bind(requestId)
    .first<any>();
  if (!request || !['pending', 'in_progress'].includes(request.status)) {
    throw new Error('Yêu cầu này không còn nhận ủng hộ.');
  }
  const deduct = await db
    .prepare(
      `UPDATE user_nomination_wallets
       SET balance = balance - ?, total_spent = total_spent + ?, updated_at = datetime('now')
       WHERE user_id = ? AND balance >= ?`
    )
    .bind(amount, amount, donor.id, amount)
    .run();
  if ((deduct.meta?.changes ?? 0) !== 1) {
    throw new Error('Bạn không đủ Phiếu Đề Cử nội bộ để ủng hộ.');
  }
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO story_request_ledger (id, request_id, user_id, entry_type, delta, note)
           VALUES (?, ?, ?, 'escrow_hold', ?, ?)`
        )
        .bind(
          `srl-${crypto.randomUUID().slice(0, 12)}`,
          requestId,
          donor.id,
          -amount,
          'Giữ phiếu đề cử nội bộ trong escrow yêu cầu truyện.'
        ),
      db
        .prepare(
          `UPDATE story_requests SET escrow_total = escrow_total + ?, updated_at = datetime('now')
           WHERE id = ? AND status IN ('pending', 'in_progress')`
        )
        .bind(amount, requestId),
    ]);
  } catch (error) {
    await db
      .prepare(
        `UPDATE user_nomination_wallets
         SET balance = balance + ?, total_spent = MAX(0, total_spent - ?), updated_at = datetime('now')
         WHERE user_id = ?`
      )
      .bind(amount, amount, donor.id)
      .run()
      .catch(() => {});
    throw error;
  }
  await writeDot5Audit(db, donor, {action: 'story_request.escrow_hold',
    targetType: 'story_request',
    targetId: requestId,
    details: `Giữ ${amount} phiếu đề cử nội bộ.`,
  });
  const [updated, wallet] = await Promise.all([
    db.prepare('SELECT escrow_total FROM story_requests WHERE id = ?').bind(requestId).first<any>(),
    db.prepare('SELECT balance FROM user_nomination_wallets WHERE user_id = ?').bind(donor.id).first<any>(),
  ]);
  return { escrowTotal: updated?.escrow_total || 0, balance: wallet?.balance || 0 };
}

async function refundStoryRequestEscrow(db: D1Database, requestId: string): Promise<number> {
  await ensureNominationTablesOnce(db);
  const request = await db
    .prepare('SELECT escrow_total FROM story_requests WHERE id = ? LIMIT 1')
    .bind(requestId)
    .first<{ escrow_total: number }>();
  if (!request || request.escrow_total <= 0) return 0;
  const donors = await db
    .prepare(
      `SELECT user_id, SUM(-delta) AS amount
       FROM story_request_ledger
       WHERE request_id = ? AND entry_type = 'escrow_hold'
       GROUP BY user_id`
    )
    .bind(requestId)
    .all<{ user_id: string; amount: number }>();
  const statements: D1PreparedStatement[] = [];
  let refunded = 0;
  for (const donor of donors.results || []) {
    const amount = Math.max(0, Math.floor(Number(donor.amount) || 0));
    if (!amount) continue;
    refunded += amount;
    statements.push(
      db
        .prepare(
          `INSERT INTO user_nomination_wallets (user_id, balance, total_earned, total_spent, updated_at)
           VALUES (?, ?, 0, 0, datetime('now'))
           ON CONFLICT(user_id) DO UPDATE SET
             balance = user_nomination_wallets.balance + excluded.balance,
             total_spent = MAX(0, user_nomination_wallets.total_spent - excluded.balance),
             updated_at = datetime('now')`
        )
        .bind(donor.user_id, amount),
      db
        .prepare(
          `INSERT INTO story_request_ledger (id, request_id, user_id, entry_type, delta, note)
           VALUES (?, ?, ?, 'escrow_refund', ?, 'Hoàn phiếu do yêu cầu bị hủy hoặc quá hạn.')`
        )
        .bind(`srl-${crypto.randomUUID().slice(0, 12)}`, requestId, donor.user_id, amount)
    );
  }
  statements.push(
    db
      .prepare("UPDATE story_requests SET escrow_total = 0, updated_at = datetime('now') WHERE id = ?")
      .bind(requestId)
  );
  await db.batch(statements);
  return refunded;
}

async function releaseStoryRequestEscrow(
  db: D1Database,
  requestId: string,
  assigneeId: string
): Promise<number> {
  await ensureNominationTablesOnce(db);
  const request = await db
    .prepare('SELECT escrow_total FROM story_requests WHERE id = ? LIMIT 1')
    .bind(requestId)
    .first<{ escrow_total: number }>();
  const amount = Math.max(0, Math.floor(Number(request?.escrow_total) || 0));
  if (!amount) return 0;
  await db.batch([
    db
      .prepare(
        `INSERT INTO user_nomination_wallets (user_id, balance, total_earned, total_spent, updated_at)
         VALUES (?, ?, ?, 0, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           balance = user_nomination_wallets.balance + excluded.balance,
           total_earned = user_nomination_wallets.total_earned + excluded.total_earned,
           updated_at = datetime('now')`
      )
      .bind(assigneeId, amount, amount),
    db
      .prepare(
        `INSERT INTO story_request_ledger (id, request_id, user_id, entry_type, delta, note)
         VALUES (?, ?, ?, 'escrow_release', ?, 'Giải ngân phiếu nội bộ khi hoàn thành yêu cầu.')`
      )
      .bind(`srl-${crypto.randomUUID().slice(0, 12)}`, requestId, assigneeId, amount),
    db
      .prepare("UPDATE story_requests SET escrow_total = 0, updated_at = datetime('now') WHERE id = ?")
      .bind(requestId),
  ]);
  return amount;
}

export async function transitionStoryRequest(
  db: D1Database,
  requestId: string,
  nextStatus: Exclude<StoryRequestStatus, 'pending'>,
  actor: SessionUser | null,
  note = '',
  completedStoryId?: string | null
): Promise<boolean> {
  await ensureDot5Schema(db);
  const request = await db
    .prepare('SELECT * FROM story_requests WHERE id = ? LIMIT 1')
    .bind(requestId)
    .first<any>();
  if (!request) throw new Error('Không tìm thấy yêu cầu truyện.');
  const isAdmin = actor && ['admin', 'super_admin', 'moderator'].includes(actor.role);
  let allowedFrom: string[] = [];
  let extraSet = '';
  const binds: unknown[] = [nextStatus];
  if (nextStatus === 'in_progress') {
    if (!actor) throw new Error('Cần đăng nhập để nhận yêu cầu.');
    if (actor.id === request.requester_id) throw new Error('Người tạo yêu cầu không tự nhận yêu cầu của mình.');
    allowedFrom = ['pending'];
    extraSet = ', assignee_id = ?, claimed_at = datetime(\'now\')';
    binds.push(actor.id);
  } else if (nextStatus === 'completed') {
    if (!actor || (actor.id !== request.assignee_id && !isAdmin)) {
      throw new Error('Chỉ người nhận yêu cầu hoặc quản trị viên mới hoàn thành được.');
    }
    allowedFrom = ['in_progress'];
    if (completedStoryId) {
      const story = await db
        .prepare('SELECT id, author_id, is_published FROM stories WHERE id = ? LIMIT 1')
        .bind(completedStoryId)
        .first<any>();
      if (!story || !story.is_published) throw new Error('Truyện hoàn thành phải tồn tại và đã xuất bản.');
      if (!isAdmin && story.author_id !== actor.id) {
        throw new Error('Truyện hoàn thành phải thuộc người nhận yêu cầu.');
      }
    }
    extraSet = ', completed_story_id = ?, completed_at = datetime(\'now\')';
    binds.push(completedStoryId || null);
  } else if (nextStatus === 'cancelled') {
    if (!actor || (actor.id !== request.requester_id && actor.id !== request.assignee_id && !isAdmin)) {
      throw new Error('Bạn không có quyền hủy yêu cầu này.');
    }
    allowedFrom = ['pending', 'in_progress'];
    extraSet = ', closed_at = datetime(\'now\')';
  } else if (nextStatus === 'expired') {
    if (actor && !isAdmin) throw new Error('Chỉ hệ thống hoặc quản trị viên mới đánh dấu quá hạn.');
    allowedFrom = ['pending', 'in_progress'];
    extraSet = ', closed_at = datetime(\'now\')';
  }
  const placeholders = allowedFrom.map(() => '?').join(',');
  const update = await db
    .prepare(
      `UPDATE story_requests SET status = ?${extraSet}, updated_at = datetime('now')
       WHERE id = ? AND status IN (${placeholders})`
    )
    .bind(...binds, requestId, ...allowedFrom)
    .run();
  if ((update.meta?.changes ?? 0) !== 1) return false;

  let escrowAmount = 0;
  if (nextStatus === 'cancelled' || nextStatus === 'expired') {
    escrowAmount = await refundStoryRequestEscrow(db, requestId);
  } else if (nextStatus === 'completed' && request.assignee_id) {
    escrowAmount = await releaseStoryRequestEscrow(db, requestId, request.assignee_id);
  }
  await writeDot5Audit(db, (actor || { id: 'system', email: '', role: 'reader' }) as SessionUser, {
    action: `story_request.${nextStatus}`,
    targetType: 'story_request',
    targetId: requestId,
    before: { status: request.status, escrow_total: request.escrow_total },
    after: { status: nextStatus, escrow_moved: escrowAmount },
    details: note,
  });
  const recipients = new Set<string>([request.requester_id, request.assignee_id].filter(Boolean));
  if (actor) recipients.delete(actor.id);
  const donors = await db
    .prepare(
      `SELECT DISTINCT user_id FROM story_request_ledger
       WHERE request_id = ? AND entry_type = 'escrow_hold' LIMIT 100`
    )
    .bind(requestId)
    .all<{ user_id: string }>()
    .catch(() => ({ results: [] as Array<{ user_id: string }> }));
  for (const donor of donors.results || []) {
    if (!actor || donor.user_id !== actor.id) recipients.add(donor.user_id);
  }
  const title = request.vietnamese_title || request.original_title;
  const statusLabel =
    nextStatus === 'in_progress'
      ? 'đã có người nhận'
      : nextStatus === 'completed'
        ? 'đã hoàn thành'
        : nextStatus === 'cancelled'
          ? 'đã bị hủy và hoàn phiếu'
          : 'đã quá hạn và hoàn phiếu';
  for (const recipient of recipients) {
    await createNotification(db, {
      userId: recipient,
      type: 'story_request_status',
      title: `Yêu cầu "${title}" ${statusLabel}`,
      body: note || (escrowAmount ? `Đã xử lý ${escrowAmount} phiếu đề cử nội bộ trong escrow.` : ''),
      linkUrl: `/requests/${encodeURIComponent(requestId)}`,
    }).catch(() => {});
  }
  return true;
}
