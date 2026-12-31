import type { Env } from '../types';

export const DEFAULT_R2_CDN_URL = 'https://cdn.thegioimoiomninovel.id.vn';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

export interface UploadedMedia {
  key: string;
  url: string;
  contentType: string;
  size: number;
}

export function getR2CdnBaseUrl(env?: Pick<Env, 'R2_CDN_URL'> | null): string {
  // An explicitly empty R2_CDN_URL means "no CDN" (e.g. staging) and must be
  // respected; only fall back to the production CDN when unset entirely.
  const raw = (env && typeof env.R2_CDN_URL === 'string' ? env.R2_CDN_URL : DEFAULT_R2_CDN_URL).trim();
  return raw.replace(/\/+$/, '');
}

export function buildR2CdnUrl(
  env: Pick<Env, 'R2_CDN_URL'> | null | undefined,
  key: string,
  version?: string | number | null
): string {
  const cleanKey = key.replace(/^\/+/, '');
  const base = getR2CdnBaseUrl(env);
  const path = base ? `${base}/${cleanKey}` : `/media/${cleanKey}`;
  if (version !== undefined && version !== null && String(version).length > 0) {
    return `${path}?v=${encodeURIComponent(String(version))}`;
  }
  return path;
}

export function r2PackObjectKey(storyId: string, packIndex: number): string {
  return `packs/${storyId}/p50-${Math.max(0, Math.floor(packIndex))}.json.gz`;
}

export function r2TocObjectKey(storyId: string): string {
  return `toc/${storyId}.json.gz`;
}

export function r2PrivateChapterKey(storyId: string, chapterId: string): string {
  return `private-chapters/${storyId}/${chapterId}.md.gz`;
}

// --- PRIVATE BUCKET ROUTING (C1) ---
// Private objects used to sit in MEDIA_BUCKET behind the public CDN, so a
// guessed key (chapter ids leaked via the public TOC) was downloadable.
// They now belong in PRIVATE_BUCKET, which has no public domain. Reads fall
// back to the legacy media bucket and migrate-on-read (copy + delete the
// legacy object); writes go to the private bucket and clear any legacy copy
// so stale text can never resurface through the CDN.
export const PRIVATE_R2_PREFIXES = [
  'private-chapters/',
  'private-tts/',
  'private-attachments/',
  'epubs/',
  'epub/',
] as const;

export function isPrivateR2Key(key: string): boolean {
  const cleanKey = String(key || '').replace(/^\/+/, '');
  return PRIVATE_R2_PREFIXES.some((prefix) => cleanKey.startsWith(prefix));
}

/** True when private objects have somewhere to live (private or legacy). */
export function hasPrivateR2Storage(env: Env): boolean {
  return Boolean(env.PRIVATE_BUCKET || env.MEDIA_BUCKET);
}

function bucketForR2Key(env: Env, key: string): R2Bucket | undefined {
  if (isPrivateR2Key(key)) return env.PRIVATE_BUCKET || env.MEDIA_BUCKET;
  return env.MEDIA_BUCKET;
}

/**
 * Copy one legacy private object from MEDIA_BUCKET into PRIVATE_BUCKET and
 * delete the legacy copy. Returns true when the object now lives in the
 * private bucket. No-op (false) without both buckets or when absent.
 */
export async function migratePrivateR2Object(env: Env, key: string): Promise<boolean> {
  if (!env.PRIVATE_BUCKET || !env.MEDIA_BUCKET || !isPrivateR2Key(key)) return false;
  const legacy = await env.MEDIA_BUCKET.get(key).catch(() => null);
  if (!legacy) return false;
  const bytes = await legacy.arrayBuffer();
  const headers = new Headers();
  legacy.writeHttpMetadata(headers);
  await env.PRIVATE_BUCKET.put(key, bytes, {
    httpMetadata: {
      contentType: headers.get('content-type') || undefined,
      contentEncoding: headers.get('content-encoding') || undefined,
      contentLanguage: headers.get('content-language') || undefined,
      cacheControl: 'private, no-store',
    },
    customMetadata: legacy.customMetadata,
  });
  await env.MEDIA_BUCKET.delete(key).catch(() => {});
  return true;
}

