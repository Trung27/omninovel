import type { ChapterRow, Env, StoryRow, TagRow } from '../types';
import { contentHash, countWords, slugify } from './markdown';
import { ensureDot5Schema } from './dot5-schema';
import { schemaSentinelExists } from './d1-resilience';
import {
  computePackIndex,
  deleteStoryContentsFromShards,
  pickBestWriteShard,
  rebuildChapterPack,
  writeChapterContentToShard,
} from './shard-service';
import { ensureNominationTablesOnce } from './nomination-service';
import { escapeLikePattern, normalizeSearchText, scoreSearchFields, searchTokens } from './search-text';
import { deleteR2Object } from './r2';

let _perfIndexesReady = false;
let _perfIndexesInFlight = false;

/**
 * Self-healing idempotent DDL guard: ensures partial & composite chapter indexes from Migration 0018
 * exist on primary D1 automatically as soon as D1 accepts queries (zero-cost once `_perfIndexesReady` is true).
 */
export async function ensurePerformanceIndexesOnce(db: D1Database): Promise<void> {
  if (_perfIndexesReady || _perfIndexesInFlight) return;
  const sentinel = await schemaSentinelExists(db, ['idx_chapters_story_pub_num', 'idx_chapter_reads_user_story']);
  if (sentinel === true) { _perfIndexesReady = true; return; }
  if (sentinel === null) return;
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
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_stories_public_updated ON stories(is_published, last_chapter_at DESC)'
      ),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_chapters_public_access_number ON chapters(story_id, is_published, is_vip, chapter_number)'
      ),
      db.prepare(
        'CREATE INDEX IF NOT EXISTS idx_reading_history_user_updated ON reading_history(user_id, updated_at DESC)'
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
      `SELECT s.id, s.slug, s.title, s.summary, s.original_author,
              COALESCE(p.name, u.display_name) AS author_name,
              u.username AS author_username
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       WHERE s.id = ? LIMIT 1`
    )
    .bind(storyId)
    .first<{ id: string; slug: string; title: string; summary: string; original_author: string; author_name: string; author_username: string }>();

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
    .bind(
      row.id,
      `${row.title} ${row.slug.replace(/-/g, ' ')} ${normalizeSearchText(row.title)}`,
      `${row.summary} ${normalizeSearchText(row.summary)}`,
      `${row.original_author || ''} ${row.author_name} ${row.author_username || ''} ${normalizeSearchText(`${row.original_author || ''} ${row.author_name}`)}`,
      `${tagsText} ${normalizeSearchText(tagsText)}`
    )
    .run();
}

export async function recalculateStoryStats(db: D1Database, storyId: string): Promise<void> {
  const [agg, existing] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(word_count), 0) AS words, MAX(published_at) AS last_pub,
                (SELECT COUNT(*) FROM chapters WHERE story_id = ?) AS metadata_rows
         FROM chapters
         WHERE story_id = ? AND is_published = 1`
      )
      .bind(storyId, storyId)
      .first<{ cnt: number; words: number; last_pub: string | null; metadata_rows: number }>(),
    db
      .prepare('SELECT chapter_count, word_count FROM stories WHERE id = ? LIMIT 1')
      .bind(storyId)
      .first<{ chapter_count: number; word_count: number }>(),
  ]);
  // Truyện R2-only không có chapter metadata rows: giữ số chương/số từ đã lưu,
  // tránh recalculate hàng loạt zero hóa truyện nghìn chương.
  const preserveStoredCounts = Number(agg?.metadata_rows || 0) === 0 && Number(existing?.chapter_count || 0) > 0;
  const nextChapterCount = preserveStoredCounts ? Number(existing?.chapter_count || 0) : Number(agg?.cnt || 0);
  const nextWordCount = preserveStoredCounts ? Number(existing?.word_count || 0) : Number(agg?.words || 0);

  // Single source of truth: chapter/word counts come from published chapter rows;
  // social counters and rating come from their source tables, not incremental drift.
  await db
    .prepare(
      `UPDATE stories
       SET chapter_count = ?,
           word_count = ?,
           kudos_count = (SELECT COUNT(*) FROM story_kudos WHERE story_id = ?),
           bookmarks_count = (SELECT COUNT(*) FROM bookmarks WHERE story_id = ?),
           follows_count = (
             SELECT COUNT(*) FROM follows WHERE target_type = 'story' AND target_id = ?
           ),
           comments_count = (
             SELECT COUNT(*) FROM comments WHERE story_id = ? AND COALESCE(is_deleted, 0) = 0 AND COALESCE(moderation_status, 'visible') = 'visible'
           ),
           rating_avg = COALESCE(
             (SELECT ROUND(AVG(rating_score), 2) FROM reviews WHERE story_id = ?),
             0
           ),
           last_chapter_at = COALESCE(?, last_chapter_at),
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(
      nextChapterCount,
      nextWordCount,
      storyId,
      storyId,
      storyId,
      storyId,
      storyId,
      agg?.last_pub || null,
      storyId
    )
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
  await ensureDot5Schema(db);
  const story = await db
    .prepare('SELECT author_id FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ author_id: string }>()
    .catch(() => null);
  const followers = await db
    .prepare(
      `SELECT DISTINCT f.user_id FROM follows f
       LEFT JOIN user_settings us ON us.user_id = f.user_id
       WHERE f.notify_updates = 1
         AND COALESCE(us.notify_chapters, 1) = 1
         AND (
           (f.target_type = 'story' AND f.target_id = ?)
           OR (f.target_type = 'author' AND f.target_id = ?)
         )`
    )
    .bind(storyId, story?.author_id || '')
    .all<{ user_id: string }>();

  const list = followers.results || [];
  if (list.length === 0) return;

  const dayKey = new Date().toISOString().slice(0, 10);
  const groupKey = `story:${storyId}:new_chapter:${dayKey}`;
  const stmts = list.map((f) =>
    db
      .prepare(
        `INSERT INTO notifications (id, user_id, type, title, body, link_url, story_id, group_key, group_count)
         VALUES (?, ?, 'new_chapter', ?, ?, ?, ?, ?, 1)
         ON CONFLICT(user_id, group_key) WHERE is_read = 0 AND group_key IS NOT NULL DO UPDATE SET
           title = excluded.title,
           body = excluded.body,
           link_url = excluded.link_url,
           story_id = excluded.story_id,
           group_count = notifications.group_count + 1,
           created_at = datetime('now')`
      )
      .bind(
        `ntf-${crypto.randomUUID().slice(0, 12)}`,
        f.user_id,
        `Chương mới: ${storyTitle}`,
        chapterTitle ? `Chương ${chapterNumber}: ${chapterTitle}` : `Chương ${chapterNumber}`,
        `/story/${storySlug}/chapter/${chapterNumber}`,
        storyId,
        groupKey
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
    isPublished?: boolean;
  }
): Promise<{ id: string; slug: string }> {
  await ensureDot5Schema(db);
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
        work_type, audience, original_author, source_url, is_published
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      (input.sourceUrl || '').trim(),
      input.isPublished === false ? 0 : 1
    )
    .run();

  if (input.tagsRaw) {
    await attachTagsToStory(db, id, input.tagsRaw, 'freeform');
  }
  await syncStoryFts(db, id);
  return { id, slug };
}

