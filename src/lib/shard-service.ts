import type { ChapterRow, Env } from '../types';
import { renderChapterMarkdown } from './markdown';
import {
  deleteR2Object,
  getR2Object,
  hasPrivateR2Storage,
  putR2Object,
  r2PackObjectKey,
  r2PrivateChapterKey,
  r2TocObjectKey,
} from './r2';
import {
  ensureCoinSchema,
  evaluateChapterAccess,
  getCoinSettings,
  getStoryCoinConfig,
} from './coin-service';

export const TOTAL_CONTENT_SHARDS = 9;
export const CHAPTER_PACK_SIZE = 50; // 50 chapters per Gzip binary pack on Cloudflare R2 CDN
export const LEGACY_D1_PACK_SIZE = 10; // Backward-compat fallback for any unmigrated D1 10-chapter pack
export const R2_PACK_MARKER = 100; // Stored in chapters.pack_shard when packed onto R2 (0 bytes in D1!)
export const SHARD_SOFT_LIMIT_BYTES = 450 * 1024 * 1024; // 450 MB safety ceiling per 500 MB D1 DB
export const D1_HARD_LIMIT_BYTES = 500 * 1024 * 1024;

export interface ChapterPackItemPayload {
  id: string;
  n: number;
  title: string;
  slug: string;
  words: number;
  views: number;
  noteTop: string;
  noteBottom: string;
  md: string;
  html: string;
}

export interface ChapterPackJsonPayload {
  v: 1;
  sid: string;
  pIdx: number;
  start: number;
  end: number;
  chapters: ChapterPackItemPayload[];
}

export interface ShardStatusItem {
  shard_id: number;
  db_name: string;
  bound: boolean;
  is_active: number;
  chapter_count: number;
  total_bytes: number;
  pack_count: number;
  pack_compressed_bytes: number;
  pack_raw_bytes: number;
  max_bytes: number;
  usage_percent: number;
}

export interface ShardingOverview {
  totalDatabases: number;
  boundShards: number;
  primaryLegacyChapters: number;
  primaryLegacyBytes: number;
  unpackedChapters: number;
  shardedChapters: number;
  shardedBytes: number;
  totalPacks: number;
  totalPackCompressedBytes: number;
  totalPackRawBytes: number;
  compressionSavedPercent: number;
  totalCapacityBytes: number;
  shards: ShardStatusItem[];
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export function measureUtf8Bytes(text: string): number {
  if (!text) return 0;
  return utf8Encoder.encode(text).byteLength;
}

export function computePackIndex(chapterNumber: number, packSize = CHAPTER_PACK_SIZE): number {
  return Math.max(0, Math.floor((Math.max(1, Math.round(chapterNumber)) - 1) / packSize));
}

export function computePackRange(packIndex: number, packSize = CHAPTER_PACK_SIZE): { startChapter: number; endChapter: number } {
  const idx = Math.max(0, Math.floor(packIndex));
  const startChapter = idx * packSize + 1;
  const endChapter = startChapter + packSize - 1;
  return { startChapter, endChapter };
}

/**
 * Generates & uploads the full lightweight TOC JSON (.json.gz) for a story directly to Cloudflare R2
 * (`toc/{storyId}.json.gz`) so readers opening the 12,000-chapter TOC drawer hit R2 CDN directly (0 D1 reads).
 */
export async function syncStoryTocToR2(env: Env, storyId: string, storySlug?: string): Promise<void> {
  if (!env.MEDIA_BUCKET) return;
  try {
    const [storyRow, chRes] = await Promise.all([
      storySlug
        ? Promise.resolve({ slug: storySlug, title: '' })
        : env.DB.prepare('SELECT slug, title FROM stories WHERE id = ? LIMIT 1')
            .bind(storyId)
            .first<{ slug: string; title: string }>(),
      env.DB.prepare(
        'SELECT chapter_number, title, is_vip FROM chapters WHERE story_id = ? AND is_published = 1 ORDER BY chapter_number ASC'
      )
        .bind(storyId)
        .all<{ chapter_number: number; title: string; is_vip: number }>(),
    ]);
    const list = chRes.results || [];
    const payload = {
      v: 1,
      sid: storyId,
      slug: storyRow?.slug || storySlug || '',
      title: storyRow?.title || '',
      total: list.length,
      // No chapter id in the public TOC object: ids made private-chapter
      // keys guessable. Read state is matched by chapter number instead.
      chapters: list.map((c) => ({
        n: c.chapter_number,
        t: c.title,
        r: 0,
        v: c.is_vip ? 1 : 0,
        h: 0,
      })),
    };
    const gz = await gzipCompressUtf8(JSON.stringify(payload));
    await env.MEDIA_BUCKET.put(r2TocObjectKey(storyId), gz, {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        contentEncoding: 'gzip',
        cacheControl: 'public, max-age=300, s-maxage=300',
      },
    });
  } catch {}
}

export function buildPackKey(storyId: string, packIndex: number): string {
  return `${storyId}:${Math.max(0, Math.floor(packIndex))}`;
}

/**
 * Deterministic shard assignment for a 10-chapter pack across bound shards (1..9),
 * ensuring 0 primary-DB lookup overhead when streaming raw Gzip BLOBs to readers.
 */
export function resolvePackShardId(env: Env, storyId: string, packIndex: number): number {
  const bound = listBoundShardIds(env);
  if (bound.length === 0) return 0;
  let hash = 0;
  for (let i = 0; i < storyId.length; i++) {
    hash = (hash * 31 + storyId.charCodeAt(i)) >>> 0;
  }
  const slot = (hash + Math.max(0, Math.floor(packIndex))) % bound.length;
  return bound[slot];
}

/**
 * Compresses UTF-8 string into raw Gzip binary bytes (Uint8Array) for D1 BLOB column.
 * Never Base64-encodes — avoids +33% storage bloat.
 */
