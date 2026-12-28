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
import { slugify } from './markdown';
import { syncStoryFts } from './novel-service';
import { applyWordFilters } from './advanced-service';

export async function createNotification(
  db: D1Database,
  input: { userId: string; type: string; title: string; body?: string; linkUrl?: string }
): Promise<void> {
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

export async function getUserNotifications(db: D1Database, userId: string, limit = 50): Promise<NotificationRow[]> {
  const res = await db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .bind(userId, limit)
    .all<NotificationRow>();
  return res.results || [];
}

// --- COMMENTS (Chapter + Paragraph-level + Threaded + Private) ---
export async function listComments(
  db: D1Database,
  opts: {
    storyId: string;
    chapterId?: string | null;
    paragraphIndex?: number | null;
    viewerUserId?: string | null;
    storyAuthorId?: string | null;
  }
): Promise<CommentRow[]> {
  const where: string[] = ['c.story_id = ?', 'c.is_deleted = 0'];
  const binds: unknown[] = [opts.storyId];

  if (opts.chapterId) {
    where.push('c.chapter_id = ?');
    binds.push(opts.chapterId);
  }
  if (typeof opts.paragraphIndex === 'number') {
    where.push('c.paragraph_index = ?');
    binds.push(opts.paragraphIndex);
  } else if (opts.chapterId) {
    where.push('c.paragraph_index IS NULL');
  }

  // Respect user_mutes for logged-in viewer
  if (opts.viewerUserId) {
    where.push(
      `c.user_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')`
    );
    binds.push(opts.viewerUserId);
  }

  const res = await db
    .prepare(
      `SELECT c.id, c.story_id, c.chapter_id, c.paragraph_index, c.parent_id,
              c.user_id, u.display_name AS author_name, u.role AS author_role,
              c.body, c.is_private, c.created_at
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY c.created_at ASC
       LIMIT 200`
    )
    .bind(...binds)
    .all<CommentRow>();

  const rows = res.results || [];
  // Filter private comments so only commenter or story author can see them
  return rows.filter((r) => {
    if (!r.is_private) return true;
    return opts.viewerUserId === r.user_id || opts.viewerUserId === opts.storyAuthorId;
  });
}

export interface RecentCommentItem {
  id: string;
  body: string;
  paragraph_index: number | null;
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
  const safeLimit = Math.min(Math.max(limit, 1), 30);
  const res = await db
    .prepare(
      `SELECT c.id,
              c.body,
              c.paragraph_index,
              c.created_at,
              u.display_name AS author_name,
              u.username AS author_username,
              s.id AS story_id,
              s.slug AS story_slug,
              s.title AS story_title,
              ch.chapter_number,
              ch.title AS chapter_title
       FROM comments c
       JOIN stories s ON s.id = c.story_id
       JOIN users u ON u.id = c.user_id
       LEFT JOIN chapters ch ON ch.id = c.chapter_id
       WHERE c.is_deleted = 0 AND c.is_private = 0 AND s.is_published = 1
       ORDER BY c.created_at DESC
       LIMIT ?`
    )
    .bind(safeLimit)
    .all<RecentCommentItem>();
  return res.results || [];
}

export async function getParagraphCommentCounts(
  db: D1Database,
  chapterId: string
): Promise<Record<number, number>> {
  const res = await db
    .prepare(
      `SELECT paragraph_index, COUNT(*) AS cnt
       FROM comments
       WHERE chapter_id = ? AND paragraph_index IS NOT NULL AND is_deleted = 0 AND is_private = 0
       GROUP BY paragraph_index`
    )
    .bind(chapterId)
    .all<{ paragraph_index: number; cnt: number }>();

  const map: Record<number, number> = {};
  for (const r of res.results || []) {
    map[r.paragraph_index] = r.cnt;
  }
  return map;
}

export async function postComment(
  db: D1Database,
  input: {
    storyId: string;
    chapterId?: string | null;
    paragraphIndex?: number | null;
    parentId?: string | null;
    userId: string;
    userName: string;
    body: string;
    isPrivate?: boolean;
  }
): Promise<CommentRow> {
  const cleanBody = await applyWordFilters(db, input.body.trim());
  if (cleanBody.length < 1 || cleanBody.length > 3000) {
    throw new Error('Nội dung bình luận phải từ 1 đến 3000 ký tự.');
  }

  const id = `cmt-${crypto.randomUUID().slice(0, 12)}`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO comments (id, story_id, chapter_id, paragraph_index, parent_id, user_id, body, is_private)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        input.storyId,
        input.chapterId || null,
        typeof input.paragraphIndex === 'number' ? input.paragraphIndex : null,
        input.parentId || null,
        input.userId,
        cleanBody,
        input.isPrivate ? 1 : 0
      ),
    db.prepare('UPDATE stories SET comments_count = comments_count + 1 WHERE id = ?').bind(input.storyId),
  ]);

  // Interconnected notifications: notify parent commenter or story author
  const story = await db
    .prepare('SELECT slug, title, author_id FROM stories WHERE id = ? LIMIT 1')
    .bind(input.storyId)
    .first<{ slug: string; title: string; author_id: string }>();

  if (story) {
    let linkUrl = `/story/${story.slug}`;
    if (input.chapterId) {
      const ch = await db
        .prepare('SELECT chapter_number FROM chapters WHERE id = ? LIMIT 1')
        .bind(input.chapterId)
        .first<{ chapter_number: number }>();
      if (ch) linkUrl = `/story/${story.slug}/chapter/${ch.chapter_number}`;
    }

    if (input.parentId) {
      const parent = await db
        .prepare('SELECT user_id FROM comments WHERE id = ? LIMIT 1')
        .bind(input.parentId)
        .first<{ user_id: string }>();
      if (parent && parent.user_id !== input.userId) {
        await createNotification(db, {
          userId: parent.user_id,
          type: 'comment_reply',
          title: `${input.userName} đã trả lời bình luận của bạn`,
          body: cleanBody.slice(0, 140),
          linkUrl,
        });
      }
    } else if (story.author_id !== input.userId) {
      await createNotification(db, {
        userId: story.author_id,
        type: typeof input.paragraphIndex === 'number' ? 'paragraph_comment' : 'new_comment',
        title: `${input.userName} bình luận trong "${story.title}"`,
        body: cleanBody.slice(0, 140),
        linkUrl,
      });
    }
  }

  return {
    id,
    story_id: input.storyId,
    chapter_id: input.chapterId || null,
    paragraph_index: typeof input.paragraphIndex === 'number' ? input.paragraphIndex : null,
    parent_id: input.parentId || null,
    user_id: input.userId,
    author_name: input.userName,
    author_role: 'reader',
    body: cleanBody,
    is_private: input.isPrivate ? 1 : 0,
    created_at: new Date().toISOString(),
  };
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