/**
 * Strip the redundant "Chương <số>" prefix from a chapter title. The TOC,
 * reader, EPUB and SEO layers already render "Chương {số}" themselves, so a
 * stored title like "Chương 1: Biến dị" would show the number twice.
 * Only a prefix at the very start is removed ("Hồi ức chương ba" and surnames
 * like "Chương Doãn" stay intact); a title that is only the prefix becomes
 * empty. Volume heads are kept: "Quyển 7 - Chương 18: X" -> "Quyển 7 - X".
 */
export function stripChapterTitlePrefix(rawTitle: string): string {
  const NUM = String.raw`\d+(?:[.,]\d+)?(?:\s*[-+]\s*\d+(?:[.,]\d+)?)?[a-zA-Z]?`;
  const CH = String.raw`(?:chương|chuong|chapter)`;
  const VIET = String.raw`(?:thứ\s+)?(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|nhất|nhì|tư|lẻ|linh)(?:\s+(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|nhất|nhì|tư|lẻ|linh|mốt|lăm))*`;
  const rest = (s: string) => s.replace(/^[\s\u200b\ufeff:：\-–—.,]+/, '').trim();
  let t = String(rawTitle || '').replace(/[\u200b\ufeff]/g, '').trim();
  for (let i = 0; i < 6; i++) {
    const orig = t;
    // Composite volume head: "Quyển 7 - Chương 18: X", "QUYỂN 1: NAME -- Chương 1: X"
    let m = t.match(
      new RegExp(
        `^((?:quyển|quyen|tập|tap|thiên|thien|volume)\\b.+?)\\s*(?:--\\s*|[-–—]\\s+|\\s+)${CH}\\s+${NUM}(?:\\s*[:：\\-–—.,]\\s*|\\s+|$)(.*)$`,
        'is'
      )
    );
    if (m) {
      const head = m[1].replace(/[\s\-–—]+$/, '').trim();
      const tail = stripChapterTitlePrefix(m[2]);
      t = tail ? `${head} - ${tail}` : head;
      if (t !== orig) continue;
    }
    // Leading junk: "229. Chương 229: X", ". Chương 857: X", "1004 Chương: X"
    m = t.match(new RegExp(`^(?:\\d+\\s*[.)]\\s*|[.x]\\s+|\\d+\\s+)(?=${CH}\\b)`, 'i'));
    if (m) {
      t = t.slice(m[0].length).trim();
      continue;
    }
    // Special labels keep the label, drop only the word Chương
    m = t.match(
      new RegExp(
        `^${CH}\\s+(thông báo|thong bao|bonus|cảm nghĩ|cam nghi|giải thích|giai thich|phiên ngoại[^:：]*|phien ngoai[^:：]*)\\s*[:：]\\s*(.*)$`,
        'is'
      )
    );
    if (m) {
      const label = m[1].trim();
      const tail = rest(m[2]);
      t = tail ? `${label}: ${tail}` : label;
      continue;
    }
    // Main prefix, incl. "Chương Đoạn N", "Chương CHƯƠNG N", "Chương: N"
    m = t.match(
      new RegExp(
        `^[\\[(]?\\s*${CH}(?:\\s+(?:đoạn|doan))?(?:\\s+${CH})?(?:\\s+nội dung chính của\\s+${CH})?\\s*[:：]?\\s*(?:thứ\\s+)?${NUM}\\s*[\\])]?(?:\\s*[:：\\-–—.,]\\s*|\\s+|$)(.*)$`,
        'is'
      )
    );
    if (m) {
      t = rest(m[1]);
      continue;
    }
    // Bare label: "Chương: X" (no number)
    m = t.match(new RegExp(`^${CH}\\s*[:：]\\s*(.*)$`, 'is'));
    if (m) {
      t = rest(m[1]);
      continue;
    }
    // Roman / Vietnamese word numbers, separator required
    m = t.match(new RegExp(`^${CH}\\s+(?:${VIET}|[ivxlcdm]+)\\s*[:：\\-–—.]\\s*(.*)$`, 'is'));
    if (m) {
      t = rest(m[1]);
      continue;
    }
    // Nested C-number prefix: "C813: X"
    m = t.match(new RegExp(`^(?:ch|c)\\.?\\s*${NUM}\\s*[:：\\-–—.]\\s*(.*)$`, 'is'));
    if (m) {
      t = rest(m[1]);
      continue;
    }
    if (t === orig) break;
  }
  return t.trim();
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
  await ensureDot5Schema(db);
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
        author_note_top, author_note_bottom, word_count, is_published, is_vip, content_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      vipFlag,
      contentHash(input.contentMd)
    )
    .run();

  if (publishedFlag === 1 && vipFlag === 0) {
    const overrides = new Map<string, string>([[id, input.contentMd]]);
    const built = await rebuildChapterPack(env, input.storyId, computePackIndex(chapterNumber), {
      overrideTexts: overrides,
      purgePlainAfterPack: true,
    });
    // Fallback to primary DB when the chapter was not packed — no shard in
    // local dev, or an exclusive-original chapter kept out of the public
    // pack by the VIP early-access / coin lock. Its prose lives in D1.
    const packedRow = await db
      .prepare(
        'SELECT COALESCE(pack_shard, 0) AS pack_shard, COALESCE(content_shard, 0) AS content_shard, content_md FROM chapters WHERE id = ? LIMIT 1'
      )
      .bind(id)
      .first<{ pack_shard: number; content_shard: number; content_md: string }>()
      .catch(() => null);
    if (
      built.shardId === 0 ||
      (packedRow && packedRow.pack_shard === 0 && packedRow.content_shard === 0 && !packedRow.content_md)
    ) {
      await db
        .prepare('UPDATE chapters SET content_md = ?, pack_shard = 0, content_shard = 0 WHERE id = ?')
        .bind(input.contentMd, id)
        .run();
    }
  }

  await recalculateStoryStats(db, input.storyId);
  if (publishedFlag === 1) {
    await notifyStoryFollowers(db, story.id, story.slug, story.title, chapterNumber, cleanTitle);
  }
  return { id, chapterNumber, storySlug: story.slug };
}

/**
 * The one public-visibility rule for story listings (browse, search,
 * rankings, related, originals): published, moderation-visible, not
 * soft-deleted, and not scheduled into the future. Alias `s` required.
 * Age rating is deliberately NOT part of this rule: M/E stories keep
 * showing in the catalog/homepage until a policy is decided (the chapter
 * itself stays age-gated).
 */
export const PUBLIC_STORY_WHERE_SQL =
  "s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' " +
  "AND s.deleted_at IS NULL " +
  "AND (s.scheduled_publish_at IS NULL OR s.scheduled_publish_at <= datetime('now'))";

/**
 * Category match honoring multi-category stories: primary category_id OR
 * any story_categories row. Needs two binds of the same slug.
 */