/**
 * Read an object from the bucket its key belongs to. Private keys read from
 * PRIVATE_BUCKET first; a legacy copy in MEDIA_BUCKET is migrated on read
 * (full copy, even for range reads) before being served.
 */
export async function getR2Object(
  env: Env,
  key: string,
  options?: R2GetOptions
): Promise<R2ObjectBody | null> {
  if (!isPrivateR2Key(key)) {
    return env.MEDIA_BUCKET ? env.MEDIA_BUCKET.get(key, options).catch(() => null) : null;
  }
  if (env.PRIVATE_BUCKET) {
    const hit = await env.PRIVATE_BUCKET.get(key, options).catch(() => null);
    if (hit) return hit;
    if (env.MEDIA_BUCKET) {
      const legacyHead = await env.MEDIA_BUCKET.head(key).catch(() => null);
      if (legacyHead) {
        const migrated = await migratePrivateR2Object(env, key).catch(() => false);
        if (migrated) return env.PRIVATE_BUCKET.get(key, options).catch(() => null);
        // Migration failed: serve the legacy copy through the authorized
        // route rather than breaking the reader; cron retries the move.
        return env.MEDIA_BUCKET.get(key, options).catch(() => null);
      }
    }
    return null;
  }
  return env.MEDIA_BUCKET ? env.MEDIA_BUCKET.get(key, options).catch(() => null) : null;
}

/** Head variant of getR2Object; migrates a legacy-only object on sight. */
export async function headR2Object(env: Env, key: string): Promise<R2Object | null> {
  if (!isPrivateR2Key(key)) {
    return env.MEDIA_BUCKET ? env.MEDIA_BUCKET.head(key).catch(() => null) : null;
  }
  if (env.PRIVATE_BUCKET) {
    const hit = await env.PRIVATE_BUCKET.head(key).catch(() => null);
    if (hit) return hit;
    if (env.MEDIA_BUCKET) {
      const legacyHead = await env.MEDIA_BUCKET.head(key).catch(() => null);
      if (legacyHead) {
        await migratePrivateR2Object(env, key).catch(() => false);
        return (await env.PRIVATE_BUCKET.head(key).catch(() => null)) || legacyHead;
      }
    }
    return null;
  }
  return env.MEDIA_BUCKET ? env.MEDIA_BUCKET.head(key).catch(() => null) : null;
}

/**
 * Write an object to the bucket its key belongs to. A private write also
 * deletes any legacy copy in MEDIA_BUCKET so the old version cannot keep
 * being served from the public CDN.
 */
export async function putR2Object(
  env: Env,
  key: string,
  value: Parameters<R2Bucket['put']>[1],
  options?: R2PutOptions
): Promise<R2Object | null> {
  const bucket = bucketForR2Key(env, key);
  if (!bucket) return null;
  const stored = await bucket.put(key, value, options);
  if (isPrivateR2Key(key) && env.PRIVATE_BUCKET && env.MEDIA_BUCKET) {
    await env.MEDIA_BUCKET.delete(key).catch(() => {});
  }
  return stored;
}

/** Delete keys from every bucket they could live in (private: both). */
export async function deleteR2Object(env: Env, keyOrKeys: string | string[]): Promise<void> {
  const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
  const privateKeys = keys.filter((k) => isPrivateR2Key(k));
  const publicKeys = keys.filter((k) => !isPrivateR2Key(k));
  const jobs: Promise<unknown>[] = [];
  if (publicKeys.length && env.MEDIA_BUCKET) jobs.push(env.MEDIA_BUCKET.delete(publicKeys));
  if (privateKeys.length) {
    if (env.PRIVATE_BUCKET) jobs.push(env.PRIVATE_BUCKET.delete(privateKeys));
    if (env.MEDIA_BUCKET) jobs.push(env.MEDIA_BUCKET.delete(privateKeys));
  }
  await Promise.all(jobs.map((j) => j.catch(() => {})));
}

/**
 * Cron batch: move up to `limit` legacy private objects from MEDIA_BUCKET
 * into PRIVATE_BUCKET (copy + delete legacy). Self-terminates when the
 * legacy prefixes are empty; safe to run every cron tick.
 */
