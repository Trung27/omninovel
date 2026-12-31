import type {
  CollectionPreviewStory,
  CollectionRow,
  CommentRow,
  MuteRow,
  NotificationRow,
  PseudRow,
  ReviewRow,
  SeriesRow,
  StoryRow,
} from '../types';
import {
  extractParagraphAnchors,
  resolveParagraphAnchor,
  slugify,
  type ParagraphAnchor,
} from './markdown';
import { ensureDot5Schema } from './dot5-schema';
import {
  evaluateChapterAccess,
  getCoinSettings,
  getStoryCoinConfig,
  hasUnlockedChapter,
} from './coin-service';
import { schemaSentinelExists } from './d1-resilience';
import { syncStoryFts } from './novel-service';
import { applyWordFilters } from './advanced-service';

export async function createNotification(
  db: D1Database,
  input: { userId: string; type: string; title: string; body?: string; linkUrl?: string }
): Promise<void> {
  const settingColumn = input.type === 'comment_reply'
    ? 'notify_replies'
    : input.type === 'comment_like'
      ? 'notify_likes'
      : input.type.includes('comment') || input.type === 'new_review'
        ? 'notify_comments'
        : input.type.includes('chapter')
          ? 'notify_chapters'
          : input.type.includes('request')
            ? 'notify_requests'
            : input.type.includes('feedback') || input.type.includes('ticket')
              ? 'notify_tickets'
              : null;
  if (settingColumn) {
    const setting = await db
      .prepare(`SELECT ${settingColumn} AS enabled FROM user_settings WHERE user_id = ? LIMIT 1`)
      .bind(input.userId)
      .first<{ enabled: number }>()
      .catch(() => null);
    if (setting && !setting.enabled) return;
  }
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, link_url)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      `ntf-${crypto.randomUUID().slice(0, 12)}`,
      input.userId,
      input.type,
      input.title,
      input.body || '',
      input.linkUrl || ''
    )
    .run();
}

export async function getUnreadNotificationCount(db: D1Database, userId?: string | null): Promise<number> {
  if (!userId) return 0;
  const row = await db
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0')
    .bind(userId)
    .first<{ cnt: number }>();
  return row?.cnt || 0;
}

