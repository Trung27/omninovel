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
  const raw = (env?.R2_CDN_URL || DEFAULT_R2_CDN_URL).trim();
  return raw.replace(/\/+$/, '');
}

export function buildR2CdnUrl(
  env: Pick<Env, 'R2_CDN_URL'> | null | undefined,
  key: string,
  version?: string | number | null
): string {
  const cleanKey = key.replace(/^\/+/, '');
  const base = getR2CdnBaseUrl(env);
  if (version !== undefined && version !== null && String(version).length > 0) {
    return `${base}/${cleanKey}?v=${encodeURIComponent(String(version))}`;
  }
  return `${base}/${cleanKey}`;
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

export async function uploadImageToR2(
  env: Env,
  file: File,
  folder: 'covers' | 'avatars' | 'attachments'
): Promise<UploadedMedia> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Chỉ hỗ trợ định dạng ảnh JPG, PNG, WebP, GIF, AVIF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Dung lượng ảnh vượt quá giới hạn 5MB.');
  }

  const ext = file.type.split('/')[1].replace('jpeg', 'jpg');
  const key = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const buffer = await file.arrayBuffer();

  if (env.MEDIA_BUCKET) {
    await env.MEDIA_BUCKET.put(key, buffer, {
      httpMetadata: {
        contentType: file.type,
        cacheControl: 'public, max-age=31536000, s-maxage=31536000, immutable',
      },
    });
    return {
      key,
      url: env.R2_CDN_URL ? buildR2CdnUrl(env, key) : `/media/${key}`,
      contentType: file.type,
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
    url: `data:${file.type};base64,${btoa(binary)}`,
    contentType: file.type,
    size: file.size,
  };
}

export async function serveMediaFromR2(env: Env, key: string): Promise<Response> {
  const cleanKey = key.replace(/^\/+/, '');
  if (cleanKey.startsWith('private-chapters/')) {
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
  { prefix: 'epub/', label: 'Bộ nhớ đệm EPUB' },
  { prefix: 'private-chapters/', label: 'Chương riêng tư / VIP' },
  { prefix: 'avatars/', label: 'Ảnh đại diện' },
  { prefix: 'attachments/', label: 'Tệp đính kèm' },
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

  if (!env.MEDIA_BUCKET) {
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
    let cursor: string | undefined;
    let truncated = false;
    const allSamples: { key: string; size: number; uploadedMs: number; uploaded: string }[] = [];

    for (let page = 0; page < 10; page++) {
      const listed = await env.MEDIA_BUCKET.list({ limit: 1000, cursor });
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
        truncated = false;
        break;
      }
      truncated = true;
      cursor = listed.cursor;
    }

    allSamples.sort((a, b) => b.uploadedMs - a.uploadedMs);
    const recentObjects: R2ObjectSummary[] = allSamples.slice(0, 25).map((item) => ({
      key: item.key,
      size: item.size,
      uploaded: item.uploaded,
      cdnUrl: item.key.startsWith('private-chapters/') ? null : buildR2CdnUrl(env, item.key),
    }));

    return {
      bound: true,
      bucketName: 'omninovel-media',
      cdnUrl,
      freeTierBytes: R2_FREE_TIER_BYTES,
      totalObjects,
      totalBytes,
      usagePercent: Number(((totalBytes / R2_FREE_TIER_BYTES) * 100).toFixed(3)),
      truncated,
      r2PackedChapters,
      dbCoverCount,
      dbEpubCount,
      categories: categories.filter((c) => c.count > 0 || ['packs/', 'toc/', 'covers/', 'epub/'].includes(c.prefix)),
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
  if (!env.MEDIA_BUCKET) return 0;
  let deleted = 0;
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const listed = await env.MEDIA_BUCKET.list({ prefix: 'epub/', limit: 500, cursor });
    const keys = listed.objects.map((o) => o.key);
    if (keys.length > 0) {
      await env.MEDIA_BUCKET.delete(keys);
      deleted += keys.length;
    }
    if (!listed.truncated || !listed.cursor) break;
    cursor = listed.cursor;
  }
  await env.DB.prepare('UPDATE stories SET epub_r2_key = NULL WHERE epub_r2_key IS NOT NULL')
    .run()
    .catch(() => {});
  return deleted;
}