export async function gzipCompressUtf8(text: string): Promise<Uint8Array> {
  const raw = utf8Encoder.encode(text);
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Normalizes a D1 BLOB result (ArrayBuffer | Uint8Array | number[]) into a clean Uint8Array.
 */
export function normalizeD1Blob(blob: unknown): Uint8Array | null {
  if (!blob) return null;
  if (blob instanceof Uint8Array) return blob;
  if (blob instanceof ArrayBuffer) return new Uint8Array(blob);
  if (ArrayBuffer.isView(blob)) {
    return new Uint8Array(blob.buffer, blob.byteOffset, blob.byteLength);
  }
  if (Array.isArray(blob)) {
    return new Uint8Array(blob);
  }
  return null;
}

/**
 * Decompresses a D1 Gzip BLOB back to UTF-8 string (only used on SSR single-chapter entry,
 * author edit, or EPUB export; API pack delivery streams raw Gzip bytes with 0ms decompression CPU).
 */
export async function gunzipToUtf8(blob: unknown): Promise<string> {
  const bytes = normalizeD1Blob(blob);
  if (!bytes || bytes.byteLength === 0) return '';
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const ab = await new Response(stream).arrayBuffer();
  return utf8Decoder.decode(ab);
}

export function getShardBinding(env: Env, shardId: number): D1Database | null {
  switch (shardId) {
    case 1:
      return env.SHARD_1 || null;
    case 2:
      return env.SHARD_2 || null;
    case 3:
      return env.SHARD_3 || null;
    case 4:
      return env.SHARD_4 || null;
    case 5:
      return env.SHARD_5 || null;
    case 6:
      return env.SHARD_6 || null;
    case 7:
      return env.SHARD_7 || null;
    case 8:
      return env.SHARD_8 || null;
    case 9:
      return env.SHARD_9 || null;
    default:
      return null;
  }
}

export function listBoundShardIds(env: Env): number[] {
  const ids: number[] = [];
  for (let i = 1; i <= TOTAL_CONTENT_SHARDS; i++) {
    if (getShardBinding(env, i)) ids.push(i);
  }
  return ids;
}

/**
 * Picks the least-filled active & bound shard below its 450 MB safety cap.
 * Returns 0 if no shard is bound or all shards are full (safe fallback to primary DB).
 */
export async function pickBestWriteShard(env: Env): Promise<number> {
  const boundIds = listBoundShardIds(env);
  if (boundIds.length === 0) return 0;

  try {
    const placeholders = boundIds.map(() => '?').join(',');
    const row = await env.DB.prepare(
      `SELECT shard_id
       FROM content_shards
       WHERE shard_id IN (${placeholders})
         AND is_active = 1
         AND (total_bytes + COALESCE(pack_compressed_bytes, 0)) < max_bytes
       ORDER BY (total_bytes + COALESCE(pack_compressed_bytes, 0)) ASC, shard_id ASC
       LIMIT 1`
    )
      .bind(...boundIds)
      .first<{ shard_id: number }>();

    if (row?.shard_id && getShardBinding(env, row.shard_id)) {
      return row.shard_id;
    }
  } catch {
    return boundIds[0] || 0;
  }
  return 0;
}

/**
 * Chapter ids a guest may not read because an exclusive original is inside
 * its VIP early-access window or coin-locked. Such prose must never enter
 * the public R2 pack: the pack URL is directly fetchable from the CDN, so
 * the chapter-pack API gate alone cannot protect it.
 */
async function guestLockedChapterIds(
  env: Env,
  storyId: string,
  rows: ChapterRow[]
): Promise<Set<string>> {
  const story = await env.DB.prepare(
    'SELECT work_type, is_exclusive_original FROM stories WHERE id = ? LIMIT 1'
  )
    .bind(storyId)
    .first<{ work_type: string; is_exclusive_original: number }>()
    .catch(() => null);
  if (!story || story.work_type !== 'original' || Number(story.is_exclusive_original) !== 1) {
    return new Set();
  }
  const [config, settings] = await Promise.all([
    getStoryCoinConfig(env.DB, storyId),
    getCoinSettings(env.DB),
  ]);
  const locked = new Set<string>();
  for (const ch of rows) {
    const access = evaluateChapterAccess({
      story: story as never,
      chapterNumber: ch.chapter_number,
      publishedAt: ch.published_at,
      config,
      settings,
      isVipActive: false,
      hasUnlocked: false,
      isOwnerOrAdmin: false,
    });
    if (!access.allowed) locked.add(ch.id);
  }
  return locked;
}

/**
 * Rebuilds (or deletes if empty) a 10-chapter Gzip binary BLOB pack for (storyId, packIndex).
 * Public unlocked chapters go into the shared Gzip BLOB pack; VIP/password/draft chapters
 * remain isolated so locked content never leaks inside a public pack.
 * Optionally purges redundant plain-text rows from `chapter_contents` once safely packed into BLOB.
 */
export async function rebuildChapterPack(
  env: Env,
  storyId: string,
  packIndex: number,
  options?: {
    overrideTexts?: Map<string, string>;
    purgePlainAfterPack?: boolean;
  }
): Promise<{
  shardId: number;
  packedChapters: number;
  rawBytes: number;
  compressedBytes: number;
}> {
  const idx = Math.max(0, Math.floor(packIndex));
  const { startChapter, endChapter } = computePackRange(idx);
  const useR2 = Boolean(env.MEDIA_BUCKET);
  const shardId = useR2 ? R2_PACK_MARKER : resolvePackShardId(env, storyId, idx);
  const shardDb = useR2 ? null : getShardBinding(env, shardId);
  if (!useR2 && (!shardDb || shardId < 1)) {
    return { shardId: 0, packedChapters: 0, rawBytes: 0, compressedBytes: 0 };
  }

  const packKey = buildPackKey(storyId, idx);
  const existingPackTexts = new Map<string, string>();
  let prevPack: {
    chapter_count: number;
    raw_bytes: number;
    compressed_bytes: number;
    gzip_blob: ArrayBuffer | Uint8Array;
  } | null = null;

  if (useR2 && env.MEDIA_BUCKET) {
    const prevR2 = await env.MEDIA_BUCKET.get(r2PackObjectKey(storyId, idx)).catch(() => null);
    if (prevR2) {
      try {
        const ab = await prevR2.arrayBuffer();
        const jsonStr = await gunzipToUtf8(ab);
        const parsed = JSON.parse(jsonStr) as ChapterPackJsonPayload;
        for (const item of parsed.chapters || []) {
          if (item.id && typeof item.md === 'string') {
            existingPackTexts.set(item.id, item.md);
          }
        }
      } catch {}
    }
  } else if (shardDb) {
    prevPack = await shardDb
      .prepare(
        'SELECT shard_prev.chapter_count, shard_prev.raw_bytes, shard_prev.compressed_bytes, shard_prev.gzip_blob FROM chapter_packs AS shard_prev WHERE pack_key = ? LIMIT 1'
      )
      .bind(packKey)
      .first<{
        chapter_count: number;
        raw_bytes: number;
        compressed_bytes: number;
        gzip_blob: ArrayBuffer | Uint8Array;
      }>()
      .catch(() => null);

    if (prevPack?.gzip_blob) {
      try {
        const jsonStr = await gunzipToUtf8(prevPack.gzip_blob);
        const parsed = JSON.parse(jsonStr) as ChapterPackJsonPayload;
        for (const item of parsed.chapters || []) {
          if (item.id && typeof item.md === 'string') {
            existingPackTexts.set(item.id, item.md);
          }
        }
      } catch {}
    }
  }

  const rowsRes = await env.DB.prepare(
    `SELECT id, story_id, chapter_number, title, slug, content_md,
            COALESCE(content_shard, 0) AS content_shard,
            COALESCE(pack_shard, 0) AS pack_shard,
            author_note_top, author_note_bottom, word_count,
            is_published, is_vip, password_hash, views, published_at
     FROM chapters
     WHERE story_id = ? AND chapter_number >= ? AND chapter_number <= ?
     ORDER BY chapter_number ASC`
  )
    .bind(storyId, startChapter, endChapter)
    .all<ChapterRow>();

  const allInWindow = rowsRes.results || [];
  const guestLockedIds = await guestLockedChapterIds(env, storyId, allInWindow);
  // Only pack chapters a guest may read freely into the public pack. VIP,
  // password, draft and exclusive-original early-access/coin-locked chapters
  // stay out: the R2 pack is directly fetchable from the public CDN.
  const packable = allInWindow.filter(
    (ch) =>
      ch.is_published === 1 && !ch.is_vip && !ch.password_hash && !guestLockedIds.has(ch.id)
  );
  const packableIds = new Set(packable.map((ch) => ch.id));
  // Chapters kept out of the pack whose only prose copy may live in the pack
  // being replaced. Their text is restored to D1 before the pack is
  // overwritten/deleted so locking a chapter never destroys it.
  const protectedChapters = allInWindow.filter((ch) => !packableIds.has(ch.id));

  // Hydrate texts from overrides -> existing R2 pack -> R2 private chapter -> legacy D1 pack/plain shard
  const needShardHydrate: ChapterRow[] = [];
  for (const ch of [...packable, ...protectedChapters]) {
    const override = options?.overrideTexts?.get(ch.id);
    if (typeof override === 'string') {
      ch.content_md = override;
    } else if (!ch.content_md && existingPackTexts.has(ch.id)) {
      ch.content_md = existingPackTexts.get(ch.id) || '';
    } else if (!ch.content_md) {
      needShardHydrate.push(ch);
    }
  }
  if (needShardHydrate.length > 0) {
    await hydrateChaptersContent(env, needShardHydrate);
  }

  for (const ch of protectedChapters) {
    const wasPacked = Number(ch.pack_shard || 0) >= 1;
    if (!wasPacked && !guestLockedIds.has(ch.id)) continue;
    if (ch.content_md) {
      await env.DB.prepare(
        'UPDATE chapters SET content_md = ?, content_shard = 0, pack_shard = 0 WHERE id = ?'
      )
        .bind(ch.content_md, ch.id)
        .run();
    } else if (wasPacked && Number(ch.content_shard || 0) < 1) {
      // The old pack is the only known copy and it could not be read back.
      // Abort rather than overwrite/delete it and lose the chapter.
      return { shardId: 0, packedChapters: 0, rawBytes: 0, compressedBytes: 0 };
    }
  }

  if (packable.length === 0) {
    if (useR2 && env.MEDIA_BUCKET) {
      await env.MEDIA_BUCKET.delete(r2PackObjectKey(storyId, idx)).catch(() => {});
      await syncStoryTocToR2(env, storyId);
      return { shardId, packedChapters: 0, rawBytes: 0, compressedBytes: 0 };
    }
    if (prevPack && shardDb) {
      await shardDb
        .prepare('DELETE FROM chapter_packs WHERE pack_key = ?')
        .bind(packKey)
        .run()
        .catch(() => {});
      await env.DB.prepare(
        `UPDATE content_shards
         SET pack_count = MAX(0, COALESCE(pack_count, 0) - 1),
             pack_compressed_bytes = MAX(0, COALESCE(pack_compressed_bytes, 0) - ?),
             pack_raw_bytes = MAX(0, COALESCE(pack_raw_bytes, 0) - ?),
             updated_at = datetime('now')
         WHERE shard_id = ?`
      )
        .bind(prevPack.compressed_bytes || 0, prevPack.raw_bytes || 0, shardId)
        .run()
        .catch(() => {});
    }
    return { shardId, packedChapters: 0, rawBytes: 0, compressedBytes: 0 };
  }

  let rawBytes = 0;
  const items: ChapterPackItemPayload[] = packable.map((ch) => {
    const md = ch.content_md || '';
    rawBytes += measureUtf8Bytes(md);
    return {
      id: ch.id,
      n: ch.chapter_number,
      title: ch.title,
      slug: ch.slug,
      words: ch.word_count,
      views: ch.views || 0,
      noteTop: ch.author_note_top || '',
      noteBottom: ch.author_note_bottom || '',
      md,
      html: renderChapterMarkdown(md),
    };
  });

  const payload: ChapterPackJsonPayload = {
    v: 1,
    sid: storyId,
    pIdx: idx,
    start: startChapter,
    end: endChapter,
    chapters: items,
  };

  const jsonText = JSON.stringify(payload);
  const gzipBytes = await gzipCompressUtf8(jsonText);
  const compressedBytes = gzipBytes.byteLength;

  const packedIds = packable.map((c) => c.id);
  const ph = packedIds.map(() => '?').join(',');

  if (useR2 && env.MEDIA_BUCKET) {
    // Store 50-chapter Gzip pack directly on Cloudflare R2 (`packs/{storyId}/p50-{idx}.json.gz`) -> 0 bytes in D1!
    await env.MEDIA_BUCKET.put(r2PackObjectKey(storyId, idx), gzipBytes, {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        contentEncoding: 'gzip',
        cacheControl: 'public, max-age=300, s-maxage=300',
      },
      customMetadata: {
        storyId,
        packIndex: String(idx),
        startChapter: String(startChapter),
        endChapter: String(endChapter),
        chapterCount: String(items.length),
      },
    });

    await env.DB.batch([
      env.DB.prepare(
        `UPDATE chapters
         SET pack_shard = ${R2_PACK_MARKER}, content_shard = 0, content_md = ''
         WHERE id IN (${ph})`
      ).bind(...packedIds),
      env.DB.prepare("UPDATE stories SET updated_at = datetime('now') WHERE id = ?").bind(storyId),
    ]);

    // Remove any leftover private-chapter files for chapters that just became public
    await Promise.all(
      packable.map((ch) => deleteR2Object(env, r2PrivateChapterKey(storyId, ch.id)))
    );
    await syncStoryTocToR2(env, storyId);
  } else if (shardDb) {
    // Fallback when R2 is not bound: store raw binary Uint8Array into D1 shard BLOB
    await shardDb
      .prepare(
        `INSERT INTO chapter_packs (
          pack_key, story_id, pack_index, start_chapter, end_chapter,
          chapter_count, raw_bytes, compressed_bytes, gzip_blob, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(pack_key) DO UPDATE SET
          start_chapter = excluded.start_chapter,
          end_chapter = excluded.end_chapter,
          chapter_count = excluded.chapter_count,
          raw_bytes = excluded.raw_bytes,
          compressed_bytes = excluded.compressed_bytes,
          gzip_blob = excluded.gzip_blob,
          updated_at = datetime('now')`
      )
      .bind(
        packKey,
        storyId,
        idx,
        startChapter,
        endChapter,
        items.length,
        rawBytes,
        compressedBytes,
        gzipBytes
      )
      .run();

    const packCountDelta = prevPack ? 0 : 1;
    const compDelta = compressedBytes - (prevPack?.compressed_bytes || 0);
    const rawDelta = rawBytes - (prevPack?.raw_bytes || 0);

    await env.DB.batch([
      env.DB.prepare(
        `UPDATE chapters
         SET pack_shard = ?, content_md = ''
         WHERE id IN (${ph})`
      ).bind(shardId, ...packedIds),
      env.DB.prepare(
        `UPDATE content_shards
         SET pack_count = MAX(0, COALESCE(pack_count, 0) + ?),
             pack_compressed_bytes = MAX(0, COALESCE(pack_compressed_bytes, 0) + ?),
             pack_raw_bytes = MAX(0, COALESCE(pack_raw_bytes, 0) + ?),
             updated_at = datetime('now')
         WHERE shard_id = ?`
      ).bind(packCountDelta, compDelta, rawDelta, shardId),
    ]);
  }

  // Optionally purge old uncompressed rows from `chapter_contents` so D1 only stores the compact Gzip BLOB!
  if (options?.purgePlainAfterPack !== false) {
    const byOldShard = new Map<number, string[]>();
    for (const ch of packable) {
      const oldSid = Number(ch.content_shard || 0);
      if (oldSid >= 1) {
        const arr = byOldShard.get(oldSid) || [];
        arr.push(ch.id);
        byOldShard.set(oldSid, arr);
      }
    }
    for (const [oldSid, cIds] of byOldShard.entries()) {
      const oldDb = getShardBinding(env, oldSid);
      if (!oldDb || cIds.length === 0) continue;
      const cPh = cIds.map(() => '?').join(',');
      const prevPlain = await oldDb
        .prepare(
          `SELECT COUNT(*) AS cnt, COALESCE(SUM(byte_size), 0) AS bytes
           FROM chapter_contents WHERE chapter_id IN (${cPh})`
        )
        .bind(...cIds)
        .first<{ cnt: number; bytes: number }>()
        .catch(() => null);
      if (prevPlain && prevPlain.cnt > 0) {
        await oldDb
          .prepare(`DELETE FROM chapter_contents WHERE chapter_id IN (${cPh})`)
          .bind(...cIds)
          .run()
          .catch(() => {});
        await env.DB.prepare(
          `UPDATE content_shards
           SET chapter_count = MAX(0, chapter_count - ?),
               total_bytes = MAX(0, total_bytes - ?),
               updated_at = datetime('now')
           WHERE shard_id = ?`
        )
          .bind(prevPlain.cnt, prevPlain.bytes || 0, oldSid)
          .run()
          .catch(() => {});
      }
      await env.DB.prepare(`UPDATE chapters SET content_shard = 0 WHERE id IN (${cPh})`)
        .bind(...cIds)
        .run()
        .catch(() => {});
    }
  }

  return {
    shardId,
    packedChapters: items.length,
    rawBytes,
    compressedBytes,
  };
}