export async function getUserNotifications(
  db: D1Database,
  userId: string,
  limit = 50,
  filter: { unreadOnly?: boolean; type?: string } = {}
): Promise<NotificationRow[]> {
  const where = ['user_id = ?'];
  const binds: unknown[] = [userId];
  if (filter.unreadOnly) where.push('is_read = 0');
  const type = String(filter.type || '').trim().slice(0, 40);
  if (type && type !== 'all') {
    where.push('type = ?');
    binds.push(type);
  }
  binds.push(Math.max(1, Math.min(200, limit)));
  const res = await db
    .prepare(`SELECT * FROM notifications WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
    .bind(...binds)
    .all<NotificationRow>();
  return res.results || [];
}

// --- COMMENTS (story/chapter/paragraph + threaded + likes + spoiler) ---
export interface CommentListOptions {
  storyId: string;
  chapterId?: string | null;
  paragraphIndex?: number | null;
  paragraphId?: string | null;
  paragraphExcerpt?: string | null;
  currentParagraphs?: ParagraphAnchor[];
  viewerUserId?: string | null;
  viewerRole?: string | null;
  /** Cookie-bound gate facts supplied by the route; absent = fail closed. */
  ageConfirmed?: boolean;
  passwordUnlocked?: boolean;
  passwordUnlockedChapterIds?: string[];
  storyAuthorId?: string | null;
  storyOnly?: boolean;
  sort?: 'best' | 'newest' | 'oldest';
  page?: number;
  pageSize?: number;
}

export interface CommentPage {
  comments: CommentRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: 'best' | 'newest' | 'oldest';
}


export interface ChapterReadGate {
  allowed: boolean;
  /** not_found | hidden | age | vip_login | password | coin_locked | early_access | free */
  reason: string;
  status: number;
  canManage: boolean;
  message: string;
}

/**
 * The chapter-read gate shared by comments (mirrors authorizeChapterTts):
 * hidden/moderated story or chapter, age rating, VIP chapter, chapter
 * password, and coin lock / VIP early access for exclusive originals.
 * Paragraph comments carry a verbatim excerpt of the chapter, so they must
 * pass exactly the same gate as reading the chapter itself. Cookie-bound
 * facts (age confirmation, password unlock) are passed in by the route;
 * absent flags fail closed.
 */
export async function checkChapterReadAccess(
  db: D1Database,
  input: {
    storyId: string;
    chapterId: string;
    viewerUserId?: string | null;
    viewerRole?: string | null;
    ageConfirmed?: boolean;
    passwordUnlocked?: boolean;
  }
): Promise<ChapterReadGate> {
  const deny = (
    reason: string,
    status: number,
    message: string,
    canManage = false
  ): ChapterReadGate => ({ allowed: false, reason, status, canManage, message });
  const story = await db
    .prepare(
      `SELECT author_id, is_published, rating, work_type,
              COALESCE(is_exclusive_original, 0) AS is_exclusive_original,
              COALESCE(moderation_status, 'visible') AS moderation_status
       FROM stories WHERE id = ? LIMIT 1`
    )
    .bind(input.storyId)
    .first<any>()
    .catch(async () =>
      db
        .prepare(
          'SELECT author_id, is_published, rating, work_type FROM stories WHERE id = ? LIMIT 1'
        )
        .bind(input.storyId)
        .first<any>()
        .catch(() => null)
    );
  const chapter = await db
    .prepare(
      `SELECT story_id, chapter_number, is_published, is_vip, password_hash, published_at,
              COALESCE(moderation_status, 'visible') AS moderation_status
       FROM chapters WHERE id = ? LIMIT 1`
    )
    .bind(input.chapterId)
    .first<any>()
    .catch(async () =>
      db
        .prepare(
          'SELECT story_id, chapter_number, is_published, is_vip, password_hash, published_at FROM chapters WHERE id = ? LIMIT 1'
        )
        .bind(input.chapterId)
        .first<any>()
        .catch(() => null)
    );
  if (!story || !chapter || chapter.story_id !== input.storyId) {
    return deny('not_found', 404, 'Không tìm thấy chương.');
  }
  const isAdmin = input.viewerRole === 'admin' || input.viewerRole === 'super_admin';
  const canManage = input.viewerUserId
    ? await canEditStory(db, input.storyId, input.viewerUserId, isAdmin).catch(() => isAdmin)
    : false;
  if (canManage) {
    return { allowed: true, reason: 'free', status: 200, canManage, message: '' };
  }
  if (!story.is_published || (story.moderation_status && story.moderation_status !== 'visible')) {
    return deny('hidden', 404, 'Truyện đang tạm ẩn.');
  }
  if (
    !chapter.is_published ||
    (chapter.moderation_status && chapter.moderation_status !== 'visible')
  ) {
    return deny('hidden', 404, 'Không tìm thấy chương.');
  }
  if ((story.rating === 'E' || story.rating === 'M') && !input.ageConfirmed) {
    return deny('age', 403, 'Cần xác nhận độ tuổi để đọc chương này.');
  }
  if (chapter.is_vip && !input.viewerUserId) {
    return deny('vip_login', 403, 'Chương VIP cần đăng nhập.');
  }
  if (chapter.password_hash && !input.passwordUnlocked) {
    return deny('password', 403, 'Chương có mật khẩu.');
  }
  if (story.work_type === 'original' && Number(story.is_exclusive_original || 0) === 1) {
    const [config, settings, unlocked, vipRow] = await Promise.all([
      getStoryCoinConfig(db, input.storyId).catch(() => null),
      getCoinSettings(db).catch(() => null),
      hasUnlockedChapter(db, input.viewerUserId, input.chapterId).catch(() => false),
      input.viewerUserId
        ? db
            .prepare(
              `SELECT 1 AS ok FROM vip_entitlements
               WHERE user_id = ? AND vip_until > datetime('now') LIMIT 1`
            )
            .bind(input.viewerUserId)
            .first<{ ok: number }>()
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    if (!settings) {
      // Coin settings unreadable: fail closed rather than leak a locked excerpt.
      return deny('coin_locked', 402, 'Chương đang khóa xu.');
    }
    const access = evaluateChapterAccess({
      story,
      chapterNumber: chapter.chapter_number,
      publishedAt: chapter.published_at,
      config,
      settings,
      isVipActive: Boolean(vipRow),
      hasUnlocked: unlocked,
      isOwnerOrAdmin: false,
    });
    if (!access.allowed) {
      return deny(
        access.reason,
        402,
        access.reason === 'early_access'
          ? 'Chương đang trong thời gian đọc sớm VIP.'
          : 'Chương đang khóa xu.'
      );
    }
  }
  return { allowed: true, reason: 'free', status: 200, canManage, message: '' };
}

const COMMENT_COLUMNS = `
  c.id, c.story_id, c.chapter_id, c.paragraph_index, c.paragraph_id,
  COALESCE(c.paragraph_excerpt, '') AS paragraph_excerpt, c.parent_id,
  c.user_id, u.display_name AS author_name, u.username AS author_username,
  u.role AS author_role, c.body, c.is_private, COALESCE(c.is_spoiler, 0) AS is_spoiler,
  COALESCE(c.likes_count, 0) AS likes_count, c.edited_at, c.updated_at, c.created_at,
  (SELECT ve.plan_id FROM vip_entitlements ve
    WHERE ve.user_id = c.user_id AND ve.vip_until > datetime('now') LIMIT 1) AS author_vip_plan`;

function canSeeComment(row: CommentRow, opts: CommentListOptions): boolean {
  if (!row.is_private) return true;
  return opts.viewerUserId === row.user_id || opts.viewerUserId === opts.storyAuthorId;
}

export async function listCommentsPage(
  db: D1Database,
  opts: CommentListOptions
): Promise<CommentPage> {
  await ensureDot5Schema(db);
  // vip_entitlements is created by migration 0031; never run DDL per read.
  const sort = opts.sort === 'newest' || opts.sort === 'oldest' ? opts.sort : 'best';
  const page = Math.max(1, Math.floor(Number(opts.page) || 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(opts.pageSize) || 20)));
  const where: string[] = [
    'c.story_id = ?',
    'c.is_deleted = 0',
    "COALESCE(c.moderation_status, 'visible') = 'visible'",
    'c.parent_id IS NULL',
  ];
  const binds: unknown[] = [opts.storyId];
  const paragraphMode = typeof opts.paragraphIndex === 'number' || Boolean(opts.paragraphId);

  if (opts.storyOnly) {
    where.push('c.chapter_id IS NULL', 'c.paragraph_index IS NULL');
  } else if (opts.chapterId) {
    where.push('c.chapter_id = ?');
    binds.push(opts.chapterId);
    where.push(paragraphMode ? 'c.paragraph_index IS NOT NULL' : 'c.paragraph_index IS NULL');
  }
  if (opts.viewerUserId) {
    where.push(
      `c.user_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')`
    );
    binds.push(opts.viewerUserId);
  }
  if (paragraphMode) {
    // Anchor filter in SQL BEFORE the bounded LIMIT: only comments that can
    // resolve to the requested paragraph (same id/hash, same index, or an
    // excerpt sharing a distinctive word after an edit moved the paragraph)
    // enter the candidate set. resolveParagraphAnchor still decides exactly.
    const paragraphs = opts.currentParagraphs || [];
    const target =
      paragraphs.find((item) => opts.paragraphId && item.id === opts.paragraphId) ||
      paragraphs.find((item) => item.index === opts.paragraphIndex) ||
      null;
    const anchorClauses: string[] = [];
    const anchorBinds: unknown[] = [];
    const targetId = opts.paragraphId || target?.id || null;
    if (targetId) {
      anchorClauses.push('c.paragraph_id = ?');
      anchorBinds.push(targetId);
      const baseHash = String(target?.hash || String(targetId).replace(/-\d+$/, ''));
      if (baseHash && baseHash !== targetId) {
        anchorClauses.push('c.paragraph_id = ?', "c.paragraph_id LIKE ? ESCAPE '\\'");
        anchorBinds.push(baseHash, `${baseHash}-%`);
      }
    }
    const targetIndex = typeof opts.paragraphIndex === 'number' ? opts.paragraphIndex : target?.index;
    if (typeof targetIndex === 'number') {
      anchorClauses.push('c.paragraph_index = ?');
      anchorBinds.push(targetIndex);
    }
    if (target?.text) {
      const words = Array.from(
        new Set(
          target.text
            .toLowerCase()
            .split(/[^\p{L}\p{N}]+/u)
            .filter((word) => word.length >= 5)
        )
      )
        .sort((a, b) => b.length - a.length)
        .slice(0, 3);
      for (const word of words) {
        anchorClauses.push("c.paragraph_excerpt LIKE ? ESCAPE '\\'");
        anchorBinds.push(`%${word.replace(/[\\%_]/g, '\\$&')}%`);
      }
    }
    if (anchorClauses.length) {
      where.push(`(${anchorClauses.join(' OR ')})`);
      binds.push(...anchorBinds);
    }
  }
  // Private-comment visibility in SQL so COUNT/pagination stay accurate
  // without loading up to 1000 rows and filtering in memory.
  where.push('(c.is_private = 0 OR c.user_id = ? OR ? = ?)');
  binds.push(opts.viewerUserId || '', opts.viewerUserId || '', opts.storyAuthorId || '');
  const order =
    sort === 'newest'
      ? 'c.created_at DESC'
      : sort === 'oldest'
        ? 'c.created_at ASC'
        : 'COALESCE(c.likes_count, 0) DESC, c.created_at DESC';
  const viewerBind = opts.viewerUserId || '';
  const selectSql = `SELECT ${COMMENT_COLUMNS},
              CASE WHEN EXISTS (
                SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?
              ) THEN 1 ELSE 0 END AS viewer_liked
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${order}`;
  let tops: CommentRow[];
  let sqlTotal: number | null = null;
  if (paragraphMode) {
    // Anchor resolution needs the candidate set; keep the bounded scan.
    const res = await db.prepare(`${selectSql} LIMIT 1000`).bind(viewerBind, ...binds).all<CommentRow>();
    tops = (res.results || []).filter((row) => canSeeComment(row, opts));
  } else {
    const [countRow, res] = await Promise.all([
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM comments c WHERE ${where.join(' AND ')}`)
        .bind(...binds)
        .first<{ cnt: number }>(),
      db
        .prepare(`${selectSql} LIMIT ? OFFSET ?`)
        .bind(viewerBind, ...binds, pageSize, (page - 1) * pageSize)
        .all<CommentRow>(),
    ]);
    sqlTotal = Number(countRow?.cnt || 0);
    tops = res.results || [];
    if (!tops.length && sqlTotal > 0 && page > Math.ceil(sqlTotal / pageSize)) {
      const last = await db
        .prepare(`${selectSql} LIMIT ? OFFSET ?`)
        .bind(viewerBind, ...binds, pageSize, (Math.ceil(sqlTotal / pageSize) - 1) * pageSize)
        .all<CommentRow>();
      tops = last.results || [];
    }
  }
  if (paragraphMode) {
    const paragraphs = opts.currentParagraphs || [];
    tops = tops.filter((row) => {
      if (paragraphs.length) {
        const resolved = resolveParagraphAnchor(paragraphs, {
          paragraphId: row.paragraph_id,
          paragraphIndex: row.paragraph_index,
          paragraphExcerpt: row.paragraph_excerpt,
        });
        if (!resolved) return false;
        if (opts.paragraphId) return resolved.id === opts.paragraphId;
        return resolved.index === opts.paragraphIndex;
      }
      if (opts.paragraphId && row.paragraph_id) return row.paragraph_id === opts.paragraphId;
      return row.paragraph_index === opts.paragraphIndex;
    });
  }

  const total = sqlTotal ?? tops.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageTops = paragraphMode ? tops.slice((safePage - 1) * pageSize, safePage * pageSize) : tops;
  let replies: CommentRow[] = [];
  if (pageTops.length) {
    const placeholders = pageTops.map(() => '?').join(',');
    const replyWhere = [
      `c.parent_id IN (${placeholders})`,
      'c.is_deleted = 0',
      "COALESCE(c.moderation_status, 'visible') = 'visible'",
      // Private replies filtered in SQL before LIMIT, same rule as tops.
      '(c.is_private = 0 OR c.user_id = ? OR ? = ?)',
    ];
    const replyBinds: unknown[] = [
      ...pageTops.map((row) => row.id),
      opts.viewerUserId || '',
      opts.viewerUserId || '',
      opts.storyAuthorId || '',
    ];
    if (opts.viewerUserId) {
      replyWhere.push(
        `c.user_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')`
      );
      replyBinds.push(opts.viewerUserId);
    }
    const replyRes = await db
      .prepare(
        `SELECT ${COMMENT_COLUMNS},
                CASE WHEN EXISTS (
                  SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?
                ) THEN 1 ELSE 0 END AS viewer_liked
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE ${replyWhere.join(' AND ')}
         ORDER BY c.created_at ASC
         LIMIT 1000`
      )
      .bind(viewerBind, ...replyBinds)
      .all<CommentRow>();
    replies = (replyRes.results || []).filter((row) => canSeeComment(row, opts));
  }
  const replyCounts = new Map<string, number>();
  for (const reply of replies) {
    if (reply.parent_id) replyCounts.set(reply.parent_id, (replyCounts.get(reply.parent_id) || 0) + 1);
  }
  for (const top of pageTops) top.reply_count = replyCounts.get(top.id) || 0;
  // Paragraph excerpts are verbatim chapter text: never return them for a
  // chapter the viewer may not read (coin/VIP-early/password/VIP/age/hidden),
  // including story-wide lists that span many chapters.
  const excerptChapterIds = Array.from(
    new Set(
      [...pageTops, ...replies]
        .filter((row) => row.chapter_id && row.paragraph_excerpt)
        .map((row) => String(row.chapter_id))
    )
  );
  for (const excerptChapterId of excerptChapterIds) {
    const gate = await checkChapterReadAccess(db, {
      storyId: opts.storyId,
      chapterId: excerptChapterId,
      viewerUserId: opts.viewerUserId || null,
      viewerRole: opts.viewerRole || null,
      ageConfirmed: opts.ageConfirmed,
      passwordUnlocked:
        Boolean(opts.passwordUnlockedChapterIds?.includes(excerptChapterId)) ||
        (opts.chapterId === excerptChapterId && Boolean(opts.passwordUnlocked)),
    }).catch(() => null);
    if (!gate?.allowed) {
      for (const row of [...pageTops, ...replies]) {
        if (row.chapter_id === excerptChapterId) row.paragraph_excerpt = '';
      }
    }
  }
  return {
    comments: [...pageTops, ...replies],
    total,
    page: safePage,
    pageSize,
    totalPages,
    sort,
  };
}

export async function listComments(
  db: D1Database,
  opts: CommentListOptions
): Promise<CommentRow[]> {
  const result = await listCommentsPage(db, {
    ...opts,
    page: opts.page || 1,
    pageSize: opts.pageSize || 50,
    sort: opts.sort || 'best',
  });
  return result.comments;
}

