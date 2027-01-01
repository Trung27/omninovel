import type { ChapterRow, Env, SessionUser, StoryRow } from '../types';
import { isAdminRole } from './auth';
import { buildEpub3Binary } from './epub';
import { canEditStory } from './social-service';
import { hydrateChaptersContent } from './shard-service';
import { isD1OverloadError, schemaSentinelExists } from './d1-resilience';

export const SITE_ORIGIN = 'https://thegioimoiomninovel.id.vn';
export const SITEMAP_PAGE_SIZE = 1000;
export const EPUB_MAX_CHAPTERS = 200;
export const EPUB_MAX_SOURCE_CHARS = 4_000_000;

const ensuredDbs = new WeakSet<object>();

export async function ensureDot6Schema(db: D1Database): Promise<void> {
  if (ensuredDbs.has(db as unknown as object)) return;
  const sentinel = await schemaSentinelExists(db, ['fts_resync_state', 'story_slug_history']);
  if (sentinel === true) { ensuredDbs.add(db as unknown as object); return; }
  if (sentinel === null) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS story_slug_history (old_slug TEXT PRIMARY KEY, story_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS personalization_settings (user_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, signals_cleared_at TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS personalization_hidden (user_id TEXT NOT NULL, story_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, story_id))`,
    `CREATE TABLE IF NOT EXISTS push_subscriptions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, user_agent TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), last_seen_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS epub_download_audit (id TEXT PRIMARY KEY, user_id TEXT, actor_key TEXT NOT NULL DEFAULT '', story_id TEXT NOT NULL, from_chapter INTEGER NOT NULL, to_chapter INTEGER NOT NULL, chapter_count INTEGER NOT NULL, byte_size INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS ab_events (id TEXT PRIMARY KEY, user_id TEXT, anon_id TEXT NOT NULL DEFAULT '', experiment TEXT NOT NULL, variant TEXT NOT NULL, event TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS fts_resync_state (id INTEGER PRIMARY KEY CHECK (id = 1), cursor_story_id TEXT NOT NULL DEFAULT '', processed_count INTEGER NOT NULL DEFAULT 0, last_run_at TEXT, last_error TEXT NOT NULL DEFAULT '')`,
    `INSERT OR IGNORE INTO fts_resync_state (id) VALUES (1)`,
    `CREATE INDEX IF NOT EXISTS idx_stories_public_updated ON stories(is_published, last_chapter_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_chapters_public_access_number ON chapters(story_id, is_published, is_vip, chapter_number)`,
    `CREATE INDEX IF NOT EXISTS idx_reading_history_user_updated ON reading_history(user_id, updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_story_tags_tag_story ON story_tags(tag_id, story_id)`,
  ];
  for (const sql of statements) {
    try { await db.prepare(sql).run(); } catch { /* canonical migration is source of truth */ }
  }
  ensuredDbs.add(db as unknown as object);
}

export function siteOrigin(env?: Env): string {
  const raw = String(env?.APP_URL || SITE_ORIGIN).trim().replace(/\/+$/, '');
  return /^https:\/\//.test(raw) ? raw : SITE_ORIGIN;
}

export function isNoIndexSite(env?: Env): boolean {
  const flag = String(env?.NOINDEX_SITE || '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(flag)) return true;
  if (['0', 'false', 'no', 'off'].includes(flag)) return false;
  const appEnv = String(env?.APP_ENV || '').trim().toLowerCase();
  return ['staging', 'preview', 'development', 'dev', 'test'].includes(appEnv);
}

export function canonicalUrl(env: Env | undefined, pathOrUrl: string): string {
  const origin = siteOrigin(env);
  if (pathOrUrl === SITE_ORIGIN || pathOrUrl.startsWith(`${SITE_ORIGIN}/`)) {
    return `${origin}${pathOrUrl.slice(SITE_ORIGIN.length) || '/'}`;
  }
  return absoluteUrl(env, pathOrUrl);
}

export function applySeoEnvironmentToHtml(html: string, env?: Env): string {
  const origin = siteOrigin(env);
  const headEnd = html.indexOf('</head>');
  if (headEnd < 0) return html;
  let head = html.slice(0, headEnd);
  const rest = html.slice(headEnd);
  if (origin !== SITE_ORIGIN) head = head.split(SITE_ORIGIN).join(origin);
  if (isNoIndexSite(env)) {
    if (/<meta name="robots" content="[^"]*"\s*\/?>/.test(head)) {
      head = head.replace(/<meta name="robots" content="[^"]*"\s*\/?>/, '<meta name="robots" content="noindex,nofollow" />');
    } else {
      head = head.replace(/<title>/, '<meta name="robots" content="noindex,nofollow" /><title>');
    }
  }
  return head + rest;
}

export function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function cleanSeoText(value: unknown, max = 320): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function absoluteUrl(env: Env | undefined, path: string): string {
  if (/^https:\/\//i.test(path)) return path;
  return `${siteOrigin(env)}${path.startsWith('/') ? path : `/${path}`}`;
}

export function breadcrumbJsonLd(env: Env | undefined, items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(env, item.path),
    })),
  };
}

export function storyJsonLd(env: Env | undefined, story: StoryRow, tags: Array<{ name: string }> = []) {
  const url = absoluteUrl(env, `/story/${story.slug}`);
  const lockedOrDraft = !story.is_published;
  return {
    '@context': 'https://schema.org',
    '@type': 'Book',
    '@id': `${url}#book`,
    name: story.title,
    url,
    description: lockedOrDraft ? undefined : cleanSeoText(story.seo_description || story.summary),
    image: story.cover_url || undefined,
    inLanguage: story.language || 'vi',
    author: {
      '@type': 'Person',
      name: story.original_author || story.author_name || 'Ẩn danh',
    },
    contributor: story.author_name
      ? { '@type': 'Person', name: story.author_name, url: story.author_username ? absoluteUrl(env, `/u/${story.author_username}`) : undefined }
      : undefined,
    genre: [...new Set([story.category_name, ...tags.map((t) => t.name)].filter(Boolean) as string[])],
    numberOfPages: undefined,
    isAccessibleForFree: true,
    aggregateRating:
      Number(story.review_count || 0) > 0 && Number(story.rating_avg || 0) > 0
        ? {
            '@type': 'AggregateRating',
            ratingValue: Number(story.rating_avg),
            reviewCount: Number(story.review_count),
            bestRating: 5,
            worstRating: 1,
          }
        : undefined,
  };
}

export function chapterJsonLd(
  env: Env | undefined,
  story: StoryRow,
  chapter: ChapterRow,
  options: { locked: boolean }
) {
  const url = absoluteUrl(env, `/story/${story.slug}/chapter/${chapter.chapter_number}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'Chapter',
    '@id': `${url}#chapter`,
    name: chapter.title ? `Chương ${chapter.chapter_number}: ${chapter.title}` : `Chương ${chapter.chapter_number}`,
    url,
    position: chapter.chapter_number,
    inLanguage: story.language || 'vi',
    isPartOf: {
      '@type': 'Book',
      '@id': `${absoluteUrl(env, `/story/${story.slug}`)}#book`,
      name: story.title,
      url: absoluteUrl(env, `/story/${story.slug}`),
    },
    // Never embed chapter body/summary for locked, password, VIP, draft or age-gated chapters.
    description: options.locked ? undefined : cleanSeoText(story.seo_description || story.summary, 220),
    isAccessibleForFree: !options.locked,
  };
}

export function itemListJsonLd(env: Env | undefined, name: string, stories: StoryRow[], path = '/') {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    url: absoluteUrl(env, path),
    itemListElement: stories.slice(0, 20).map((story, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: absoluteUrl(env, `/story/${story.slug}`),
      name: story.title,
    })),
  };
}

export function isPrivatePath(path: string): boolean {
  return /^\/(admin|settings|studio|convert-studio|library|notifications|profile|auth|feedback\/tickets|api\/)/.test(path);
}

export function shouldNoIndexPath(path: string, search = ''): boolean {
  if (isPrivatePath(path)) return true;
  if (path === '/browse') {
    const params = new URLSearchParams(search);
    // Thin/filtered search pages should not compete with canonical browse/category pages.
    return Boolean(params.get('q') || params.get('keyword') || params.get('tag') || Number(params.get('page') || 1) > 1);
  }
  return false;
}

export function publicCacheHeaders(maxAge = 30, sharedMaxAge = 180): HeadersInit {
  return {
    'Cache-Control': `public, max-age=${maxAge}, s-maxage=${sharedMaxAge}, stale-while-revalidate=300`,
  };
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function etagForBody(body: string): Promise<string> {
  return `"${(await sha256Hex(body)).slice(0, 32)}"`;
}

export function ifNoneMatchMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(',').map((v) => v.trim()).some((v) => v === '*' || v === etag || v === `W/${etag}`);
}

export interface SitemapEntry { loc: string; lastmod?: string | null; changefreq?: string; priority?: string }

export function sitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const lastmod = entry.lastmod ? `<lastmod>${escapeXml(String(entry.lastmod).replace(' ', 'T').replace(/Z?$/, 'Z'))}</lastmod>` : '';
    const changefreq = entry.changefreq ? `<changefreq>${escapeXml(entry.changefreq)}</changefreq>` : '';
    const priority = entry.priority ? `<priority>${escapeXml(entry.priority)}</priority>` : '';
    return `<url><loc>${escapeXml(entry.loc)}</loc>${lastmod}${changefreq}${priority}</url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}

export function sitemapIndexXml(entries: Array<{ loc: string; lastmod?: string | null }>): string {
  const items = entries.map((entry) => `<sitemap><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${escapeXml(String(entry.lastmod).replace(' ', 'T').replace(/Z?$/, 'Z'))}</lastmod>` : ''}</sitemap>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>`;
}