/**
 * Fetches raw Gzip binary BLOB directly from D1 without decompressing in the Worker!
 * Enables zero-CPU passthrough with `Content-Encoding: gzip`.
 */
export async function readRawChapterPackGzipBlob(
  env: Env,
  storyId: string,
  packIndex: number
): Promise<{
  gzipBytes: Uint8Array;
  chapterCount: number;
  startChapter: number;
  endChapter: number;
  compressedBytes: number;
  updatedAt: string;
} | null> {
  const idx = Math.max(0, Math.floor(packIndex));
  const { startChapter: defStart, endChapter: defEnd } = computePackRange(idx);

  // 1) Primary path: Cloudflare R2 50-chapter Gzip pack (`packs/{storyId}/p50-{idx}.json.gz`)
  if (env.MEDIA_BUCKET) {
    const r2Obj = await env.MEDIA_BUCKET.get(r2PackObjectKey(storyId, idx)).catch(() => null);
    if (r2Obj) {
      const ab = await r2Obj.arrayBuffer();
      const gzipBytes = new Uint8Array(ab);
      if (gzipBytes.byteLength > 0) {
        const meta = r2Obj.customMetadata || {};
        return {
          gzipBytes,
          chapterCount: Number(meta.chapterCount) || CHAPTER_PACK_SIZE,
          startChapter: Number(meta.startChapter) || defStart,
          endChapter: Number(meta.endChapter) || defEnd,
          compressedBytes: gzipBytes.byteLength,
          updatedAt: r2Obj.uploaded ? r2Obj.uploaded.toISOString() : '',
        };
      }
    }
  }

  // 2) Legacy fallback: D1 shard BLOB
  const shardId = resolvePackShardId(env, storyId, idx);
  const shardDb = getShardBinding(env, shardId);
  if (!shardDb) return null;

  const packKey = buildPackKey(storyId, idx);
  const row = await shardDb
    .prepare(
      `SELECT chapter_count, start_chapter, end_chapter, compressed_bytes, gzip_blob, updated_at
       FROM chapter_packs WHERE pack_key = ? LIMIT 1`
    )
    .bind(packKey)
    .first<{
      chapter_count: number;
      start_chapter: number;
      end_chapter: number;
      compressed_bytes: number;
      gzip_blob: ArrayBuffer | Uint8Array;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!row || !row.gzip_blob) return null;
  const gzipBytes = normalizeD1Blob(row.gzip_blob);
  if (!gzipBytes || gzipBytes.byteLength === 0) return null;

  return {
    gzipBytes,
    chapterCount: row.chapter_count,
    startChapter: row.start_chapter,
    endChapter: row.end_chapter,
    compressedBytes: row.compressed_bytes || gzipBytes.byteLength,
    updatedAt: row.updated_at || '',
  };
}