export interface RecentCommentItem {
  id: string;
  body: string;
  paragraph_index: number | null;
  is_spoiler?: number;
  created_at: string;
  author_name: string;
  author_username: string;
  story_id: string;
  story_slug: string;
  story_title: string;
  chapter_number: number | null;
  chapter_title: string | null;
}

export async function listRecentPublicComments(
  db: D1Database,
  limit = 8
): Promise<RecentCommentItem[]> {
  await ensureDot5Schema(db);
  const safeLimit = Math.min(Math.max(limit, 1), 30);
  const res = await db
    .prepare(
      `SELECT c.id, c.body, c.paragraph_index, COALESCE(c.is_spoiler, 0) AS is_spoiler,
              c.created_at, u.display_name AS author_name, u.username AS author_username,
              s.id AS story_id, s.slug AS story_slug, s.title AS story_title,
              ch.chapter_number, ch.title AS chapter_title
       FROM comments c
       JOIN stories s ON s.id = c.story_id
       JOIN users u ON u.id = c.user_id
       LEFT JOIN chapters ch ON ch.id = c.chapter_id
       WHERE c.is_deleted = 0 AND COALESCE(c.moderation_status, 'visible') = 'visible'
         AND c.is_private = 0 AND s.is_published = 1
         AND (c.chapter_id IS NULL OR ch.is_published = 1)
       ORDER BY c.created_at DESC
       LIMIT ?`
    )
    .bind(safeLimit)
    .all<RecentCommentItem>();
  return res.results || [];
}

export async function getParagraphCommentCounts(
  db: D1Database,
  chapterId: string,
  chapterContentMd?: string
): Promise<Record<number, number>> {
  // No ensureDot5Schema here: the reader route already ensures via
  // listCommentsPage in the same request; duplicate sentinel reads add up.
  const res = await db
    .prepare(
      `SELECT paragraph_index, paragraph_id, COALESCE(paragraph_excerpt, '') AS paragraph_excerpt
       FROM comments
       WHERE chapter_id = ? AND paragraph_index IS NOT NULL AND parent_id IS NULL
         AND is_deleted = 0 AND COALESCE(moderation_status, 'visible') = 'visible' AND is_private = 0
       LIMIT 2000`
    )
    .bind(chapterId)
    .all<{ paragraph_index: number; paragraph_id: string | null; paragraph_excerpt: string }>();
  const paragraphs = chapterContentMd ? extractParagraphAnchors(chapterContentMd) : [];
  const map: Record<number, number> = {};
  for (const row of res.results || []) {
    const resolved = paragraphs.length
      ? resolveParagraphAnchor(paragraphs, {
          paragraphId: row.paragraph_id,
          paragraphIndex: row.paragraph_index,
          paragraphExcerpt: row.paragraph_excerpt,
        })
      : null;
    const index = resolved ? resolved.index : row.paragraph_index;
    map[index] = (map[index] || 0) + 1;
  }
  return map;
}

export async function postComment(
  db: D1Database,
  input: {
    storyId: string;
    chapterId?: string | null;
    paragraphIndex?: number | null;
    paragraphId?: string | null;
    paragraphExcerpt?: string | null;
    parentId?: string | null;
    userId: string;
    userName: string;
    body: string;
    isPrivate?: boolean;
    isSpoiler?: boolean;
    viewerRole?: string | null;
    ageConfirmed?: boolean;
    passwordUnlocked?: boolean;
  }
): Promise<CommentRow> {
  await ensureDot5Schema(db);
  const cleanBody = await applyWordFilters(db, input.body.trim());
  if (cleanBody.length < 1 || cleanBody.length > 3000) {
    throw new Error('Nội dung bình luận phải từ 1 đến 3000 ký tự.');
  }
  const recent = await db
    .prepare(
      `SELECT COUNT(*) AS cnt,
              SUM(CASE WHEN body = ? THEN 1 ELSE 0 END) AS duplicates
       FROM comments
       WHERE user_id = ? AND created_at >= datetime('now', '-60 seconds')`
    )
    .bind(cleanBody, input.userId)
    .first<{ cnt: number; duplicates: number }>();
  if ((recent?.cnt || 0) >= 10) throw new Error('Bạn bình luận quá nhanh. Vui lòng đợi một phút.');
  if ((recent?.duplicates || 0) >= 2) throw new Error('Bình luận trùng lặp quá nhiều lần.');

  const story = await db
    .prepare('SELECT slug, title, author_id, is_published FROM stories WHERE id = ? LIMIT 1')
    .bind(input.storyId)
    .first<{ slug: string; title: string; author_id: string; is_published: number }>();
  if (!story) throw new Error('Không tìm thấy truyện.');
  if (
    !story.is_published &&
    !(await canEditStory(
      db,
      input.storyId,
      input.userId,
      input.viewerRole === 'admin' || input.viewerRole === 'super_admin'
    ).catch(() => false))
  ) {
    throw new Error('Truyện đang tạm ẩn.');
  }

  let chapterId = input.chapterId || null;
  let paragraphIndex =
    typeof input.paragraphIndex === 'number' && Number.isFinite(input.paragraphIndex)
      ? Math.max(0, Math.floor(input.paragraphIndex))
      : null;
  let paragraphId = input.paragraphId ? String(input.paragraphId).slice(0, 80) : null;
  let paragraphExcerpt = String(input.paragraphExcerpt || '').trim().slice(0, 500);
  let parentId = input.parentId || null;
  let parentUserId: string | null = null;

  if (parentId) {
    const parent = await db
      .prepare(
        `SELECT id, story_id, chapter_id, paragraph_index, paragraph_id, paragraph_excerpt,
                parent_id, user_id, is_deleted, moderation_status
         FROM comments WHERE id = ? LIMIT 1`
      )
      .bind(parentId)
      .first<any>();
    if (!parent || parent.story_id !== input.storyId || parent.is_deleted || parent.moderation_status !== 'visible') {
      throw new Error('Bình luận gốc không còn khả dụng.');
    }
    parentId = parent.parent_id || parent.id;
    parentUserId = parent.user_id;
    chapterId = parent.chapter_id || null;
    paragraphIndex = parent.paragraph_index ?? null;
    paragraphId = parent.paragraph_id || null;
    paragraphExcerpt = parent.paragraph_excerpt || '';
  }

  let chapterNumber: number | null = null;
  if (chapterId) {
    const chapter = await db
      .prepare('SELECT story_id, chapter_number, is_published FROM chapters WHERE id = ? LIMIT 1')
      .bind(chapterId)
      .first<{ story_id: string; chapter_number: number; is_published: number }>();
    if (!chapter || chapter.story_id !== input.storyId) throw new Error('Chương không thuộc truyện này.');
    chapterNumber = chapter.chapter_number;
    const gate = await checkChapterReadAccess(db, {
      storyId: input.storyId,
      chapterId,
      viewerUserId: input.userId,
      viewerRole: input.viewerRole || null,
      ageConfirmed: input.ageConfirmed,
      passwordUnlocked: input.passwordUnlocked,
    });
    const isParagraphComment = paragraphIndex !== null || Boolean(paragraphId);
    if (!gate.allowed) {
      // Paragraph comments quote the chapter verbatim (excerpt), so they
      // require full read access; hidden chapters accept no comments at all.
      if (isParagraphComment || gate.reason === 'hidden' || gate.reason === 'not_found') {
        throw new Error(gate.message || 'Bạn chưa có quyền đọc chương này.');
      }
      paragraphExcerpt = '';
    }
    if (!isParagraphComment) {
      // An excerpt is only ever stored from a validated paragraph anchor,
      // never from a free-form client field on a chapter-level comment.
      paragraphExcerpt = '';
    }
  } else {
    paragraphIndex = null;
    paragraphId = null;
    paragraphExcerpt = '';
  }

  const id = `cmt-${crypto.randomUUID().slice(0, 12)}`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO comments (
           id, story_id, chapter_id, paragraph_index, paragraph_id, paragraph_excerpt,
           parent_id, user_id, body, is_private, is_spoiler, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .bind(
        id,
        input.storyId,
        chapterId,
        paragraphIndex,
        paragraphId,
        paragraphExcerpt,
        parentId,
        input.userId,
        cleanBody,
        input.isPrivate ? 1 : 0,
        input.isSpoiler ? 1 : 0
      ),
    db.prepare('UPDATE stories SET comments_count = comments_count + 1 WHERE id = ?').bind(input.storyId),
  ]);

  const linkUrl = chapterNumber
    ? `/story/${story.slug}/chapter/${chapterNumber}${paragraphIndex !== null ? `#para-${paragraphIndex}` : '#comments'}`
    : `/story/${story.slug}?tab=comments#story-comments`;
  if (parentUserId && parentUserId !== input.userId) {
    await createNotification(db, {
      userId: parentUserId,
      type: 'comment_reply',
      title: `${input.userName} đã trả lời bình luận của bạn`,
      body: input.isSpoiler ? 'Nội dung trả lời có chứa spoiler.' : cleanBody.slice(0, 140),
      linkUrl,
    }).catch(() => {});
  } else if (!parentId && story.author_id !== input.userId) {
    await createNotification(db, {
      userId: story.author_id,
      type: paragraphIndex !== null ? 'paragraph_comment' : 'new_comment',
      title: `${input.userName} bình luận trong "${story.title}"`,
      body: input.isSpoiler ? 'Bình luận có chứa spoiler.' : cleanBody.slice(0, 140),
      linkUrl,
    }).catch(() => {});
  }

  return {
    id,
    story_id: input.storyId,
    chapter_id: chapterId,
    paragraph_index: paragraphIndex,
    paragraph_id: paragraphId,
    paragraph_excerpt: paragraphExcerpt,
    parent_id: parentId,
    user_id: input.userId,
    author_name: input.userName,
    author_role: 'reader',
    body: cleanBody,
    is_private: input.isPrivate ? 1 : 0,
    is_spoiler: input.isSpoiler ? 1 : 0,
    likes_count: 0,
    viewer_liked: 0,
    created_at: new Date().toISOString(),
  };
}