export const STORY_CATEGORY_MATCH_SQL =
  "(c.slug = ? OR EXISTS (SELECT 1 FROM story_categories sc " +
  "JOIN categories sc2 ON sc2.id = sc.category_id " +
  "WHERE sc.story_id = s.id AND sc2.slug = ?))";

/**
 * Secondary categories (every story_categories row except the primary
 * category_id) as `slug:name|slug:name`, so browse cards can badge them.
 * Without this, a story matched by the category filter through a secondary
 * category looks mis-filed because the card only shows the primary badge.
 */
export const SECONDARY_CATEGORIES_SQL =
  "COALESCE((SELECT GROUP_CONCAT(c2.slug || ':' || c2.name, '|') " +
  "FROM story_categories sc JOIN categories c2 ON c2.id = sc.category_id " +
  "WHERE sc.story_id = s.id AND (s.category_id IS NULL OR sc.category_id <> s.category_id)), '') " +
  "AS secondary_categories";

/**
 * ORDER BY that preserves the relevance ranking resolveSearchStoryIds
 * already computed (exact title first). Filtering with `s.id IN (...)` and
 * then ordering by recency/views silently discarded that ranking, burying
 * the exact-title match under newer loosely-matching stories. One bind
 * (the ranked ids comma-joined, matched as whole segments via INSTR)
 * instead of a CASE per id, so the IN list plus this order stays under
 * D1's 100 bound-parameter limit. Every returned row is in the IN list,
 * so INSTR never yields 0 here.
 */
function searchRelevanceOrder(searchIds: string[]): { sql: string; binds: string[] } {
  return {
    sql: "INSTR(',' || ? || ',', ',' || s.id || ',') ASC, s.last_chapter_at DESC",
    binds: [searchIds.join(',')],
  };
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
    | 'relevance'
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
  /** Homepage health tracking: surface D1 failures instead of []. */
  throwOnError?: boolean;
}