export async function writeChapterContentToShard(
  env: Env,
  input: {
    shardId: number;
    chapterId: string;
    storyId: string;
    contentMd: string;
    isNew?: boolean;
  }
): Promise<{ ok: boolean; bytes: number }> {
  const newBytes = measureUtf8Bytes(input.contentMd);

  // R2-first mode for private/VIP/draft chapters: store compressed `.md.gz`
  // in the PRIVATE bucket (no public CDN; 0 bytes in D1!)
  if (hasPrivateR2Storage(env)) {
    try {
      const gz = await gzipCompressUtf8(input.contentMd);
      await putR2Object(env, r2PrivateChapterKey(input.storyId, input.chapterId), gz, {
        httpMetadata: {
          contentType: 'text/markdown; charset=utf-8',
          contentEncoding: 'gzip',
          cacheControl: 'private, no-store',
        },
      });
      return { ok: true, bytes: newBytes };
    } catch {}
  }

  const shardDb = getShardBinding(env, input.shardId);
  if (!shardDb) return { ok: false, bytes: 0 };
  let oldBytes = 0;

  if (!input.isNew) {
    const prev = await shardDb
      .prepare('SELECT byte_size FROM chapter_contents WHERE chapter_id = ? LIMIT 1')
      .bind(input.chapterId)
      .first<{ byte_size: number }>()
      .catch(() => null);
    oldBytes = prev?.byte_size || 0;
  }

  await shardDb
    .prepare(
      `INSERT INTO chapter_contents (chapter_id, story_id, content_md, byte_size, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(chapter_id) DO UPDATE SET
         story_id = excluded.story_id,
         content_md = excluded.content_md,
         byte_size = excluded.byte_size,
         updated_at = datetime('now')`
    )
    .bind(input.chapterId, input.storyId, input.contentMd, newBytes)
    .run();

  const byteDelta = newBytes - oldBytes;
  const countDelta = input.isNew || oldBytes === 0 ? 1 : 0;
  await env.DB.prepare(
    `UPDATE content_shards
     SET chapter_count = MAX(0, chapter_count + ?),
         total_bytes = MAX(0, total_bytes + ?),
         updated_at = datetime('now')
     WHERE shard_id = ?`
  )
    .bind(countDelta, byteDelta, input.shardId)
    .run()
    .catch(() => {});

  return { ok: true, bytes: newBytes };
}