export async function toggleCommentLike(
  db: D1Database,
  input: { commentId: string; userId: string; userName: string }
): Promise<{ liked: boolean; likesCount: number }> {
  await ensureDot5Schema(db);
  const comment = await db
    .prepare(
      `SELECT c.id, c.user_id, c.story_id, c.chapter_id, c.paragraph_index, c.is_private,
              s.slug AS story_slug, s.author_id, ch.chapter_number
       FROM comments c
       JOIN stories s ON s.id = c.story_id
       LEFT JOIN chapters ch ON ch.id = c.chapter_id
       WHERE c.id = ? AND c.is_deleted = 0
         AND COALESCE(c.moderation_status, 'visible') = 'visible'
       LIMIT 1`
    )
    .bind(input.commentId)
    .first<any>();
  if (!comment) throw new Error('Không tìm thấy bình luận.');
  if (comment.is_private && comment.user_id !== input.userId && comment.author_id !== input.userId) {
    throw new Error('Không tìm thấy bình luận.');
  }
  // Conditional delete/insert: the counter moves only when this call
  // actually changed the like row (changes = 1), so a double-click or a
  // concurrent duplicate can neither drift likes_count nor break the PK.
  const removed = await db
    .prepare('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?')
    .bind(input.commentId, input.userId)
    .run();
  let liked = false;
  if (Number(removed.meta?.changes || 0) === 1) {
    await db
      .prepare('UPDATE comments SET likes_count = MAX(0, COALESCE(likes_count, 0) - 1) WHERE id = ?')
      .bind(input.commentId)
      .run();
  } else {
    const inserted = await db
      .prepare('INSERT OR IGNORE INTO comment_likes (comment_id, user_id) VALUES (?, ?)')
      .bind(input.commentId, input.userId)
      .run();
    liked = true;
    if (Number(inserted.meta?.changes || 0) === 1) {
      await db
        .prepare('UPDATE comments SET likes_count = COALESCE(likes_count, 0) + 1 WHERE id = ?')
        .bind(input.commentId)
        .run();
    }
    if (Number(inserted.meta?.changes || 0) === 1 && comment.user_id !== input.userId) {
      const linkUrl = comment.chapter_number
        ? `/story/${comment.story_slug}/chapter/${comment.chapter_number}#comments`
        : `/story/${comment.story_slug}?tab=comments#story-comments`;
      await createNotification(db, {
        userId: comment.user_id,
        type: 'comment_like',
        title: `${input.userName} đã thích bình luận của bạn`,
        body: '',
        linkUrl,
      }).catch(() => {});
    }
  }
  const row = await db
    .prepare('SELECT COALESCE(likes_count, 0) AS likes_count FROM comments WHERE id = ?')
    .bind(input.commentId)
    .first<{ likes_count: number }>();
  return { liked, likesCount: row?.likes_count || 0 };
}

export async function updateOwnComment(
  db: D1Database,
  input: { commentId: string; userId: string; body?: string; isSpoiler?: boolean; delete?: boolean }
): Promise<CommentRow | null> {
  await ensureDot5Schema(db);
  const row = await db
    .prepare('SELECT * FROM comments WHERE id = ? AND user_id = ? LIMIT 1')
    .bind(input.commentId, input.userId)
    .first<any>();
  if (!row || row.is_deleted) throw new Error('Không tìm thấy bình luận của bạn.');
  const createdMs = Date.parse(String(row.created_at).replace(' ', 'T') + 'Z');
  if (!Number.isFinite(createdMs) || Date.now() - createdMs > 30 * 60 * 1000) {
    throw new Error('Chỉ có thể sửa hoặc xóa bình luận trong 30 phút đầu.');
  }
  if (input.delete) {
    await db.batch([
      db
        .prepare(
          `UPDATE comments SET is_deleted = 1, moderation_status = 'deleted',
                  body = '', updated_at = datetime('now') WHERE id = ?`
        )
        .bind(input.commentId),
      db
        .prepare('UPDATE stories SET comments_count = MAX(0, comments_count - 1) WHERE id = ?')
        .bind(row.story_id),
    ]);
    return null;
  }
  const cleanBody = await applyWordFilters(db, String(input.body || '').trim());
  if (cleanBody.length < 1 || cleanBody.length > 3000) {
    throw new Error('Nội dung bình luận phải từ 1 đến 3000 ký tự.');
  }
  await db
    .prepare(
      `UPDATE comments SET body = ?, is_spoiler = ?, edited_at = datetime('now'),
              updated_at = datetime('now') WHERE id = ?`
    )
    .bind(cleanBody, input.isSpoiler ? 1 : 0, input.commentId)
    .run();
  return { ...row, body: cleanBody, is_spoiler: input.isSpoiler ? 1 : 0, edited_at: new Date().toISOString() };
}

export async function reportComment(
  db: D1Database,
  input: { commentId: string; reporterId: string; reason: string }
): Promise<{ id: string }> {
  await ensureDot5Schema(db);
  const reason = input.reason.trim().slice(0, 1000);
  if (reason.length < 5) throw new Error('Lý do báo cáo cần ít nhất 5 ký tự.');
  const comment = await db
    .prepare(
      `SELECT c.id, c.user_id, c.body, s.title AS story_title
       FROM comments c JOIN stories s ON s.id = c.story_id
       WHERE c.id = ? AND c.is_deleted = 0
         AND COALESCE(c.moderation_status, 'visible') = 'visible' LIMIT 1`
    )
    .bind(input.commentId)
    .first<any>();
  if (!comment) throw new Error('Không tìm thấy bình luận.');
  const duplicate = await db
    .prepare(
      `SELECT id FROM reports
       WHERE reporter_id = ? AND target_type = 'comment' AND target_id = ? AND status = 'open'
       LIMIT 1`
    )
    .bind(input.reporterId, input.commentId)
    .first<{ id: string }>();
  if (duplicate) return duplicate;
  const id = `rpt-${crypto.randomUUID().slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, priority, updated_at)
       VALUES (?, ?, 'comment', ?, ?, 'open', 70, datetime('now'))`
    )
    .bind(id, input.reporterId, input.commentId, reason)
    .run()
    .catch(async () => {
      await db
        .prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?, ?)')
        .bind(id, input.reporterId, 'comment', input.commentId, reason)
        .run();
    });
  const admins = await db
    .prepare("SELECT id FROM users WHERE role IN ('moderator', 'admin', 'super_admin') AND is_banned = 0 LIMIT 20")
    .all<{ id: string }>();
  for (const admin of admins.results || []) {
    await createNotification(db, {
      userId: admin.id,
      type: 'moderation_report',
      title: `Báo cáo bình luận trong "${comment.story_title}"`,
      body: reason.slice(0, 140),
      linkUrl: '/admin#moderation',
    }).catch(() => {});
  }
  return { id };
}

// --- STORY REVIEWS (1-5 Stars + Upvote / Downvote Helpful Score) ---
let _reviewVotesEnsured = false;

export async function ensureReviewVoteSchema(db: D1Database): Promise<void> {
  if (_reviewVotesEnsured) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS review_votes (
        review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (review_id, user_id)
      )`
    )
    .run()
    .catch(() => {});
  _reviewVotesEnsured = true;
}

export interface ReviewEligibility {
  eligible: boolean;
  chaptersRead: number;
  totalChapters: number;
  requiredChapters: number;
  progressPercent: number;
  hasExistingReview: boolean;
  /** Author/co-author of this story: self-review is never eligible. */
  isOwnStory: boolean;
}

export async function getReviewEligibility(
  db: D1Database,
  storyId: string,
  userId: string
): Promise<ReviewEligibility> {
  await ensureDot5Schema(db);
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM chapters
          WHERE story_id = ? AND is_published = 1
            AND COALESCE(moderation_status, 'visible') = 'visible') AS total_chapters,
         (SELECT COUNT(DISTINCT cr.chapter_id) FROM chapter_reads cr
          JOIN chapters ch ON ch.id = cr.chapter_id
          WHERE cr.story_id = ? AND cr.user_id = ? AND ch.is_published = 1) AS chapters_read,
         (SELECT COUNT(*) FROM reviews WHERE story_id = ? AND user_id = ?) AS existing_reviews,
         (SELECT COUNT(*) FROM stories
          WHERE id = ? AND author_id = ?) AS is_author,
         (SELECT COUNT(*) FROM story_coauthors
          WHERE story_id = ? AND user_id = ?) AS is_coauthor`
    )
    .bind(storyId, storyId, userId, storyId, userId, storyId, userId, storyId, userId)
    .first<any>()
    .catch(() => null);
  const totalChapters = Math.max(0, Number(row?.total_chapters) || 0);
  // Only real chapter_reads rows count. reading_history.last_chapter_number
  // is client-declared via POST /reader/progress (no coin/early proof), so
  // it must never unlock review eligibility on its own.
  const chaptersRead = Math.min(
    totalChapters || Number.MAX_SAFE_INTEGER,
    Math.max(0, Number(row?.chapters_read) || 0)
  );
  const isOwnStory = Number(row?.is_author || 0) > 0 || Number(row?.is_coauthor || 0) > 0;
  const requiredChapters =
    totalChapters <= 1 ? totalChapters : Math.max(2, Math.min(10, Math.ceil(totalChapters * 0.05)));
  const progressPercent = totalChapters ? Math.min(100, (chaptersRead / totalChapters) * 100) : 0;
  const hasExistingReview = Number(row?.existing_reviews || 0) > 0;
  return {
    eligible:
      !isOwnStory &&
      (hasExistingReview || totalChapters === 0 || chaptersRead >= requiredChapters),
    chaptersRead,
    totalChapters,
    requiredChapters,
    progressPercent: Math.round(progressPercent * 10) / 10,
    hasExistingReview,
    isOwnStory,
  };
}