export async function migratePrivateR2Batch(
  env: Env,
  limit = 200
): Promise<{ moved: number; failed: number; remaining: boolean }> {
  if (!env.PRIVATE_BUCKET || !env.MEDIA_BUCKET) return { moved: 0, failed: 0, remaining: false };
  const cap = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
  let moved = 0;
  let failed = 0;
  let remaining = false;
  for (const prefix of PRIVATE_R2_PREFIXES) {
    if (moved + failed >= cap) {
      remaining = true;
      break;
    }
    const listed = await env.MEDIA_BUCKET.list({
      prefix,
      limit: cap - moved - failed,
    }).catch(() => null);
    if (!listed) continue;
    if (listed.truncated) remaining = true;
    const keys = (listed.objects || []).map((o) => o.key);
    for (let i = 0; i < keys.length; i += 10) {
      const results = await Promise.all(
        keys.slice(i, i + 10).map((key) => migratePrivateR2Object(env, key).catch(() => false))
      );
      for (const ok of results) {
        if (ok) moved++;
        else failed++;
      }
    }
  }
  if (failed > 0) remaining = true;
  return { moved, failed, remaining };
}

export function detectImageType(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return 'image/png';
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) return 'image/webp';
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(String.fromCharCode(...bytes.slice(0, 6)))) {
    return 'image/gif';
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp') {
    const brand = String.fromCharCode(...bytes.slice(8, 12));
    if (['avif', 'avis', 'mif1', 'mif2'].includes(brand)) return 'image/avif';
  }
  return null;
}

export async function uploadImageToR2(
  env: Env,
  file: File,
  folder: 'covers' | 'avatars' | 'attachments' | 'chapter-images'
): Promise<UploadedMedia> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Chỉ hỗ trợ định dạng ảnh JPG, PNG, WebP, GIF, AVIF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Dung lượng ảnh vượt quá giới hạn 5MB.');
  }

  const buffer = await file.arrayBuffer();
  const detectedType = detectImageType(new Uint8Array(buffer));
  if (!detectedType || detectedType !== file.type) {
    throw new Error('Tệp ảnh không hợp lệ hoặc định dạng thực không khớp phần mở rộng.');
  }
  const ext = detectedType.split('/')[1].replace('jpeg', 'jpg');
  const key = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  if (env.MEDIA_BUCKET) {
    await env.MEDIA_BUCKET.put(key, buffer, {
      httpMetadata: {
        contentType: detectedType,
        cacheControl: 'public, max-age=31536000, s-maxage=31536000, immutable',
      },
    });
    return {
      key,
      url: env.R2_CDN_URL ? buildR2CdnUrl(env, key) : `/media/${key}`,
      contentType: detectedType,
      size: file.size,
    };
  }

  // Fallback when R2 is temporarily disabled: store compact covers (< 350KB) as data URL
  if (file.size > 350 * 1024) {
    throw new Error('R2 đang tạm tắt — vui lòng chọn ảnh dưới 350KB hoặc kích hoạt Cloudflare R2.');
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return {
    key: '',
    url: `data:${detectedType};base64,${btoa(binary)}`,
    contentType: detectedType,
    size: file.size,
  };
}

