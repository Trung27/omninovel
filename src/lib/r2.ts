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
  if (!env.MEDIA_BUCKET) {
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
  await env.MEDIA_BUCKET.put(key, buffer, {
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
  if (!env.MEDIA_BUCKET || !key.startsWith('private-attachments/')) return null;
  return env.MEDIA_BUCKET.get(key);
}

export async function deletePrivateAttachmentFromR2(env: Env, key: string): Promise<void> {
  if (env.MEDIA_BUCKET && key.startsWith('private-attachments/')) {
    await env.MEDIA_BUCKET.delete(key).catch(() => {});
  }
}

export async function serveMediaFromR2(env: Env, key: string): Promise<Response> {
  const cleanKey = key.replace(/^\/+/, '');
  if (
    cleanKey.startsWith('private-chapters/') ||
    cleanKey.startsWith('private-attachments/') ||
    cleanKey.startsWith('private-tts/')
  ) {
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
      cdnUrl: item.key.startsWith('private-chapters/') || item.key.startsWith('private-attachments/') ? null : buildR2CdnUrl(env, item.key),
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
