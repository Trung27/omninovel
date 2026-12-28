import type { ChapterRow, Env, StoryRow, TagRow } from '../types';
import { countWords, slugify } from './markdown';
import {
  computePackIndex,
  deleteStoryContentsFromShards,
  pickBestWriteShard,
  rebuildChapterPack,
  writeChapterContentToShard,
} from './shard-service';
import { ensureNominationTablesOnce } from './nomination-service';

let _perfIndexesReady = false;
let _perfIndexesInFlight = false;

/**
 * Self-healing idempotent DDL guard: ensures partial & composite chapter indexes from Migration 0018
 * exist on primary D1 automatically as soon as D1 accepts queries (zero-cost once `_perfIndexesReady` is true).
 */
export async function ensurePerformanceIndexesOnce(db: D1Database): Promise<void> {
  if (_perfIndexesReady || _perfIndexesInFlight) return;
  _perfIndexesInFlight = true;
  try {
    await db.batch([
      db.prepare('DROP INDEX IF EXISTS idx_chapters_content_shard'),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_chapters_unpacked_queue ON chapters(pack_shard, is_published, is_vip, story_id, chapter_number) WHERE pack_shard = 0'
      ),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_chapters_unpacked_story ON chapters(pack_shard, story_id, is_published, content_shard) WHERE pack_shard = 0'
      ),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_chapters_content_shard_active ON chapters(content_shard, story_id) WHERE content_shard > 0'
      ),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_chapters_story_pub_num ON chapters(story_id, is_published, chapter_number)'
      ),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_chapter_reads_user_story ON chapter_reads(user_id, story_id, chapter_id)'
      ),
    ]);
    _perfIndexesReady = true;
  } catch {
    // Will retry automatically after D1 daily quota window resets
  } finally {
    _perfIndexesInFlight = false;
  }
}

export async function syncStoryFts(db: D1Database, storyId: string): Promise<void> {
  const row = await db
    .prepare(
      `SELECT s.id, s.title, s.summary,
              COALESCE(p.name, u.display_name) AS author_name
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       WHERE s.id = ? LIMIT 1`
    )
    .bind(storyId)
    .first<{ id: string; title: string; summary: string; author_name: string }>();

  await db.prepare('DELETE FROM stories_fts WHERE story_id = ?').bind(storyId).run();
  if (!row) return;

  const tags = await db
    .prepare(
      `SELECT t.name FROM tags t
       JOIN story_tags st ON st.tag_id = t.id
       WHERE st.story_id = ?`
    )
    .bind(storyId)
    .all<{ name: string }>();

  const tagsText = (tags.results || []).map((t) => t.name).join(' ');
  await db
    .prepare(
      'INSERT INTO stories_fts (story_id, title, summary, author_name, tags_text) VALUES (?, ?, ?, ?, ?)'
    )
    .bind(row.id, row.title, row.summary, row.author_name, tagsText)
    .run();
}

export async function recalculateStoryStats(db: D1Database, storyId: string): Promise<void> {
  const agg = await db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(word_count), 0) AS words, MAX(published_at) AS last_pub
       FROM chapters
       WHERE story_id = ? AND is_published = 1`
    )
    .bind(storyId)
    .first<{ cnt: number; words: number; last_pub: string | null }>();

  await db
    .prepare(
      `UPDATE stories
       SET chapter_count = ?,
           word_count = ?,
           last_chapter_at = COALESCE(?, last_chapter_at),
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(agg?.cnt || 0, agg?.words || 0, agg?.last_pub || null, storyId)
    .run();
}

export async function notifyStoryFollowers(
  db: D1Database,
  storyId: string,
  storySlug: string,
  storyTitle: string,
  chapterNumber: number,
  chapterTitle: string
): Promise<void> {
  const followers = await db
    .prepare(
      `SELECT DISTINCT user_id FROM follows
       WHERE target_type = 'story' AND target_id = ? AND notify_updates = 1`
    )
    .bind(storyId)
    .all<{ user_id: string }>();

  const list = followers.results || [];
  if (list.length === 0) return;

  const stmts = list.map((f) =>
    db
      .prepare(
        `INSERT INTO notifications (id, user_id, type, title, body, link_url)
         VALUES (?, ?, 'new_chapter', ?, ?, ?)`
      )
      .bind(
        `ntf-${crypto.randomUUID().slice(0, 12)}`,
        f.user_id,
        `Chương mới: ${storyTitle}`,
        `Chương ${chapterNumber}: ${chapterTitle}`,
        `/story/${storySlug}/chapter/${chapterNumber}`
      )
  );
  await db.batch(stmts);
}

export async function attachTagsToStory(
  db: D1Database,
  storyId: string,
  rawTags: string,
  tagType: TagRow['tag_type'] = 'freeform'
): Promise<void> {
  const names = rawTags
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 15);

  for (const name of names) {
    const slug = slugify(name);
    let tag = await db
      .prepare('SELECT id FROM tags WHERE slug = ? LIMIT 1')
      .bind(slug)
      .first<{ id: string }>();

    if (!tag) {
      const id = `tag-${crypto.randomUUID().slice(0, 10)}`;
      await db
        .prepare('INSERT INTO tags (id, slug, name, tag_type, usage_count) VALUES (?, ?, ?, ?, 1)')
        .bind(id, slug, name, tagType)
        .run();
      tag = { id };
    } else {
      await db.prepare('UPDATE tags SET usage_count = usage_count + 1 WHERE id = ?').bind(tag.id).run();
    }

    await db
      .prepare('INSERT OR IGNORE INTO story_tags (story_id, tag_id) VALUES (?, ?)')
      .bind(storyId, tag.id)
      .run();
  }
}