export async function uploadPrivateAttachmentToR2(
  env: Env,
  file: File,
  ownerId: string
): Promise<{ key: string; name: string; type: string; size: number }> {
  if (!hasPrivateR2Storage(env)) {
    throw new Error('Kho đính kèm riêng tư chưa được bật; vui lòng gửi báo lỗi không kèm ảnh.');
  }
  if (file.size > 3 * 1024 * 1024) throw new Error('Ảnh chụp lỗi tối đa 3MB.');
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Ảnh chụp lỗi chỉ hỗ trợ JPG, PNG, WebP, GIF hoặc AVIF.');
  }
  const buffer = await file.arrayBuffer();
  const detectedType = detectImageType(new Uint8Array(buffer));
  if (!detectedType || detectedType !== file.type) {
    throw new Error('Tệp ảnh chụp lỗi không hợp lệ.');
  }
  const ext = detectedType.split('/')[1].replace('jpeg', 'jpg');
  const safeOwner = ownerId.replace(/[^a-z0-9_-]/gi, '').slice(0, 60) || 'guest';
  const key = `private-attachments/feedback/${safeOwner}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  await putR2Object(env, key, buffer, {
    httpMetadata: { contentType: detectedType, cacheControl: 'private, no-store' },
  });
  return {
    key,
    name: file.name.replace(/[\r\n\0]/g, '').slice(0, 160) || `screenshot.${ext}`,
    type: detectedType,
    size: file.size,
  };
}

export async function getPrivateAttachmentFromR2(
  env: Env,
  key: string
): Promise<R2ObjectBody | null> {
  if (!key.startsWith('private-attachments/')) return null;
  return getR2Object(env, key);
}

export async function deletePrivateAttachmentFromR2(env: Env, key: string): Promise<void> {
  if (key.startsWith('private-attachments/')) {
    await deleteR2Object(env, key);
  }
}

export async function serveMediaFromR2(env: Env, key: string): Promise<Response> {
  const cleanKey = key.replace(/^\/+/, '');
  if (isPrivateR2Key(cleanKey)) {
    return new Response('Forbidden', { status: 403 });
  }
  if (env.R2_CDN_URL) {
    return Response.redirect(buildR2CdnUrl(env, cleanKey), 301);
  }
  if (!env.MEDIA_BUCKET) {
    return new Response('R2 storage is not enabled', { status: 404 });
  }
  const object = await env.MEDIA_BUCKET.get(cleanKey);
  if (!object) {
    return new Response('Media not found', { status: 404 });
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  if (!headers.has('cache-control')) {
    headers.set('cache-control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  }
  return new Response(object.body, { headers });
}

export interface R2CategoryBucket {
  prefix: string;
  label: string;
  count: number;
  bytes: number;
}

export interface R2ObjectSummary {
  key: string;
  size: number;
  uploaded: string;
  cdnUrl: string | null;
}

export interface R2BucketOverview {
  bound: boolean;
  bucketName: string;
  cdnUrl: string;
  freeTierBytes: number;
  totalObjects: number;
  totalBytes: number;
  usagePercent: number;
  truncated: boolean;
  r2PackedChapters: number;
  dbCoverCount: number;
  dbEpubCount: number;
  categories: R2CategoryBucket[];
  recentObjects: R2ObjectSummary[];
  error?: string;
}

const R2_FREE_TIER_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB / tháng miễn phí

const R2_PREFIX_DEFS: { prefix: string; label: string }[] = [
  { prefix: 'packs/', label: 'Gói 50 chương (.json.gz)' },
  { prefix: 'toc/', label: 'Mục lục truyện (.json.gz)' },
  { prefix: 'covers/', label: 'Ảnh bìa truyện' },
  { prefix: 'epubs/', label: 'Bộ nhớ đệm EPUB (riêng tư)' },
  { prefix: 'epub/', label: 'Bộ nhớ đệm EPUB cũ' },
  { prefix: 'private-chapters/', label: 'Chương riêng tư / VIP' },
  { prefix: 'private-tts/', label: 'Audio TTS riêng tư' },
  { prefix: 'avatars/', label: 'Ảnh đại diện' },
  { prefix: 'attachments/', label: 'Tệp đính kèm' },
  { prefix: 'private-attachments/', label: 'Ảnh báo lỗi riêng tư' },
  { prefix: 'chapter-images/', label: 'Ảnh trong chương' },
];

export async function getR2Overview(env: Env): Promise<R2BucketOverview> {
  const cdnUrl = getR2CdnBaseUrl(env);
  const categories: R2CategoryBucket[] = [
    ...R2_PREFIX_DEFS.map((d) => ({ prefix: d.prefix, label: d.label, count: 0, bytes: 0 })),
    { prefix: 'other', label: 'Tệp khác', count: 0, bytes: 0 },
  ];

  const [dbStats] = await Promise.all([
    env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM chapters WHERE pack_shard = 100) AS r2_ch,
        (SELECT COUNT(*) FROM stories WHERE cover_r2_key IS NOT NULL AND cover_r2_key != '') AS cover_cnt,
        (SELECT COUNT(*) FROM stories WHERE epub_r2_key IS NOT NULL AND epub_r2_key != '') AS epub_cnt`
    )
      .first<{ r2_ch: number; cover_cnt: number; epub_cnt: number }>()
      .catch(() => null),
  ]);

  const r2PackedChapters = dbStats?.r2_ch || 0;
  const dbCoverCount = dbStats?.cover_cnt || 0;
  const dbEpubCount = dbStats?.epub_cnt || 0;

  if (!env.MEDIA_BUCKET && !env.PRIVATE_BUCKET) {
    return {
      bound: false,
      bucketName: 'omninovel-media',
      cdnUrl,
      freeTierBytes: R2_FREE_TIER_BYTES,
      totalObjects: 0,
      totalBytes: 0,
      usagePercent: 0,
      truncated: false,
      r2PackedChapters,
      dbCoverCount,
      dbEpubCount,
      categories,
      recentObjects: [],
    };
  }

  try {
    let totalObjects = 0;
    let totalBytes = 0;
    let truncated = false;
    const allSamples: { key: string; size: number; uploadedMs: number; uploaded: string }[] = [];
    const buckets = [env.MEDIA_BUCKET, env.PRIVATE_BUCKET].filter(
      (b): b is R2Bucket => Boolean(b)
    );

    for (const bucket of buckets) {
     let cursor: string | undefined;
     for (let page = 0; page < 10; page++) {
      const listed = await bucket.list({ limit: 1000, cursor });
      for (const obj of listed.objects) {
        totalObjects++;
        totalBytes += obj.size || 0;
        const cat = categories.find((c) => c.prefix !== 'other' && obj.key.startsWith(c.prefix)) || categories[categories.length - 1];
        cat.count++;
        cat.bytes += obj.size || 0;

        const upDate = obj.uploaded ? new Date(obj.uploaded) : null;
        allSamples.push({
          key: obj.key,
          size: obj.size || 0,
          uploadedMs: upDate ? upDate.getTime() : 0,
          uploaded: upDate ? upDate.toISOString().slice(0, 19).replace('T', ' ') : '',
        });
      }
      if (!listed.truncated || !listed.cursor) {
        break;
      }
      truncated = true;
      cursor = listed.cursor;
     }
    }

    allSamples.sort((a, b) => b.uploadedMs - a.uploadedMs);
    const recentObjects: R2ObjectSummary[] = allSamples.slice(0, 25).map((item) => ({
      key: item.key,
      size: item.size,
      uploaded: item.uploaded,
      cdnUrl: isPrivateR2Key(item.key) ? null : buildR2CdnUrl(env, item.key),
    }));

    return {
      bound: true,
      bucketName: env.PRIVATE_BUCKET ? 'omninovel-media + omninovel-private' : 'omninovel-media',
      cdnUrl,
      freeTierBytes: R2_FREE_TIER_BYTES,
      totalObjects,
      totalBytes,
      usagePercent: Number(((totalBytes / R2_FREE_TIER_BYTES) * 100).toFixed(3)),
      truncated,
      r2PackedChapters,
      dbCoverCount,
      dbEpubCount,
      categories: categories.filter((c) => c.count > 0 || ['packs/', 'toc/', 'covers/', 'epubs/'].includes(c.prefix)),
      recentObjects,
    };
  } catch (err) {
    return {
      bound: true,
      bucketName: 'omninovel-media',
      cdnUrl,
      freeTierBytes: R2_FREE_TIER_BYTES,
      totalObjects: 0,
      totalBytes: 0,
      usagePercent: 0,
      truncated: false,
      r2PackedChapters,
      dbCoverCount,
      dbEpubCount,
      categories,
      recentObjects: [],
      error: err instanceof Error ? err.message : 'Không thể đọc danh sách tệp trên R2.',
    };
  }
}

export async function purgeR2EpubCache(env: Env): Promise<number> {
  const buckets = [env.PRIVATE_BUCKET, env.MEDIA_BUCKET].filter(
    (b): b is R2Bucket => Boolean(b)
  );
  if (buckets.length === 0) return 0;
  let deleted = 0;
  for (const bucket of buckets) {
    for (const prefix of ['epubs/', 'epub/']) {
      let cursor: string | undefined;
      for (let page = 0; page < 10; page++) {
        const listed = await bucket.list({ prefix, limit: 500, cursor });
        const keys = listed.objects.map((o) => o.key);
        if (keys.length > 0) {
          await bucket.delete(keys);
          deleted += keys.length;
        }
        if (!listed.truncated || !listed.cursor) break;
        cursor = listed.cursor;
      }
    }
  }
  await env.DB.prepare('UPDATE stories SET epub_r2_key = NULL WHERE epub_r2_key IS NOT NULL')
    .run()
    .catch(() => {});
  return deleted;
}