export async function listStoryReviews(
  db: D1Database,
  storyId: string,
  viewerUserId?: string | null
): Promise<ReviewRow[]> {
  try {
    await ensureDot5Schema(db);
    await ensureReviewVoteSchema(db);
    if (viewerUserId) {
      const res = await db
        .prepare(
          `SELECT r.*,
                  u.display_name AS author_name,
                  COALESCE(r.upvotes_count, 0) AS upvotes_count,
                  COALESCE(r.downvotes_count, 0) AS downvotes_count,
                  COALESCE(rv.vote, 0) AS viewer_vote
           FROM reviews r
           JOIN users u ON u.id = r.user_id
           LEFT JOIN review_votes rv ON rv.review_id = r.id AND rv.user_id = ?
           WHERE r.story_id = ?
           ORDER BY (COALESCE(r.upvotes_count, 0) - COALESCE(r.downvotes_count, 0)) DESC,
                    COALESCE(r.upvotes_count, 0) DESC,
                    r.created_at DESC
           LIMIT 50`
        )
        .bind(viewerUserId, storyId)
        .all<ReviewRow>();
      return res.results || [];
    }

    const res = await db
      .prepare(
        `SELECT r.*,
                u.display_name AS author_name,
                COALESCE(r.upvotes_count, 0) AS upvotes_count,
                COALESCE(r.downvotes_count, 0) AS downvotes_count,
                0 AS viewer_vote
         FROM reviews r
         JOIN users u ON u.id = r.user_id
         WHERE r.story_id = ?
         ORDER BY (COALESCE(r.upvotes_count, 0) - COALESCE(r.downvotes_count, 0)) DESC,
                  COALESCE(r.upvotes_count, 0) DESC,
                  r.created_at DESC
         LIMIT 50`
      )
      .bind(storyId)
      .all<ReviewRow>();
    return res.results || [];
  } catch {
    const res = await db
      .prepare(
        `SELECT r.*, u.display_name AS author_name
         FROM reviews r
         JOIN users u ON u.id = r.user_id
         WHERE r.story_id = ?
         ORDER BY r.created_at DESC LIMIT 50`
      )
      .bind(storyId)
      .all<ReviewRow>();
    return res.results || [];
  }
}

export async function voteStoryReview(
  db: D1Database,
  input: { reviewId: string; userId: string; vote: 1 | -1 }
): Promise<{
  reviewId: string;
  upvotesCount: number;
  downvotesCount: number;
  netScore: number;
  viewerVote: 1 | -1 | 0;
}> {
  await ensureReviewVoteSchema(db);
  const reviewExists = await db
    .prepare('SELECT id FROM reviews WHERE id = ? LIMIT 1')
    .bind(input.reviewId)
    .first<{ id: string }>();
  if (!reviewExists) {
    throw new Error('Không tìm thấy bài đánh giá này.');
  }

  const existing = await db
    .prepare('SELECT vote FROM review_votes WHERE review_id = ? AND user_id = ? LIMIT 1')
    .bind(input.reviewId, input.userId)
    .first<{ vote: number }>();

  let viewerVote: 1 | -1 | 0 = input.vote;
  if (existing && existing.vote === input.vote) {
    await db
      .prepare('DELETE FROM review_votes WHERE review_id = ? AND user_id = ?')
      .bind(input.reviewId, input.userId)
      .run();
    viewerVote = 0;
  } else {
    await db
      .prepare(
        `INSERT INTO review_votes (review_id, user_id, vote)
         VALUES (?, ?, ?)
         ON CONFLICT(review_id, user_id) DO UPDATE SET
           vote = excluded.vote,
           created_at = datetime('now')`
      )
      .bind(input.reviewId, input.userId, input.vote)
      .run();
    viewerVote = input.vote;
  }

  const counts = await db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN vote = 1 THEN 1 ELSE 0 END), 0) AS up_cnt,
         COALESCE(SUM(CASE WHEN vote = -1 THEN 1 ELSE 0 END), 0) AS down_cnt
       FROM review_votes
       WHERE review_id = ?`
    )
    .bind(input.reviewId)
    .first<{ up_cnt: number; down_cnt: number }>();

  const upvotesCount = counts?.up_cnt || 0;
  const downvotesCount = counts?.down_cnt || 0;

  await db
    .prepare('UPDATE reviews SET upvotes_count = ?, downvotes_count = ? WHERE id = ?')
    .bind(upvotesCount, downvotesCount, input.reviewId)
    .run()
    .catch(() => {});

  return {
    reviewId: input.reviewId,
    upvotesCount,
    downvotesCount,
    netScore: upvotesCount - downvotesCount,
    viewerVote,
  };
}

export async function upsertStoryReview(
  db: D1Database,
  input: { storyId: string; userId: string; userName: string; ratingScore: number; title?: string; body: string; isSpoiler?: boolean }
): Promise<void> {
  await ensureDot5Schema(db);
  const score = Math.min(5, Math.max(1, Math.round(input.ratingScore)));
  const cleanBody = await applyWordFilters(db, input.body.trim());
  if (cleanBody.length < 5 || cleanBody.length > 5000) {
    throw new Error('Đánh giá cần từ 5 đến 5000 ký tự.');
  }
  const eligibility = await getReviewEligibility(db, input.storyId, input.userId);
  if (eligibility.isOwnStory) {
    throw new Error('Bạn không thể tự đánh giá truyện của mình.');
  }
  if (!eligibility.eligible) {
    throw new Error(
      `Hãy đọc ít nhất ${eligibility.requiredChapters} chương (hiện ${eligibility.chaptersRead}/${eligibility.totalChapters}) trước khi đánh giá để nhận xét đáng tin hơn.`
    );
  }

  await db
    .prepare(
      `INSERT INTO reviews (
         id, story_id, user_id, rating_score, title, body, is_spoiler,
         chapters_read_at_review, progress_percent, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(story_id, user_id) DO UPDATE SET
         rating_score = excluded.rating_score,
         title = excluded.title,
         body = excluded.body,
         is_spoiler = excluded.is_spoiler,
         chapters_read_at_review = MAX(reviews.chapters_read_at_review, excluded.chapters_read_at_review),
         progress_percent = MAX(reviews.progress_percent, excluded.progress_percent),
         updated_at = datetime('now')`
    )
    .bind(
      `rev-${crypto.randomUUID().slice(0, 10)}`,
      input.storyId,
      input.userId,
      score,
      (input.title || '').trim().slice(0, 160),
      cleanBody,
      input.isSpoiler ? 1 : 0,
      eligibility.chaptersRead,
      eligibility.progressPercent
    )
    .run();

  const avgRow = await db
    .prepare('SELECT COALESCE(AVG(rating_score), 0) AS avg_score FROM reviews WHERE story_id = ?')
    .bind(input.storyId)
    .first<{ avg_score: number }>();

  await db
    .prepare('UPDATE stories SET rating_avg = ? WHERE id = ?')
    .bind(Number((avgRow?.avg_score || 0).toFixed(2)), input.storyId)
    .run();

  const story = await db
    .prepare('SELECT slug, title, author_id FROM stories WHERE id = ? LIMIT 1')
    .bind(input.storyId)
    .first<{ slug: string; title: string; author_id: string }>();

  // Notify the author only for a first review; editing an existing review
  // must not spam a fresh notification on every save.
  if (story && story.author_id !== input.userId && !eligibility.hasExistingReview) {
    await createNotification(db, {
      userId: story.author_id,
      type: 'new_review',
      title: `${input.userName} đánh giá ${score}★ cho "${story.title}"`,
      body: input.isSpoiler ? 'Đánh giá có chứa spoiler.' : cleanBody.slice(0, 140),
      linkUrl: `/story/${story.slug}?tab=reviews#reviews`,
    });
  }
}

// --- SERIES & COLLECTIONS / BOOKLISTS ---
export async function createSeries(
  db: D1Database,
  input: { authorId: string; title: string; description?: string }
): Promise<{ id: string; slug: string }> {
  const id = `ser-${crypto.randomUUID().slice(0, 10)}`;
  const slug = `${slugify(input.title)}-${id.slice(-4)}`;
  await db
    .prepare('INSERT INTO series (id, slug, title, description, author_id) VALUES (?, ?, ?, ?, ?)')
    .bind(id, slug, input.title.trim(), (input.description || '').trim(), input.authorId)
    .run();
  return { id, slug };
}

/**
 * A story may be added to a collection/series/challenge only when it is
 * publicly visible, or when it belongs to the person adding it. Prevents
 * surfacing someone else's draft/hidden/deleted story through a list.
 */
export async function isStoryAddableBy(db: D1Database, storyId: string, actorId?: string | null): Promise<boolean> {
  if (!storyId) return false;
  const row = await db
    .prepare(
      `SELECT id FROM stories
       WHERE id = ?
         AND (
           (is_published = 1 AND COALESCE(moderation_status, 'visible') = 'visible' AND deleted_at IS NULL)
           OR author_id = ?
         )
       LIMIT 1`
    )
    .bind(storyId, actorId || '')
    .first<{ id: string }>()
    .catch(() => null);
  return Boolean(row);
}