export async function deleteChapterContentFromShard(
  env: Env,
  shardId: number,
  chapterId: string,
  storyId?: string,
  chapterNumber?: number
): Promise<void> {
  if (storyId) {
    await deleteR2Object(env, r2PrivateChapterKey(storyId, chapterId));
  }
  if (shardId && shardId >= 1 && shardId < R2_PACK_MARKER) {
    const shardDb = getShardBinding(env, shardId);
    if (shardDb) {
      const prev = await shardDb
        .prepare('SELECT byte_size FROM chapter_contents WHERE chapter_id = ? LIMIT 1')
        .bind(chapterId)
        .first<{ byte_size: number }>()
        .catch(() => null);

      await shardDb
        .prepare('DELETE FROM chapter_contents WHERE chapter_id = ?')
        .bind(chapterId)
        .run()
        .catch(() => {});

      if (prev) {
        await env.DB.prepare(
          `UPDATE content_shards
           SET chapter_count = MAX(0, chapter_count - 1),
               total_bytes = MAX(0, total_bytes - ?),
               updated_at = datetime('now')
           WHERE shard_id = ?`
        )
          .bind(prev.byte_size || 0, shardId)
          .run()
          .catch(() => {});
      }
    }
  }

  if (storyId && typeof chapterNumber === 'number' && chapterNumber >= 1) {
    await rebuildChapterPack(env, storyId, computePackIndex(chapterNumber)).catch(() => {});
  }
}