export type RankingBoardType = 'views' | 'nominations' | 'rating' | 'bookmarks' | 'kudos';
export type RankingPeriodType = 'hour' | 'day' | 'week' | 'month' | 'all';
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
    period: 'hour' | 'day' | 'week' | 'month';
    workType?: 'all' | 'original' | 'translated' | 'convert';
    audience?: 'all' | 'male' | 'female';
    category?: string;
    status?: string;
    limit?: number;
  }
): Promise<(StoryRow & { period_views: number; rec_score?: number })[]> {
  const windowMap = {
    hour: '-1 hour',
    day: '-1 day',
    week: '-7 days',
    month: '-30 days',
  };
  const windowExpr = windowMap[opts.period] || '-1 day';
  const where: string[] = [PUBLIC_STORY_WHERE_SQL];
  const binds: unknown[] = [windowExpr];

  if (opts.workType === 'original' || opts.workType === 'translated' || opts.workType === 'convert') {
    where.push('s.work_type = ?');
    binds.push(opts.workType);
  }
  if (opts.audience === 'male' || opts.audience === 'female') {
    where.push("COALESCE(s.audience, 'male') = ?");
    binds.push(opts.audience);
  }
  if (opts.category) {
    where.push(STORY_CATEGORY_MATCH_SQL);
    binds.push(opts.category, opts.category);
  }
  if (opts.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(opts.status)) {
    where.push('s.status = ?');
    binds.push(opts.status);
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
         JOIN (
           SELECT story_id,
                  SUM(COALESCE(view_count, 1)) AS p_views,
                  SUM(COALESCE(read_seconds, 0)) AS p_secs,
                  SUM(COALESCE(words_read, 0)) AS p_words
           FROM story_view_events
           WHERE created_at >= datetime('now', ?)
           GROUP BY story_id
           HAVING SUM(COALESCE(view_count, 1)) > 0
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
         JOIN (
           SELECT story_id, SUM(COALESCE(view_count, 1)) AS p_views
           FROM story_view_events
           WHERE created_at >= datetime('now', ?)
           GROUP BY story_id
           HAVING SUM(COALESCE(view_count, 1)) > 0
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
    category?: string;
    status?: string;
    limit?: number;
  }
): Promise<RankedStoryItem[]> {
  const limit = Math.min(Math.max(opts.limit || 20, 1), 50);
  const period = opts.period || 'day';

  if (opts.board === 'views' && (period === 'hour' || period === 'day' || period === 'week' || period === 'month')) {
    return getRankedStories(db, {
      period,
      workType: opts.workType,
      audience: opts.audience,
      category: opts.category,
      status: opts.status,
      limit,
    });
  }

  const where: string[] = [PUBLIC_STORY_WHERE_SQL];
  const binds: unknown[] = [];
  if (opts.workType === 'original' || opts.workType === 'translated' || opts.workType === 'convert') {
    where.push('s.work_type = ?');
    binds.push(opts.workType);
  }
  if (opts.audience === 'male' || opts.audience === 'female') {
    where.push("COALESCE(s.audience, 'male') = ?");
    binds.push(opts.audience);
  }
  if (opts.category) {
    where.push(STORY_CATEGORY_MATCH_SQL);
    binds.push(opts.category, opts.category);
  }
  if (opts.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(opts.status)) {
    where.push('s.status = ?');
    binds.push(opts.status);
  }

  if (opts.board === 'nominations') {
    await ensureNominationTablesOnce(db);
    if (period === 'hour' || period === 'day' || period === 'week' || period === 'month') {
      const windowMap = {
        hour: '-1 hour',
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
           JOIN (
             SELECT story_id, SUM(ticket_count) AS p_noms
             FROM story_nomination_events
             WHERE created_at >= datetime('now', ?)
             GROUP BY story_id
             HAVING SUM(ticket_count) > 0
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
         WHERE ${where.join(' AND ')} AND COALESCE(s.nominations_count, 0) > 0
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
                rv.rev_cnt AS review_count,
                ROUND(rv.rev_avg, 2) AS rating_avg
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         JOIN (
           SELECT story_id, COUNT(*) AS rev_cnt, AVG(rating_score) AS rev_avg
           FROM reviews
           GROUP BY story_id
           HAVING COUNT(*) > 0
         ) rv ON rv.story_id = s.id
         WHERE ${where.join(' AND ')}
         ORDER BY ((rv.rev_avg * rv.rev_cnt + 3.5 * 5) / (rv.rev_cnt + 5)) DESC,
                  rv.rev_cnt DESC,
                  s.kudos_count DESC,
                  s.views DESC
         LIMIT ?`
      )
      .bind(...binds, limit)
      .all<RankedStoryItem>();
    return res.results || [];
  }

  const metricClause =
    opts.board === 'bookmarks'
      ? 's.bookmarks_count > 0'
      : opts.board === 'kudos'
        ? 's.kudos_count > 0'
        : 's.views > 0';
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
       WHERE ${where.join(' AND ')} AND ${metricClause}
       ORDER BY ${orderSql}
       LIMIT ?`
    )
    .bind(...binds, limit)
    .all<RankedStoryItem>();
  return res.results || [];
}


export interface SearchSuggestionStory {
  slug: string;
  title: string;
  cover_url: string | null;
  work_type: string;
  status: string;
  rating: string;
  original_author: string;
  author_name: string;
  category_name: string | null;
  category_slug: string | null;
  chapter_count: number;
  views: number;
  rating_avg: number;
  review_count: number;
  last_chapter_at: string;
}

export interface SearchSuggestionAuthor {
  name: string;
  role: 'original_author' | 'uploader';
  href: string;
}

interface SearchCandidateRow extends SearchSuggestionStory {
  id: string;
  summary: string;
  author_username: string;
  tags_text: string;
}

export interface SearchStoryFilters {
  category?: string;
  tag?: string;
  rating?: string;
  status?: string;
  workType?: string;
  audience?: string;
  minChapters?: number | null;
  maxChapters?: number | null;
}

async function listSearchCandidates(
  db: D1Database,
  query: string,
  opts: { ageGateAccepted?: boolean; limit?: number; filters?: SearchStoryFilters } = {}
): Promise<Array<SearchCandidateRow & { score: number }>> {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return [];
  const rawTokens = query
    .trim()
    .replace(/[^\p{L}\p{N}\s_]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  const clauses: string[] = [];
  const binds: unknown[] = [];
  for (const token of tokens) {
    const like = `%${escapeLikePattern(token)}%`;
    clauses.push(
      "(REPLACE(s.slug, '-', ' ') LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')"
    );
    binds.push(like, like);
  }
  for (const token of rawTokens) {
    const like = `%${escapeLikePattern(token)}%`;
    clauses.push(
      "(s.title LIKE ? ESCAPE '\\' OR s.summary LIKE ? ESCAPE '\\' OR COALESCE(s.original_author, '') LIKE ? ESCAPE '\\' OR COALESCE(p.name, u.display_name) LIKE ? ESCAPE '\\' OR COALESCE(c.name, '') LIKE ? ESCAPE '\\')"
    );
    binds.push(like, like, like, like, like);
  }
  // FTS index holds diacritic-folded text, so AND over folded tokens keeps
  // no-diacritic recall while shrinking the candidate pool (OR over a short
  // token like "la" matched nearly every summary containing "là").
  const ftsTokens = Array.from(new Set(tokens)).slice(0, 8);
  let ftsClause = '';
  let ftsBind: string | null = null;
  if (ftsTokens.length > 0) {
    ftsClause = ' OR s.id IN (SELECT story_id FROM stories_fts WHERE stories_fts MATCH ?)';
    ftsBind = ftsTokens.map((token) => `"${token.replace(/"/g, '')}"*`).join(' AND ');
  }
  const ageClause = opts.ageGateAccepted ? '' : " AND s.rating NOT IN ('M', 'E')";
  // Browse filters belong in this SQL, BEFORE the candidate LIMIT: taking
  // the top-N unfiltered matches first and filtering afterwards silently
  // drops valid stories whenever >N higher-view stories fail the filter.
  const filterClauses: string[] = [];
  const filterBinds: unknown[] = [];
  const f = opts.filters || {};
  if (f.category) {
    filterClauses.push(STORY_CATEGORY_MATCH_SQL);
    filterBinds.push(f.category, f.category);
  }
  if (f.tag) {
    filterClauses.push(
      's.id IN (SELECT st.story_id FROM story_tags st JOIN tags t ON t.id = st.tag_id WHERE t.slug = ?)'
    );
    filterBinds.push(f.tag);
  }
  if (f.rating && ['G', 'T', 'M', 'E'].includes(f.rating)) {
    filterClauses.push('s.rating = ?');
    filterBinds.push(f.rating);
  }
  if (f.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(f.status)) {
    filterClauses.push('s.status = ?');
    filterBinds.push(f.status);
  }
  if (f.workType === 'original' || f.workType === 'translated' || f.workType === 'convert') {
    filterClauses.push('s.work_type = ?');
    filterBinds.push(f.workType);
  }
  if (f.audience === 'male' || f.audience === 'female') {
    filterClauses.push("COALESCE(s.audience, 'male') = ?");
    filterBinds.push(f.audience);
  }
  if (typeof f.minChapters === 'number' && Number.isFinite(f.minChapters) && f.minChapters >= 0) {
    filterClauses.push('s.chapter_count >= ?');
    filterBinds.push(Math.floor(f.minChapters));
  }
  if (typeof f.maxChapters === 'number' && Number.isFinite(f.maxChapters) && f.maxChapters >= 0) {
    filterClauses.push('s.chapter_count <= ?');
    filterBinds.push(Math.floor(f.maxChapters));
  }
  const filterClause = filterClauses.length ? ` AND ${filterClauses.join(' AND ')}` : '';
  const candidateLimit = Math.min(Math.max(opts.limit || 400, 50), 1000);
  let rows: SearchCandidateRow[] = [];
  try {
    const res = await db
      .prepare(
        `SELECT s.id, s.slug, s.title, s.summary, s.cover_url, s.work_type, s.status,
                s.rating, COALESCE(s.original_author, '') AS original_author,
                COALESCE(p.name, u.display_name) AS author_name,
                u.username AS author_username,
                c.name AS category_name, c.slug AS category_slug,
                s.chapter_count, s.views, s.rating_avg, s.last_chapter_at,
                (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count,
                COALESCE((
                  SELECT GROUP_CONCAT(t.name, ' ')
                  FROM story_tags st JOIN tags t ON t.id = st.tag_id
                  WHERE st.story_id = s.id
                ), '') AS tags_text
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE ${PUBLIC_STORY_WHERE_SQL}${ageClause}
           AND (${clauses.join(' OR ')}${ftsClause})${filterClause}
         ORDER BY s.views DESC, s.last_chapter_at DESC
         LIMIT ?`
      )
      .bind(...binds, ...(ftsBind ? [ftsBind] : []), ...filterBinds, candidateLimit)
      .all<SearchCandidateRow>();
    rows = res.results || [];
  } catch {
    // FTS may be unavailable on a partially migrated database; retry with
    // slug/raw LIKE prefilters only so discovery search still works.
    const res = await db
      .prepare(
        `SELECT s.id, s.slug, s.title, s.summary, s.cover_url, s.work_type, s.status,
                s.rating, COALESCE(s.original_author, '') AS original_author,
                COALESCE(p.name, u.display_name) AS author_name,
                u.username AS author_username,
                c.name AS category_name, c.slug AS category_slug,
                s.chapter_count, s.views, s.rating_avg, s.last_chapter_at,
                (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count,
                '' AS tags_text
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE ${PUBLIC_STORY_WHERE_SQL}${ageClause}
           AND (${clauses.join(' OR ')})${filterClause}
         ORDER BY s.views DESC, s.last_chapter_at DESC
         LIMIT ?`
      )
      .bind(...binds, ...filterBinds, candidateLimit)
      .all<SearchCandidateRow>();
    rows = res.results || [];
  }

  // Strong-match gate: a query containing a short token (<=2 chars, e.g.
  // "la" from "Đấu La", which folds onto the function word "là") must match
  // in title/slug/author, or as an intact phrase in tag/category/summary.
  // Scattered weak matches (tag "Cung Đấu" + "là" in the summary) are not
  // relevance. Queries of only longer tokens keep summary topic search.
  const phrase = tokens.join(' ');
  const hasShortToken = tokens.some((t) => t.length <= 2);
  // With a diacritic query, the intact phrase must match as written, so
  // "đánh dấu là" does not satisfy "Đấu La" after folding.
  const rawPhrase = rawTokens.join(' ').toLowerCase();
  const queryHasDiacritics = rawPhrase !== phrase;
  const phraseIn = (text: string | null | undefined) =>
    tokens.length > 1 &&
    (queryHasDiacritics
      ? String(text || '').toLowerCase().includes(rawPhrase)
      : ` ${normalizeSearchText(text)} `.includes(` ${phrase} `));
  const keepRow = (row: SearchCandidateRow) => {
    if (!hasShortToken) return true;
    const strong = scoreSearchFields(query, [
      { text: row.title, weight: 10 },
      { text: row.slug.replace(/-/g, ' '), weight: 9 },
      { text: row.original_author, weight: 7 },
      { text: row.author_name, weight: 7 },
      { text: row.author_username, weight: 5 },
    ]);
    return strong >= 0 || phraseIn(row.tags_text) || phraseIn(row.category_name) || phraseIn(row.summary);
  };
  return rows
    .filter(keepRow)
    .map((row) => ({
      ...row,
      score: scoreSearchFields(query, [
        { text: row.title, weight: 10 },
        { text: row.slug.replace(/-/g, ' '), weight: 9 },
        { text: row.original_author, weight: 7 },
        { text: row.author_name, weight: 7 },
        { text: row.author_username, weight: 5 },
        { text: row.category_name, weight: 4 },
        { text: row.tags_text, weight: 4 },
        { text: row.summary, weight: 1 },
      ]),
    }))
    .filter((row) => row.score >= 0)
    .sort((a, b) => b.score - a.score || b.views - a.views || String(b.last_chapter_at).localeCompare(String(a.last_chapter_at)));
}

export async function resolveSearchStoryIds(
  db: D1Database,
  query: string,
  filters?: SearchStoryFilters
): Promise<string[]> {
  // Filters run inside the candidate SQL (see listSearchCandidates), so the
  // top-80 cut below is taken from already-filtered matches. Keep <= 80 IDs
  // so D1's 100 bound-parameter limit is never exceeded with other filters.
  const candidates = await listSearchCandidates(db, query, {
    ageGateAccepted: true,
    limit: 1000,
    filters,
  });
  return candidates.slice(0, 80).map((row) => row.id);
}

export async function searchStorySuggestions(
  db: D1Database,
  query: string,
  opts: { ageGateAccepted?: boolean; limit?: number } = {}
): Promise<{ stories: SearchSuggestionStory[]; authors: SearchSuggestionAuthor[] }> {
  const limit = Math.min(Math.max(opts.limit || 8, 1), 12);
  const candidates = await listSearchCandidates(db, query, {
    ageGateAccepted: opts.ageGateAccepted,
    limit: 400,
  });
  const stories: SearchSuggestionStory[] = candidates.slice(0, limit).map((row) => ({
    slug: row.slug,
    title: row.title,
    cover_url: row.cover_url,
    work_type: row.work_type,
    status: row.status,
    rating: row.rating,
    original_author: row.original_author,
    author_name: row.author_name,
    category_name: row.category_name,
    category_slug: row.category_slug,
    chapter_count: row.chapter_count,
    views: row.views,
    rating_avg: row.rating_avg,
    review_count: row.review_count,
    last_chapter_at: row.last_chapter_at,
  }));

  const authors: SearchSuggestionAuthor[] = [];
  const seenAuthors = new Set<string>();
  for (const row of candidates) {
    const entries: Array<{ name: string; role: SearchSuggestionAuthor['role'] }> = [
      { name: row.original_author, role: 'original_author' },
      { name: row.author_name, role: 'uploader' },
    ];
    for (const entry of entries) {
      const name = String(entry.name || '').trim();
      if (!name) continue;
      if (scoreSearchFields(query, [{ text: name, weight: 1 }]) < 0) continue;
      const key = `${entry.role}:${normalizeSearchText(name)}`;
      if (seenAuthors.has(key)) continue;
      seenAuthors.add(key);
      authors.push({
        name,
        role: entry.role,
        href: `/browse?keyword=${encodeURIComponent(name)}`,
      });
      if (authors.length >= 4) break;
    }
    if (authors.length >= 4) break;
  }
  return { stories, authors };
}

export async function browseStories(db: D1Database, filters: BrowseFilters): Promise<StoryRow[]> {
  const where: string[] = [PUBLIC_STORY_WHERE_SQL];
  const binds: unknown[] = [];
  let searchIds: string[] = [];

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
    searchIds = await resolveSearchStoryIds(db, filters.q, filters);
    if (searchIds.length === 0) {
      where.push('1 = 0');
    } else {
      where.push(`s.id IN (${searchIds.map(() => '?').join(',')})`);
      binds.push(...searchIds);
    }
  }
  if (filters.category) {
    where.push(STORY_CATEGORY_MATCH_SQL);
    binds.push(filters.category, filters.category);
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
  // Keyword search defaults to relevance (exact title first); an explicit
  // sort still wins. The fallback query below has no ranked ids, so it
  // keeps the plain sort order (relevance falls back to 'updated').
  const fallbackOrderBy = orderMap[filters.sort || 'updated'] || orderMap.updated;
  const relevance =
    searchIds.length > 0 && (!filters.sort || filters.sort === 'relevance')
      ? searchRelevanceOrder(searchIds)
      : null;
  const orderBy = relevance ? relevance.sql : fallbackOrderBy;
  const orderBinds = relevance ? relevance.binds : [];
  const limit = Math.min(Math.max(filters.limit || 24, 1), 60);
  const page = Math.max(1, Math.floor(Number(filters.page) || 1));
  const offset = (page - 1) * limit;

  const sql = `
    SELECT s.*,
           COALESCE(p.name, u.display_name) AS author_name,
           u.username AS author_username,
           c.name AS category_name,
           c.slug AS category_slug,
           ${SECONDARY_CATEGORIES_SQL},
           (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count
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
      .bind(...binds, ...orderBinds, limit, offset)
      .all<StoryRow>();
    return res.results || [];
  } catch (err) {
    if (filters.throwOnError && !filters.q) throw err;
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
           WHERE ${PUBLIC_STORY_WHERE_SQL} AND (s.title LIKE ? OR s.summary LIKE ?)
           ORDER BY ${fallbackOrderBy}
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
  const where: string[] = [PUBLIC_STORY_WHERE_SQL];
  const binds: unknown[] = [];
  let searchIds: string[] = [];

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
    searchIds = await resolveSearchStoryIds(db, filters.q, filters);
    if (searchIds.length === 0) {
      where.push('1 = 0');
    } else {
      where.push(`s.id IN (${searchIds.map(() => '?').join(',')})`);
      binds.push(...searchIds);
    }
  }
  if (filters.category) {
    where.push(STORY_CATEGORY_MATCH_SQL);
    binds.push(filters.category, filters.category);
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
  // Keyword search defaults to relevance (exact title first); an explicit
  // sort still wins. The fallback query below has no ranked ids, so it
  // keeps the plain sort order (relevance falls back to 'updated').
  const fallbackOrderBy = orderMap[filters.sort || 'updated'] || orderMap.updated;
  const relevance =
    searchIds.length > 0 && (!filters.sort || filters.sort === 'relevance')
      ? searchRelevanceOrder(searchIds)
      : null;
  const orderBy = relevance ? relevance.sql : fallbackOrderBy;
  const orderBinds = relevance ? relevance.binds : [];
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
                      c.slug AS category_slug,
                      ${SECONDARY_CATEGORIES_SQL},
                      (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count
               FROM stories s
               JOIN users u ON u.id = s.author_id
               LEFT JOIN pseuds p ON p.id = s.pseud_id
               LEFT JOIN categories c ON c.id = s.category_id
               WHERE ${where.join(' AND ')}
               ORDER BY ${orderBy}
               LIMIT ? OFFSET ?`
            )
            .bind(...binds, ...orderBinds, pageSize, offset)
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
        .prepare(
          `SELECT COUNT(*) AS cnt FROM stories s WHERE ${PUBLIC_STORY_WHERE_SQL} AND (s.title LIKE ? OR s.summary LIKE ?)`
        )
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
           WHERE ${PUBLIC_STORY_WHERE_SQL} AND (s.title LIKE ? OR s.summary LIKE ?)
           ORDER BY ${fallbackOrderBy}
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
  if (row?.epub_r2_key) {
    // EPUB cache lives in the private bucket (legacy copies in media).
    await deleteR2Object(env, row.epub_r2_key);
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
  await ensureDot5Schema(env.DB);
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
    if (existing.cover_r2_key && existing.cover_r2_key !== input.newCoverR2Key) {
      try {
        await deleteR2Object(env, existing.cover_r2_key);
      } catch {}
    }
    coverR2Key = input.newCoverR2Key || null;
    coverUrl = input.newCoverUrl;
  } else if (input.removeCover) {
    if (existing.cover_r2_key) {
      try {
        await deleteR2Object(env, existing.cover_r2_key);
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

  if (finalSlug !== existing.slug) {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS story_slug_history (
         old_slug TEXT PRIMARY KEY, story_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
       )`
    ).run().catch(() => {});
    await env.DB.batch([
      env.DB.prepare('DELETE FROM story_slug_history WHERE old_slug = ?').bind(finalSlug),
      env.DB.prepare(
        `INSERT INTO story_slug_history (old_slug, story_id) VALUES (?, ?)
         ON CONFLICT(old_slug) DO UPDATE SET story_id = excluded.story_id, created_at = datetime('now')`
      ).bind(existing.slug, storyId),
    ]).catch(() => {});
  }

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

  if (story.cover_r2_key) {
    await deleteR2Object(env, story.cover_r2_key);
  }
  if (story.epub_r2_key) {
    await deleteR2Object(env, story.epub_r2_key);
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
  await ensureDot5Schema(env.DB);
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
         content_hash = ?,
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
      contentHash(input.contentMd),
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
  if (!isPrivateChapter) {
    const packedRow = await env.DB.prepare(
      'SELECT COALESCE(pack_shard, 0) AS pack_shard, COALESCE(content_shard, 0) AS content_shard, content_md FROM chapters WHERE id = ? LIMIT 1'
    )
      .bind(chapterId)
      .first<{ pack_shard: number; content_shard: number; content_md: string }>()
      .catch(() => null);
    if (
      builtNew.shardId === 0 ||
      (packedRow && packedRow.pack_shard === 0 && packedRow.content_shard === 0 && !packedRow.content_md)
    ) {
      await env.DB.prepare(
        'UPDATE chapters SET content_md = ?, pack_shard = 0, content_shard = 0 WHERE id = ?'
      )
        .bind(input.contentMd, chapterId)
        .run();
    }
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

export type ChapterAccessFilter = 'all' | 'free' | 'locked' | 'vip' | 'password';

export interface PaginatedChaptersResult {
  chapters: ChapterRow[];
  latestChapters: ChapterRow[];
  totalChapters: number;
  filteredCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: 'asc' | 'desc';
  q: string;
  access: ChapterAccessFilter;
  firstChapterNum: number;
  lastChapterNum: number;
  /** Coin/early-access gate so the TOC can badge locked chapters. */
  coinGate?: ChapterCoinGate | null;
}

export interface ChapterCoinGate {
  /** Exclusive originals only: coin lock / VIP early access apply. */
  isExclusiveOriginal: boolean;
  /** story_coin_config.lock_from_chapter (0/null = no coin lock). */
  coinLockFromChapter?: number | null;
  /** coin_settings.early_access_from (chapters published after this can be early). */
  earlyAccessFrom?: string | null;
  /** coin_settings.early_access_days. */
  earlyAccessDays?: number | null;
}

/**
 * TOC access filter. Beyond is_vip/password, a chapter of an exclusive
 * original is also locked when coin-locked (chapter_number >=
 * lock_from_chapter) or inside the VIP early-access window (published
 * after early_access_from and within early_access_days) — mirroring
 * evaluateChapterAccess in coin-service. Gate values are validated
 * numbers / a strict datetime literal, never raw client input.
 */
export function chapterAccessWhere(access: ChapterAccessFilter, gate?: ChapterCoinGate | null): string {
  const vip = 'COALESCE(is_vip, 0) = 1';
  const password = "(password_hash IS NOT NULL AND password_hash != '')";
  let coin = '0';
  let early = '0';
  if (gate?.isExclusiveOriginal) {
    const lockFrom = Math.floor(Number(gate.coinLockFromChapter) || 0);
    if (lockFrom > 0) coin = `(chapter_number > 10 AND chapter_number >= ${lockFrom})`;
    const days = Math.floor(Number(gate.earlyAccessDays) || 0);
    const from = String(gate.earlyAccessFrom || '').trim();
    if (days > 0 && /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?)?$/.test(from)) {
      early =
        `(chapter_number > 10 AND published_at IS NOT NULL AND datetime(published_at) > datetime('${from.replace('T', ' ').replace(/Z$/, '')}')` +
        ` AND datetime(published_at) > datetime('now', '-${days} days'))`;
    }
  }
  switch (access) {
    case 'free':
      return `COALESCE(is_vip, 0) = 0 AND (password_hash IS NULL OR password_hash = '') AND NOT (${coin}) AND NOT (${early})`;
    case 'vip':
      // VIP-early chapters belong with the VIP filter, not with free.
      return `(${vip} OR ${early})`;
    case 'password':
      return password;
    case 'locked':
      return `(${vip} OR ${password} OR ${coin} OR ${early})`;
    default:
      return '1 = 1';
  }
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
    access?: ChapterAccessFilter;
    focusChapter?: number;
    /** @deprecated Ignored: totalChapters is always counted directly. */
    knownPublishedCount?: number;
  } = {}
): Promise<PaginatedChaptersResult> {
  const includeDrafts = Boolean(options.includeDrafts);
  const pageSize = Math.min(200, Math.max(20, Math.floor(options.pageSize || 50)));
  const sort: 'asc' | 'desc' = options.sort === 'desc' ? 'desc' : 'asc';
  const rawQ = String(options.q || '').trim().slice(0, 80);
  const access: ChapterAccessFilter = (['free', 'locked', 'vip', 'password'] as const).includes(
    options.access as never
  )
    ? (options.access as ChapterAccessFilter)
    : 'all';
  let requestedPage = Math.max(1, Math.floor(Number(options.page) || 1));

  // totalChapters is counted directly from chapter rows: the denormalized
  // stories.chapter_count drifts (imports, hides, repairs) and a wrong
  // total breaks TOC pagination. The coin gate rides along in the same
  // round trip so free/locked filtering knows coin lock + early access.
  const [countRow, gateRow] = await Promise.all([
    db
      .prepare(
        includeDrafts
          ? 'SELECT COUNT(*) AS cnt FROM chapters WHERE story_id = ?'
          : 'SELECT COUNT(*) AS cnt FROM chapters WHERE story_id = ? AND is_published = 1'
      )
      .bind(storyId)
      .first<{ cnt: number }>(),
    db
          .prepare(
            `SELECT s.work_type, COALESCE(s.is_exclusive_original, 0) AS is_exclusive_original,
                    cfg.lock_from_chapter, cs.early_access_days, cs.early_access_from
             FROM stories s
             LEFT JOIN story_coin_config cfg ON cfg.story_id = s.id
             LEFT JOIN coin_settings cs ON cs.id = 1
             WHERE s.id = ? LIMIT 1`
          )
          .bind(storyId)
          .first<{
            work_type: string;
            is_exclusive_original: number;
            lock_from_chapter: number | null;
            early_access_days: number | null;
            early_access_from: string | null;
          }>()
          .catch(() => null),
  ]);
  const totalChapters = countRow?.cnt || 0;

  const baseWhere = includeDrafts ? 'story_id = ?' : 'story_id = ? AND is_published = 1';
  const coinGate: ChapterCoinGate = {
    isExclusiveOriginal:
      gateRow?.work_type === 'original' && Number(gateRow?.is_exclusive_original || 0) === 1,
    coinLockFromChapter: gateRow?.lock_from_chapter,
    earlyAccessFrom: gateRow?.early_access_from,
    earlyAccessDays: gateRow?.early_access_days,
  };
  const accessWhere = chapterAccessWhere(access, coinGate);
  const numMatch = rawQ.match(/^(?:ch(?:ương|uong)?\s*|c\.\s*)?(\d+)$/i);
  const orderDir = sort === 'desc' ? 'DESC' : 'ASC';

  // Deep-link to the page containing a chapter (đang đọc / nhảy chương).
  if (!rawQ && access === 'all' && options.focusChapter && options.focusChapter > 0) {
    const rankRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM chapters WHERE ${baseWhere} AND chapter_number ${sort === 'desc' ? '>' : '<'} ?`
      )
      .bind(storyId, options.focusChapter)
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 }));
    requestedPage = Math.floor((rankRow?.cnt || 0) / pageSize) + 1;
  }

  let chapters: ChapterRow[] = [];
  let filteredCount = totalChapters;

  if (rawQ && !numMatch) {
    // No-diacritic title search: score lightweight rows in the Worker, then
    // fetch only the requested page. Chapter titles are small; content is
    // never loaded here, so a 3,909-chapter story stays bounded.
    const candidates = await db
      .prepare(
        `SELECT id, chapter_number, title FROM chapters WHERE ${baseWhere} AND ${accessWhere} ORDER BY chapter_number ${orderDir}`
      )
      .bind(storyId)
      .all<{ id: string; chapter_number: number; title: string }>();
    const scored = (candidates.results || [])
      .map((row) => ({
        row,
        score: scoreSearchFields(rawQ, [
          { text: row.title, weight: 10 },
          { text: `chuong ${row.chapter_number}`, weight: 4 },
        ]),
      }))
      .filter((item) => item.score >= 0)
      .sort((a, b) =>
        sort === 'desc'
          ? b.row.chapter_number - a.row.chapter_number
          : a.row.chapter_number - b.row.chapter_number
      );
    filteredCount = scored.length;
    const totalPagesTmp = Math.max(1, Math.ceil(filteredCount / pageSize));
    const pageTmp = Math.min(requestedPage, totalPagesTmp);
    const pageIds = scored.slice((pageTmp - 1) * pageSize, pageTmp * pageSize).map((i) => i.row.id);
    if (pageIds.length > 0) {
      const placeholders = pageIds.map(() => '?').join(',');
      const rows = await db
        .prepare(`SELECT ${CHAPTER_LIST_COLUMNS} FROM chapters WHERE id IN (${placeholders})`)
        .bind(...pageIds)
        .all<ChapterRow>();
      const byId = new Map((rows.results || []).map((r) => [r.id, r]));
      chapters = pageIds.map((id) => byId.get(id)).filter(Boolean) as ChapterRow[];
    }
    requestedPage = pageTmp;
  } else {
    let whereSql = `${baseWhere} AND ${accessWhere}`;
    const whereBinds: (string | number)[] = [storyId];
    if (rawQ && numMatch) {
      whereSql += ' AND chapter_number = ?';
      whereBinds.push(Number(numMatch[1]));
    }
    if (rawQ || access !== 'all') {
      const cntRow = await db
        .prepare(`SELECT COUNT(*) AS cnt FROM chapters WHERE ${whereSql}`)
        .bind(...whereBinds)
        .first<{ cnt: number }>();
      filteredCount = cntRow?.cnt || 0;
    }
    const totalPagesTmp = Math.max(1, Math.ceil(filteredCount / pageSize));
    const pageTmp = Math.min(requestedPage, totalPagesTmp);
    const offset = (pageTmp - 1) * pageSize;
    if (filteredCount > 0) {
      const listRes = await db
        .prepare(
          `SELECT ${CHAPTER_LIST_COLUMNS}
           FROM chapters
           WHERE ${whereSql}
           ORDER BY chapter_number ${orderDir}
           LIMIT ? OFFSET ?`
        )
        .bind(...whereBinds, pageSize, offset)
        .all<ChapterRow>();
      chapters = listRes.results || [];
    }
    requestedPage = pageTmp;
  }

  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
  const page = Math.min(requestedPage, totalPages);

  const [firstRow, lastRow, latestRes] = await Promise.all([
    db
      .prepare(`SELECT chapter_number FROM chapters WHERE ${baseWhere} ORDER BY chapter_number ASC LIMIT 1`)
      .bind(storyId)
      .first<{ chapter_number: number }>()
      .catch(() => null),
    db
      .prepare(`SELECT chapter_number FROM chapters WHERE ${baseWhere} ORDER BY chapter_number DESC LIMIT 1`)
      .bind(storyId)
      .first<{ chapter_number: number }>()
      .catch(() => null),
    db
      .prepare(
        `SELECT ${CHAPTER_LIST_COLUMNS} FROM chapters WHERE ${baseWhere} ORDER BY chapter_number DESC LIMIT 5`
      )
      .bind(storyId)
      .all<ChapterRow>()
      .catch(() => ({ results: [] as ChapterRow[] })),
  ]);

  return {
    chapters,
    latestChapters: latestRes.results || [],
    totalChapters,
    filteredCount,
    page,
    pageSize,
    totalPages,
    sort,
    q: rawQ,
    access,
    firstChapterNum: firstRow?.chapter_number || chapters[0]?.chapter_number || 1,
    lastChapterNum: lastRow?.chapter_number || totalChapters || 1,
    coinGate,
  };
}

export interface RelatedStoryItem {
  story: StoryRow;
  reason: string;
}

export async function getRelatedStories(
  db: D1Database,
  story: StoryRow,
  limit = 4
): Promise<RelatedStoryItem[]> {
  // On an exclusive-original story page, keep readers inside the originals
  // funnel first: other exclusive originals outrank free translated works.
  const storyIsExclusive =
    story.work_type === 'original' && Number(story.is_exclusive_original) === 1 ? 1 : 0;
  const res = await db
    .prepare(
      `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, u.username AS author_username,
              c.name AS category_name, c.slug AS category_slug
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.id != ? AND ${PUBLIC_STORY_WHERE_SQL}
         AND (${storyIsExclusive} = 1 OR COALESCE(s.is_exclusive_original, 0) = 0)
         AND (
           (? = 1 AND s.work_type = 'original' AND s.is_exclusive_original = 1)
           OR (? != '' AND s.original_author = ?)
           OR s.author_id = ?
           OR (? IS NOT NULL AND s.category_id = ?)
         )
       ORDER BY
         CASE
           WHEN ? = 1 AND s.work_type = 'original' AND s.is_exclusive_original = 1 THEN 0
           WHEN ? != '' AND s.original_author = ? THEN 1
           WHEN s.author_id = ? THEN 2
           ELSE 3
         END,
         s.views DESC, s.last_chapter_at DESC
       LIMIT ?`
    )
    .bind(
      story.id,
      storyIsExclusive,
      story.original_author || '',
      story.original_author || '',
      story.author_id,
      story.category_id,
      story.category_id,
      storyIsExclusive,
      story.original_author || '',
      story.original_author || '',
      story.author_id,
      Math.max(1, Math.min(12, limit))
    )
    .all<StoryRow>()
    .catch(() => ({ results: [] as StoryRow[] }));
  return (res.results || []).map((row) => ({
    story: row,
    reason:
      storyIsExclusive === 1 && row.work_type === 'original' && Number(row.is_exclusive_original) === 1
        ? '✦ Truyện gốc độc quyền'
        : story.original_author && row.original_author === story.original_author
          ? 'Cùng tác giả gốc'
          : row.author_id === story.author_id
            ? 'Cùng người đăng'
            : 'Cùng thể loại',
  }));
}

export async function getStoryChapterWithNeighbors(
  db: D1Database,
  storyId: string,
  chapterNumber: number,
  includeDrafts: boolean,
  // Kept for call-site compatibility; totalChapters is counted directly
  // because the denormalized stories.chapter_count can drift.
  _knownPublishedCount = 0
): Promise<{
  chapter: ChapterRow | null;
  prevNum: number | null;
  nextNum: number | null;
  totalChapters: number;
}> {
  const pubClause = includeDrafts ? '' : 'AND is_published = 1';
  const [chapter, prevRow, nextRow, countRow] = await Promise.all([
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
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM chapters WHERE story_id = ? ${pubClause}`)
      .bind(storyId)
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 })),
  ]);

  const totalChapters = Math.max(1, countRow?.cnt || 0);
  return {
    chapter: chapter || null,
    prevNum: prevRow?.chapter_number ?? null,
    nextNum: nextRow?.chapter_number ?? null,
    totalChapters,
  };
}


export interface ChapterPageCore {
  story: StoryRow | null;
  chapter: ChapterRow | null;
  prevNum: number | null;
  nextNum: number | null;
  coinConfig: { story_id: string; lock_from_chapter: number; price_coins: number } | null;
  coinSettings: {
    author_share_percent: number;
    vip_pool_share_percent: number;
    default_price_coins: number;
    early_access_days: number;
    early_access_from: string;
  } | null;
}

/**
 * One D1 batch (single round trip) for everything the chapter route needs
 * before the access gates: story, chapter, prev/next numbers and the coin
 * gate config/settings. The sequential version cost ~4 D1 waves; with the
 * primary far from many colos that alone was >1s TTFB on cold isolates
 * (D1 overload incident 2026-12-30). Chapter content is included exactly as
 * the old SELECT * did; gates still run before any rendering, so locked
 * text never reaches the page. Throws on DB error so callers can retry /
 * fall back; access decisions must stay fail-closed.
 */
export async function getChapterPageCore(
  db: D1Database,
  slug: string,
  chapterNumber: number
): Promise<ChapterPageCore> {
  const storyIdSub = '(SELECT id FROM stories WHERE slug = ? LIMIT 1)';
  const results = await db.batch([
    db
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
      .bind(slug),
    db
      .prepare(
        `SELECT id, story_id, chapter_number, title, slug, content_md, content_r2_key,
                content_shard, pack_shard, author_note_top, author_note_bottom,
                word_count, is_published, is_vip, password_hash, views,
                total_read_seconds, total_words_read, published_at,
                moderation_status, deleted_at, scheduled_publish_at, content_hash,
                created_at, updated_at
         FROM chapters WHERE story_id = ${storyIdSub} AND chapter_number = ? LIMIT 1`
      )
      .bind(slug, chapterNumber),
    db
      .prepare(
        `SELECT chapter_number FROM chapters
         WHERE story_id = ${storyIdSub} AND is_published = 1 AND chapter_number < ?
         ORDER BY chapter_number DESC LIMIT 1`
      )
      .bind(slug, chapterNumber),
    db
      .prepare(
        `SELECT chapter_number FROM chapters
         WHERE story_id = ${storyIdSub} AND is_published = 1 AND chapter_number > ?
         ORDER BY chapter_number ASC LIMIT 1`
      )
      .bind(slug, chapterNumber),
    db
      .prepare(
        `SELECT story_id, lock_from_chapter, price_coins FROM story_coin_config
         WHERE story_id = ${storyIdSub} LIMIT 1`
      )
      .bind(slug),
    db.prepare(
      'SELECT author_share_percent, vip_pool_share_percent, default_price_coins, early_access_days, early_access_from FROM coin_settings WHERE id = 1 LIMIT 1'
    ),
  ]);
  const first = <T,>(i: number): T | null =>
    ((results[i]?.results || [])[0] as T | undefined) ?? null;
  return {
    story: first<StoryRow>(0),
    chapter: first<ChapterRow>(1),
    prevNum: first<{ chapter_number: number }>(2)?.chapter_number ?? null,
    nextNum: first<{ chapter_number: number }>(3)?.chapter_number ?? null,
    coinConfig: first<ChapterPageCore['coinConfig']>(4),
    coinSettings: first<ChapterPageCore['coinSettings']>(5),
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