export async function listStoryReviews(
  db: D1Database,
  storyId: string,
  viewerUserId?: string | null
): Promise<ReviewRow[]> {
  try {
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
  input: { storyId: string; userId: string; userName: string; ratingScore: number; title?: string; body: string }
): Promise<void> {
  const score = Math.min(5, Math.max(1, Math.round(input.ratingScore)));
  const cleanBody = await applyWordFilters(db, input.body.trim());
  if (cleanBody.length < 5) throw new Error('Đánh giá cần ít nhất 5 ký tự.');

  await db
    .prepare(
      `INSERT INTO reviews (id, story_id, user_id, rating_score, title, body)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(story_id, user_id) DO UPDATE SET
         rating_score = excluded.rating_score,
         title = excluded.title,
         body = excluded.body,
         created_at = datetime('now')`
    )
    .bind(
      `rev-${crypto.randomUUID().slice(0, 10)}`,
      input.storyId,
      input.userId,
      score,
      (input.title || '').trim(),
      cleanBody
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

  if (story && story.author_id !== input.userId) {
    await createNotification(db, {
      userId: story.author_id,
      type: 'new_review',
      title: `${input.userName} đánh giá ${score}★ cho "${story.title}"`,
      body: cleanBody.slice(0, 140),
      linkUrl: `/story/${story.slug}#reviews`,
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

export async function addStoryToSeries(db: D1Database, seriesId: string, storyId: string): Promise<void> {
  const maxPos = await db
    .prepare('SELECT COALESCE(MAX(position), 0) AS p FROM series_items WHERE series_id = ?')
    .bind(seriesId)
    .first<{ p: number }>();
  await db
    .prepare('INSERT OR IGNORE INTO series_items (series_id, story_id, position) VALUES (?, ?, ?)')
    .bind(seriesId, storyId, (maxPos?.p || 0) + 1)
    .run();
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
let _collectionEnhancementsReady = false;
let _collectionEnhancementsPromise: Promise<void> | null = null;

export async function ensureCollectionEnhancementsOnce(db: D1Database): Promise<void> {
  if (_collectionEnhancementsReady) return;
  if (_collectionEnhancementsPromise) {
    await _collectionEnhancementsPromise;
    return;
  }

  _collectionEnhancementsPromise = (async () => {
    try {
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
    } finally {
      _collectionEnhancementsPromise = null;
    }
  })();

  await _collectionEnhancementsPromise;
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
  curatorNote = ''
): Promise<void> {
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

  const existing = await db
    .prepare('SELECT 1 FROM collection_likes WHERE collection_id = ? AND user_id = ? LIMIT 1')
    .bind(col.id, input.userId)
    .first();

  let active = false;
  if (existing) {
    await db.batch([
      db
        .prepare('DELETE FROM collection_likes WHERE collection_id = ? AND user_id = ?')
        .bind(col.id, input.userId),
      db
        .prepare('UPDATE collections SET likes_count = MAX(0, COALESCE(likes_count, 0) - 1) WHERE id = ?')
        .bind(col.id),
    ]);
    active = false;
  } else {
    await db.batch([
      db
        .prepare('INSERT OR IGNORE INTO collection_likes (collection_id, user_id) VALUES (?, ?)')
        .bind(col.id, input.userId),
      db
        .prepare('UPDATE collections SET likes_count = COALESCE(likes_count, 0) + 1 WHERE id = ?')
        .bind(col.id),
    ]);
    active = true;

    if (col.owner_id !== input.userId) {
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
       WHERE ci.collection_id IN (${ph}) AND s.is_published = 1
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
        WHERE ci.collection_id = col.id AND (c.name LIKE ? OR s.title LIKE ?)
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
              (SELECT COUNT(*) FROM collection_items ci WHERE ci.collection_id = col.id) AS item_count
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
): Promise<{ id: string; display_name: string; email: string }[]> {
  const res = await db
    .prepare(
      `SELECT u.id, u.display_name, u.email
       FROM story_coauthors sc
       JOIN users u ON u.id = sc.user_id
       WHERE sc.story_id = ?`
    )
    .bind(storyId)
    .all<{ id: string; display_name: string; email: string }>();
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
                rh.last_chapter_number, rh.updated_at AS read_updated_at
         FROM reading_history rh
         JOIN stories s ON s.id = rh.story_id
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE rh.user_id = ?
         ORDER BY rh.updated_at DESC LIMIT 30`
      )
      .bind(userId)
      .all<StoryRow & { last_chapter_number: number; read_updated_at: string }>(),
    db
      .prepare(
        `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug,
                f.notify_updates
         FROM follows f
         JOIN stories s ON s.id = f.target_id
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE f.user_id = ? AND f.target_type = 'story'
         ORDER BY s.last_chapter_at DESC LIMIT 30`
      )
      .bind(userId)
      .all<StoryRow & { notify_updates: number }>(),
    db
      .prepare(
        `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug,
                b.notes AS bookmark_notes, b.is_private AS bookmark_private, b.is_rec AS bookmark_rec
         FROM bookmarks b
         JOIN stories s ON s.id = b.story_id
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE b.user_id = ?
         ORDER BY b.updated_at DESC LIMIT 30`
      )
      .bind(userId)
      .all<StoryRow & { bookmark_notes: string; bookmark_private: number; bookmark_rec: number }>(),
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