export function robotsTxt(env?: Env): string {
  if (isNoIndexSite(env)) {
    return ['User-agent: *', 'Disallow: /', ''].join('\n');
  }
  const origin = siteOrigin(env);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /settings',
    'Disallow: /studio',
    'Disallow: /convert-studio',
    'Disallow: /library',
    'Disallow: /notifications',
    'Disallow: /profile',
    'Disallow: /auth',
    'Disallow: /feedback/tickets',
    'Disallow: /api/',
    'Disallow: /browse?*q=',
    'Disallow: /browse?*keyword=',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

const PUBLIC_STORY_WHERE = `s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL AND (s.scheduled_publish_at IS NULL OR s.scheduled_publish_at <= datetime('now'))`;
// F2 (audit 2026-12-31): a guest-locked chapter (coin lock or VIP
// early-access window on an exclusive original) answers 402 + noindex,
// so it must never be advertised in the sitemap. Mirrors
// evaluateChapterAccess in coin-service: exclusive original only,
// lock_from_chapter, and published_at after the early-access epoch and
// inside the last early_access_days. Requires the cfg/cs joins below.
const GUEST_LOCKED_CHAPTER_SQL = `(s.work_type = 'original' AND COALESCE(s.is_exclusive_original, 0) = 1 AND c.chapter_number > 10 AND ((COALESCE(cfg.lock_from_chapter, 0) > 0 AND c.chapter_number >= cfg.lock_from_chapter) OR (cs.id IS NOT NULL AND c.published_at > cs.early_access_from AND c.published_at > datetime('now', '-' || cs.early_access_days || ' days'))))`;
const PUBLIC_CHAPTER_FROM = `FROM chapters c JOIN stories s ON s.id = c.story_id LEFT JOIN story_coin_config cfg ON cfg.story_id = c.story_id LEFT JOIN coin_settings cs ON cs.id = 1`;
const PUBLIC_CHAPTER_WHERE = `c.is_published = 1 AND COALESCE(c.moderation_status, 'visible') = 'visible' AND c.deleted_at IS NULL AND (c.scheduled_publish_at IS NULL OR c.scheduled_publish_at <= datetime('now')) AND COALESCE(c.is_vip, 0) = 0 AND (c.password_hash IS NULL OR c.password_hash = '') AND NOT ${GUEST_LOCKED_CHAPTER_SQL}`;

// The sitemap joins reference coin tables/column from migrations
// 0030/0032; on a partially migrated DB create the minimal shape so
// the query degrades to "nothing coin-locked" instead of failing.
const sitemapCoinReadyDbs = new WeakSet<object>();
async function ensureSitemapCoinSchema(db: D1Database): Promise<void> {
  if (sitemapCoinReadyDbs.has(db as unknown as object)) return;
  const statements = [
    `ALTER TABLE stories ADD COLUMN is_exclusive_original INTEGER NOT NULL DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS story_coin_config (story_id TEXT PRIMARY KEY, lock_from_chapter INTEGER NOT NULL DEFAULT 0, price_coins INTEGER NOT NULL DEFAULT 3, updated_by TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS coin_settings (id INTEGER PRIMARY KEY CHECK (id = 1), author_share_percent INTEGER NOT NULL DEFAULT 60, vip_pool_share_percent INTEGER NOT NULL DEFAULT 50, default_price_coins INTEGER NOT NULL DEFAULT 3, early_access_days INTEGER NOT NULL DEFAULT 3, early_access_from TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `INSERT OR IGNORE INTO coin_settings (id, early_access_from) VALUES (1, datetime('now'))`,
  ];
  for (const sql of statements) {
    try { await db.prepare(sql).run(); } catch { /* already migrated */ }
  }
  sitemapCoinReadyDbs.add(db as unknown as object);
}

async function countRows(db: D1Database, sql: string): Promise<number> {
  const row = await db.prepare(sql).first<{ cnt: number }>().catch(() => null);
  return Number(row?.cnt || 0);
}

export async function buildSitemapIndex(env: Env): Promise<string> {
  if (isNoIndexSite(env)) return sitemapIndexXml([]);
  await ensureDot6Schema(env.DB);
  await ensureSitemapCoinSchema(env.DB);
  const origin = siteOrigin(env);
  const [stories, chapters, categories, tags] = await Promise.all([
    countRows(env.DB, `SELECT COUNT(*) AS cnt FROM stories s WHERE ${PUBLIC_STORY_WHERE}`),
    countRows(env.DB, `SELECT COUNT(*) AS cnt ${PUBLIC_CHAPTER_FROM} WHERE ${PUBLIC_STORY_WHERE} AND ${PUBLIC_CHAPTER_WHERE} AND s.rating IN ('G','T')`),
    countRows(env.DB, `SELECT COUNT(*) AS cnt FROM categories`),
    countRows(env.DB, `SELECT COUNT(*) AS cnt FROM tags WHERE canonical_tag_id IS NULL AND usage_count > 0`),
  ]);
  const entries: Array<{ loc: string }> = [{ loc: `${origin}/sitemaps/static.xml` }];
  const addSegments = (kind: string, total: number) => {
    const pages = Math.max(1, Math.ceil(total / SITEMAP_PAGE_SIZE));
    for (let page = 1; page <= pages; page++) entries.push({ loc: `${origin}/sitemaps/${kind}-${page}.xml` });
  };
  addSegments('stories', stories);
  addSegments('chapters', chapters);
  addSegments('categories', categories);
  addSegments('tags', tags);
  return sitemapIndexXml(entries);
}

export async function buildSitemapSegment(env: Env, kind: string, page: number): Promise<string | null> {
  if (isNoIndexSite(env)) return sitemapXml([]);
  await ensureDot6Schema(env.DB);
  const origin = siteOrigin(env);
  const safePage = Math.max(1, Math.floor(page || 1));
  const offset = (safePage - 1) * SITEMAP_PAGE_SIZE;
  if (kind === 'static') {
    return sitemapXml([
      { loc: `${origin}/`, changefreq: 'hourly', priority: '1.0' },
      { loc: `${origin}/browse`, changefreq: 'hourly', priority: '0.9' },
      { loc: `${origin}/ranking`, changefreq: 'hourly', priority: '0.8' },
      { loc: `${origin}/collections`, changefreq: 'daily', priority: '0.7' },
      { loc: `${origin}/requests`, changefreq: 'daily', priority: '0.6' },
      { loc: `${origin}/news`, changefreq: 'daily', priority: '0.6' },
      { loc: `${origin}/truyen-goc`, changefreq: 'daily', priority: '0.8' },
      { loc: `${origin}/vip`, changefreq: 'weekly', priority: '0.7' },
      { loc: `${origin}/terms`, changefreq: 'monthly', priority: '0.3' },
      { loc: `${origin}/privacy`, changefreq: 'monthly', priority: '0.3' },
      { loc: `${origin}/ban-quyen`, changefreq: 'monthly', priority: '0.3' },
      { loc: `${origin}/lien-he`, changefreq: 'monthly', priority: '0.3' },
    ]);
  }
  if (kind === 'stories') {
    const res = await env.DB.prepare(
      `SELECT slug, COALESCE(last_chapter_at, updated_at) AS lastmod FROM stories s
       WHERE ${PUBLIC_STORY_WHERE} ORDER BY last_chapter_at DESC, id ASC LIMIT ? OFFSET ?`
    ).bind(SITEMAP_PAGE_SIZE, offset).all<{ slug: string; lastmod: string }>().catch(() => ({ results: [] }));
    return sitemapXml((res.results || []).map((r) => ({ loc: `${origin}/story/${r.slug}`, lastmod: r.lastmod, changefreq: 'daily', priority: '0.8' })));
  }
  if (kind === 'chapters') {
    await ensureSitemapCoinSchema(env.DB);
    const res = await env.DB.prepare(
      `SELECT s.slug, c.chapter_number, COALESCE(c.updated_at, c.published_at) AS lastmod
       ${PUBLIC_CHAPTER_FROM}
       WHERE ${PUBLIC_STORY_WHERE} AND ${PUBLIC_CHAPTER_WHERE} AND s.rating IN ('G','T')
       ORDER BY c.published_at DESC, c.id ASC LIMIT ? OFFSET ?`
    ).bind(SITEMAP_PAGE_SIZE, offset).all<{ slug: string; chapter_number: number; lastmod: string }>().catch(() => ({ results: [] }));
    return sitemapXml((res.results || []).map((r) => ({ loc: `${origin}/story/${r.slug}/chapter/${r.chapter_number}`, lastmod: r.lastmod, changefreq: 'weekly', priority: '0.6' })));
  }
  if (kind === 'categories') {
    const res = await env.DB.prepare(`SELECT slug FROM categories ORDER BY sort_order ASC, name ASC LIMIT ? OFFSET ?`)
      .bind(SITEMAP_PAGE_SIZE, offset).all<{ slug: string }>().catch(() => ({ results: [] }));
    return sitemapXml((res.results || []).map((r) => ({ loc: `${origin}/browse?category=${encodeURIComponent(r.slug)}`, changefreq: 'daily', priority: '0.7' })));
  }
  if (kind === 'tags') {
    const res = await env.DB.prepare(`SELECT slug FROM tags WHERE canonical_tag_id IS NULL AND usage_count > 0 ORDER BY usage_count DESC, name ASC LIMIT ? OFFSET ?`)
      .bind(SITEMAP_PAGE_SIZE, offset).all<{ slug: string }>().catch(() => ({ results: [] }));
    return sitemapXml((res.results || []).map((r) => ({ loc: `${origin}/browse?tag=${encodeURIComponent(r.slug)}`, changefreq: 'weekly', priority: '0.5' })));
  }
  return null;
}

// Static slug aliases for stories whose slug no longer matches the
// (renamed) title. The published slug itself is NOT changed, so every
// existing link keeps working; the correctly-spelled slug is only added
// as an extra entry point that 301s to the canonical one. An alias is
// honoured only when it is not itself a real story slug and the target
// story still exists (checked in resolveStorySlugRedirect), so adding
// an entry here can never shadow or break a real story.
export const STATIC_STORY_SLUG_ALIASES: Record<string, string> = {
  // Title was Vietnamized "Huyền Vũ" -> "Trấn Vũ" after publishing;
  // canonical slug keeps the old spelling.
  'cua-tran-vu-ngu-gat-be-ha-doi-tao-phan': 'cua-huyen-vu-ngu-gat-be-ha-doi-tao-phan',
  // Short slug used in a published TikTok caption; canonical slug is longer.
  'chu-gioi-tan-the-online': 'chu-gioi-tan-the-online-ngay-tan-cua-the-gioi',
};

export function staticStorySlugAlias(slug: string): string | null {
  const target = STATIC_STORY_SLUG_ALIASES[slug];
  return target && target !== slug ? target : null;
}

export async function resolveStorySlugRedirect(db: D1Database, slug: string): Promise<string | null> {
  await ensureDot6Schema(db);
  const current = await db.prepare('SELECT slug FROM stories WHERE slug = ? LIMIT 1').bind(slug).first<{ slug: string }>().catch(() => null);
  if (current) return null;
  const row = await db.prepare(
    `SELECT s.slug FROM story_slug_history h JOIN stories s ON s.id = h.story_id WHERE h.old_slug = ? LIMIT 1`
  ).bind(slug).first<{ slug: string }>().catch(() => null);
  if (row?.slug && row.slug !== slug) return row.slug;
  const aliasTarget = staticStorySlugAlias(slug);
  if (!aliasTarget) return null;
  const target = await db.prepare('SELECT slug FROM stories WHERE slug = ? LIMIT 1').bind(aliasTarget).first<{ slug: string }>().catch(() => null);
  return target?.slug || null;
}

export interface ChapterAccessContext {
  user: SessionUser | null;
  canManage: boolean;
  ageConfirmed: boolean;
  unlockedChapterIds?: Set<string>;
}

export function canAccessChapterForExport(story: StoryRow, chapter: ChapterRow, ctx: ChapterAccessContext): boolean {
  if (ctx.canManage) return true;
  if (!story.is_published || !chapter.is_published) return false;
  if ((story.moderation_status && story.moderation_status !== 'visible') || story.deleted_at) return false;
  if ((chapter.moderation_status && chapter.moderation_status !== 'visible') || chapter.deleted_at) return false;
  if (story.scheduled_publish_at && story.scheduled_publish_at > new Date().toISOString().replace('T', ' ').slice(0, 19)) return false;
  if (chapter.scheduled_publish_at && chapter.scheduled_publish_at > new Date().toISOString().replace('T', ' ').slice(0, 19)) return false;
  if ((story.rating === 'M' || story.rating === 'E') && !ctx.ageConfirmed) return false;
  if (chapter.is_vip && !ctx.user) return false;
  if (chapter.password_hash && !ctx.unlockedChapterIds?.has(chapter.id)) return false;
  return true;
}

function detectCover(bytes: Uint8Array): { mediaType: string; extension: string } | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return { mediaType: 'image/jpeg', extension: 'jpg' };
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mediaType: 'image/png', extension: 'png' };
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return { mediaType: 'image/webp', extension: 'webp' };
  if (bytes.length > 6 && String.fromCharCode(...bytes.slice(0, 3)) === 'GIF') return { mediaType: 'image/gif', extension: 'gif' };
  return null;
}

export async function buildAuthorizedEpub(
  env: Env,
  story: StoryRow,
  options: {
    user: SessionUser | null;
    ageConfirmed: boolean;
    unlockedChapterIds?: Set<string>;
    fromChapter?: number;
    toChapter?: number;
    actorKey: string;
  }
): Promise<{ binary: Uint8Array; fromChapter: number; toChapter: number; chapterCount: number }> {
  if (!options.user || !isAdminRole(options.user.role)) {
    throw new Error('Chỉ Quản trị viên mới được tải EPUB.');
  }
  await ensureDot6Schema(env.DB);
  const canManage = options.user ? await canEditStory(env.DB, story.id, options.user.id, isAdminRole(options.user.role)) : false;
  if (!story.is_published && !canManage) throw new Error('Truyện đang tạm ẩn.');
  if ((story.rating === 'M' || story.rating === 'E') && !options.ageConfirmed && !canManage) {
    throw new Error('Cần xác nhận độ tuổi trước khi tải EPUB.');
  }
  const from = Math.max(1, Math.floor(options.fromChapter || 1));
  const requestedTo = Math.floor(options.toChapter || from + EPUB_MAX_CHAPTERS - 1);
  const to = Math.max(from, Math.min(requestedTo, from + EPUB_MAX_CHAPTERS - 1));
  if (requestedTo - from + 1 > EPUB_MAX_CHAPTERS) {
    throw new Error(`Mỗi lần chỉ xuất tối đa ${EPUB_MAX_CHAPTERS} chương. Hãy chọn khoảng chương nhỏ hơn.`);
  }
  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM epub_download_audit WHERE actor_key = ? AND created_at >= datetime('now', '-1 hour')`
  ).bind(options.actorKey).first<{ cnt: number }>().catch(() => ({ cnt: 0 }));
  if (Number(recent?.cnt || 0) >= 10) throw new Error('Bạn đã tải EPUB quá nhiều lần trong 1 giờ. Vui lòng thử lại sau.');

  const res = await env.DB.prepare(
    `SELECT * FROM chapters WHERE story_id = ? AND chapter_number BETWEEN ? AND ?
     ORDER BY chapter_number ASC LIMIT ?`
  ).bind(story.id, from, to, EPUB_MAX_CHAPTERS).all<ChapterRow>();
  const candidates = res.results || [];
  const allowed = candidates.filter((chapter) => canAccessChapterForExport(story, chapter, {
    user: options.user,
    canManage,
    ageConfirmed: options.ageConfirmed,
    unlockedChapterIds: options.unlockedChapterIds,
  }));
  if (!allowed.length) throw new Error('Không có chương nào trong khoảng đã chọn mà bạn có quyền tải.');
  await hydrateChaptersContent(env, allowed);
  const sourceChars = allowed.reduce((sum, ch) => sum + String(ch.content_md || '').length, 0);
  if (sourceChars > EPUB_MAX_SOURCE_CHARS) {
    throw new Error('Khoảng chương quá lớn để xuất một lần. Hãy chọn ít chương hơn.');
  }
  const subjectsRes = await env.DB.prepare(
    `SELECT t.name FROM story_tags st JOIN tags t ON t.id = st.tag_id WHERE st.story_id = ?
     UNION SELECT c.name FROM story_categories sc JOIN categories c ON c.id = sc.category_id WHERE sc.story_id = ?`
  ).bind(story.id, story.id).all<{ name: string }>().catch(() => ({ results: [] }));
  let cover: { bytes: Uint8Array; mediaType: string; extension: string } | null = null;
  if (env.MEDIA_BUCKET && story.cover_r2_key && !story.cover_r2_key.startsWith('private-attachments/')) {
    const object = await env.MEDIA_BUCKET.get(story.cover_r2_key).catch(() => null);
    if (object) {
      const bytes = new Uint8Array(await object.arrayBuffer());
      const detected = bytes.length <= 5_000_000 ? detectCover(bytes) : null;
      if (detected) cover = { bytes, ...detected };
    }
  }
  const actualFrom = allowed[0].chapter_number;
  const actualTo = allowed[allowed.length - 1].chapter_number;
  const binary = buildEpub3Binary(story, allowed, {
    subjects: [...new Set([story.category_name || '', ...(subjectsRes.results || []).map((r) => r.name)].filter(Boolean))],
    uploaderName: story.author_name,
    originalAuthor: story.original_author,
    fromChapter: actualFrom,
    toChapter: actualTo,
    identifierSuffix: `${actualFrom}-${actualTo}`,
    watermark: `Bản xuất cá nhân từ Thế Giới Mới · ${story.slug} · chương ${actualFrom}–${actualTo}`,
    cover,
  });
  await env.DB.prepare(
    `INSERT INTO epub_download_audit (id, user_id, actor_key, story_id, from_chapter, to_chapter, chapter_count, byte_size)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(`epub-${crypto.randomUUID()}`, options.user?.id || null, options.actorKey, story.id, actualFrom, actualTo, allowed.length, binary.byteLength).run().catch(() => {});
  return { binary, fromChapter: actualFrom, toChapter: actualTo, chapterCount: allowed.length };
}

export interface RecommendationItem {
  story: StoryRow;
  reason: string;
  score: number;
  source: 'personalized' | 'following' | 'hot' | 'new' | 'completed';
}

export async function getPersonalizationEnabled(db: D1Database, userId?: string | null): Promise<boolean> {
  if (!userId) return true;
  await ensureDot6Schema(db);
  const row = await db.prepare('SELECT enabled FROM personalization_settings WHERE user_id = ? LIMIT 1')
    .bind(userId).first<{ enabled: number }>().catch(() => null);
  return row ? Boolean(row.enabled) : true;
}

export async function getRecommendations(
  db: D1Database,
  options: {
    user?: SessionUser | null;
    guestStoryIds?: string[];
    guestHiddenIds?: string[];
    ageConfirmed?: boolean;
    limit?: number;
  } = {}
): Promise<RecommendationItem[]> {
  await ensureDot6Schema(db);
  const limit = Math.min(24, Math.max(1, Math.floor(options.limit || 8)));
  const user = options.user || null;
  if (user && !(await getPersonalizationEnabled(db, user.id))) return [];
  const settings = user
    ? await db.prepare('SELECT signals_cleared_at FROM personalization_settings WHERE user_id = ? LIMIT 1')
        .bind(user.id).first<{ signals_cleared_at: string | null }>().catch(() => null)
    : null;
  const clearedAt = settings?.signals_cleared_at || '1970-01-01';
  const seedIds = new Set<string>((options.guestStoryIds || []).filter(Boolean).slice(0, 50));
  const completedIds = new Set<string>();
  const hiddenIds = new Set<string>((options.guestHiddenIds || []).filter(Boolean).slice(0, 200));
  let followedAuthorIds = new Set<string>();
  if (user) {
    const [history, bookmarks, follows, hidden] = await Promise.all([
      db.prepare(
        `SELECT rh.story_id, rh.last_chapter_number, rh.scroll_percent, s.chapter_count, s.status
         FROM reading_history rh JOIN stories s ON s.id = rh.story_id
         WHERE rh.user_id = ? AND rh.updated_at > ? ORDER BY rh.updated_at DESC LIMIT 50`
      ).bind(user.id, clearedAt).all<{ story_id: string; last_chapter_number: number; scroll_percent: number; chapter_count: number; status: string }>().catch(() => ({ results: [] })),
      db.prepare('SELECT story_id FROM bookmarks WHERE user_id = ? AND updated_at > ? LIMIT 50')
        .bind(user.id, clearedAt).all<{ story_id: string }>().catch(() => ({ results: [] })),
      db.prepare(`SELECT target_type, target_id FROM follows WHERE user_id = ? AND created_at > ? LIMIT 100`)
        .bind(user.id, clearedAt).all<{ target_type: string; target_id: string }>().catch(() => ({ results: [] })),
      db.prepare('SELECT story_id FROM personalization_hidden WHERE user_id = ? LIMIT 500')
        .bind(user.id).all<{ story_id: string }>().catch(() => ({ results: [] })),
    ]);
    for (const row of history.results || []) {
      seedIds.add(row.story_id);
      if (row.chapter_count > 0 && row.last_chapter_number >= row.chapter_count && Number(row.scroll_percent || 0) >= 90) completedIds.add(row.story_id);
    }
    for (const row of bookmarks.results || []) seedIds.add(row.story_id);
    for (const row of follows.results || []) {
      if (row.target_type === 'story') seedIds.add(row.target_id);
      if (row.target_type === 'author') followedAuthorIds.add(row.target_id);
    }
    for (const row of hidden.results || []) hiddenIds.add(row.story_id);
  }
  // Cap to 40 IDs because seedList is bound twice (...seedList, ...seedList = max 80 SQL params <= D1's 100 limit).
  const seedList = [...seedIds].slice(0, 40);
  const seedMeta = seedList.length
    ? await db.prepare(
        `SELECT s.id, s.title, s.category_id, s.author_id, s.original_author
         FROM stories s WHERE s.id IN (${seedList.map(() => '?').join(',')}) OR s.slug IN (${seedList.map(() => '?').join(',')})`
      ).bind(...seedList, ...seedList).all<{ id: string; title: string; category_id: string | null; author_id: string; original_author: string }>().catch(() => ({ results: [] }))
    : { results: [] };
  const seedCategories = new Set((seedMeta.results || []).map((r) => r.category_id).filter(Boolean));
  const seedAuthors = new Set((seedMeta.results || []).map((r) => r.author_id));
  const seedOriginalAuthors = new Set((seedMeta.results || []).map((r) => String(r.original_author || '').trim().toLowerCase()).filter(Boolean));
  const seedTitleByCategory = new Map<string, string>();
  for (const row of seedMeta.results || []) if (row.category_id && !seedTitleByCategory.has(row.category_id)) seedTitleByCategory.set(row.category_id, row.title);
  const seedResolvedIds = (seedMeta.results || []).map((r) => r.id);
  for (const id of seedResolvedIds) seedIds.add(id);
  const seedTags = seedResolvedIds.length
    ? await db.prepare(`SELECT DISTINCT tag_id FROM story_tags WHERE story_id IN (${seedResolvedIds.map(() => '?').join(',')})`)
        .bind(...seedResolvedIds).all<{ tag_id: string }>().catch(() => ({ results: [] }))
    : { results: [] };
  const seedTagIds = new Set((seedTags.results || []).map((r) => r.tag_id));

  const ageClause = options.ageConfirmed ? '' : `AND s.rating IN ('G','T')`;
  const muteClause = user
    ? `AND s.author_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')
       AND s.id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'story')`
    : '';
  const binds: unknown[] = user ? [user.id, user.id] : [];
  const candidatesRes = await db.prepare(
    `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, u.username AS author_username,
            c.name AS category_name, c.slug AS category_slug,
            (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count
     FROM stories s
     JOIN users u ON u.id = s.author_id
     LEFT JOIN pseuds p ON p.id = s.pseud_id
     LEFT JOIN categories c ON c.id = s.category_id
     WHERE ${PUBLIC_STORY_WHERE} ${ageClause} ${muteClause}
     ORDER BY s.views DESC, s.last_chapter_at DESC LIMIT 300`
  ).bind(...binds).all<StoryRow>().catch(() => ({ results: [] }));
  const candidates = (candidatesRes.results || []).filter((s) => !hiddenIds.has(s.id) && !completedIds.has(s.id));
  const candidateIds = candidates.map((s) => s.id);
  const tagsByStory = new Map<string, Set<string>>();
  for (let i = 0; i < candidateIds.length; i += 80) {
    const chunk = candidateIds.slice(i, i + 80);
    const chunkTags = await db
      .prepare(`SELECT story_id, tag_id FROM story_tags WHERE story_id IN (${chunk.map(() => '?').join(',')})`)
      .bind(...chunk)
      .all<{ story_id: string; tag_id: string }>()
      .catch(() => ({ results: [] as Array<{ story_id: string; tag_id: string }> }));
    for (const row of chunkTags.results || []) {
      if (!tagsByStory.has(row.story_id)) tagsByStory.set(row.story_id, new Set());
      tagsByStory.get(row.story_id)!.add(row.tag_id);
    }
  }
  const now = Date.now();
  const scored: RecommendationItem[] = candidates.map((story) => {
    let score = Math.log10(Number(story.views || 0) + 10) * 2;
    let reason = 'Đang được nhiều độc giả quan tâm';
    let source: RecommendationItem['source'] = 'hot';
    const updatedAgeDays = Math.max(0, (now - Date.parse(story.last_chapter_at || story.updated_at || '')) / 86400000);
    if (Number.isFinite(updatedAgeDays)) score += Math.max(0, 6 - updatedAgeDays / 7);
    if (story.status === 'completed') { score += 2; reason = 'Truyện hoàn thành để đọc liền mạch'; source = 'completed'; }
    if (seedIds.has(story.id)) score -= 100;
    if (story.category_id && seedCategories.has(story.category_id)) {
      score += 18;
      reason = `Vì bạn đọc “${seedTitleByCategory.get(story.category_id) || 'truyện cùng thể loại'}”`;
      source = 'personalized';
    }
    const sharedTags = [...(tagsByStory.get(story.id) || [])].filter((id) => seedTagIds.has(id)).length;
    if (sharedTags) { score += sharedTags * 5; if (source === 'hot') { reason = 'Cùng gu thẻ truyện bạn đã đọc'; source = 'personalized'; } }
    if (seedAuthors.has(story.author_id)) { score += 16; reason = 'Cùng người đăng với truyện bạn theo dõi'; source = 'personalized'; }
    if (story.original_author && seedOriginalAuthors.has(story.original_author.trim().toLowerCase())) {
      score += 20; reason = `Cùng tác giả gốc ${story.original_author}`; source = 'personalized';
    }
    if (followedAuthorIds.has(story.author_id)) { score += 28; reason = 'Truyện của người đăng bạn đang theo dõi'; source = 'following'; }
    return { story, reason, score, source };
  }).filter((item) => item.score > -50).sort((a, b) => b.score - a.score);
  // Mix sources to avoid a filter bubble while keeping strongest personalized items first.
  const picked: RecommendationItem[] = [];
  const used = new Set<string>();
  const take = (predicate: (item: RecommendationItem) => boolean, count: number) => {
    for (const item of scored) {
      if (picked.length >= limit || count <= 0) break;
      if (!used.has(item.story.id) && predicate(item)) { picked.push(item); used.add(item.story.id); count--; }
    }
  };
  take((item) => item.source === 'following' || item.source === 'personalized', Math.ceil(limit * 0.65));
  take((item) => item.source === 'hot', 2);
  take((item) => item.story.status === 'completed', 1);
  take(() => true, limit);
  return picked.slice(0, limit);
}

export function assignAbVariant(seed: string, experiment = 'home_blocks_v1'): 'A' | 'B' {
  let hash = 2166136261;
  const input = `${experiment}:${seed || 'guest'}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2 === 0 ? 'A' : 'B';
}

export function validatePushSubscription(input: unknown): { endpoint: string; p256dh: string; auth: string } | null {
  const obj = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = String(obj?.endpoint || '').trim();
  const p256dh = String(obj?.keys?.p256dh || '').trim();
  const auth = String(obj?.keys?.auth || '').trim();
  if (!/^https:\/\//i.test(endpoint) || endpoint.length > 2048) return null;
  if (!/^[A-Za-z0-9_-]{40,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{10,100}$/.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

export async function resyncFtsBatch(
  db: D1Database,
  syncStory: (db: D1Database, storyId: string) => Promise<void>,
  limit = 25,
  opts: { force?: boolean } = {}
): Promise<{ processed: number; cursor: string; done: boolean; totalProcessed: number; skipped?: boolean }> {
  await ensureDot6Schema(db);
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit || 25)));
  const state = await db.prepare('SELECT cursor_story_id, processed_count FROM fts_resync_state WHERE id = 1')
    .first<{ cursor_story_id: string; processed_count: number }>().catch(() => null);
  const cursor = state?.cursor_story_id || '';
  const baseTotal = Number(state?.processed_count || 0);
  // Anti-overlap lease: cron ticks every 5 minutes and a batch normally
  // finishes in seconds, so a last_run_at younger than 4 minutes means
  // another run (cron or manual) is in flight — skip instead of piling
  // duplicate FTS writes onto D1. Manual admin resync passes force.
  if (!opts.force) {
    try {
      const claim = await db.prepare(
        `UPDATE fts_resync_state SET last_run_at = datetime('now')
         WHERE id = 1 AND (last_run_at IS NULL OR last_run_at <= datetime('now', '-4 minutes'))`
      ).run();
      if (!claim.meta?.changes) {
        return { processed: 0, cursor, done: false, totalProcessed: baseTotal, skipped: true };
      }
    } catch (error) {
      if (isD1OverloadError(error)) {
        return { processed: 0, cursor, done: false, totalProcessed: baseTotal, skipped: true };
      }
      throw error;
    }
  }
  let last = cursor;
  let processed = 0;
  try {
    const res = await db.prepare(
      `SELECT id FROM stories WHERE is_published = 1 AND id > ? ORDER BY id ASC LIMIT ?`
    ).bind(cursor, safeLimit).all<{ id: string }>();
    const ids = (res.results || []).map((r) => r.id);
    for (const id of ids) { await syncStory(db, id); last = id; processed += 1; }
    const done = ids.length < safeLimit;
    const totalProcessed = baseTotal + processed;
    await db.prepare(
      `UPDATE fts_resync_state SET cursor_story_id = ?, processed_count = ?, last_run_at = datetime('now'), last_error = '' WHERE id = 1`
    ).bind(done ? '' : last, done ? 0 : totalProcessed).run();
    return { processed, cursor: done ? '' : last, done, totalProcessed };
  } catch (error) {
    const message = String((error as Error)?.message || error).slice(0, 500);
    // Transient D1 (long-running import / overload / 429): keep the
    // progress already made, note the error, and let the next tick
    // resume from the cursor instead of throwing to Sentry.
    await db.prepare(
      `UPDATE fts_resync_state SET cursor_story_id = ?, processed_count = ?, last_run_at = datetime('now'), last_error = ? WHERE id = 1`
    ).bind(last, baseTotal + processed, message).run().catch(() => {});
    if (isD1OverloadError(error)) {
      return { processed, cursor: last, done: false, totalProcessed: baseTotal + processed, skipped: true };
    }
    throw error;
  }
}

export function coverImageAttrs(url: string | null | undefined, priority = false, eager = false) {
  if (!url) return null;
  const isCloudflareResized = url.includes('/cdn-cgi/image/');
  return {
    src: url,
    srcSet: isCloudflareResized
      ? [240, 360, 540, 720].map((w) => `${url.replace(/width=\d+/, `width=${w}`)} ${w}w`).join(', ')
      : undefined,
    sizes: '(max-width: 640px) 38vw, 220px',
    width: 360,
    height: 540,
    loading: priority || eager ? 'eager' : 'lazy',
    decoding: 'async',
    fetchPriority: priority ? 'high' : eager ? 'low' : 'auto',
  } as const;
}