export async function addStoryToSeries(
  db: D1Database,
  seriesId: string,
  storyId: string,
  actorId?: string | null
): Promise<boolean> {
  if (!(await isStoryAddableBy(db, storyId, actorId))) return false;
  const maxPos = await db
    .prepare('SELECT COALESCE(MAX(position), 0) AS p FROM series_items WHERE series_id = ?')
    .bind(seriesId)
    .first<{ p: number }>();
  await db
    .prepare('INSERT OR IGNORE INTO series_items (series_id, story_id, position) VALUES (?, ?, ?)')
    .bind(seriesId, storyId, (maxPos?.p || 0) + 1)
    .run();
  return true;
}

export async function getStorySeries(db: D1Database, storyId: string): Promise<(SeriesRow & { position: number })[]> {
  const res = await db
    .prepare(
      `SELECT se.*, si.position
       FROM series se
       JOIN series_items si ON si.series_id = se.id
       WHERE si.story_id = ?`
    )
    .bind(storyId)
    .all<SeriesRow & { position: number }>();
  return res.results || [];
}

// --- FEATURED CURATED COLLECTIONS ("ĐỌC THEO GU") ---
// Boolean ready-flag only — never cache a Promise at module scope
// (cross-request Promise resolution error on Cloudflare Workers).
let _collectionEnhancementsReady = false;

export async function ensureCollectionEnhancementsOnce(db: D1Database): Promise<void> {
  if (_collectionEnhancementsReady) return;
  const sentinel = await schemaSentinelExists(db, ['collection_likes']);
  if (sentinel === true) { _collectionEnhancementsReady = true; return; }
  if (sentinel === null) return;
  await db
    .prepare('ALTER TABLE collections ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0')
    .run()
    .catch(() => {});
  await db
    .prepare('ALTER TABLE collections ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0')
    .run()
    .catch(() => {});
  await db
    .prepare("ALTER TABLE collections ADD COLUMN taste_tags TEXT NOT NULL DEFAULT ''")
    .run()
    .catch(() => {});

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS collection_likes (
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (collection_id, user_id)
      )`
    ),
    db.prepare(
      'CREATE INDEX IF NOT EXISTS idx_collections_featured_rank ON collections(is_public, is_featured DESC, likes_count DESC, updated_at DESC)'
    ),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_collection_likes_user ON collection_likes(user_id)'),
  ]);
  _collectionEnhancementsReady = true;
}

export function normalizeTasteTags(raw?: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || '').split(/[,;|#]+/)) {
    const clean = part.replace(/\s+/g, ' ').trim().slice(0, 32);
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 6) break;
  }
  return out.join(', ');
}

export function parseTasteTagsList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 6);
}

export async function createCollection(
  db: D1Database,
  input: {
    ownerId: string;
    title: string;
    description?: string;
    collectionType: CollectionRow['collection_type'];
    isPublic?: boolean;
    tasteTags?: string;
  }
): Promise<{ id: string; slug: string }> {
  await ensureCollectionEnhancementsOnce(db);
  const id = `col-${crypto.randomUUID().slice(0, 10)}`;
  const slug = `${slugify(input.title)}-${id.slice(-4)}`;
  const cleanTastes = normalizeTasteTags(input.tasteTags);
  await db
    .prepare(
      `INSERT INTO collections (id, slug, title, description, owner_id, collection_type, is_public, taste_tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      slug,
      input.title.trim(),
      (input.description || '').trim(),
      input.ownerId,
      input.collectionType || 'booklist',
      input.isPublic === false ? 0 : 1,
      cleanTastes
    )
    .run();
  return { id, slug };
}

export async function addStoryToCollection(
  db: D1Database,
  collectionId: string,
  storyId: string,
  curatorNote = '',
  actorId?: string | null
): Promise<boolean> {
  if (!(await isStoryAddableBy(db, storyId, actorId))) return false;
  await db.batch([
    db
      .prepare(
        `INSERT INTO collection_items (collection_id, story_id, curator_note)
         VALUES (?, ?, ?)
         ON CONFLICT(collection_id, story_id) DO UPDATE SET curator_note = excluded.curator_note`
      )
      .bind(collectionId, storyId, curatorNote.trim()),
    db.prepare("UPDATE collections SET updated_at = datetime('now') WHERE id = ?").bind(collectionId),
  ]);
  return true;
}

export async function removeStoryFromCollection(
  db: D1Database,
  collectionId: string,
  storyId: string
): Promise<void> {
  await db.batch([
    db
      .prepare('DELETE FROM collection_items WHERE collection_id = ? AND story_id = ?')
      .bind(collectionId, storyId),
    db.prepare("UPDATE collections SET updated_at = datetime('now') WHERE id = ?").bind(collectionId),
  ]);
}