export async function deleteStoryContentsFromShards(env: Env, storyId: string): Promise<void> {
  try {
    if (env.MEDIA_BUCKET) {
      await env.MEDIA_BUCKET.delete(r2TocObjectKey(storyId)).catch(() => {});
      let cursor: string | undefined = undefined;
      do {
        const listed = await env.MEDIA_BUCKET.list({
          prefix: `packs/${storyId}/`,
          cursor,
          limit: 500,
        });
        const keys = (listed.objects || []).map((o) => o.key);
        if (keys.length > 0) {
          await env.MEDIA_BUCKET.delete(keys);
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
    }
    // Private chapter objects may live in the private bucket and/or as
    // legacy copies in the media bucket; clear both.
    for (const bucket of [env.PRIVATE_BUCKET, env.MEDIA_BUCKET]) {
      if (!bucket) continue;
      let cursor: string | undefined = undefined;
      do {
        const listed = await bucket.list({
          prefix: `private-chapters/${storyId}/`,
          cursor,
          limit: 500,
        });
        const keys = (listed.objects || []).map((o) => o.key);
        if (keys.length > 0) {
          await bucket.delete(keys);
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
    }
  } catch {}

  const boundIds = listBoundShardIds(env);
  if (boundIds.length === 0) return;

  await Promise.all(
    boundIds.map(async (shardId) => {
      const shardDb = getShardBinding(env, shardId);
      if (!shardDb) return;

      const [aggPlain, aggPacks] = await Promise.all([
        shardDb
          .prepare(
            'SELECT COUNT(*) AS cnt, COALESCE(SUM(byte_size), 0) AS bytes FROM chapter_contents WHERE story_id = ?'
          )
          .bind(storyId)
          .first<{ cnt: number; bytes: number }>()
          .catch(() => null),
        shardDb
          .prepare(
            'SELECT COUNT(*) AS cnt, COALESCE(SUM(compressed_bytes), 0) AS comp, COALESCE(SUM(raw_bytes), 0) AS raw FROM chapter_contents_noop WHERE 1=0'
          )
          .first<{ cnt: number; comp: number; raw: number }>()
          .catch(async () =>
            shardDb
              .prepare(
                'SELECT COUNT(*) AS cnt, COALESCE(SUM(compressed_bytes), 0) AS comp, COALESCE(SUM(raw_bytes), 0) AS raw FROM chapter_packs WHERE story_id = ?'
              )
              .bind(storyId)
              .first<{ cnt: number; comp: number; raw: number }>()
              .catch(() => null)
          ),
      ]);

      await Promise.all([
        shardDb.prepare('DELETE FROM chapter_contents WHERE story_id = ?').bind(storyId).run().catch(() => {}),
        shardDb.prepare('DELETE FROM chapter_packs WHERE story_id = ?').bind(storyId).run().catch(() => {}),
      ]);

      if ((aggPlain && aggPlain.cnt > 0) || (aggPacks && aggPacks.cnt > 0)) {
        await env.DB.prepare(
          `UPDATE content_shards
           SET chapter_count = MAX(0, chapter_count - ?),
               total_bytes = MAX(0, total_bytes - ?),
               pack_count = MAX(0, COALESCE(pack_count, 0) - ?),
               pack_compressed_bytes = MAX(0, COALESCE(pack_compressed_bytes, 0) - ?),
               pack_raw_bytes = MAX(0, COALESCE(pack_raw_bytes, 0) - ?),
               updated_at = datetime('now')
           WHERE shard_id = ?`
        )
          .bind(
            aggPlain?.cnt || 0,
            aggPlain?.bytes || 0,
            aggPacks?.cnt || 0,
            aggPacks?.comp || 0,
            aggPacks?.raw || 0,
            shardId
          )
          .run()
          .catch(() => {});
      }
    })
  );
}

async function hydrateFromPlainChapterContentsOnly(env: Env, chapters: ChapterRow[]): Promise<void> {
  const byShard = new Map<number, ChapterRow[]>();
  for (const ch of chapters) {
    const sid = Number(ch.content_shard || 0);
    if (sid >= 1 && (!ch.content_md || ch.content_md.length === 0)) {
      const list = byShard.get(sid) || [];
      list.push(ch);
      byShard.set(sid, list);
    }
  }
  if (byShard.size === 0) return;

  await Promise.all(
    Array.from(byShard.entries()).map(async ([shardId, list]) => {
      const shardDb = getShardBinding(env, shardId);
      if (!shardDb) return;
      for (let i = 0; i < list.length; i += 80) {
        const batch = list.slice(i, i + 80);
        const ph = batch.map(() => '?').join(',');
        const res = await shardDb
          .prepare(`SELECT chapter_id, content_md FROM chapter_contents WHERE chapter_id IN (${ph})`)
          .bind(...batch.map((c) => c.id))
          .all<{ chapter_id: string; content_md: string }>()
          .catch(() => ({ results: [] as { chapter_id: string; content_md: string }[] }));
        const map = new Map((res.results || []).map((r) => [r.chapter_id, r.content_md]));
        for (const ch of batch) {
          const text = map.get(ch.id);
          if (typeof text === 'string') ch.content_md = text;
        }
      }
    })
  );
}

/**
 * Hydrates a single chapter's `content_md` from its 10-chapter Gzip BLOB pack first,
 * falling back to legacy `chapter_contents` if not packed yet (or VIP/password isolated).
 */
export async function hydrateChapterContent(env: Env, chapter: ChapterRow | null): Promise<ChapterRow | null> {
  if (!chapter) return null;
  if (chapter.content_md && chapter.content_md.length > 0) return chapter;

  const packIndex50 = computePackIndex(chapter.chapter_number, CHAPTER_PACK_SIZE);

  // 1) Cloudflare R2 50-chapter `.json.gz` pack + private `.md.gz` fallback
  if (env.MEDIA_BUCKET || env.PRIVATE_BUCKET) {
    const r2Pack = env.MEDIA_BUCKET
      ? await env.MEDIA_BUCKET.get(r2PackObjectKey(chapter.story_id, packIndex50)).catch(() => null)
      : null;
    if (r2Pack) {
      try {
        const jsonStr = await gunzipToUtf8(await r2Pack.arrayBuffer());
        const parsed = JSON.parse(jsonStr) as ChapterPackJsonPayload;
        const hit = (parsed.chapters || []).find(
          (item) => item.id === chapter.id || item.n === chapter.chapter_number
        );
        if (hit && typeof hit.md === 'string') {
          chapter.content_md = hit.md;
          return chapter;
        }
      } catch {}
    }

    const r2Priv = await getR2Object(env, r2PrivateChapterKey(chapter.story_id, chapter.id));
    if (r2Priv) {
      try {
        const md = await gunzipToUtf8(await r2Priv.arrayBuffer());
        if (md) {
          chapter.content_md = md;
          return chapter;
        }
      } catch {}
    }
  }

  // 2) Legacy D1 10-chapter or 50-chapter pack fallback
  for (const pSize of [LEGACY_D1_PACK_SIZE, CHAPTER_PACK_SIZE]) {
    const packIndex = computePackIndex(chapter.chapter_number, pSize);
    const rawPs = Number(chapter.pack_shard || 0);
    const packShardId =
      rawPs >= 1 && rawPs < R2_PACK_MARKER ? rawPs : resolvePackShardId(env, chapter.story_id, packIndex);
    if (packShardId >= 1) {
      const packDb = getShardBinding(env, packShardId);
      if (packDb) {
        const packRow = await packDb
          .prepare('SELECT gzip_blob FROM chapter_packs WHERE pack_key = ? LIMIT 1')
          .bind(buildPackKey(chapter.story_id, packIndex))
          .first<{ gzip_blob: ArrayBuffer | Uint8Array }>()
          .catch(() => null);
        if (packRow?.gzip_blob) {
          try {
            const jsonStr = await gunzipToUtf8(packRow.gzip_blob);
            const parsed = JSON.parse(jsonStr) as ChapterPackJsonPayload;
            const hit = (parsed.chapters || []).find(
              (item) => item.id === chapter.id || item.n === chapter.chapter_number
            );
            if (hit && typeof hit.md === 'string') {
              chapter.content_md = hit.md;
              return chapter;
            }
          } catch {}
        }
      }
    }
  }

  const shardId = Number(chapter.content_shard || 0);
  if (shardId >= 1 && shardId < R2_PACK_MARKER) {
    const shardDb = getShardBinding(env, shardId);
    if (shardDb) {
      const row = await shardDb
        .prepare('SELECT content_md FROM chapter_contents WHERE chapter_id = ? LIMIT 1')
        .bind(chapter.id)
        .first<{ content_md: string }>()
        .catch(() => null);
      if (row && typeof row.content_md === 'string') {
        chapter.content_md = row.content_md;
      }
    }
  }
  return chapter;
}

/**
 * Batch-hydrates `content_md` for multiple chapters (reads 50-chapter R2 Gzip packs first,
 * so 50 chapters only require 1 single R2 object read!).
 */
export async function hydrateChaptersContent(env: Env, chapters: ChapterRow[]): Promise<ChapterRow[]> {
  if (!chapters || chapters.length === 0) return chapters;

  let missing = chapters.filter((ch) => !ch.content_md || ch.content_md.length === 0);
  if (missing.length === 0) return chapters;

  // 1) Batch-hydrate from R2 50-chapter `.json.gz` packs
  if (env.MEDIA_BUCKET || env.PRIVATE_BUCKET) {
    const byR2Pack = new Map<string, { storyId: string; pIdx: number; list: ChapterRow[] }>();
    for (const ch of missing) {
      const pIdx = computePackIndex(ch.chapter_number, CHAPTER_PACK_SIZE);
      const r2Key = r2PackObjectKey(ch.story_id, pIdx);
      let grp = byR2Pack.get(r2Key);
      if (!grp) {
        grp = { storyId: ch.story_id, pIdx, list: [] };
        byR2Pack.set(r2Key, grp);
      }
      grp.list.push(ch);
    }

    await Promise.all(
      Array.from(byR2Pack.entries()).map(async ([r2Key, grp]) => {
        const obj = env.MEDIA_BUCKET
          ? await env.MEDIA_BUCKET.get(r2Key).catch(() => null)
          : null;
        if (!obj) return;
        try {
          const jsonStr = await gunzipToUtf8(await obj.arrayBuffer());
          const parsed = JSON.parse(jsonStr) as ChapterPackJsonPayload;
          const byNum = new Map((parsed.chapters || []).map((it) => [it.n, it.md]));
          const byId = new Map((parsed.chapters || []).map((it) => [it.id, it.md]));
          for (const ch of grp.list) {
            const md = byId.get(ch.id) ?? byNum.get(ch.chapter_number);
            if (typeof md === 'string') ch.content_md = md;
          }
        } catch {}
      })
    );

    missing = chapters.filter((ch) => !ch.content_md || ch.content_md.length === 0);
    if (missing.length > 0) {
      await Promise.all(
        missing.map(async (ch) => {
          const priv = await getR2Object(env, r2PrivateChapterKey(ch.story_id, ch.id));
          if (!priv) return;
          try {
            const md = await gunzipToUtf8(await priv.arrayBuffer());
            if (md) ch.content_md = md;
          } catch {}
        })
      );
    }
    missing = chapters.filter((ch) => !ch.content_md || ch.content_md.length === 0);
    if (missing.length === 0) return chapters;
  }

  // 2) Legacy D1 10-chapter pack fallback
  const packsByShard = new Map<number, Map<string, ChapterRow[]>>();
  for (const ch of missing) {
    const pIdx = computePackIndex(ch.chapter_number, LEGACY_D1_PACK_SIZE);
    const rawPs = Number(ch.pack_shard || 0);
    const pSid =
      rawPs >= 1 && rawPs < R2_PACK_MARKER ? rawPs : resolvePackShardId(env, ch.story_id, pIdx);
    if (pSid >= 1) {
      const pKey = buildPackKey(ch.story_id, pIdx);
      let shardMap = packsByShard.get(pSid);
      if (!shardMap) {
        shardMap = new Map();
        packsByShard.set(pSid, shardMap);
      }
      const list = shardMap.get(pKey) || [];
      list.push(ch);
      shardMap.set(pKey, list);
    }
  }

  await Promise.all(
    Array.from(packsByShard.entries()).map(async ([shardId, packMap]) => {
      const shardDb = getShardBinding(env, shardId);
      if (!shardDb) return;
      const keys = Array.from(packMap.keys());
      for (let i = 0; i < keys.length; i += 40) {
        const batchKeys = keys.slice(i, i + 40);
        const ph = batchKeys.map(() => '?').join(',');
        const res = await shardDb
          .prepare(`SELECT pack_key, gzip_blob FROM chapter_packs WHERE pack_key IN (${ph})`)
          .bind(...batchKeys)
          .all<{ pack_key: string; gzip_blob: ArrayBuffer | Uint8Array }>()
          .catch(() => ({ results: [] as { pack_key: string; gzip_blob: ArrayBuffer | Uint8Array }[] }));

        for (const row of res.results || []) {
          if (!row.gzip_blob) continue;
          try {
            const jsonStr = await gunzipToUtf8(row.gzip_blob);
            const parsed = JSON.parse(jsonStr) as ChapterPackJsonPayload;
            const targetChapters = packMap.get(row.pack_key) || [];
            const mdById = new Map((parsed.chapters || []).map((it) => [it.id, it.md]));
            for (const ch of targetChapters) {
              const md = mdById.get(ch.id);
              if (typeof md === 'string') ch.content_md = md;
            }
          } catch {}
        }
      }
    })
  );

  // Fallback for any unpacked / VIP / password chapters still stored in chapter_contents
  const stillMissing = missing.filter((ch) => !ch.content_md || ch.content_md.length === 0);
  if (stillMissing.length > 0) {
    await hydrateFromPlainChapterContentsOnly(env, stillMissing);
  }

  return chapters;
}

/**
 * Compresses & packs up to `maxPacks` (default 35 packs = 350 chapters per click)
 * from either primary `omninovel-db` or plain-text `chapter_contents` into 10-chapter Gzip binary BLOBs,
 * purging redundant uncompressed text automatically.
 */
export async function migrateLegacyChaptersToShards(
  env: Env,
  maxPacks = 35
): Promise<{
  migrated: number;
  packsBuilt: number;
  remaining: number;
  bytesMoved: number;
  compressedBytes: number;
}> {
  const boundIds = listBoundShardIds(env);
  if (boundIds.length === 0) {
    return { migrated: 0, packsBuilt: 0, remaining: 0, bytesMoved: 0, compressedBytes: 0 };
  }
  await ensureCoinSchema(env.DB);
  // Exclusive-original chapters inside the VIP early-access window or
  // coin-locked are not packable and must not count as "remaining" either,
  // otherwise every admin pack run would rebuild their pack forever.
  const guestLockedSql = `(
    s.work_type = 'original' AND COALESCE(s.is_exclusive_original, 0) = 1 AND c.chapter_number > 10 AND (
      (COALESCE(cfg.lock_from_chapter, 0) > 0 AND c.chapter_number >= cfg.lock_from_chapter)
      OR (
        c.published_at > cs.early_access_from
        AND c.published_at > datetime('now', '-' || cs.early_access_days || ' days')
      )
    )
  )`;
  const packableFrom = `FROM chapters c
     JOIN stories s ON s.id = c.story_id
     LEFT JOIN story_coin_config cfg ON cfg.story_id = c.story_id
     JOIN coin_settings cs ON cs.id = 1
     WHERE c.pack_shard = 0
       AND c.is_published = 1
       AND c.is_vip = 0
       AND c.password_hash IS NULL
       AND NOT ${guestLockedSql}`;

  // Find distinct (story_id, pack_index) groups that have public unlocked chapters not yet packed (`pack_shard = 0`)
  const groupsRes = await env.DB.prepare(
    `SELECT c.story_id, CAST((c.chapter_number - 1) / ${CHAPTER_PACK_SIZE} AS INTEGER) AS p_idx
     ${packableFrom}
     GROUP BY c.story_id, p_idx
     ORDER BY c.story_id ASC, p_idx ASC
     LIMIT ?`
  )
    .bind(Math.min(Math.max(maxPacks, 1), 60))
    .all<{ story_id: string; p_idx: number }>();

  const groups = groupsRes.results || [];
  let migrated = 0;
  let packsBuilt = 0;
  let bytesMoved = 0;
  let compressedBytes = 0;

  for (const g of groups) {
    const built = await rebuildChapterPack(env, g.story_id, g.p_idx, {
      purgePlainAfterPack: true,
    });
    if (built.packedChapters > 0) {
      packsBuilt++;
      migrated += built.packedChapters;
      bytesMoved += built.rawBytes;
      compressedBytes += built.compressedBytes;
    }
  }

  // Also offload any private/VIP/draft chapters still sitting on primary DB (`content_shard = 0`)
  if (groups.length === 0) {
    const privRowsRes = await env.DB.prepare(
      `SELECT c.id, c.story_id, c.content_md
       FROM chapters c
       JOIN stories s ON s.id = c.story_id
       LEFT JOIN story_coin_config cfg ON cfg.story_id = c.story_id
       JOIN coin_settings cs ON cs.id = 1
       WHERE c.pack_shard = 0 AND c.content_shard = 0 AND c.content_md != ''
         AND NOT ${guestLockedSql}
       LIMIT 100`
    ).all<{ id: string; story_id: string; content_md: string }>();
    for (const row of privRowsRes.results || []) {
      const targetShard = await pickBestWriteShard(env);
      if (targetShard < 1) break;
      const written = await writeChapterContentToShard(env, {
        shardId: targetShard,
        chapterId: row.id,
        storyId: row.story_id,
        contentMd: row.content_md,
        isNew: true,
      });
      if (written.ok) {
        await env.DB.prepare("UPDATE chapters SET content_md = '', content_shard = ? WHERE id = ?")
          .bind(targetShard, row.id)
          .run();
        migrated++;
        bytesMoved += written.bytes;
      }
    }
  }

  const remRow = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt
     ${packableFrom}`
  )
    .first<{ cnt: number }>()
    .catch(() => ({ cnt: 0 }));

  return {
    migrated,
    packsBuilt,
    remaining: remRow?.cnt || 0,
    bytesMoved,
    compressedBytes,
  };
}

/**
 * Recalculates exact shard chapter counts, 10-chapter Gzip BLOB pack counts, and compression ratios.
 */
export async function getShardingOverview(env: Env): Promise<ShardingOverview> {
  const [unpackedStats, storiesPubAgg, shardRowsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
         COUNT(*) AS total_unpacked,
         COALESCE(SUM(CASE WHEN is_published = 1 THEN 1 ELSE 0 END), 0) AS pub_unpacked,
         COALESCE(SUM(CASE WHEN is_published = 1 AND is_vip = 0 AND password_hash IS NULL THEN 1 ELSE 0 END), 0) AS eligible_unpacked,
         COALESCE(SUM(CASE WHEN content_shard = 0 AND content_md != '' THEN 1 ELSE 0 END), 0) AS legacy_cnt,
         COALESCE(SUM(CASE WHEN content_shard = 0 AND content_md != '' THEN LENGTH(content_md) ELSE 0 END), 0) AS legacy_chars
       FROM chapters
       WHERE pack_shard = 0`
    )
      .first<{
        total_unpacked: number;
        pub_unpacked: number;
        eligible_unpacked: number;
        legacy_cnt: number;
        legacy_chars: number;
      }>()
      .catch(() => ({
        total_unpacked: 0,
        pub_unpacked: 0,
        eligible_unpacked: 0,
        legacy_cnt: 0,
        legacy_chars: 0,
      })),
    env.DB.prepare('SELECT COALESCE(SUM(chapter_count), 0) AS pub_total FROM stories')
      .first<{ pub_total: number }>()
      .catch(() => ({ pub_total: 0 })),
    env.DB.prepare(
      `SELECT shard_id, db_name, chapter_count, total_bytes,
              COALESCE(pack_count, 0) AS pack_count,
              COALESCE(pack_compressed_bytes, 0) AS pack_compressed_bytes,
              COALESCE(pack_raw_bytes, 0) AS pack_raw_bytes,
              max_bytes, is_active
       FROM content_shards ORDER BY shard_id ASC`
    )
      .all<{
        shard_id: number;
        db_name: string;
        chapter_count: number;
        total_bytes: number;
        pack_count: number;
        pack_compressed_bytes: number;
        pack_raw_bytes: number;
        max_bytes: number;
        is_active: number;
      }>()
      .catch(() => ({
        results: [] as {
          shard_id: number;
          db_name: string;
          chapter_count: number;
          total_bytes: number;
          pack_count: number;
          pack_compressed_bytes: number;
          pack_raw_bytes: number;
          max_bytes: number;
          is_active: number;
        }[],
      })),
  ]);

  const metaById = new Map((shardRowsRes.results || []).map((r) => [r.shard_id, r]));
  const shards: ShardStatusItem[] = [];
  let boundShards = 0;
  let plainShardedChapters = 0;
  let plainShardedBytes = 0;
  let totalPacks = 0;
  let totalPackCompressedBytes = 0;
  let totalPackRawBytes = 0;

  for (let i = 1; i <= TOTAL_CONTENT_SHARDS; i++) {
    const bound = Boolean(getShardBinding(env, i));
    if (bound) boundShards++;
    const meta = metaById.get(i);
    const chCount = meta?.chapter_count || 0;
    const tBytes = meta?.total_bytes || 0;
    const pCount = meta?.pack_count || 0;
    const pComp = meta?.pack_compressed_bytes || 0;
    const pRaw = meta?.pack_raw_bytes || 0;
    const maxBytes = meta?.max_bytes || SHARD_SOFT_LIMIT_BYTES;

    plainShardedChapters += chCount;
    plainShardedBytes += tBytes;
    totalPacks += pCount;
    totalPackCompressedBytes += pComp;
    totalPackRawBytes += pRaw;

    const combinedBytes = tBytes + pComp;
    shards.push({
      shard_id: i,
      db_name: meta?.db_name || `omninovel-shard-${i}`,
      bound,
      is_active: meta ? meta.is_active : 1,
      chapter_count: chCount,
      total_bytes: tBytes,
      pack_count: pCount,
      pack_compressed_bytes: pComp,
      pack_raw_bytes: pRaw,
      max_bytes: maxBytes,
      usage_percent: Math.min(100, Math.round((combinedBytes / D1_HARD_LIMIT_BYTES) * 1000) / 10),
    });
  }

  const compressionSavedPercent =
    totalPackRawBytes > 0
      ? Math.max(0, Math.round((1 - totalPackCompressedBytes / totalPackRawBytes) * 1000) / 10)
      : 0;

  const packedChCount = Math.max(0, (storiesPubAgg?.pub_total || 0) - (unpackedStats?.pub_unpacked || 0));

  return {
    totalDatabases: 1 + boundShards,
    boundShards,
    primaryLegacyChapters: unpackedStats?.legacy_cnt || 0,
    primaryLegacyBytes: Math.round((unpackedStats?.legacy_chars || 0) * 1.25),
    unpackedChapters: unpackedStats?.eligible_unpacked || 0,
    shardedChapters: packedChCount + plainShardedChapters,
    shardedBytes: totalPackCompressedBytes + plainShardedBytes,
    totalPacks,
    totalPackCompressedBytes,
    totalPackRawBytes,
    compressionSavedPercent,
    totalCapacityBytes: (1 + boundShards) * D1_HARD_LIMIT_BYTES,
    shards,
  };
}
