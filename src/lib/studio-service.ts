import type { Env, SessionUser } from '../types';
import { ensureDot5Schema, requireFutureScheduledPublishAt, writeDot5Audit } from './dot5-schema';
import { contentHash, countWords, slugify } from './markdown';
import {
  invalidateStoryEpubCache,
  notifyStoryFollowers,
  recalculateStoryStats,
  stripChapterTitlePrefix,
  updateChapterDetails,
} from './novel-service';
import { normalizeSearchText } from './search-text';
import { hasPrivateR2Storage, r2PackObjectKey, r2TocObjectKey } from './r2';
import {
  computePackIndex,
  getShardBinding,
  hydrateChapterContent,
  hydrateChaptersContent,
  listBoundShardIds,
  pickBestWriteShard,
  rebuildChapterPack,
  writeChapterContentToShard,
} from './shard-service';
import { canEditStory } from './social-service';

export interface StoryStudioMetadata {
  categoryIds: string[];
  mainCharacters: string;
  seoTitle: string;
  seoDescription: string;
  scheduledPublishAt: string | null;
  coverCropJson: string;
}

export async function getStoryCategoryIds(db: D1Database, storyId: string): Promise<string[]> {
  await ensureDot5Schema(db);
  const res = await db
    .prepare(
      `SELECT category_id FROM story_categories WHERE story_id = ?
       ORDER BY is_primary DESC, category_id ASC`
    )
    .bind(storyId)
    .all<{ category_id: string }>()
    .catch(() => ({ results: [] as Array<{ category_id: string }> }));
  if (res.results?.length) return res.results.map((row) => row.category_id);
  const story = await db
    .prepare('SELECT category_id FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ category_id: string | null }>()
    .catch(() => null);
  return story?.category_id ? [story.category_id] : [];
}


/**
 * Remove every public artifact of a story that just became hidden/scheduled:
 * R2 chapter packs (directly fetchable from the public CDN), the R2 TOC and
 * the cached EPUB. Packed chapters keep their prose: text whose only copy
 * lives in a pack is restored to the private chapter store / D1 first, the
 * same preservation setChapterVisibilitySafely does for a single chapter.
 * rebuildChapterPack alone cannot do this at story level because it only
 * filters on chapters.is_published, which stays 1 when a story is hidden.
 */
export async function purgeStoryPublicArtifacts(
  env: Env,
  storyId: string
): Promise<{ packedChapters: number; restored: number; unrecovered: number }> {
  const db = env.DB;
  const packedRes = await db
    .prepare(
      `SELECT * FROM chapters
       WHERE story_id = ? AND COALESCE(pack_shard, 0) >= 1
       ORDER BY chapter_number ASC`
    )
    .bind(storyId)
    .all<any>()
    .catch(() => ({ results: [] as any[] }));
  const packed = packedRes.results || [];
  let restored = 0;
  let unrecovered = 0;
  if (packed.length) {
    const needHydrate = packed.filter(
      (ch) => !ch.content_md && Number(ch.content_shard || 0) < 1
    );
    if (needHydrate.length) {
      await hydrateChaptersContent(env, needHydrate).catch(() => needHydrate);
    }
    const updates: D1PreparedStatement[] = [];
    for (const ch of packed) {
      let nextContentMd = ch.content_md || '';
      let nextContentShard = Number(ch.content_shard || 0);
      if (nextContentMd && nextContentShard < 1) {
        // Prose only existed in the pack; move it to the private store.
        if (hasPrivateR2Storage(env)) {
          const written = await writeChapterContentToShard(env, {
            shardId: 0,
            chapterId: ch.id,
            storyId,
            contentMd: nextContentMd,
            isNew: true,
          }).catch(() => ({ ok: false }));
          if (written.ok) nextContentMd = '';
        } else {
          const targetShard = await pickBestWriteShard(env).catch(() => 0);
          if (targetShard >= 1) {
            const written = await writeChapterContentToShard(env, {
              shardId: targetShard,
              chapterId: ch.id,
              storyId,
              contentMd: nextContentMd,
              isNew: true,
            }).catch(() => ({ ok: false }));
            if (written.ok) {
              nextContentShard = targetShard;
              nextContentMd = '';
            }
          }
        }
        restored++;
      } else if (!nextContentMd && nextContentShard < 1) {
        // Pack copy could not be read back. The public pack still has to go
        // (hiding must not keep serving the text); count it for the caller.
        unrecovered++;
      }
      updates.push(
        db
          .prepare(
            'UPDATE chapters SET content_md = ?, content_shard = ?, pack_shard = 0 WHERE id = ?'
          )
          .bind(nextContentMd, nextContentShard, ch.id)
      );
    }
    for (let i = 0; i < updates.length; i += 50) {
      const slice = updates.slice(i, i + 50);
      await db.batch(slice).catch(async () => {
        for (const stmt of slice) await stmt.run().catch(() => {});
      });
    }
  }

  if (env.MEDIA_BUCKET) {
    const keys = new Set<string>([r2TocObjectKey(storyId)]);
    if (packed.length) {
      const maxPackIndex = computePackIndex(
        Math.max(...packed.map((ch) => Number(ch.chapter_number || 1)))
      );
      for (let idx = 0; idx <= maxPackIndex; idx++) keys.add(r2PackObjectKey(storyId, idx));
    }
    try {
      let cursor: string | undefined = undefined;
      do {
        const listed = await env.MEDIA_BUCKET.list({
          prefix: `packs/${storyId}/`,
          cursor,
          limit: 500,
        });
        for (const obj of listed.objects || []) keys.add(obj.key);
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
    } catch {}
    const keyList = Array.from(keys);
    for (let i = 0; i < keyList.length; i += 500) {
      await env.MEDIA_BUCKET.delete(keyList.slice(i, i + 500)).catch(() => {});
    }
  }

  // Legacy D1-shard packs (no R2): same removal + stats unwind as story delete.
  for (const shardId of listBoundShardIds(env)) {
    const shardDb = getShardBinding(env, shardId);
    if (!shardDb) continue;
    const agg = await shardDb
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(compressed_bytes), 0) AS comp,
                COALESCE(SUM(raw_bytes), 0) AS raw
         FROM chapter_packs WHERE story_id = ?`
      )
      .bind(storyId)
      .first<{ cnt: number; comp: number; raw: number }>()
      .catch(() => null);
    if (!agg?.cnt) continue;
    await shardDb
      .prepare('DELETE FROM chapter_packs WHERE story_id = ?')
      .bind(storyId)
      .run()
      .catch(() => {});
    await db
      .prepare(
        `UPDATE content_shards
         SET pack_count = MAX(0, COALESCE(pack_count, 0) - ?),
             pack_compressed_bytes = MAX(0, COALESCE(pack_compressed_bytes, 0) - ?),
             pack_raw_bytes = MAX(0, COALESCE(pack_raw_bytes, 0) - ?),
             updated_at = datetime('now')
         WHERE shard_id = ?`
      )
      .bind(agg.cnt, agg.comp || 0, agg.raw || 0, shardId)
      .run()
      .catch(() => {});
  }

  await invalidateStoryEpubCache(env, storyId).catch(() => {});
  return { packedChapters: packed.length, restored, unrecovered };
}

export async function saveStoryStudioMetadata(
  db: D1Database,
  storyId: string,
  input: Partial<StoryStudioMetadata>,
  env?: Env
): Promise<{ scheduled: boolean }> {
  await ensureDot5Schema(db);
  const categoryIds = Array.from(
    new Set((input.categoryIds || []).map((id) => String(id).trim()).filter(Boolean))
  ).slice(0, 8);
  let validCategoryIds = categoryIds;
  if (categoryIds.length) {
    const placeholders = categoryIds.map(() => '?').join(',');
    const rows = await db
      .prepare(`SELECT id FROM categories WHERE id IN (${placeholders})`)
      .bind(...categoryIds)
      .all<{ id: string }>();
    const valid = new Set((rows.results || []).map((row) => row.id));
    validCategoryIds = categoryIds.filter((id) => valid.has(id));
  }
  // A typed schedule that is malformed/past throws instead of being
  // silently dropped (which published the story immediately).
  const scheduledPublishAt = requireFutureScheduledPublishAt(
    input.scheduledPublishAt,
    'Lịch đăng truyện'
  );
  const scheduled = Boolean(scheduledPublishAt);
  const coverCrop = String(input.coverCropJson || '').slice(0, 2000);
  let safeCoverCrop = '';
  if (coverCrop) {
    try {
      const parsed = JSON.parse(coverCrop);
      safeCoverCrop = JSON.stringify({
        x: Math.max(0, Math.min(1, Number(parsed.x) || 0.5)),
        y: Math.max(0, Math.min(1, Number(parsed.y) || 0.5)),
        zoom: Math.max(1, Math.min(3, Number(parsed.zoom) || 1)),
        ratio: '2:3',
      });
    } catch {
      safeCoverCrop = '';
    }
  }
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE stories SET
           category_id = COALESCE(?, category_id),
           main_characters = ?, seo_title = ?, seo_description = ?,
           scheduled_publish_at = ?, cover_crop_json = ?,
           is_published = CASE WHEN ? THEN 0 ELSE is_published END,
           updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        validCategoryIds[0] || null,
        String(input.mainCharacters || '').trim().slice(0, 1000),
        String(input.seoTitle || '').trim().slice(0, 160),
        String(input.seoDescription || '').trim().slice(0, 320),
        scheduled ? scheduledPublishAt : null,
        safeCoverCrop,
        scheduled ? 1 : 0,
        storyId
      ),
  ];
  if (validCategoryIds.length) {
    statements.push(db.prepare('DELETE FROM story_categories WHERE story_id = ?').bind(storyId));
    validCategoryIds.forEach((categoryId, index) => {
      statements.push(
        db
          .prepare(
            'INSERT OR IGNORE INTO story_categories (story_id, category_id, is_primary) VALUES (?, ?, ?)'
          )
          .bind(storyId, categoryId, index === 0 ? 1 : 0)
      );
    });
  }
  await db.batch(statements);
  if (env) {
    // Scheduling (or saving metadata on an already-unpublished story, e.g.
    // right after updateStoryDetails hid it) must not leave public packs,
    // TOC or EPUB behind on the CDN.
    const story = await db
      .prepare('SELECT is_published FROM stories WHERE id = ? LIMIT 1')
      .bind(storyId)
      .first<{ is_published: number }>()
      .catch(() => null);
    if (scheduled || (story && !story.is_published)) {
      await purgeStoryPublicArtifacts(env, storyId).catch(() => {});
    }
  }
  return { scheduled };
}

export async function checkStoryDuplicate(
  db: D1Database,
  input: { title: string; slug?: string; excludeStoryId?: string }
): Promise<{
  slug: string;
  slugTaken: boolean;
  exactTitle: Array<Record<string, unknown>>;
  similarTitle: Array<Record<string, unknown>>;
}> {
  const title = input.title.trim().slice(0, 240);
  const slug = slugify(input.slug || title).slice(0, 180);
  const exclude = input.excludeStoryId || '';
  const slugRow = slug
    ? await db
        .prepare('SELECT id FROM stories WHERE slug = ? AND id != ? LIMIT 1')
        .bind(slug, exclude)
        .first()
    : null;
  const rows = await db
    .prepare(
      `SELECT id, slug, title, author_id, is_published FROM stories
       WHERE id != ? ORDER BY updated_at DESC LIMIT 500`
    )
    .bind(exclude)
    .all<Record<string, unknown>>();
  const normalized = normalizeSearchText(title);
  const exactTitle: Array<Record<string, unknown>> = [];
  const similarTitle: Array<Record<string, unknown>> = [];
  for (const row of rows.results || []) {
    const candidate = normalizeSearchText(String(row.title || ''));
    if (candidate === normalized) exactTitle.push(row);
    else if (
      normalized.length >= 6 &&
      (candidate.includes(normalized) || normalized.includes(candidate))
    ) {
      similarTitle.push(row);
    }
  }
  return {
    slug,
    slugTaken: Boolean(slugRow),
    exactTitle: exactTitle.slice(0, 10),
    similarTitle: similarTitle.slice(0, 10),
  };
}

export async function listTagSuggestions(db: D1Database, query = '', limit = 30) {
  const normalized = normalizeSearchText(query);
  const res = await db
    .prepare('SELECT id, slug, name, usage_count FROM tags ORDER BY usage_count DESC, name ASC LIMIT 300')
    .all<Record<string, unknown>>()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));
  return (res.results || [])
    .filter((tag) => !normalized || normalizeSearchText(String(tag.name)).includes(normalized))
    .slice(0, Math.max(1, Math.min(100, limit)));
}

export interface ChapterAutosaveInput {
  draftKey: string;
  storyId?: string | null;
  chapterId?: string | null;
  title?: string;
  contentMd?: string;
  authorNoteTop?: string;
  authorNoteBottom?: string;
  settings?: Record<string, unknown>;
}

export async function saveChapterAutosave(
  db: D1Database,
  user: SessionUser,
  input: ChapterAutosaveInput
): Promise<Record<string, unknown>> {
  await ensureDot5Schema(db);
  const draftKey = input.draftKey.trim().slice(0, 160);
  if (!draftKey) throw new Error('Thiếu khóa bản nháp.');
  const content = String(input.contentMd || '');
  if (content.length > 500_000) throw new Error('Bản nháp vượt quá 500.000 ký tự.');
  if (input.storyId) {
    const allowed = await canEditStory(db, input.storyId, user.id, ['admin', 'super_admin'].includes(user.role));
    if (!allowed) throw new Error('Bạn không có quyền lưu nháp cho truyện này.');
  }
  if (input.chapterId) {
    const chapter = await db
      .prepare('SELECT story_id FROM chapters WHERE id = ? LIMIT 1')
      .bind(input.chapterId)
      .first<{ story_id: string }>();
    if (!chapter) throw new Error('Không tìm thấy chương.');
    const allowed = await canEditStory(db, chapter.story_id, user.id, ['admin', 'super_admin'].includes(user.role));
    if (!allowed) throw new Error('Bạn không có quyền lưu nháp chương này.');
  }
  const id = `drf-${crypto.randomUUID().slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO chapter_drafts (
         id, user_id, draft_key, story_id, chapter_id, title, content_md,
         author_note_top, author_note_bottom, settings_json, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, draft_key) DO UPDATE SET
         story_id = excluded.story_id, chapter_id = excluded.chapter_id,
         title = excluded.title, content_md = excluded.content_md,
         author_note_top = excluded.author_note_top,
         author_note_bottom = excluded.author_note_bottom,
         settings_json = excluded.settings_json, updated_at = datetime('now')`
    )
    .bind(
      id,
      user.id,
      draftKey,
      input.storyId || null,
      input.chapterId || null,
      String(input.title || '').trim().slice(0, 240),
      content,
      String(input.authorNoteTop || '').slice(0, 5000),
      String(input.authorNoteBottom || '').slice(0, 5000),
      JSON.stringify(input.settings || {}).slice(0, 4000)
    )
    .run();
  return getChapterAutosave(db, user.id, draftKey) as Promise<Record<string, unknown>>;
}

export async function getChapterAutosave(
  db: D1Database,
  userId: string,
  draftKey: string
): Promise<Record<string, unknown> | null> {
  await ensureDot5Schema(db);
  return db
    .prepare('SELECT * FROM chapter_drafts WHERE user_id = ? AND draft_key = ? LIMIT 1')
    .bind(userId, draftKey.slice(0, 160))
    .first<Record<string, unknown>>();
}

export async function deleteChapterAutosave(
  db: D1Database,
  userId: string,
  draftKey: string
): Promise<void> {
  await ensureDot5Schema(db);
  await db
    .prepare('DELETE FROM chapter_drafts WHERE user_id = ? AND draft_key = ?')
    .bind(userId, draftKey.slice(0, 160))
    .run();
}

export async function scheduleChapterPublication(
  db: D1Database,
  chapterId: string,
  scheduledRaw: string | null,
  env?: Env
): Promise<{ scheduled: boolean; scheduledPublishAt: string | null }> {
  await ensureDot5Schema(db);
  // A typed schedule that is malformed/past throws instead of being
  // silently dropped (which stranded the chapter as a forever-draft).
  const scheduledPublishAt = requireFutureScheduledPublishAt(scheduledRaw, 'Lịch đăng chương');
  const scheduled = Boolean(scheduledPublishAt);
  const before = scheduled
    ? await db
        .prepare(
          `SELECT story_id, chapter_number, is_published, COALESCE(pack_shard, 0) AS pack_shard
           FROM chapters WHERE id = ? LIMIT 1`
        )
        .bind(chapterId)
        .first<{
          story_id: string;
          chapter_number: number;
          is_published: number;
          pack_shard: number;
        }>()
        .catch(() => null)
    : null;
  await db
    .prepare(
      `UPDATE chapters SET scheduled_publish_at = ?,
              is_published = CASE WHEN ? THEN 0 ELSE is_published END,
              updated_at = datetime('now') WHERE id = ?`
    )
    .bind(scheduled ? scheduledPublishAt : null, scheduled ? 1 : 0, chapterId)
    .run();
  if (scheduled && env && before && (before.is_published || before.pack_shard >= 1)) {
    // A previously public chapter must leave the public pack/TOC/EPUB now,
    // not at its scheduled time. Rebuild restores its prose to D1/private
    // storage before overwriting the pack and re-syncs the TOC.
    await rebuildChapterPack(env, before.story_id, computePackIndex(before.chapter_number), {
      purgePlainAfterPack: true,
    }).catch(() => {});
    await invalidateStoryEpubCache(env, before.story_id).catch(() => {});
  }
  return { scheduled, scheduledPublishAt: scheduled ? scheduledPublishAt : null };
}

export async function checkChapterDuplicateContent(
  db: D1Database,
  input: { storyId: string; chapterId?: string | null; title?: string; contentMd: string }
): Promise<{ hash: string; duplicates: Array<Record<string, unknown>>; sameTitle: Array<Record<string, unknown>> }> {
  await ensureDot5Schema(db);
  const hash = contentHash(input.contentMd);
  const duplicates = await db
    .prepare(
      `SELECT id, chapter_number, title, is_published FROM chapters
       WHERE story_id = ? AND content_hash = ? AND id != ? LIMIT 20`
    )
    .bind(input.storyId, hash, input.chapterId || '')
    .all<Record<string, unknown>>();
  const title = stripChapterTitlePrefix(input.title || '');
  const sameTitle = title
    ? await db
        .prepare(
          `SELECT id, chapter_number, title, is_published FROM chapters
           WHERE story_id = ? AND LOWER(title) = LOWER(?) AND id != ? LIMIT 20`
        )
        .bind(input.storyId, title, input.chapterId || '')
        .all<Record<string, unknown>>()
    : { results: [] as Array<Record<string, unknown>> };
  return { hash, duplicates: duplicates.results || [], sameTitle: sameTitle.results || [] };
}

export async function createSplitChapterDraft(
  env: Env,
  user: SessionUser,
  chapterId: string,
  splitMarker: string
): Promise<{ id: string; chapterNumber: number; title: string }> {
  await ensureDot5Schema(env.DB);
  const chapter = await env.DB
    .prepare('SELECT * FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<any>();
  if (!chapter) throw new Error('Không tìm thấy chương.');
  const allowed = await canEditStory(env.DB, chapter.story_id, user.id, ['admin', 'super_admin'].includes(user.role));
  if (!allowed) throw new Error('Bạn không có quyền tách chương này.');
  const hydrated = await hydrateChapterContent(env, chapter);
  const content = hydrated?.content_md || '';
  const marker = splitMarker.trim();
  const markerIndex = marker ? content.indexOf(marker) : Math.floor(content.length / 2);
  if (markerIndex <= 0 || markerIndex >= content.length - 20) {
    throw new Error('Không tìm thấy vị trí tách hợp lệ. Hãy nhập một đoạn chữ ngắn tại điểm muốn tách.');
  }
  const secondPart = content.slice(markerIndex).trim();
  const max = await env.DB
    .prepare('SELECT COALESCE(MAX(chapter_number), 0) AS max_num FROM chapters WHERE story_id = ?')
    .bind(chapter.story_id)
    .first<{ max_num: number }>();
  const chapterNumber = (max?.max_num || 0) + 1;
  const splitBase = stripChapterTitlePrefix(chapter.title || '');
  const title = splitBase ? `${splitBase} (phần tách)` : 'Phần tách';
  const id = `chp-${crypto.randomUUID().slice(0, 10)}`;
  await env.DB
    .prepare(
      `INSERT INTO chapters (
         id, story_id, chapter_number, title, slug, content_md, word_count,
         is_published, is_vip, content_hash
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .bind(
      id,
      chapter.story_id,
      chapterNumber,
      title,
      slugify(`chuong-${chapterNumber}-${title}`),
      secondPart,
      countWords(secondPart),
      chapter.is_vip ? 1 : 0,
      contentHash(secondPart)
    )
    .run();
  await writeDot5Audit(env.DB, user, {
    action: 'studio.chapter_split_draft',
    targetType: 'chapter',
    targetId: chapterId,
    details: `Tạo chương nháp ${chapterNumber} từ phần sau điểm tách; chương gốc giữ nguyên.`,
  });
  return { id, chapterNumber, title };
}

export async function createMergedChapterDraft(
  env: Env,
  user: SessionUser,
  chapterIds: string[]
): Promise<{ id: string; chapterNumber: number; title: string }> {
  await ensureDot5Schema(env.DB);
  const ids = Array.from(new Set(chapterIds.map(String).filter(Boolean))).slice(0, 20);
  if (ids.length < 2) throw new Error('Cần chọn ít nhất hai chương để gộp.');
  const placeholders = ids.map(() => '?').join(',');
  const res = await env.DB
    .prepare(`SELECT * FROM chapters WHERE id IN (${placeholders}) ORDER BY chapter_number ASC`)
    .bind(...ids)
    .all<any>();
  const chapters = res.results || [];
  if (chapters.length !== ids.length) throw new Error('Một số chương không tồn tại.');
  const storyId = chapters[0].story_id;
  if (chapters.some((chapter) => chapter.story_id !== storyId)) {
    throw new Error('Chỉ gộp các chương trong cùng một truyện.');
  }
  const allowed = await canEditStory(env.DB, storyId, user.id, ['admin', 'super_admin'].includes(user.role));
  if (!allowed) throw new Error('Bạn không có quyền gộp các chương này.');
  const parts: string[] = [];
  for (const chapter of chapters) {
    const hydrated = await hydrateChapterContent(env, chapter);
    parts.push(`## Chương ${chapter.chapter_number}${chapter.title ? `: ${chapter.title}` : ''}\n\n${hydrated?.content_md || ''}`.trim());
  }
  const content = parts.join('\n\n---\n\n');
  const max = await env.DB
    .prepare('SELECT COALESCE(MAX(chapter_number), 0) AS max_num FROM chapters WHERE story_id = ?')
    .bind(storyId)
    .first<{ max_num: number }>();
  const chapterNumber = (max?.max_num || 0) + 1;
  const title = `Bản gộp chương ${chapters[0].chapter_number}–${chapters[chapters.length - 1].chapter_number}`;
  const id = `chp-${crypto.randomUUID().slice(0, 10)}`;
  await env.DB
    .prepare(
      `INSERT INTO chapters (
         id, story_id, chapter_number, title, slug, content_md, word_count,
         is_published, content_hash
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .bind(id, storyId, chapterNumber, title, slugify(`chuong-${chapterNumber}-${title}`), content, countWords(content), contentHash(content))
    .run();
  await writeDot5Audit(env.DB, user, {
    action: 'studio.chapter_merge_draft',
    targetType: 'story',
    targetId: storyId,
    details: `Tạo chương nháp gộp ${chapterNumber}; các chương gốc giữ nguyên.`,
  });
  return { id, chapterNumber, title };
}

export interface GlossaryTerm {
  id: string;
  story_id: string | null;
  source_term: string;
  target_term: string;
  note: string;
  updated_at: string;
}

export async function listGlossaryTerms(
  db: D1Database,
  userId: string,
  storyId?: string | null
): Promise<GlossaryTerm[]> {
  await ensureDot5Schema(db);
  const res = storyId
    ? await db
        .prepare(
          `SELECT * FROM convert_glossaries
           WHERE user_id = ? AND (story_id IS NULL OR story_id = ?)
           ORDER BY LENGTH(source_term) DESC, source_term ASC LIMIT 1000`
        )
        .bind(userId, storyId)
        .all<GlossaryTerm>()
    : await db
        .prepare(
          `SELECT * FROM convert_glossaries WHERE user_id = ?
           ORDER BY LENGTH(source_term) DESC, source_term ASC LIMIT 1000`
        )
        .bind(userId)
        .all<GlossaryTerm>();
  return res.results || [];
}

export async function upsertGlossaryTerm(
  db: D1Database,
  user: SessionUser,
  input: { id?: string; storyId?: string | null; sourceTerm: string; targetTerm: string; note?: string }
): Promise<GlossaryTerm> {
  await ensureDot5Schema(db);
  const sourceTerm = input.sourceTerm.trim().slice(0, 200);
  const targetTerm = input.targetTerm.trim().slice(0, 200);
  if (!sourceTerm || !targetTerm) throw new Error('Thuật ngữ gốc và bản dịch đều bắt buộc.');
  if (input.storyId) {
    const allowed = await canEditStory(db, input.storyId, user.id, ['admin', 'super_admin'].includes(user.role));
    if (!allowed) throw new Error('Bạn không có quyền sửa từ điển của truyện này.');
  }
  const existing = await db
    .prepare(
      `SELECT * FROM convert_glossaries
       WHERE user_id = ? AND source_term = ?
         AND ((story_id IS NULL AND ? IS NULL) OR story_id = ?) LIMIT 1`
    )
    .bind(user.id, sourceTerm, input.storyId || null, input.storyId || null)
    .first<GlossaryTerm>();
  const id = existing?.id || input.id || `gls-${crypto.randomUUID().slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO convert_glossaries (id, user_id, story_id, source_term, target_term, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         story_id = excluded.story_id, source_term = excluded.source_term,
         target_term = excluded.target_term, note = excluded.note, updated_at = datetime('now')
       WHERE convert_glossaries.user_id = ?`
    )
    .bind(id, user.id, input.storyId || null, sourceTerm, targetTerm, String(input.note || '').slice(0, 500), user.id)
    .run();
  const row = await db.prepare('SELECT * FROM convert_glossaries WHERE id = ? AND user_id = ?').bind(id, user.id).first<GlossaryTerm>();
  if (!row) throw new Error('Không thể lưu thuật ngữ.');
  return row;
}

export async function deleteGlossaryTerm(db: D1Database, userId: string, id: string): Promise<void> {
  await ensureDot5Schema(db);
  await db.prepare('DELETE FROM convert_glossaries WHERE id = ? AND user_id = ?').bind(id, userId).run();
}

export function applyGlossaryTerms(
  text: string,
  terms: Array<Pick<GlossaryTerm, 'source_term' | 'target_term'>>
): { text: string; replacements: number } {
  let output = text;
  let replacements = 0;
  const sorted = [...terms].sort((a, b) => b.source_term.length - a.source_term.length);
  for (const term of sorted) {
    if (!term.source_term) continue;
    const escaped = term.source_term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    output = output.replace(new RegExp(escaped, 'gi'), (match) => {
      replacements++;
      if (match[0] && match[0] === match[0].toUpperCase() && term.target_term[0]) {
        return term.target_term[0].toUpperCase() + term.target_term.slice(1);
      }
      return term.target_term;
    });
  }
  return { text: output, replacements };
}

export async function processScheduledPublications(env: Env, limit = 50): Promise<{
  stories: number;
  chapters: number;
}> {
  await ensureDot5Schema(env.DB);
  const dueStories = await env.DB
    .prepare(
      `SELECT id, slug, title FROM stories
       WHERE scheduled_publish_at IS NOT NULL AND scheduled_publish_at <= datetime('now')
         AND is_published = 0
         AND COALESCE(moderation_status, 'visible') = 'visible'
         AND deleted_at IS NULL
       ORDER BY scheduled_publish_at ASC LIMIT ?`
    )
    .bind(Math.max(1, Math.min(100, limit)))
    .all<{ id: string; slug: string; title: string }>();
  let storyCount = 0;
  for (const story of dueStories.results || []) {
    const update = await env.DB
      .prepare(
        `UPDATE stories SET is_published = 1, scheduled_publish_at = NULL,
                updated_at = datetime('now')
         WHERE id = ? AND is_published = 0 AND scheduled_publish_at <= datetime('now')
           AND COALESCE(moderation_status, 'visible') = 'visible'
           AND deleted_at IS NULL`
      )
      .bind(story.id)
      .run();
    if ((update.meta?.changes ?? 0) === 1) {
      storyCount++;
      await recalculateStoryStats(env.DB, story.id).catch(() => {});
    }
  }

  const dueChapters = await env.DB
    .prepare(
      `SELECT c.*, s.slug AS story_slug, s.title AS story_title, s.is_published AS story_published
       FROM chapters c JOIN stories s ON s.id = c.story_id
       WHERE c.scheduled_publish_at IS NOT NULL AND c.scheduled_publish_at <= datetime('now')
         AND c.is_published = 0
         AND COALESCE(c.moderation_status, 'visible') = 'visible'
         AND c.deleted_at IS NULL
         AND COALESCE(s.moderation_status, 'visible') = 'visible'
         AND s.deleted_at IS NULL
       ORDER BY c.scheduled_publish_at ASC LIMIT ?`
    )
    .bind(Math.max(1, Math.min(100, limit)))
    .all<any>();
  let chapterCount = 0;
  for (const chapter of dueChapters.results || []) {
    const hydrated = await hydrateChapterContent(env, chapter).catch(() => null);
    const content = hydrated?.content_md || chapter.content_md || '';
    if (!content.trim()) {
      // Empty chapter: clear its schedule (stays a draft) so it cannot
      // head-of-line block every later due chapter on each cron tick.
      await env.DB
        .prepare(
          `UPDATE chapters SET scheduled_publish_at = NULL, updated_at = datetime('now')
           WHERE id = ? AND is_published = 0 AND scheduled_publish_at <= datetime('now')`
        )
        .bind(chapter.id)
        .run()
        .catch(() => {});
      continue;
    }
    const claimed = await env.DB
      .prepare(
        `UPDATE chapters SET scheduled_publish_at = NULL, updated_at = datetime('now')
         WHERE id = ? AND is_published = 0 AND scheduled_publish_at <= datetime('now')
           AND COALESCE(moderation_status, 'visible') = 'visible'
           AND deleted_at IS NULL`
      )
      .bind(chapter.id)
      .run();
    if ((claimed.meta?.changes ?? 0) !== 1) continue;
    try {
      await updateChapterDetails(env, chapter.id, {
        chapterNumber: chapter.chapter_number,
        title: chapter.title,
        contentMd: content,
        authorNoteTop: chapter.author_note_top || '',
        authorNoteBottom: chapter.author_note_bottom || '',
        isVip: Boolean(chapter.is_vip),
        isPublished: true,
      });
      chapterCount++;
    } catch {
      await env.DB
        .prepare(
          `UPDATE chapters SET scheduled_publish_at = datetime('now', '+10 minutes'),
                  is_published = 0 WHERE id = ?`
        )
        .bind(chapter.id)
        .run()
        .catch(() => {});
    }
  }
  return { stories: storyCount, chapters: chapterCount };
}

export async function notifyGroupedImport(
  db: D1Database,
  input: {
    storyId: string;
    storySlug: string;
    storyTitle: string;
    firstChapter: number;
    lastChapter: number;
    chapterCount: number;
  }
): Promise<void> {
  if (!input.chapterCount) return;
  await notifyStoryFollowers(
    db,
    input.storyId,
    input.storySlug,
    input.storyTitle,
    input.lastChapter,
    `${input.chapterCount} chương mới (${input.firstChapter}–${input.lastChapter})`
  );
}