export async function updateCollectionDetails(
  db: D1Database,
  collectionId: string,
  input: {
    title: string;
    description?: string;
    collectionType: CollectionRow['collection_type'];
    isPublic: boolean;
    tasteTags?: string;
  }
): Promise<void> {
  await ensureCollectionEnhancementsOnce(db);
  const allowed = ['booklist', 'recommendation', 'challenge', 'anthology'];
  const type = allowed.includes(input.collectionType) ? input.collectionType : 'booklist';
  if (input.tasteTags !== undefined) {
    const cleanTastes = normalizeTasteTags(input.tasteTags);
    await db
      .prepare(
        `UPDATE collections
         SET title = ?, description = ?, collection_type = ?, is_public = ?, taste_tags = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        input.title.trim(),
        (input.description || '').trim(),
        type,
        input.isPublic ? 1 : 0,
        cleanTastes,
        collectionId
      )
      .run();
    return;
  }
  await db
    .prepare(
      `UPDATE collections
       SET title = ?, description = ?, collection_type = ?, is_public = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(input.title.trim(), (input.description || '').trim(), type, input.isPublic ? 1 : 0, collectionId)
    .run();
}

export async function toggleCollectionLike(
  db: D1Database,
  input: { collectionId: string; userId: string; userName: string }
): Promise<{ active: boolean; count: number }> {
  await ensureCollectionEnhancementsOnce(db);
  const col = await db
    .prepare('SELECT id, slug, title, owner_id, is_public FROM collections WHERE id = ? LIMIT 1')
    .bind(input.collectionId)
    .first<{ id: string; slug: string; title: string; owner_id: string; is_public: number }>();

  if (!col || (!col.is_public && col.owner_id !== input.userId)) {
    throw new Error('Không tìm thấy bộ sưu tập công khai.');
  }

  // Conditional delete/insert (see toggleCommentLike): counter and
  // notification only when this call changed the like row.
  const removed = await db
    .prepare('DELETE FROM collection_likes WHERE collection_id = ? AND user_id = ?')
    .bind(col.id, input.userId)
    .run();
  let active = false;
  if (Number(removed.meta?.changes || 0) === 1) {
    await db
      .prepare('UPDATE collections SET likes_count = MAX(0, COALESCE(likes_count, 0) - 1) WHERE id = ?')
      .bind(col.id)
      .run();
    active = false;
  } else {
    const inserted = await db
      .prepare('INSERT OR IGNORE INTO collection_likes (collection_id, user_id) VALUES (?, ?)')
      .bind(col.id, input.userId)
      .run();
    active = true;
    if (Number(inserted.meta?.changes || 0) === 1) {
      await db
        .prepare('UPDATE collections SET likes_count = COALESCE(likes_count, 0) + 1 WHERE id = ?')
        .bind(col.id)
        .run();
    }

    if (Number(inserted.meta?.changes || 0) === 1 && col.owner_id !== input.userId) {
      await createNotification(db, {
        userId: col.owner_id,
        type: 'collection_liked',
        title: `❤ ${input.userName} thấy hợp gu với bộ sưu tập "${col.title}" của bạn!`,
        body: 'Bộ sưu tập càng nhiều độc giả hợp gu sẽ càng được ưu tiên đề xuất ngoài Trang chủ.',
        linkUrl: `/collections/${col.slug}`,
      }).catch(() => {});
    }
  }

  const row = await db
    .prepare('SELECT COALESCE(likes_count, 0) AS cnt FROM collections WHERE id = ? LIMIT 1')
    .bind(col.id)
    .first<{ cnt: number }>();

  return { active, count: row?.cnt || 0 };
}

export async function toggleCollectionFeatured(
  db: D1Database,
  collectionId: string
): Promise<{ isFeatured: boolean; title: string; slug: string } | null> {
  await ensureCollectionEnhancementsOnce(db);
  const col = await db
    .prepare('SELECT id, slug, title, COALESCE(is_featured, 0) AS is_featured FROM collections WHERE id = ? LIMIT 1')
    .bind(collectionId)
    .first<{ id: string; slug: string; title: string; is_featured: number }>();
  if (!col) return null;

  const next = col.is_featured ? 0 : 1;
  await db
    .prepare("UPDATE collections SET is_featured = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(next, col.id)
    .run();

  return { isFeatured: Boolean(next), title: col.title, slug: col.slug };
}

export async function hydrateCollectionsWithPreviews(
  db: D1Database,
  collections: CollectionRow[]
): Promise<CollectionRow[]> {
  if (collections.length === 0) return [];
  const ids = collections.map((c) => c.id);
  const ph = ids.map(() => '?').join(',');

  const itemsRes = await db
    .prepare(
      `SELECT ci.collection_id,
              ci.curator_note,
              s.id,
              s.slug,
              s.title,
              s.cover_url,
              COALESCE(p.name, u.display_name) AS author_name,
              c.name AS category_name
       FROM collection_items ci
       JOIN stories s ON s.id = ci.story_id
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE ci.collection_id IN (${ph}) AND s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL
       ORDER BY ci.added_at DESC`
    )
    .bind(...ids)
    .all<CollectionPreviewStory & { collection_id: string }>();

  const previewsByCol = new Map<string, CollectionPreviewStory[]>();
  const catsByCol = new Map<string, string[]>();

  for (const row of itemsRes.results || []) {
    const arr = previewsByCol.get(row.collection_id) || [];
    if (arr.length < 3) {
      arr.push({
        id: row.id,
        slug: row.slug,
        title: row.title,
        cover_url: row.cover_url,
        author_name: row.author_name,
        category_name: row.category_name,
        curator_note: row.curator_note,
      });
      previewsByCol.set(row.collection_id, arr);
    }
    if (row.category_name) {
      const cArr = catsByCol.get(row.collection_id) || [];
      if (!cArr.includes(row.category_name) && cArr.length < 4) {
        cArr.push(row.category_name);
        catsByCol.set(row.collection_id, cArr);
      }
    }
  }

  return collections.map((col) => {
    const explicit = parseTasteTagsList(col.taste_tags);
    const catFallbacks = catsByCol.get(col.id) || [];
    const seenLower = new Set(explicit.map((t) => t.toLowerCase()));
    const derived = [...explicit];
    for (const cf of catFallbacks) {
      if (derived.length >= 5) break;
      if (!seenLower.has(cf.toLowerCase())) {
        seenLower.add(cf.toLowerCase());
        derived.push(cf);
      }
    }
    return {
      ...col,
      preview_stories: previewsByCol.get(col.id) || [],
      derived_tastes: derived,
    };
  });
}

/**
 * Hybrid Featured Collections selector for Homepage:
 * 1) Admin-pinned collections (`is_featured = 1`) always appear first.
 * 2) Remaining slots are auto-filled by top public collections ranked by reader taste likes & curated story count.
 */
export async function getFeaturedCollectionsForHomepage(
  db: D1Database,
  limit = 6
): Promise<CollectionRow[]> {
  await ensureCollectionEnhancementsOnce(db);
  const cap = Math.min(Math.max(limit, 1), 12);
  const res = await db
    .prepare(
      `SELECT col.*,
              u.display_name AS owner_name,
              COALESCE(col.is_featured, 0) AS is_featured,
              COALESCE(col.likes_count, 0) AS likes_count,
              COALESCE(col.taste_tags, '') AS taste_tags,
              (
                SELECT COUNT(*)
                FROM collection_items ci
                JOIN stories s ON s.id = ci.story_id
                WHERE ci.collection_id = col.id AND s.is_published = 1
                  AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL
              ) AS item_count
       FROM collections col
       JOIN users u ON u.id = col.owner_id
       WHERE col.is_public = 1
         AND (
           COALESCE(col.is_featured, 0) = 1
           OR EXISTS (
             SELECT 1 FROM collection_items ci
             JOIN stories s ON s.id = ci.story_id
             WHERE ci.collection_id = col.id AND s.is_published = 1
               AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL
           )
         )
       ORDER BY COALESCE(col.is_featured, 0) DESC,
                (COALESCE(col.likes_count, 0) * 3 + item_count * 2) DESC,
                col.updated_at DESC
       LIMIT ?`
    )
    .bind(cap)
    .all<CollectionRow>();

  return hydrateCollectionsWithPreviews(db, res.results || []);
}

export async function listDiscoverCollections(
  db: D1Database,
  opts?: {
    viewerUserId?: string | null;
    sort?: 'featured' | 'likes' | 'items' | 'recent';
    taste?: string;
    limit?: number;
  }
): Promise<CollectionRow[]> {
  await ensureCollectionEnhancementsOnce(db);
  const viewerId = opts?.viewerUserId || '';
  const sort = opts?.sort || 'featured';
  const taste = String(opts?.taste || '').trim();
  const limit = Math.min(Math.max(opts?.limit || 40, 1), 80);

  const where: string[] = ['(col.is_public = 1 OR col.owner_id = ?)'];
  const binds: unknown[] = [viewerId, viewerId];

  if (taste) {
    const likeExpr = `%${taste}%`;
    where.push(
      `(col.taste_tags LIKE ? OR col.title LIKE ? OR col.description LIKE ? OR EXISTS (
        SELECT 1 FROM collection_items ci
        JOIN stories s ON s.id = ci.story_id
        LEFT JOIN categories c ON c.id = s.category_id
        WHERE ci.collection_id = col.id
          AND s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL
          AND (c.name LIKE ? OR s.title LIKE ?)
      ))`
    );
    binds.push(likeExpr, likeExpr, likeExpr, likeExpr, likeExpr);
  }

  const orderSql =
    sort === 'likes'
      ? 'COALESCE(col.likes_count, 0) DESC, COALESCE(col.is_featured, 0) DESC, item_count DESC, col.updated_at DESC'
      : sort === 'items'
        ? 'item_count DESC, COALESCE(col.likes_count, 0) DESC, col.updated_at DESC'
        : sort === 'recent'
          ? 'col.updated_at DESC'
          : 'COALESCE(col.is_featured, 0) DESC, (COALESCE(col.likes_count, 0) * 3 + item_count) DESC, col.updated_at DESC';

  const res = await db
    .prepare(
      `SELECT col.*,
              u.display_name AS owner_name,
              COALESCE(col.is_featured, 0) AS is_featured,
              COALESCE(col.likes_count, 0) AS likes_count,
              COALESCE(col.taste_tags, '') AS taste_tags,
              CASE WHEN cl.user_id IS NOT NULL THEN 1 ELSE 0 END AS viewer_liked,
              (SELECT COUNT(*) FROM collection_items ci JOIN stories s ON s.id = ci.story_id
                WHERE ci.collection_id = col.id AND s.is_published = 1
                  AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL) AS item_count
       FROM collections col
       JOIN users u ON u.id = col.owner_id
       LEFT JOIN collection_likes cl ON cl.collection_id = col.id AND cl.user_id = ?
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderSql}
       LIMIT ?`
    )
    .bind(...binds, limit)
    .all<CollectionRow>();

  return hydrateCollectionsWithPreviews(db, res.results || []);
}

export async function deleteCollectionById(db: D1Database, collectionId: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM collection_items WHERE collection_id = ?').bind(collectionId),
    db.prepare('DELETE FROM collections WHERE id = ?').bind(collectionId),
  ]);
}

// --- PSEUDS (Creator / Poster Names — Globally Unique Across Accounts) & CO-AUTHORS ---
export function normalizeCreatorName(raw: string): string {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

export async function isCreatorNameTakenByOtherUser(
  db: D1Database,
  currentUserId: string,
  candidateName: string
): Promise<boolean> {
  const clean = normalizeCreatorName(candidateName);
  if (!clean) return false;

  // 1. Check if any OTHER account owns a pseud with this name (case-insensitive)
  const otherPseud = await db
    .prepare(
      'SELECT 1 FROM pseuds WHERE LOWER(TRIM(name)) = LOWER(?) AND user_id != ? LIMIT 1'
    )
    .bind(clean, currentUserId || '')
    .first();
  if (otherPseud) return true;

  // 2. If current user ALREADY owns a pseud with this exact name, allow them to keep/sync it
  if (currentUserId) {
    const ownPseud = await db
      .prepare(
        'SELECT 1 FROM pseuds WHERE LOWER(TRIM(name)) = LOWER(?) AND user_id = ? LIMIT 1'
      )
      .bind(clean, currentUserId)
      .first();
    if (ownPseud) return false;
  }

  // 3. Also prevent taking another user's active display_name
  const otherDisplay = await db
    .prepare(
      'SELECT 1 FROM users WHERE LOWER(TRIM(display_name)) = LOWER(?) AND id != ? LIMIT 1'
    )
    .bind(clean, currentUserId || '')
    .first();
  return Boolean(otherDisplay);
}

export async function ensureUniqueInitialCreatorName(
  db: D1Database,
  userId: string,
  preferredName: string
): Promise<string> {
  const base = normalizeCreatorName(preferredName).slice(0, 42) || 'Độc Giả';
  const taken = await isCreatorNameTakenByOtherUser(db, userId, base);
  if (!taken) return base;
  return `${base} #${crypto.randomUUID().slice(0, 4)}`;
}

export async function listUserPseuds(db: D1Database, userId: string): Promise<PseudRow[]> {
  const res = await db
    .prepare('SELECT id, user_id, name, bio, is_default FROM pseuds WHERE user_id = ? ORDER BY is_default DESC, name ASC')
    .bind(userId)
    .all<PseudRow>();
  return res.results || [];
}

export async function createPseud(db: D1Database, userId: string, name: string, bio = ''): Promise<PseudRow> {
  const clean = normalizeCreatorName(name);
  if (clean.length < 2) throw new Error('Tên người đăng cần ít nhất 2 ký tự.');
  if (clean.length > 50) throw new Error('Tên người đăng tối đa 50 ký tự.');

  const ownExisting = await db
    .prepare('SELECT id FROM pseuds WHERE user_id = ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1')
    .bind(userId, clean)
    .first<{ id: string }>();
  if (ownExisting) {
    throw new Error(`Bạn đã có tên người đăng "${clean}" trong tài khoản của mình rồi.`);
  }

  const takenByOther = await isCreatorNameTakenByOtherUser(db, userId, clean);
  if (takenByOther) {
    throw new Error(`Tên người đăng "${clean}" đã được tài khoản khác sử dụng. Vui lòng chọn tên khác.`);
  }

  const id = `psd-${crypto.randomUUID().slice(0, 10)}`;
  const cleanBio = bio.trim().slice(0, 200);
  try {
    await db
      .prepare('INSERT INTO pseuds (id, user_id, name, bio, is_default) VALUES (?, ?, ?, ?, 0)')
      .bind(id, userId, clean, cleanBio)
      .run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err))) {
      throw new Error(`Tên người đăng "${clean}" đã được tài khoản khác sử dụng. Vui lòng chọn tên khác.`);
    }
    throw err;
  }

  return {
    id,
    user_id: userId,
    name: clean,
    bio: cleanBio,
    is_default: 0,
  };
}