export async function createStory(
  db: D1Database,
  input: {
    authorId: string;
    pseudId?: string | null;
    title: string;
    summary: string;
    categoryId?: string | null;
    rating: StoryRow['rating'];
    status: StoryRow['status'];
    workType?: 'original' | 'translated' | 'convert';
    audience?: 'male' | 'female';
    originalAuthor?: string;
    sourceUrl?: string;
    coverR2Key?: string | null;
    coverUrl?: string | null;
    tagsRaw?: string;
  }
): Promise<{ id: string; slug: string }> {
  const id = `sty-${crypto.randomUUID().slice(0, 10)}`;
  const baseSlug = slugify(input.title);
  const existing = await db.prepare('SELECT id FROM stories WHERE slug = ?').bind(baseSlug).first();
  const slug = existing ? `${baseSlug}-${id.slice(-4)}` : baseSlug;

  let resolvedPseudId = input.pseudId || null;
  if (!resolvedPseudId) {
    const pseud = await db
      .prepare('SELECT id FROM pseuds WHERE user_id = ? AND is_default = 1 LIMIT 1')
      .bind(input.authorId)
      .first<{ id: string }>();
    resolvedPseudId = pseud?.id || null;
  }

  const workType =
    input.workType === 'convert'
      ? 'convert'
      : input.workType === 'translated'
        ? 'translated'
        : 'original';

  const audience: 'male' | 'female' = input.audience === 'female' ? 'female' : 'male';

  await db
    .prepare(
      `INSERT INTO stories (
        id, slug, title, summary, cover_r2_key, cover_url,
        author_id, pseud_id, category_id, rating, status,
        work_type, audience, original_author, source_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      slug,
      input.title.trim(),
      input.summary.trim(),
      input.coverR2Key || null,
      input.coverUrl || null,
      input.authorId,
      resolvedPseudId,
      input.categoryId || null,
      input.rating || 'G',
      input.status || 'ongoing',
      workType,
      audience,
      (input.originalAuthor || '').trim(),
      (input.sourceUrl || '').trim()
    )
    .run();

  if (input.tagsRaw) {
    await attachTagsToStory(db, id, input.tagsRaw, 'freeform');
  }
  await syncStoryFts(db, id);
  return { id, slug };
}

export function stripChapterTitlePrefix(rawTitle: string): string {
  const orig = String(rawTitle || '').trim();
  const cleaned = orig
    .replace(/^(?:quy[eể]n\s*\d+\s*[-–—:,.\s]+)?(?:ch[uư][oơ]ng|ch\.?|c\.?)\s*\d+\s*[:\-–—.,]*\s*/i, '')
    .trim();
  return cleaned || orig;
}

export async function publishChapter(
  env: Env,
  input: {
    storyId: string;
    title: string;
    contentMd: string;
    authorNoteTop?: string;
    authorNoteBottom?: string;
    isVip?: boolean;
    isPublished?: boolean;
  }
): Promise<{ id: string; chapterNumber: number; storySlug: string }> {
  const db = env.DB;
  const story = await db
    .prepare('SELECT id, slug, title FROM stories WHERE id = ? LIMIT 1')
    .bind(input.storyId)
    .first<{ id: string; slug: string; title: string }>();
  if (!story) throw new Error('Không tìm thấy truyện.');

  const maxRow = await db
    .prepare('SELECT COALESCE(MAX(chapter_number), 0) AS max_num FROM chapters WHERE story_id = ?')
    .bind(input.storyId)
    .first<{ max_num: number }>();

  const chapterNumber = (maxRow?.max_num || 0) + 1;
  const cleanTitle = stripChapterTitlePrefix(input.title);
  const id = `chp-${crypto.randomUUID().slice(0, 10)}`;
  const slug = slugify(`chuong-${chapterNumber}-${cleanTitle}`);
  const words = countWords(input.contentMd);
  const publishedFlag = input.isPublished === false ? 0 : 1;
  const vipFlag = input.isVip ? 1 : 0;

  // If private (draft or VIP), store single chapter in plain shard; if public, pack directly into 10-chapter Gzip BLOB!
  let assignedShard = 0;
  let storedPrimaryContent = '';
  if (publishedFlag === 0 || vipFlag === 1) {
    assignedShard = await pickBestWriteShard(env);
    storedPrimaryContent = input.contentMd;
    if (assignedShard >= 1) {
      const written = await writeChapterContentToShard(env, {
        shardId: assignedShard,
        chapterId: id,
        storyId: input.storyId,
        contentMd: input.contentMd,
        isNew: true,
      });
      if (written.ok) {
        storedPrimaryContent = '';
      } else {
        assignedShard = 0;
      }
    }
  }

  await db
    .prepare(
      `INSERT INTO chapters (
        id, story_id, chapter_number, title, slug, content_md, content_shard,
        author_note_top, author_note_bottom, word_count, is_published, is_vip
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      input.storyId,
      chapterNumber,
      cleanTitle,
      slug,
      storedPrimaryContent,
      assignedShard,
      (input.authorNoteTop || '').trim(),
      (input.authorNoteBottom || '').trim(),
      words,
      publishedFlag,
      vipFlag
    )
    .run();

  if (publishedFlag === 1 && vipFlag === 0) {
    const overrides = new Map<string, string>([[id, input.contentMd]]);
    const built = await rebuildChapterPack(env, input.storyId, computePackIndex(chapterNumber), {
      overrideTexts: overrides,
      purgePlainAfterPack: true,
    });
    // Fallback to plain shard or primary DB if no shard is bound in local dev
    if (built.shardId === 0) {
      await db.prepare('UPDATE chapters SET content_md = ? WHERE id = ?').bind(input.contentMd, id).run();
    }
  }

  await recalculateStoryStats(db, input.storyId);
  if (publishedFlag === 1) {
    await notifyStoryFollowers(db, story.id, story.slug, story.title, chapterNumber, input.title.trim());
  }
  return { id, chapterNumber, storySlug: story.slug };
}

export interface BrowseFilters {
  q?: string;
  category?: string;
  tag?: string;
  rating?: string;
  status?: string;
  minChapters?: number | null;
  maxChapters?: number | null;
  workType?: 'all' | 'original' | 'translated' | 'convert';
  audience?: 'all' | 'male' | 'female';
  sort?:
    | 'updated'
    | 'views'
    | 'nominations'
    | 'recommended'
    | 'kudos'
    | 'bookmarks'
    | 'rating'
    | 'chapters'
    | 'newest';
  page?: number;
  limit?: number;
  viewerUserId?: string | null;
}

export type RankingBoardType = 'views' | 'nominations' | 'rating' | 'bookmarks' | 'kudos';
export type RankingPeriodType = 'day' | 'week' | 'month' | 'all';
export type RankedStoryItem = StoryRow & {
  period_views?: number;
  period_nominations?: number;
  rec_score?: number;
  review_count?: number;
};

export interface PaginatedBrowseResult {
  stories: StoryRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function getRankedStories(
  db: D1Database,
  opts: {
    period: 'day' | 'week' | 'month';
    workType?: 'all' | 'original' | 'translated' | 'convert';
    audience?: 'all' | 'male' | 'female';
    limit?: number;
  }
): Promise<(StoryRow & { period_views: number; rec_score?: number })[]> {
  const windowMap = {
    day: '-1 day',
    week: '-7 days',
    month: '-30 days',
  };
  const windowExpr = windowMap[opts.period] || '-1 day';
  const where: string[] = ['s.is_published = 1'];
  const binds: unknown[] = [windowExpr];

  if (opts.workType === 'original' || opts.workType === 'translated' || opts.workType === 'convert') {
    where.push('s.work_type = ?');
    binds.push(opts.workType);
  }
  if (opts.audience === 'male' || opts.audience === 'female') {
    where.push("COALESCE(s.audience, 'male') = ?");
    binds.push(opts.audience);
  }
  const limit = Math.min(Math.max(opts.limit || 10, 1), 30);

  // Quality-weighted ranking score: combines valid views + total reading time + total words read
  // so chapter-splitting (200 x 1000 words) does NOT unfairly outrank deep reading (100 x 2000 words).
  try {
    const res = await db
      .prepare(
        `SELECT s.*,
                COALESCE(p.name, u.display_name) AS author_name,
                c.name AS category_name,
                c.slug AS category_slug,
                COALESCE(ev.p_views, 0) AS period_views,
                ROUND(
                  COALESCE(ev.p_views, 0)
                  + (COALESCE(ev.p_secs, 0) / 45.0)
                  + (COALESCE(ev.p_words, 0) / 1200.0),
                  1
                ) AS rec_score
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         LEFT JOIN (
           SELECT story_id,
                  SUM(COALESCE(view_count, 1)) AS p_views,
                  SUM(COALESCE(read_seconds, 0)) AS p_secs,
                  SUM(COALESCE(words_read, 0)) AS p_words
           FROM story_view_events
           WHERE created_at >= datetime('now', ?)
           GROUP BY story_id
         ) ev ON ev.story_id = s.id
         WHERE ${where.join(' AND ')}
         ORDER BY rec_score DESC,
                  (s.views + (COALESCE(s.total_read_seconds, 0) / 45.0) + (COALESCE(s.total_words_read, 0) / 1200.0) + s.kudos_count * 2) DESC
         LIMIT ?`
      )
      .bind(...binds, limit)
      .all<StoryRow & { period_views: number; rec_score?: number }>();
    return res.results || [];
  } catch {
    const res = await db
      .prepare(
        `SELECT s.*,
                COALESCE(p.name, u.display_name) AS author_name,
                c.name AS category_name,
                c.slug AS category_slug,
                COALESCE(ev.p_views, 0) AS period_views
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         LEFT JOIN (
           SELECT story_id, SUM(COALESCE(view_count, 1)) AS p_views
           FROM story_view_events
           WHERE created_at >= datetime('now', ?)
           GROUP BY story_id
         ) ev ON ev.story_id = s.id
         WHERE ${where.join(' AND ')}
         ORDER BY period_views DESC, (s.views + CAST(COALESCE(s.total_read_seconds, 0) / 60 AS INTEGER)) DESC, s.kudos_count DESC
         LIMIT ?`
      )
      .bind(...binds, limit)
      .all<StoryRow & { period_views: number }>();
    return res.results || [];
  }
}

export async function getBoardRankedStories(
  db: D1Database,
  opts: {
    board: RankingBoardType;
    period?: RankingPeriodType;
    workType?: 'all' | 'original' | 'translated' | 'convert';
    audience?: 'all' | 'male' | 'female';
    limit?: number;
  }
): Promise<RankedStoryItem[]> {
  const limit = Math.min(Math.max(opts.limit || 20, 1), 50);
  const period = opts.period || 'day';

  if (opts.board === 'views' && (period === 'day' || period === 'week' || period === 'month')) {
    return getRankedStories(db, {
      period,
      workType: opts.workType,
      audience: opts.audience,
      limit,
    });
  }

  const where: string[] = ['s.is_published = 1'];
  const binds: unknown[] = [];
  if (opts.workType === 'original' || opts.workType === 'translated' || opts.workType === 'convert') {
    where.push('s.work_type = ?');
    binds.push(opts.workType);
  }
  if (opts.audience === 'male' || opts.audience === 'female') {
    where.push("COALESCE(s.audience, 'male') = ?");
    binds.push(opts.audience);
  }

  if (opts.board === 'nominations') {
    await ensureNominationTablesOnce(db);
    if (period === 'day' || period === 'week' || period === 'month') {
      const windowMap = {
        day: '-1 day',
        week: '-7 days',
        month: '-30 days',
      };
      const windowExpr = windowMap[period] || '-1 day';
      const res = await db
        .prepare(
          `SELECT s.*,
                  COALESCE(p.name, u.display_name) AS author_name,
                  c.name AS category_name,
                  c.slug AS category_slug,
                  COALESCE(ne.p_noms, 0) AS period_nominations
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           LEFT JOIN categories c ON c.id = s.category_id
           LEFT JOIN (
             SELECT story_id, SUM(ticket_count) AS p_noms
             FROM story_nomination_events
             WHERE created_at >= datetime('now', ?)
             GROUP BY story_id
           ) ne ON ne.story_id = s.id
           WHERE ${where.join(' AND ')}
           ORDER BY period_nominations DESC,
                    COALESCE(s.nominations_count, 0) DESC,
                    s.views DESC,
                    s.kudos_count DESC
           LIMIT ?`
        )
        .bind(windowExpr, ...binds, limit)
        .all<RankedStoryItem>();
      return res.results || [];
    }

    const res = await db
      .prepare(
        `SELECT s.*,
                COALESCE(p.name, u.display_name) AS author_name,
                c.name AS category_name,
                c.slug AS category_slug,
                COALESCE(s.nominations_count, 0) AS period_nominations
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE ${where.join(' AND ')}
         ORDER BY COALESCE(s.nominations_count, 0) DESC,
                  s.views DESC,
                  s.kudos_count DESC
         LIMIT ?`
      )
      .bind(...binds, limit)
      .all<RankedStoryItem>();
    return res.results || [];
  }

  if (opts.board === 'rating') {
    const res = await db
      .prepare(
        `SELECT s.*,
                COALESCE(p.name, u.display_name) AS author_name,
                c.name AS category_name,
                c.slug AS category_slug,
                COALESCE(rv.rev_cnt, 0) AS review_count,
                ROUND(COALESCE(NULLIF(s.rating_avg, 0), rv.rev_avg, 0), 2) AS rating_avg
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         LEFT JOIN (
           SELECT story_id, COUNT(*) AS rev_cnt, AVG(rating_score) AS rev_avg
           FROM reviews
           GROUP BY story_id
         ) rv ON rv.story_id = s.id
         WHERE ${where.join(' AND ')}
         ORDER BY (CASE WHEN COALESCE(s.rating_avg, 0) > 0 OR COALESCE(rv.rev_cnt, 0) > 0 THEN 1 ELSE 0 END) DESC,
                  COALESCE(NULLIF(s.rating_avg, 0), rv.rev_avg, 0) DESC,
                  COALESCE(rv.rev_cnt, 0) DESC,
                  s.kudos_count DESC,
                  s.views DESC
         LIMIT ?`
      )
      .bind(...binds, limit)
      .all<RankedStoryItem>();
    return res.results || [];
  }

  const orderSql =
    opts.board === 'bookmarks'
      ? 's.bookmarks_count DESC, s.follows_count DESC, s.kudos_count DESC, s.views DESC'
      : opts.board === 'kudos'
        ? 's.kudos_count DESC, s.bookmarks_count DESC, s.views DESC'
        : 's.views DESC, (s.views + COALESCE(s.total_read_seconds, 0) / 45.0) DESC, s.kudos_count DESC';

  const res = await db
    .prepare(
      `SELECT s.*,
              COALESCE(p.name, u.display_name) AS author_name,
              c.name AS category_name,
              c.slug AS category_slug,
              s.views AS period_views
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderSql}
       LIMIT ?`
    )
    .bind(...binds, limit)
    .all<RankedStoryItem>();
  return res.results || [];
}

export async function browseStories(db: D1Database, filters: BrowseFilters): Promise<StoryRow[]> {
  const where: string[] = ['s.is_published = 1'];
  const binds: unknown[] = [];

  if (filters.viewerUserId) {
    where.push(
      `s.author_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')`,
      `s.id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'story')`,
      `s.id NOT IN (
        SELECT st.story_id FROM story_tags st
        JOIN tags t ON t.id = st.tag_id
        WHERE t.slug IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'tag')
      )`
    );
    binds.push(filters.viewerUserId, filters.viewerUserId, filters.viewerUserId);
  }

  if (filters.q && filters.q.trim()) {
    const tokens = filters.q
      .trim()
      .replace(/[^\p{L}\p{N}\s_]+/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .slice(0, 12);
    if (tokens.length > 0) {
      where.push(
        `s.id IN (SELECT story_id FROM stories_fts WHERE stories_fts MATCH ?)`
      );
      binds.push(tokens.map((t) => `"${t}"*`).join(' '));
    }
  }
  if (filters.category) {
    where.push('c.slug = ?');
    binds.push(filters.category);
  }
  if (filters.tag) {
    where.push(
      `s.id IN (SELECT st.story_id FROM story_tags st JOIN tags t ON t.id = st.tag_id WHERE t.slug = ?)`
    );
    binds.push(filters.tag);
  }
  if (filters.rating && ['G', 'T', 'M', 'E'].includes(filters.rating)) {
    where.push('s.rating = ?');
    binds.push(filters.rating);
  }
  if (filters.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(filters.status)) {
    where.push('s.status = ?');
    binds.push(filters.status);
  }
  if (filters.workType === 'original' || filters.workType === 'translated' || filters.workType === 'convert') {
    where.push('s.work_type = ?');
    binds.push(filters.workType);
  }
  if (filters.audience === 'male' || filters.audience === 'female') {
    where.push("COALESCE(s.audience, 'male') = ?");
    binds.push(filters.audience);
  }
  if (typeof filters.minChapters === 'number' && Number.isFinite(filters.minChapters) && filters.minChapters >= 0) {
    where.push('s.chapter_count >= ?');
    binds.push(Math.floor(filters.minChapters));
  }
  if (typeof filters.maxChapters === 'number' && Number.isFinite(filters.maxChapters) && filters.maxChapters >= 0) {
    where.push('s.chapter_count <= ?');
    binds.push(Math.floor(filters.maxChapters));
  }

  const orderMap: Record<string, string> = {
    updated: 's.last_chapter_at DESC',
    views: 's.views DESC, s.kudos_count DESC',
    nominations: 'COALESCE(s.nominations_count, 0) DESC, s.views DESC',
    recommended:
      '(s.views + (COALESCE(s.total_read_seconds, 0) / 45.0) + (COALESCE(s.total_words_read, 0) / 1200.0) + (s.kudos_count * 2)) DESC, s.views DESC',
    kudos: 's.kudos_count DESC, s.views DESC',
    bookmarks: 's.bookmarks_count DESC, s.follows_count DESC, s.views DESC',
    rating: 's.rating_avg DESC, s.kudos_count DESC, s.views DESC',
    chapters: 's.chapter_count DESC, s.views DESC',
    newest: 's.created_at DESC',
  };
  const orderBy = orderMap[filters.sort || 'updated'] || orderMap.updated;
  const limit = Math.min(Math.max(filters.limit || 24, 1), 60);
  const page = Math.max(1, Math.floor(Number(filters.page) || 1));
  const offset = (page - 1) * limit;

  const sql = `
    SELECT s.*,
           COALESCE(p.name, u.display_name) AS author_name,
           u.username AS author_username,
           c.name AS category_name,
           c.slug AS category_slug
    FROM stories s
    JOIN users u ON u.id = s.author_id
    LEFT JOIN pseuds p ON p.id = s.pseud_id
    LEFT JOIN categories c ON c.id = s.category_id
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `;

  try {
    const res = await db
      .prepare(sql)
      .bind(...binds, limit, offset)
      .all<StoryRow>();
    return res.results || [];
  } catch {
    // Fallback if FTS5 query syntax has special chars
    if (filters.q) {
      const like = `%${filters.q.trim()}%`;
      const res = await db
        .prepare(
          `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, u.username AS author_username,
                  c.name AS category_name, c.slug AS category_slug
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           LEFT JOIN categories c ON c.id = s.category_id
           WHERE s.is_published = 1 AND (s.title LIKE ? OR s.summary LIKE ?)
           ORDER BY ${orderBy}
           LIMIT ? OFFSET ?`
        )
        .bind(like, like, limit, offset)
        .all<StoryRow>();
      return res.results || [];
    }
    return [];
  }
}

export async function browseStoriesPaginated(
  db: D1Database,
  filters: BrowseFilters
): Promise<PaginatedBrowseResult> {
  const where: string[] = ['s.is_published = 1'];
  const binds: unknown[] = [];

  if (filters.viewerUserId) {
    where.push(
      `s.author_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')`,
      `s.id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'story')`,
      `s.id NOT IN (
        SELECT st.story_id FROM story_tags st
        JOIN tags t ON t.id = st.tag_id
        WHERE t.slug IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'tag')
      )`
    );
    binds.push(filters.viewerUserId, filters.viewerUserId, filters.viewerUserId);
  }

  if (filters.q && filters.q.trim()) {
    const tokens = filters.q
      .trim()
      .replace(/[^\p{L}\p{N}\s_]+/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .slice(0, 12);
    if (tokens.length > 0) {
      where.push(`s.id IN (SELECT story_id FROM stories_fts WHERE stories_fts MATCH ?)`);
      binds.push(tokens.map((t) => `"${t}"*`).join(' '));
    }
  }
  if (filters.category) {
    where.push('c.slug = ?');
    binds.push(filters.category);
  }
  if (filters.tag) {
    where.push(
      `s.id IN (SELECT st.story_id FROM story_tags st JOIN tags t ON t.id = st.tag_id WHERE t.slug = ?)`
    );
    binds.push(filters.tag);
  }
  if (filters.rating && ['G', 'T', 'M', 'E'].includes(filters.rating)) {
    where.push('s.rating = ?');
    binds.push(filters.rating);
  }
  if (filters.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(filters.status)) {
    where.push('s.status = ?');
    binds.push(filters.status);
  }
  if (filters.workType === 'original' || filters.workType === 'translated' || filters.workType === 'convert') {
    where.push('s.work_type = ?');
    binds.push(filters.workType);
  }
  if (filters.audience === 'male' || filters.audience === 'female') {
    where.push("COALESCE(s.audience, 'male') = ?");
    binds.push(filters.audience);
  }
  if (typeof filters.minChapters === 'number' && Number.isFinite(filters.minChapters) && filters.minChapters >= 0) {
    where.push('s.chapter_count >= ?');
    binds.push(Math.floor(filters.minChapters));
  }
  if (typeof filters.maxChapters === 'number' && Number.isFinite(filters.maxChapters) && filters.maxChapters >= 0) {
    where.push('s.chapter_count <= ?');
    binds.push(Math.floor(filters.maxChapters));
  }

  const orderMap: Record<string, string> = {
    updated: 's.last_chapter_at DESC',
    views: 's.views DESC, s.kudos_count DESC',
    nominations: 'COALESCE(s.nominations_count, 0) DESC, s.views DESC',
    recommended:
      '(s.views + (COALESCE(s.total_read_seconds, 0) / 45.0) + (COALESCE(s.total_words_read, 0) / 1200.0) + (s.kudos_count * 2)) DESC, s.views DESC',
    kudos: 's.kudos_count DESC, s.views DESC',
    bookmarks: 's.bookmarks_count DESC, s.follows_count DESC, s.views DESC',
    rating: 's.rating_avg DESC, s.kudos_count DESC, s.views DESC',
    chapters: 's.chapter_count DESC, s.views DESC',
    newest: 's.created_at DESC',
  };
  const orderBy = orderMap[filters.sort || 'updated'] || orderMap.updated;
  const pageSize = Math.min(Math.max(filters.limit || 20, 6), 60);
  const requestedPage = Math.max(1, Math.floor(Number(filters.page) || 1));

  try {
    const cntRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM stories s
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE ${where.join(' AND ')}`
      )
      .bind(...binds)
      .first<{ cnt: number }>();
    const total = cntRow?.cnt || 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const offset = (page - 1) * pageSize;

    const res =
      total > 0
        ? await db
            .prepare(
              `SELECT s.*,
                      COALESCE(p.name, u.display_name) AS author_name,
                      u.username AS author_username,
                      c.name AS category_name,
                      c.slug AS category_slug
               FROM stories s
               JOIN users u ON u.id = s.author_id
               LEFT JOIN pseuds p ON p.id = s.pseud_id
               LEFT JOIN categories c ON c.id = s.category_id
               WHERE ${where.join(' AND ')}
               ORDER BY ${orderBy}
               LIMIT ? OFFSET ?`
            )
            .bind(...binds, pageSize, offset)
            .all<StoryRow>()
        : { results: [] as StoryRow[] };

    return {
      stories: res.results || [],
      total,
      page,
      pageSize,
      totalPages,
    };
  } catch {
    if (filters.q) {
      const like = `%${filters.q.trim()}%`;
      const cntRow = await db
        .prepare('SELECT COUNT(*) AS cnt FROM stories WHERE is_published = 1 AND (title LIKE ? OR summary LIKE ?)')
        .bind(like, like)
        .first<{ cnt: number }>()
        .catch(() => ({ cnt: 0 }));
      const total = cntRow?.cnt || 0;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(requestedPage, totalPages);
      const offset = (page - 1) * pageSize;
      const res = await db
        .prepare(
          `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, u.username AS author_username,
                  c.name AS category_name, c.slug AS category_slug
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           LEFT JOIN categories c ON c.id = s.category_id
           WHERE s.is_published = 1 AND (s.title LIKE ? OR s.summary LIKE ?)
           ORDER BY ${orderBy}
           LIMIT ? OFFSET ?`
        )
        .bind(like, like, pageSize, offset)
        .all<StoryRow>();
      return { stories: res.results || [], total, page, pageSize, totalPages };
    }
    return { stories: [], total: 0, page: 1, pageSize, totalPages: 1 };
  }
}

export async function getStoryById(db: D1Database, id: string): Promise<StoryRow | null> {
  return db
    .prepare(
      `SELECT s.*,
              COALESCE(p.name, u.display_name) AS author_name,
              u.username AS author_username,
              c.name AS category_name,
              c.slug AS category_slug
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.id = ? LIMIT 1`
    )
    .bind(id)
    .first<StoryRow>();
}

export async function getChapterById(db: D1Database, chapterId: string): Promise<ChapterRow | null> {
  return db
    .prepare('SELECT * FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<ChapterRow>();
}

export async function replaceStoryTags(
  db: D1Database,
  storyId: string,
  rawTags: string
): Promise<void> {
  const desired = rawTags
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 20);

  const desiredBySlug = new Map<string, string>();
  for (const name of desired) {
    const sl = slugify(name);
    if (sl && !desiredBySlug.has(sl)) desiredBySlug.set(sl, name);
  }

  const currentRes = await db
    .prepare(
      `SELECT t.id, t.slug
       FROM tags t
       JOIN story_tags st ON st.tag_id = t.id
       WHERE st.story_id = ?`
    )
    .bind(storyId)
    .all<{ id: string; slug: string }>();
  const current = currentRes.results || [];
  const currentSlugs = new Set(current.map((t) => t.slug));

  // Detach removed tags and decrement usage_count
  for (const cur of current) {
    if (!desiredBySlug.has(cur.slug)) {
      await db.batch([
        db.prepare('DELETE FROM story_tags WHERE story_id = ? AND tag_id = ?').bind(storyId, cur.id),
        db.prepare('UPDATE tags SET usage_count = MAX(0, usage_count - 1) WHERE id = ?').bind(cur.id),
      ]);
    }
  }

  // Attach newly added tags
  const toAddNames: string[] = [];
  for (const [sl, name] of desiredBySlug) {
    if (!currentSlugs.has(sl)) toAddNames.push(name);
  }
  if (toAddNames.length > 0) {
    await attachTagsToStory(db, storyId, toAddNames.join(', '), 'freeform');
  }
}

export async function invalidateStoryEpubCache(env: Env, storyId: string): Promise<void> {
  const row = await env.DB.prepare('SELECT epub_r2_key FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ epub_r2_key: string | null }>();
  if (row?.epub_r2_key && env.MEDIA_BUCKET) {
    try {
      await env.MEDIA_BUCKET.delete(row.epub_r2_key);
    } catch {
      // Ignore if already absent in R2
    }
  }
  await env.DB.prepare('UPDATE stories SET epub_r2_key = NULL WHERE id = ?').bind(storyId).run();
}

export async function updateStoryDetails(
  env: Env,
  storyId: string,
  input: {
    title: string;
    updateSlug?: boolean;
    summary: string;
    categoryId?: string | null;
    rating: StoryRow['rating'];
    status: StoryRow['status'];
    workType: 'original' | 'translated' | 'convert';
    audience?: 'male' | 'female';
    pseudId?: string | null;
    originalAuthor?: string;
    sourceUrl?: string;
    isPublished: boolean;
    newCoverR2Key?: string | null;
    newCoverUrl?: string | null;
    removeCover?: boolean;
    tagsRaw?: string;
  }
): Promise<{ id: string; slug: string }> {
  const existing = await env.DB.prepare(
    'SELECT id, slug, cover_r2_key, cover_url FROM stories WHERE id = ? LIMIT 1'
  )
    .bind(storyId)
    .first<{ id: string; slug: string; cover_r2_key: string | null; cover_url: string | null }>();

  if (!existing) throw new Error('Không tìm thấy tác phẩm cần chỉnh sửa.');

  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new Error('Tên tác phẩm không được để trống.');

  let finalSlug = existing.slug;
  if (input.updateSlug) {
    const baseSlug = slugify(cleanTitle);
    if (baseSlug && baseSlug !== existing.slug) {
      const taken = await env.DB.prepare('SELECT id FROM stories WHERE slug = ? AND id != ? LIMIT 1')
        .bind(baseSlug, storyId)
        .first();
      finalSlug = taken ? `${baseSlug}-${storyId.slice(-4)}` : baseSlug;
    }
  }

  let coverR2Key = existing.cover_r2_key;
  let coverUrl = existing.cover_url;

  if (input.newCoverUrl !== undefined && input.newCoverUrl !== null) {
    if (existing.cover_r2_key && existing.cover_r2_key !== input.newCoverR2Key && env.MEDIA_BUCKET) {
      try {
        await env.MEDIA_BUCKET.delete(existing.cover_r2_key);
      } catch {}
    }
    coverR2Key = input.newCoverR2Key || null;
    coverUrl = input.newCoverUrl;
  } else if (input.removeCover) {
    if (existing.cover_r2_key && env.MEDIA_BUCKET) {
      try {
        await env.MEDIA_BUCKET.delete(existing.cover_r2_key);
      } catch {}
    }
    coverR2Key = null;
    coverUrl = null;
  }

  const validRating = ['G', 'T', 'M', 'E'].includes(input.rating) ? input.rating : 'G';
  const validStatus = ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(input.status)
    ? input.status
    : 'ongoing';
  const workType =
    input.workType === 'convert'
      ? 'convert'
      : input.workType === 'translated'
        ? 'translated'
        : 'original';
  const audience = input.audience === 'female' ? 'female' : 'male';

  await env.DB.prepare(
    `UPDATE stories
     SET slug = ?,
         title = ?,
         summary = ?,
         cover_r2_key = ?,
         cover_url = ?,
         pseud_id = ?,
         category_id = ?,
         rating = ?,
         status = ?,
         work_type = ?,
         audience = ?,
         original_author = ?,
         source_url = ?,
         is_published = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      finalSlug,
      cleanTitle,
      input.summary.trim(),
      coverR2Key,
      coverUrl,
      input.pseudId || null,
      input.categoryId || null,
      validRating,
      validStatus,
      workType,
      audience,
      (input.originalAuthor || '').trim(),
      (input.sourceUrl || '').trim(),
      input.isPublished ? 1 : 0,
      storyId
    )
    .run();

  if (input.tagsRaw !== undefined) {
    await replaceStoryTags(env.DB, storyId, input.tagsRaw);
  }

  await invalidateStoryEpubCache(env, storyId);
  await syncStoryFts(env.DB, storyId);

  return { id: storyId, slug: finalSlug };
}

export async function deleteStoryAndAssets(
  env: Env,
  storyId: string
): Promise<{ title: string; workType: 'original' | 'translated' | 'convert' } | null> {
  const story = await env.DB.prepare(
    'SELECT id, title, work_type, cover_r2_key, epub_r2_key FROM stories WHERE id = ? LIMIT 1'
  )
    .bind(storyId)
    .first<{
      id: string;
      title: string;
      work_type?: string;
      cover_r2_key: string | null;
      epub_r2_key: string | null;
    }>();

  if (!story) return null;

  if (env.MEDIA_BUCKET) {
    if (story.cover_r2_key) {
      try {
        await env.MEDIA_BUCKET.delete(story.cover_r2_key);
      } catch {}
    }
    if (story.epub_r2_key) {
      try {
        await env.MEDIA_BUCKET.delete(story.epub_r2_key);
      } catch {}
    }
  }

  await deleteStoryContentsFromShards(env, storyId);

  await env.DB.batch([
    env.DB.prepare(
      'UPDATE tags SET usage_count = MAX(0, usage_count - 1) WHERE id IN (SELECT tag_id FROM story_tags WHERE story_id = ?)'
    ).bind(storyId),
    env.DB.prepare('DELETE FROM stories_fts WHERE story_id = ?').bind(storyId),
    env.DB.prepare('DELETE FROM stories WHERE id = ?').bind(storyId),
  ]);

  return {
    title: story.title,
    workType:
      story.work_type === 'convert'
        ? 'convert'
        : story.work_type === 'translated'
          ? 'translated'
          : 'original',
  };
}

export async function updateChapterDetails(
  env: Env,
  chapterId: string,
  input: {
    chapterNumber: number;
    title: string;
    contentMd: string;
    authorNoteTop?: string;
    authorNoteBottom?: string;
    isVip?: boolean;
    isPublished?: boolean;
  }
): Promise<{ id: string; storyId: string; storySlug: string; chapterNumber: number; isPublished: number }> {
  const existing = await env.DB.prepare(
    `SELECT c.id, c.story_id, c.chapter_number, c.is_published, c.password_hash,
            COALESCE(c.content_shard, 0) AS content_shard,
            COALESCE(c.pack_shard, 0) AS pack_shard,
            s.slug AS story_slug, s.title AS story_title
     FROM chapters c
     JOIN stories s ON s.id = c.story_id
     WHERE c.id = ? LIMIT 1`
  )
    .bind(chapterId)
    .first<{
      id: string;
      story_id: string;
      chapter_number: number;
      is_published: number;
      password_hash: string | null;
      content_shard: number;
      pack_shard: number;
      story_slug: string;
      story_title: string;
    }>();

  if (!existing) throw new Error('Không tìm thấy chương cần chỉnh sửa.');

  const cleanTitle = stripChapterTitlePrefix(input.title);
  if (!cleanTitle) throw new Error('Tiêu đề chương không được để trống.');

  const nextNum = Math.max(1, Math.round(Number(input.chapterNumber) || existing.chapter_number));
  if (nextNum !== existing.chapter_number) {
    const conflict = await env.DB.prepare(
      'SELECT id FROM chapters WHERE story_id = ? AND chapter_number = ? AND id != ? LIMIT 1'
    )
      .bind(existing.story_id, nextNum, chapterId)
      .first();
    if (conflict) {
      throw new Error(`Chương số ${nextNum} đã tồn tại trong truyện này. Vui lòng chọn số chương khác.`);
    }
  }

  const words = countWords(input.contentMd);
  const nextSlug = slugify(`chuong-${nextNum}-${cleanTitle}`);
  const nextPublished = input.isPublished === false ? 0 : 1;
  const nextVip = input.isVip ? 1 : 0;
  const becamePublished = existing.is_published === 0 && nextPublished === 1;
  const isPrivateChapter = nextPublished === 0 || nextVip === 1 || Boolean(existing.password_hash);

  let targetShard = existing.content_shard;
  let storedPrimaryContent = '';
  if (isPrivateChapter) {
    targetShard = existing.content_shard >= 1 ? existing.content_shard : await pickBestWriteShard(env);
    storedPrimaryContent = input.contentMd;
    if (targetShard >= 1) {
      const written = await writeChapterContentToShard(env, {
        shardId: targetShard,
        chapterId,
        storyId: existing.story_id,
        contentMd: input.contentMd,
        isNew: existing.content_shard < 1,
      });
      if (written.ok) {
        storedPrimaryContent = '';
      } else {
        targetShard = existing.content_shard >= 1 ? existing.content_shard : 0;
      }
    }
  }

  await env.DB.prepare(
    `UPDATE chapters
     SET chapter_number = ?,
         title = ?,
         slug = ?,
         content_md = ?,
         content_shard = ?,
         pack_shard = CASE WHEN ? = 1 THEN 0 ELSE pack_shard END,
         author_note_top = ?,
         author_note_bottom = ?,
         word_count = ?,
         is_published = ?,
         is_vip = ?,
         published_at = CASE WHEN ? = 1 THEN datetime('now') ELSE published_at END,
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      nextNum,
      cleanTitle,
      nextSlug,
      storedPrimaryContent,
      targetShard,
      isPrivateChapter ? 1 : 0,
      (input.authorNoteTop || '').trim(),
      (input.authorNoteBottom || '').trim(),
      words,
      nextPublished,
      nextVip,
      becamePublished ? 1 : 0,
      chapterId
    )
    .run();

  const oldPackIdx = computePackIndex(existing.chapter_number);
  const newPackIdx = computePackIndex(nextNum);
  const overrides = new Map<string, string>([[chapterId, input.contentMd]]);
  const builtNew = await rebuildChapterPack(env, existing.story_id, newPackIdx, {
    overrideTexts: overrides,
    purgePlainAfterPack: true,
  });
  if (!isPrivateChapter && builtNew.shardId === 0) {
    await env.DB.prepare('UPDATE chapters SET content_md = ? WHERE id = ?').bind(input.contentMd, chapterId).run();
  }
  if (oldPackIdx !== newPackIdx) {
    await rebuildChapterPack(env, existing.story_id, oldPackIdx, { purgePlainAfterPack: true });
  }

  await invalidateStoryEpubCache(env, existing.story_id);
  await recalculateStoryStats(env.DB, existing.story_id);

  if (becamePublished) {
    await notifyStoryFollowers(
      env.DB,
      existing.story_id,
      existing.story_slug,
      existing.story_title,
      nextNum,
      cleanTitle
    );
  }

  return {
    id: chapterId,
    storyId: existing.story_id,
    storySlug: existing.story_slug,
    chapterNumber: nextNum,
    isPublished: nextPublished,
  };
}

export async function getStoryBySlug(db: D1Database, slug: string): Promise<StoryRow | null> {
  return db
    .prepare(
      `SELECT s.*,
              COALESCE(p.name, u.display_name) AS author_name,
              u.username AS author_username,
              c.name AS category_name,
              c.slug AS category_slug
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.slug = ? LIMIT 1`
    )
    .bind(slug)
    .first<StoryRow>();
}

export async function getStoryTags(db: D1Database, storyId: string): Promise<TagRow[]> {
  const res = await db
    .prepare(
      `SELECT t.id, t.slug, t.name, t.tag_type, t.usage_count
       FROM tags t
       JOIN story_tags st ON st.tag_id = t.id
       WHERE st.story_id = ?
       ORDER BY t.tag_type, t.name`
    )
    .bind(storyId)
    .all<TagRow>();
  return res.results || [];
}

const CHAPTER_LIST_COLUMNS = `
  id,
  story_id,
  chapter_number,
  title,
  slug,
  '' AS content_md,
  content_shard,
  pack_shard,
  content_r2_key,
  '' AS author_note_top,
  '' AS author_note_bottom,
  word_count,
  is_published,
  is_vip,
  CASE WHEN password_hash IS NOT NULL AND password_hash != '' THEN '1' ELSE NULL END AS password_hash,
  views,
  published_at,
  created_at,
  updated_at
`;

export interface PaginatedChaptersResult {
  chapters: ChapterRow[];
  totalChapters: number;
  filteredCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: 'asc' | 'desc';
  q: string;
  firstChapterNum: number;
}

export async function getStoryChaptersPage(
  db: D1Database,
  storyId: string,
  options: {
    includeDrafts?: boolean;
    page?: number;
    pageSize?: number;
    sort?: 'asc' | 'desc';
    q?: string;
    knownPublishedCount?: number;
  } = {}
): Promise<PaginatedChaptersResult> {
  const includeDrafts = Boolean(options.includeDrafts);
  const pageSize = Math.min(200, Math.max(20, Math.floor(options.pageSize || 50)));
  const sort: 'asc' | 'desc' = options.sort === 'desc' ? 'desc' : 'asc';
  const rawQ = String(options.q || '').trim().slice(0, 80);
  const requestedPage = Math.max(1, Math.floor(Number(options.page) || 1));

  // Count draft chapters using the partial index `WHERE pack_shard = 0` (0 rows read on packed stories)
  let draftCount = 0;
  if (includeDrafts) {
    const draftRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM chapters WHERE pack_shard = 0 AND story_id = ? AND is_published = 0')
      .bind(storyId)
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 }));
    draftCount = draftRow?.cnt || 0;
  }

  let totalChapters = Math.max(0, Number(options.knownPublishedCount || 0)) + draftCount;
  if (totalChapters === 0) {
    const fallbackCnt = await db
      .prepare(
        includeDrafts
          ? 'SELECT COUNT(*) AS cnt FROM chapters WHERE story_id = ?'
          : 'SELECT COUNT(*) AS cnt FROM chapters WHERE story_id = ? AND is_published = 1'
      )
      .bind(storyId)
      .first<{ cnt: number }>();
    totalChapters = fallbackCnt?.cnt || 0;
  }

  const baseWhere = includeDrafts ? 'story_id = ?' : 'story_id = ? AND is_published = 1';
  const numMatch = rawQ.match(/^(?:ch(?:ương|uong)?\s*|c\.\s*)?(\d+)$/i);

  let whereSql = baseWhere;
  const whereBinds: (string | number)[] = [storyId];
  let filteredCount = totalChapters;

  if (rawQ) {
    if (numMatch) {
      const targetNum = Number(numMatch[1]);
      whereSql = `${baseWhere} AND (chapter_number = ? OR title LIKE ?)`;
      whereBinds.push(targetNum, `%${rawQ}%`);
    } else {
      whereSql = `${baseWhere} AND title LIKE ?`;
      whereBinds.push(`%${rawQ}%`);
    }
    const cntRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM chapters WHERE ${whereSql}`)
      .bind(...whereBinds)
      .first<{ cnt: number }>();
    filteredCount = cntRow?.cnt || 0;
  }

  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;
  const orderDir = sort === 'desc' ? 'DESC' : 'ASC';

  const listRes =
    filteredCount > 0
      ? await db
          .prepare(
            `SELECT ${CHAPTER_LIST_COLUMNS}
             FROM chapters
             WHERE ${whereSql}
             ORDER BY chapter_number ${orderDir}
             LIMIT ? OFFSET ?`
          )
          .bind(...whereBinds, pageSize, offset)
          .all<ChapterRow>()
      : { results: [] as ChapterRow[] };

  const chapters = listRes.results || [];
  let firstChapterNum = 1;
  if (!rawQ && sort === 'asc' && page === 1 && chapters.length > 0) {
    firstChapterNum = chapters[0].chapter_number;
  } else if (totalChapters > 0) {
    const firstRow = await db
      .prepare(`SELECT chapter_number FROM chapters WHERE ${baseWhere} ORDER BY chapter_number ASC LIMIT 1`)
      .bind(storyId)
      .first<{ chapter_number: number }>();
    if (firstRow?.chapter_number) firstChapterNum = firstRow.chapter_number;
  }

  return {
    chapters,
    totalChapters,
    filteredCount,
    page,
    pageSize,
    totalPages,
    sort,
    q: rawQ,
    firstChapterNum,
  };
}

export async function getStoryChapterWithNeighbors(
  db: D1Database,
  storyId: string,
  chapterNumber: number,
  includeDrafts: boolean,
  knownPublishedCount = 0
): Promise<{
  chapter: ChapterRow | null;
  prevNum: number | null;
  nextNum: number | null;
  totalChapters: number;
}> {
  const pubClause = includeDrafts ? '' : 'AND is_published = 1';
  const [chapter, prevRow, nextRow, draftRow] = await Promise.all([
    db
      .prepare(`SELECT * FROM chapters WHERE story_id = ? AND chapter_number = ? ${pubClause} LIMIT 1`)
      .bind(storyId, chapterNumber)
      .first<ChapterRow>(),
    db
      .prepare(
        `SELECT chapter_number FROM chapters
         WHERE story_id = ? ${pubClause} AND chapter_number < ?
         ORDER BY chapter_number DESC LIMIT 1`
      )
      .bind(storyId, chapterNumber)
      .first<{ chapter_number: number }>(),
    db
      .prepare(
        `SELECT chapter_number FROM chapters
         WHERE story_id = ? ${pubClause} AND chapter_number > ?
         ORDER BY chapter_number ASC LIMIT 1`
      )
      .bind(storyId, chapterNumber)
      .first<{ chapter_number: number }>(),
    includeDrafts
      ? db
          .prepare('SELECT COUNT(*) AS cnt FROM chapters WHERE pack_shard = 0 AND story_id = ? AND is_published = 0')
          .bind(storyId)
          .first<{ cnt: number }>()
          .catch(() => ({ cnt: 0 }))
      : Promise.resolve({ cnt: 0 }),
  ]);

  const totalChapters = Math.max(1, Math.max(0, knownPublishedCount) + (draftRow?.cnt || 0));
  return {
    chapter: chapter || null,
    prevNum: prevRow?.chapter_number ?? null,
    nextNum: nextRow?.chapter_number ?? null,
    totalChapters,
  };
}

export async function getAdjacentChapterIds(
  db: D1Database,
  storyId: string,
  chapterNumber: number
): Promise<{ prevChapterId: string | null; nextChapterId: string | null }> {
  const [prevRow, nextRow] = await Promise.all([
    db
      .prepare('SELECT id FROM chapters WHERE story_id = ? AND chapter_number < ? ORDER BY chapter_number DESC LIMIT 1')
      .bind(storyId, chapterNumber)
      .first<{ id: string }>(),
    db
      .prepare('SELECT id FROM chapters WHERE story_id = ? AND chapter_number > ? ORDER BY chapter_number ASC LIMIT 1')
      .bind(storyId, chapterNumber)
      .first<{ id: string }>(),
  ]);
  return {
    prevChapterId: prevRow?.id ?? null,
    nextChapterId: nextRow?.id ?? null,
  };
}

export async function getStoryChapters(db: D1Database, storyId: string): Promise<ChapterRow[]> {
  const res = await db
    .prepare(
      `SELECT ${CHAPTER_LIST_COLUMNS}
       FROM chapters
       WHERE story_id = ? AND is_published = 1
       ORDER BY chapter_number ASC`
    )
    .bind(storyId)
    .all<ChapterRow>();
  return res.results || [];
}

export async function getStoryAllChapters(db: D1Database, storyId: string): Promise<ChapterRow[]> {
  const res = await db
    .prepare(
      `SELECT ${CHAPTER_LIST_COLUMNS}
       FROM chapters
       WHERE story_id = ?
       ORDER BY chapter_number ASC`
    )
    .bind(storyId)
    .all<ChapterRow>();
  return res.results || [];
}