export async function renamePseud(
  db: D1Database,
  userId: string,
  pseudId: string,
  newName: string,
  newBio?: string
): Promise<PseudRow> {
  const clean = normalizeCreatorName(newName);
  if (clean.length < 2) throw new Error('Tên người đăng cần ít nhất 2 ký tự.');
  if (clean.length > 50) throw new Error('Tên người đăng tối đa 50 ký tự.');

  const current = await db
    .prepare('SELECT id, user_id, name, bio, is_default FROM pseuds WHERE id = ? LIMIT 1')
    .bind(pseudId)
    .first<PseudRow>();
  if (!current || current.user_id !== userId) {
    throw new Error('Bạn không có quyền đổi tên người đăng này.');
  }

  const ownDup = await db
    .prepare('SELECT id FROM pseuds WHERE user_id = ? AND id != ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1')
    .bind(userId, pseudId, clean)
    .first<{ id: string }>();
  if (ownDup) {
    throw new Error(`Bạn đã có một tên người đăng khác mang tên "${clean}".`);
  }

  const takenByOther = await isCreatorNameTakenByOtherUser(db, userId, clean);
  if (takenByOther) {
    throw new Error(`Tên người đăng "${clean}" đã được tài khoản khác sử dụng. Vui lòng chọn tên khác.`);
  }

  const resolvedBio = newBio !== undefined ? newBio.trim().slice(0, 200) : current.bio || '';
  try {
    await db
      .prepare('UPDATE pseuds SET name = ?, bio = ? WHERE id = ? AND user_id = ?')
      .bind(clean, resolvedBio, pseudId, userId)
      .run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err))) {
      throw new Error(`Tên người đăng "${clean}" đã được tài khoản khác sử dụng. Vui lòng chọn tên khác.`);
    }
    throw err;
  }

  return {
    ...current,
    name: clean,
    bio: resolvedBio,
  };
}

export async function resolveOrCreateUserPseudByName(
  db: D1Database,
  userId: string,
  rawAlias: string,
  bio = 'Người đăng'
): Promise<string> {
  const clean = normalizeCreatorName(rawAlias);
  if (clean.length < 2) {
    throw new Error('Tên người đăng cần ít nhất 2 ký tự.');
  }
  if (clean.length > 50) {
    throw new Error('Tên người đăng tối đa 50 ký tự.');
  }

  const ownExisting = await db
    .prepare('SELECT id, name FROM pseuds WHERE user_id = ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1')
    .bind(userId, clean)
    .first<{ id: string; name: string }>();
  if (ownExisting) {
    if (ownExisting.name !== clean) {
      await db
        .prepare('UPDATE pseuds SET name = ? WHERE id = ? AND user_id = ?')
        .bind(clean, ownExisting.id, userId)
        .run()
        .catch(() => {});
    }
    return ownExisting.id;
  }

  const created = await createPseud(db, userId, clean, bio);
  return created.id;
}

export async function getStoryCoauthors(
  db: D1Database,
  storyId: string
): Promise<{ id: string; display_name: string; username: string }[]> {
  const res = await db
    .prepare(
      `SELECT u.id, u.display_name, u.username
       FROM story_coauthors sc
       JOIN users u ON u.id = sc.user_id
       WHERE sc.story_id = ?`
    )
    .bind(storyId)
    .all<{ id: string; display_name: string; username: string }>();
  return res.results || [];
}

export async function canEditStory(
  db: D1Database,
  storyId: string,
  userId: string,
  isAdmin: boolean
): Promise<boolean> {
  if (isAdmin) return true;
  const owner = await db
    .prepare('SELECT 1 FROM stories WHERE id = ? AND author_id = ? LIMIT 1')
    .bind(storyId, userId)
    .first();
  if (owner) return true;
  const co = await db
    .prepare('SELECT 1 FROM story_coauthors WHERE story_id = ? AND user_id = ? LIMIT 1')
    .bind(storyId, userId)
    .first();
  return Boolean(co);
}

// --- USER MUTES / BLOCKS ---
export async function listUserMutes(db: D1Database, userId: string): Promise<MuteRow[]> {
  const res = await db
    .prepare('SELECT id, target_type, target_value, created_at FROM user_mutes WHERE user_id = ? ORDER BY created_at DESC')
    .bind(userId)
    .all<MuteRow>();
  return res.results || [];
}

// --- AO3 TAG WRANGLING (Merge Synonym Tag -> Canonical Tag) ---
export async function wrangleTagSynonym(
  db: D1Database,
  synonymTagId: string,
  canonicalTagId: string
): Promise<void> {
  if (synonymTagId === canonicalTagId) throw new Error('Tag đồng nghĩa và Tag chuẩn không thể trùng nhau.');

  // Relink all stories using synonymTagId to canonicalTagId and mark canonical_tag_id
  const affectedStories = await db
    .prepare('SELECT story_id FROM story_tags WHERE tag_id = ?')
    .bind(synonymTagId)
    .all<{ story_id: string }>();

  const stmts: D1PreparedStatement[] = [
    db.prepare('UPDATE tags SET canonical_tag_id = ? WHERE id = ?').bind(canonicalTagId, synonymTagId),
  ];

  for (const row of affectedStories.results || []) {
    stmts.push(
      db.prepare('INSERT OR IGNORE INTO story_tags (story_id, tag_id) VALUES (?, ?)').bind(row.story_id, canonicalTagId)
    );
  }
  await db.batch(stmts);

  // Recalculate canonical tag usage count & resync FTS for affected stories
  const cnt = await db
    .prepare('SELECT COUNT(*) AS c FROM story_tags WHERE tag_id = ?')
    .bind(canonicalTagId)
    .first<{ c: number }>();
  await db.prepare('UPDATE tags SET usage_count = ? WHERE id = ?').bind(cnt?.c || 0, canonicalTagId).run();

  for (const row of affectedStories.results || []) {
    await syncStoryFts(db, row.story_id);
  }
}

// --- UNIFIED LIBRARY QUERIES ---
export async function getUserLibrary(db: D1Database, userId: string) {
  const [historyRes, followingRes, bookmarksRes, collectionsRes, mutes] = await Promise.all([
    db
      .prepare(
        `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug,
                rh.last_chapter_number, rh.scroll_percent, rh.paragraph_index,
                rh.updated_at AS read_updated_at,
                (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1 AND ch.chapter_number > rh.last_chapter_number) AS new_chapters_count,
                (SELECT MIN(ch.chapter_number) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1 AND ch.chapter_number > rh.last_chapter_number) AS next_unread_chapter
         FROM reading_history rh
         JOIN stories s ON s.id = rh.story_id
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE rh.user_id = ?
         ORDER BY rh.updated_at DESC LIMIT 30`
      )
      .bind(userId)
      .all<StoryRow & { last_chapter_number: number; scroll_percent: number; paragraph_index: number | null; read_updated_at: string; new_chapters_count: number; next_unread_chapter: number | null }>(),
    db
      .prepare(
        `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug,
                f.notify_updates,
                rh.last_chapter_number AS followed_last_chapter_number,
                rh.scroll_percent AS followed_scroll_percent,
                (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1 AND rh.last_chapter_number IS NOT NULL AND ch.chapter_number > rh.last_chapter_number) AS new_chapters_count,
                (SELECT MIN(ch.chapter_number) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1 AND rh.last_chapter_number IS NOT NULL AND ch.chapter_number > rh.last_chapter_number) AS next_unread_chapter
         FROM follows f
         JOIN stories s ON s.id = f.target_id
         LEFT JOIN reading_history rh ON rh.user_id = f.user_id AND rh.story_id = s.id
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE f.user_id = ? AND f.target_type = 'story'
         ORDER BY s.last_chapter_at DESC LIMIT 30`
      )
      .bind(userId)
      .all<StoryRow & { notify_updates: number; followed_last_chapter_number: number | null; followed_scroll_percent: number | null; new_chapters_count: number; next_unread_chapter: number | null }>(),
    db
      .prepare(
        `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug,
                b.notes AS bookmark_notes, b.is_private AS bookmark_private, b.is_rec AS bookmark_rec,
                rh.last_chapter_number AS bookmark_last_chapter_number,
                rh.scroll_percent AS bookmark_scroll_percent,
                (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1 AND rh.last_chapter_number IS NOT NULL AND ch.chapter_number > rh.last_chapter_number) AS new_chapters_count,
                (SELECT MIN(ch.chapter_number) FROM chapters ch WHERE ch.story_id = s.id AND ch.is_published = 1 AND rh.last_chapter_number IS NOT NULL AND ch.chapter_number > rh.last_chapter_number) AS next_unread_chapter
         FROM bookmarks b
         JOIN stories s ON s.id = b.story_id
         LEFT JOIN reading_history rh ON rh.user_id = b.user_id AND rh.story_id = s.id
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE b.user_id = ?
         ORDER BY b.updated_at DESC LIMIT 30`
      )
      .bind(userId)
      .all<StoryRow & { bookmark_notes: string; bookmark_private: number; bookmark_rec: number; bookmark_last_chapter_number: number | null; bookmark_scroll_percent: number | null; new_chapters_count: number; next_unread_chapter: number | null }>(),
    db
      .prepare(
        `SELECT col.*, (SELECT COUNT(*) FROM collection_items ci WHERE ci.collection_id = col.id) AS item_count
         FROM collections col
         WHERE col.owner_id = ?
         ORDER BY col.updated_at DESC`
      )
      .bind(userId)
      .all<CollectionRow>(),
    listUserMutes(db, userId),
  ]);

  return {
    history: historyRes.results || [],
    following: followingRes.results || [],
    bookmarks: bookmarksRes.results || [],
    collections: collectionsRes.results || [],
    mutes,
  };
}
