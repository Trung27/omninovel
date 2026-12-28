/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppVariables, CategoryItem, CollectionRow, Env, SeriesRow, StoryRow, TagRow } from './types';
import { getEnvAdminEmails, getSessionUser, isAdminRole } from './lib/auth';
import { getR2CdnBaseUrl, serveMediaFromR2 } from './lib/r2';
import {
  ensureChallengeVotingSchemaOnce,
  getActiveChallengeSpotlight,
  getAuthorAnalytics,
  listAllChallengeEntries,
  listChallenges,
  listNewsPosts,
  listRecentChallengeVotes,
  type AuditLogRow,
  type ReportRow,
  type WordFilterRow,
} from './lib/advanced-service';
import {
  browseStories,
  browseStoriesPaginated,
  ensurePerformanceIndexesOnce,
  getAdjacentChapterIds,
  getBoardRankedStories,
  getChapterById,
  getRankedStories,
  getStoryById,
  getStoryBySlug,
  getStoryChaptersPage,
  getStoryChapterWithNeighbors,
  getStoryTags,
  type RankingBoardType,
  type RankingPeriodType,
} from './lib/novel-service';
import {
  createChapterViewToken,
  ensureVisitorCookie,
  flushPendingViews,
  getViewSettings,
  getViewSystemStats,
  recordReadingHistoryOnly,
} from './lib/view-service';
import {
  canEditStory,
  ensureCollectionEnhancementsOnce,
  getFeaturedCollectionsForHomepage,
  getParagraphCommentCounts,
  getStoryCoauthors,
  getStorySeries,
  getUnreadNotificationCount,
  getUserLibrary,
  getUserNotifications,
  listComments,
  listDiscoverCollections,
  listRecentPublicComments,
  listStoryReviews,
  listUserPseuds,
} from './lib/social-service';
import { Layout } from './ui/layout';
import {
  AdminPage,
  AuthPage,
  BrowsePage,
  ForgotPasswordPage,
  HomePage,
  OfflineReaderPage,
  RankingPage,
  ReaderPage,
  ResetPasswordPage,
  StoryDetailPage,
  StudioPage,
} from './ui/pages';
import {
  getEmailConfig,
  getRecentEmailLogs,
  verifyPasswordResetToken,
} from './lib/email-service';
import {
  captureServerException,
  getRecentErrorLogs,
  getSentryConfig,
} from './lib/sentry-service';
import { getClerkConfig } from './lib/clerk-service';
import { getPostHogConfig, getRecentAnalyticsLogs } from './lib/posthog-service';
import {
  getOrSetOmniCache,
  getUpstashConfig,
  getUpstashLiveMetrics,
  OMNI_REDIS_CACHE_KEYS,
} from './lib/upstash-service';
import {
  getPineconeConfig,
  getPineconeLiveStats,
  getSimilarStoriesByVector,
  searchPineconeSemanticStories,
} from './lib/pinecone-service';
import { getShardingOverview, hydrateChapterContent } from './lib/shard-service';
import { getR2Overview } from './lib/r2';
import {
  CollectionDetailPage,
  CollectionsPage,
  LibraryPage,
  NotificationsPage,
  SeriesDetailPage,
} from './ui/social-pages';
import {
  AuthorAnalyticsPage,
  ChallengesPage,
  ContentGatePage,
  NewsPage,
} from './ui/phase3-pages';
import { ProfilePage, PublicProfilePage, type ProfileDetails } from './ui/profile-pages';
import { ConvertStudioPage } from './ui/convert-studio';
import { EditChapterPage, ManageStoryPage } from './ui/manage-pages';
import { FeedbackPage } from './ui/support-pages';
import {
  getFeedbackTicketById,
  getSiteAnnouncement,
  getSupportAdminProfiles,
  listAdminChatThreads,
  listFeedbackTickets,
  resolveChapterContextForFeedback,
} from './lib/support-service';
import {
  getTrollBoxSettings,
  getTrollBoxSnapshot,
  TrollBoxRoom,
} from './lib/trollbox-service';
import {
  ensureDailyLoginNominationTicket,
  ensureNominationTablesOnce,
  getUserNominationStatus,
  listRecentStoryNominations,
  listUserNominationLedger,
} from './lib/nomination-service';
import { apiRoutes } from './routes/api';

export { TrollBoxRoom };

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// Guest Edge HTML Cache (180s Edge TTL for unauthenticated public pages -> ~0 D1 reads & ~0ms CPU)
app.use('*', async (c, next) => {
  if (c.req.method === 'GET') {
    const path = c.req.path;
    const isPublicCacheablePath =
      path === '/' ||
      path === '/browse' ||
      path === '/ranking' ||
      /^\/story\/[^/]+(\/chapter\/\d+)?$/.test(path);

    if (
      isPublicCacheablePath &&
      !getCookie(c, 'omninovel_session') &&
      !getCookie(c, '__session') &&
      !c.req.query('msg') &&
      !c.req.query('err') &&
      !c.req.query('gate_err')
    ) {
      const cache = (caches as unknown as { default?: Cache }).default;
      if (cache) {
        const ageOk = getCookie(c, 'omninovel_age_ok') === '1' ? '1' : '0';
        const urlObj = new URL(c.req.url);
        urlObj.searchParams.set('__guest_edge_v5', ageOk);
        const cacheKey = new Request(urlObj.toString(), { method: 'GET' });

        const cached = await cache.match(cacheKey).catch(() => undefined);
        if (cached) {
          const headers = new Headers(cached.headers);
          headers.set('X-Omni-Edge-Cache', 'HIT');
          const out = new Response(cached.body, { status: cached.status, headers });
          if (/^\/story\/[^/]+\/chapter\/\d+$/.test(path) && !getCookie(c, 'omninovel_vid')) {
            ensureVisitorCookie(c);
            const setCk = c.res.headers.get('Set-Cookie');
            if (setCk) out.headers.append('Set-Cookie', setCk);
          }
          return out;
        }

        await next();

        if (
          c.res &&
          c.res.status === 200 &&
          (c.res.headers.get('Content-Type') || '').includes('text/html')
        ) {
          const clone = c.res.clone();
          const cacheHeaders = new Headers(clone.headers);
          cacheHeaders.delete('Set-Cookie');
          cacheHeaders.set('Cache-Control', 'public, max-age=30, s-maxage=180');
          const toStore = new Response(clone.body, { status: 200, headers: cacheHeaders });
          try {
            c.executionCtx.waitUntil(cache.put(cacheKey, toStore).catch(() => {}));
          } catch {}
        }
        return;
      }
    }
  }
  await next();
});

// Attach current session user to all requests & ensure D1 partial indexes once per isolate
app.use('*', async (c, next) => {
  try {
    if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
      c.executionCtx.waitUntil(
        Promise.all([
          ensurePerformanceIndexesOnce(c.env.DB),
          ensureNominationTablesOnce(c.env.DB),
          ensureChallengeVotingSchemaOnce(c.env.DB),
          ensureCollectionEnhancementsOnce(c.env.DB),
        ]).catch(() => {})
      );
    }
  } catch {}
  const user = await getSessionUser(c);
  c.set('user', user);
  if (user) {
    try {
      if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
        c.executionCtx.waitUntil(ensureDailyLoginNominationTicket(c.env.DB, user.id).catch(() => {}));
      } else {
        await ensureDailyLoginNominationTicket(c.env.DB, user.id).catch(() => {});
      }
    } catch {}
  }
  await next();
});

// Global Server Exception Handler -> Non-blocking Sentry + D1 Error Logs
app.onError((err, c) => {
  const errMsg = String((err as Error)?.message || err || '');
  const isD1QuotaExceeded = /exceeded D1.*daily row read limit/i.test(errMsg);

  if (!isD1QuotaExceeded) {
    const user = c.get('user') || null;
    const cfInfo = (c.req.raw as Request & { cf?: { colo?: string } }).cf;
    const reportTask = captureServerException(c.env, err, {
      source: 'server',
      url: c.req.url,
      method: c.req.method,
      userAgent: c.req.header('user-agent') || '',
      ip: c.req.header('cf-connecting-ip') || '',
      colo: cfInfo?.colo || 'edge',
      user,
    });
    try {
      if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
        c.executionCtx.waitUntil(reportTask);
      } else {
        reportTask.catch(() => {});
      }
    } catch {
      reportTask.catch(() => {});
    }
  }

  if (c.req.path.startsWith('/api/')) {
    return c.json(
      {
        error: isD1QuotaExceeded
          ? 'Cơ sở dữ liệu D1 (gói Free) đã chạm trần 5 triệu hàng đọc trong ngày và sẽ tự mở lại lúc 07:00 sáng (00:00 UTC).'
          : 'Đã xảy ra lỗi hệ thống nội bộ. Đội ngũ kỹ thuật đã được thông báo tự động.',
      },
      isD1QuotaExceeded ? 503 : 500
    );
  }
  return c.html(
    <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Lỗi hệ thống — Thế Giới Mới</title>
      </head>
      <body style="margin:0;padding:40px 16px;background:#071014;color:#f3ecdc;font-family:system-ui,sans-serif;text-align:center;">
        <div style="max-width:480px;margin:0 auto;padding:24px;border-radius:14px;background:#0f1e24;border:1px solid rgba(229,184,105,0.35);">
          <h2 style="margin:0 0 10px;color:#e5b869;">⚠ Đã xảy ra sự cố tạm thời</h2>
          <p style="color:#9eb3b8;line-height:1.6;">
            Hệ thống giám sát đã tự động ghi nhận lỗi này để khắc phục. Bạn vui lòng tải lại trang hoặc quay về Trang chủ.
          </p>
          <a
            href="/"
            style="display:inline-block;margin-top:10px;padding:10px 20px;border-radius:10px;background:#e5b869;color:#14110a;font-weight:700;text-decoration:none;"
          >
            ← Về Trang Chủ
          </a>
        </div>
      </body>
    </html>,
    500
  );
});

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0f252d"/>
      <stop offset="100%" stop-color="#071014"/>
    </linearGradient>
    <linearGradient id="gold" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fef3c7"/>
      <stop offset="48%" stop-color="#e5b869"/>
      <stop offset="100%" stop-color="#2dd4bf"/>
    </linearGradient>
    <linearGradient id="jade" x1="20" y1="12" x2="44" y2="42" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2dd4bf"/>
      <stop offset="100%" stop-color="#e5b869"/>
    </linearGradient>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="16" fill="url(#bg)" stroke="url(#gold)" stroke-width="2.4"/>
  <rect x="7" y="7" width="50" height="50" rx="12.5" stroke="#e5b869" stroke-opacity="0.22" stroke-width="1"/>
  <path d="M17 34 A15 15 0 0 1 47 34" stroke="url(#jade)" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M32 13 L34.6 21.4 L43 24 L34.6 26.6 L32 35 L29.4 26.6 L21 24 L29.4 21.4 Z" fill="url(#gold)"/>
  <path d="M13 36 C20 33, 27 34.5, 32 39.5 C37 34.5, 44 33, 51 36 L51 49.5 C44 46.5, 37 47.5, 32 52 C27 47.5, 20 46.5, 13 49.5 Z" fill="#132d36" stroke="url(#gold)" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M32 39.5 V52" stroke="url(#gold)" stroke-width="2" stroke-linecap="round"/>
  <path d="M18 41.5 Q24 40 28 42.5 M36 42.5 Q40 40 46 41.5" stroke="#2dd4bf" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;

app.get('/favicon.svg', () =>
  new Response(FAVICON_SVG, {
    headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' },
  })
);
app.get('/favicon.ico', () =>
  new Response(FAVICON_SVG, {
    headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' },
  })
);

const OFFLINE_SW_JS = `
const CACHE_NAME = 'omninovel-offline-v3';
const SHELL_URLS = ['/offline', '/favicon.svg?v=3'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/offline' || url.pathname === '/favicon.svg') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('/offline', clone)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(url.pathname === '/favicon.svg' ? '/favicon.svg' : '/offline'))
    );
  }
});
`;

app.get('/sw.js', () =>
  new Response(OFFLINE_SW_JS, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': '/',
    },
  })
);

app.get('/offline', async (c) => {
  const user = c.get('user');
  const [viewSettings, unread] = await Promise.all([
    getViewSettings(c.env.DB),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);
  return c.html(
    <OfflineReaderPage
      user={user}
      unreadNotifications={unread}
      viewConfig={{
        minReadSeconds: viewSettings.min_read_seconds,
        minScrollPercent: viewSettings.min_scroll_percent,
        minChapterWords: viewSettings.min_chapter_words,
      }}
    />
  );
});

// Cloudflare R2 Edge Media Route
app.get('/media/*', async (c) => {
  const key = c.req.path.replace(/^\/media\//, '');
  if (!key || key.includes('..')) return c.text('Invalid key', 400);
  return serveMediaFromR2(c.env, key);
});

// Mount REST API (Phase 1 + Phase 2)
app.route('/api', apiRoutes);

// --- SSR PAGES ---
app.get('/', async (c) => {
  const user = c.get('user');
  const [homeShared, trollBox, latest, unread] = await Promise.all([
    getOrSetOmniCache(c.env, OMNI_REDIS_CACHE_KEYS.HOME_SHARED, 60, async () => {
      const [featuredRes, topRankedRes, completedRes, recentCommentsRes, announcementRes, supportAdminsRes, categoriesRes, tagsRes, featuredCollectionsRes, challengeSpotlightRes] = await Promise.all([
        c.env.DB.prepare(
          `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           LEFT JOIN categories c ON c.id = s.category_id
           WHERE s.is_published = 1 AND s.is_featured = 1
           ORDER BY s.last_chapter_at DESC LIMIT 10`
        ).all<StoryRow>(),
        getRankedStories(c.env.DB, { period: 'day', workType: 'all', limit: 10 }),
        browseStories(c.env.DB, { status: 'completed', sort: 'updated', limit: 6 }),
        listRecentPublicComments(c.env.DB, 8),
        getSiteAnnouncement(c.env.DB),
        getSupportAdminProfiles(c.env.DB),
        c.env.DB.prepare(
          "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
        ).all<CategoryItem>(),
        c.env.DB.prepare(
          'SELECT id, slug, name, tag_type, usage_count FROM tags WHERE canonical_tag_id IS NULL ORDER BY usage_count DESC LIMIT 30'
        ).all<TagRow>(),
        getFeaturedCollectionsForHomepage(c.env.DB, 6),
        getActiveChallengeSpotlight(c.env.DB),
      ]);
      return {
        featured: featuredRes.results || [],
        topRanked: topRankedRes,
        completed: completedRes,
        recentComments: recentCommentsRes,
        announcement: announcementRes,
        supportAdmins: supportAdminsRes,
        categories: categoriesRes.results || [],
        tags: tagsRes.results || [],
        featuredCollections: featuredCollectionsRes,
        challengeSpotlight: challengeSpotlightRes,
      };
    }),
    getTrollBoxSnapshot(c.env),
    user
      ? browseStories(c.env.DB, { sort: 'updated', limit: 6, viewerUserId: user.id })
      : getOrSetOmniCache(c.env, OMNI_REDIS_CACHE_KEYS.HOME_GUEST_LATEST, 45, () =>
          browseStories(c.env.DB, { sort: 'updated', limit: 6 })
        ),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);

  return c.html(
    <HomePage
      user={user}
      featured={homeShared.featured}
      latest={latest}
      completedStories={homeShared.completed || []}
      recentComments={homeShared.recentComments || []}
      announcement={homeShared.announcement || null}
      supportAdmins={homeShared.supportAdmins || []}
      trollBox={trollBox}
      topRanked={homeShared.topRanked}
      categories={homeShared.categories}
      tags={homeShared.tags}
      featuredCollections={homeShared.featuredCollections || []}
      challengeSpotlight={homeShared.challengeSpotlight || null}
      unreadNotifications={unread}
    />
  );
});

app.get('/browse', async (c) => {
  const user = c.get('user');
  const rawWt = c.req.query('work_type');
  const workType: 'all' | 'original' | 'translated' | 'convert' =
    rawWt === 'original' || rawWt === 'translated' || rawWt === 'convert' ? rawWt : 'all';
  const rawAud = c.req.query('audience');
  const audience: 'all' | 'male' | 'female' =
    rawAud === 'male' || rawAud === 'female' ? rawAud : 'all';
  const page = Math.max(1, Number(c.req.query('page')) || 1);
  const rawMinCh = c.req.query('min_chapters');
  const rawMaxCh = c.req.query('max_chapters');
  const parsedMin = rawMinCh && rawMinCh.trim() !== '' ? Math.max(0, Math.floor(Number(rawMinCh))) : null;
  const parsedMax = rawMaxCh && rawMaxCh.trim() !== '' ? Math.max(0, Math.floor(Number(rawMaxCh))) : null;
  const minChapters = parsedMin !== null && Number.isFinite(parsedMin) ? parsedMin : null;
  const maxChapters = parsedMax !== null && Number.isFinite(parsedMax) ? parsedMax : null;
  const rawSort = c.req.query('sort') || 'updated';
  const sort = (
    [
      'updated',
      'views',
      'nominations',
      'recommended',
      'kudos',
      'bookmarks',
      'rating',
      'chapters',
      'newest',
    ].includes(rawSort)
      ? rawSort
      : 'updated'
  ) as
    | 'updated'
    | 'views'
    | 'nominations'
    | 'recommended'
    | 'kudos'
    | 'bookmarks'
    | 'rating'
    | 'chapters'
    | 'newest';

  const filters = {
    q: c.req.query('q'),
    category: c.req.query('category'),
    tag: c.req.query('tag'),
    rating: c.req.query('rating'),
    status: c.req.query('status'),
    minChapters,
    maxChapters,
    workType,
    audience,
    sort,
    page,
    limit: 20,
    viewerUserId: user?.id,
  };

  const [browseResult, categories, browseTagsRes, pineconeCfg, semanticMatches] = await Promise.all([
    browseStoriesPaginated(c.env.DB, filters),
    getOrSetOmniCache(c.env, OMNI_REDIS_CACHE_KEYS.CATEGORIES, 180, async () => {
      const res = await c.env.DB.prepare(
        "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
      ).all<CategoryItem>();
      return res.results || [];
    }),
    c.env.DB.prepare(
      'SELECT id, slug, name, tag_type, usage_count FROM tags WHERE canonical_tag_id IS NULL ORDER BY usage_count DESC, name ASC LIMIT 100'
    ).all<TagRow>(),
    getPineconeConfig(c.env),
    filters.q && filters.q.trim()
      ? searchPineconeSemanticStories(c.env, filters.q, {
          category: filters.category,
          rating: filters.rating,
          status: filters.status,
          workType: filters.workType,
          topK: 16,
        })
      : Promise.resolve([] as { id: string; score: number }[]),
  ]);

  const keywordStories = browseResult.stories;
  let stories = keywordStories;
  const semanticOnlyIds = new Set<string>();

  if (browseResult.page === 1 && semanticMatches.length > 0) {
    const existingIds = new Set(keywordStories.map((s) => s.id));
    const missingIds = semanticMatches.map((m) => m.id).filter((id) => !existingIds.has(id));
    if (missingIds.length > 0) {
      const ph = missingIds.map(() => '?').join(',');
      const audClause =
        audience === 'male' || audience === 'female' ? " AND COALESCE(s.audience, 'male') = ?" : '';
      const statusClause =
        filters.status && ['ongoing', 'completed', 'hiatus', 'oneshot'].includes(filters.status)
          ? ' AND s.status = ?'
          : '';
      const minChClause = minChapters !== null ? ' AND s.chapter_count >= ?' : '';
      const maxChClause = maxChapters !== null ? ' AND s.chapter_count <= ?' : '';
      const muteClauses = user
        ? ` AND s.author_id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'user')
            AND s.id NOT IN (SELECT target_value FROM user_mutes WHERE user_id = ? AND target_type = 'story')`
        : '';
      const extraBinds: unknown[] = [...missingIds];
      if (audience === 'male' || audience === 'female') extraBinds.push(audience);
      if (statusClause) extraBinds.push(filters.status);
      if (minChapters !== null) extraBinds.push(minChapters);
      if (maxChapters !== null) extraBinds.push(maxChapters);
      if (user) extraBinds.push(user.id, user.id);
      const semRes = await c.env.DB.prepare(
        `SELECT s.*,
                COALESCE(p.name, u.display_name) AS author_name,
                u.username AS author_username,
                c.name AS category_name,
                c.slug AS category_slug
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE s.is_published = 1 AND s.id IN (${ph})${audClause}${statusClause}${minChClause}${maxChClause}${muteClauses}`
      )
        .bind(...extraBinds)
        .all<StoryRow>();

      const semMap = new Map((semRes.results || []).map((r) => [r.id, r]));
      const orderedSemStories: StoryRow[] = [];
      for (const id of missingIds) {
        const found = semMap.get(id);
        if (found) {
          semanticOnlyIds.add(id);
          orderedSemStories.push(found);
        }
      }
      stories = [...keywordStories, ...orderedSemStories];
    }
  }

  return c.html(
    <BrowsePage
      user={user}
      stories={stories}
      categories={categories}
      tags={browseTagsRes.results || []}
      filters={filters}
      pagination={{
        page: browseResult.page,
        pageSize: browseResult.pageSize,
        total: browseResult.total + semanticOnlyIds.size,
        totalPages: browseResult.totalPages,
      }}
      aiSearchActive={Boolean(pineconeCfg.isReady && pineconeCfg.enableSemanticSearch)}
      semanticStoryIds={semanticOnlyIds}
    />
  );
});

app.get('/rankings', (c) => c.redirect('/ranking', 301));

app.get('/ranking', async (c) => {
  const user = c.get('user');
  const rawBoard = c.req.query('board') || 'views';
  const board = (['views', 'nominations', 'rating', 'bookmarks', 'kudos'].includes(rawBoard)
    ? rawBoard
    : 'views') as RankingBoardType;
  const rawPeriod = c.req.query('period') || 'day';
  const period = (['day', 'week', 'month', 'all'].includes(rawPeriod)
    ? rawPeriod
    : 'day') as RankingPeriodType;
  const rawWt = c.req.query('work_type') || 'all';
  const workType = (['all', 'original', 'translated', 'convert'].includes(rawWt)
    ? rawWt
    : 'all') as 'all' | 'original' | 'translated' | 'convert';
  const rawAud = c.req.query('audience') || 'all';
  const audience = (['all', 'male', 'female'].includes(rawAud)
    ? rawAud
    : 'all') as 'all' | 'male' | 'female';

  const [stories, topNominatedPreview, topRatedPreview, topBookmarkedPreview, nominationStatus, unread] =
    await Promise.all([
      getBoardRankedStories(c.env.DB, { board, period, workType, audience, limit: 20 }),
      getBoardRankedStories(c.env.DB, {
        board: 'nominations',
        period: 'week',
        workType,
        audience,
        limit: 5,
      }),
      getBoardRankedStories(c.env.DB, { board: 'rating', workType, audience, limit: 5 }),
      getBoardRankedStories(c.env.DB, { board: 'bookmarks', workType, audience, limit: 5 }),
      user ? getUserNominationStatus(c.env.DB, user.id) : Promise.resolve(null),
      getUnreadNotificationCount(c.env.DB, user?.id),
    ]);

  return c.html(
    <RankingPage
      user={user}
      board={board}
      period={period}
      workType={workType}
      audience={audience}
      stories={stories}
      topNominatedPreview={topNominatedPreview}
      topRatedPreview={topRatedPreview}
      topBookmarkedPreview={topBookmarkedPreview}
      nominationStatus={nominationStatus}
      unreadNotifications={unread}
    />
  );
});

app.get('/feedback', async (c) => {
  const user = c.get('user');
  const chapterId = c.req.query('chapter_id') || null;
  const storyId = c.req.query('story_id') || null;
  const storySlug = c.req.query('story_slug') || null;
  const chNumRaw = c.req.query('chapter_num');
  const chapterNumber = chNumRaw ? Number(chNumRaw) : null;
  const rawType = c.req.query('type');
  const activeTab: 'web' | 'chapter' =
    rawType === 'chapter' || Boolean(chapterId || storyId || storySlug) ? 'chapter' : 'web';

  const isAdmin = Boolean(user && isAdminRole(user.role));

  const [admins, prefilledChapter, storiesRes, adminTickets, unread] = await Promise.all([
    getSupportAdminProfiles(c.env.DB),
    resolveChapterContextForFeedback(c.env.DB, {
      chapterId,
      storyId,
      storySlug,
      chapterNumber,
    }),
    c.env.DB.prepare(
      'SELECT id, slug, title, chapter_count FROM stories WHERE is_published = 1 ORDER BY updated_at DESC LIMIT 200'
    ).all<Pick<StoryRow, 'id' | 'slug' | 'title' | 'chapter_count'>>(),
    isAdmin ? listFeedbackTickets(c.env.DB, { limit: 40 }) : Promise.resolve([]),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);

  return c.html(
    <FeedbackPage
      user={user}
      admins={admins}
      activeTab={activeTab}
      prefilledChapter={prefilledChapter}
      storiesList={storiesRes.results || []}
      adminTickets={adminTickets}
      unreadNotifications={unread}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/story/:slug', async (c) => {
  const user = c.get('user');
  const story = await getStoryBySlug(c.env.DB, c.req.param('slug'));
  if (!story) return c.text('Không tìm thấy truyện.', 404);

  const canManageChapters = user ? await canEditStory(c.env.DB, story.id, user.id, isAdminRole(user.role)) : false;
  if (!story.is_published && !canManageChapters) {
    return c.text('Tác phẩm này đang tạm ẩn.', 404);
  }
  const canDeleteStory = Boolean(user && (user.id === story.author_id || isAdminRole(user.role)));

  const tocPage = Math.max(1, Number(c.req.query('page')) || 1);
  const tocSort = c.req.query('sort') === 'desc' ? 'desc' : 'asc';
  const tocQuery = String(c.req.query('q') || '').trim();

  const [tags, chapterPage, reviews, seriesList, coauthors, unread, similarStories, recentNominations, nominationStatus] =
    await Promise.all([
      getStoryTags(c.env.DB, story.id),
      getStoryChaptersPage(c.env.DB, story.id, {
        includeDrafts: canManageChapters,
        page: tocPage,
        pageSize: 50,
        sort: tocSort,
        q: tocQuery,
        knownPublishedCount: story.chapter_count,
      }),
      listStoryReviews(c.env.DB, story.id, user?.id),
      getStorySeries(c.env.DB, story.id),
      getStoryCoauthors(c.env.DB, story.id),
      getUnreadNotificationCount(c.env.DB, user?.id),
      getSimilarStoriesByVector(c.env, story.id, 4),
      listRecentStoryNominations(c.env.DB, story.id, 8),
      user ? getUserNominationStatus(c.env.DB, user.id) : Promise.resolve(null),
    ]);
  const chapters = chapterPage.chapters;

  const readChapterIds = new Set<string>();
  const storyCollectionIds = new Set<string>();
  let lastReadChapterNum: number | null = null;
  let isFollowing = false;
  let isBookmarked = false;
  let userCollections: CollectionRow[] = [];
  const actorKey = user ? `u:${user.id}` : `ip:${c.req.header('cf-connecting-ip') || 'guest'}`;

  const kudosRow = await c.env.DB.prepare(
    'SELECT 1 FROM story_kudos WHERE story_id = ? AND actor_key = ? LIMIT 1'
  )
    .bind(story.id, actorKey)
    .first();

  if (user) {
    const [readsRes, histRow, followRow, bmkRow, colRes, inColRes] = await Promise.all([
      c.env.DB.prepare('SELECT chapter_id FROM chapter_reads WHERE user_id = ? AND story_id = ?')
        .bind(user.id, story.id)
        .all<{ chapter_id: string }>(),
      c.env.DB.prepare('SELECT last_chapter_number FROM reading_history WHERE user_id = ? AND story_id = ?')
        .bind(user.id, story.id)
        .first<{ last_chapter_number: number }>(),
      c.env.DB.prepare("SELECT 1 FROM follows WHERE user_id = ? AND target_type = 'story' AND target_id = ?")
        .bind(user.id, story.id)
        .first(),
      c.env.DB.prepare('SELECT 1 FROM bookmarks WHERE user_id = ? AND story_id = ?')
        .bind(user.id, story.id)
        .first(),
      c.env.DB.prepare('SELECT * FROM collections WHERE owner_id = ? ORDER BY updated_at DESC')
        .bind(user.id)
        .all<CollectionRow>(),
      c.env.DB.prepare(
        `SELECT ci.collection_id
         FROM collection_items ci
         JOIN collections col ON col.id = ci.collection_id
         WHERE col.owner_id = ? AND ci.story_id = ?`
      )
        .bind(user.id, story.id)
        .all<{ collection_id: string }>(),
    ]);
    for (const r of readsRes.results || []) readChapterIds.add(r.chapter_id);
    for (const ic of inColRes.results || []) storyCollectionIds.add(ic.collection_id);
    lastReadChapterNum = histRow?.last_chapter_number || null;
    isFollowing = Boolean(followRow);
    isBookmarked = Boolean(bmkRow);
    userCollections = colRes.results || [];
  }

  return c.html(
    <StoryDetailPage
      user={user}
      unreadNotifications={unread}
      story={story}
      tags={tags}
      chapters={chapters}
      chapterPagination={chapterPage}
      readChapterIds={readChapterIds}
      lastReadChapterNum={lastReadChapterNum}
      isFollowing={isFollowing}
      isBookmarked={isBookmarked}
      hasKudos={Boolean(kudosRow)}
      reviews={reviews}
      seriesList={seriesList}
      coauthors={coauthors}
      userCollections={userCollections}
      storyCollectionIds={storyCollectionIds}
      similarStories={similarStories}
      recentNominations={recentNominations}
      nominationStatus={nominationStatus}
      canManageChapters={canManageChapters}
      canDeleteStory={canDeleteStory}
      message={c.req.query('msg')}
    />
  );
});

app.get('/story/:slug/chapter/:num', async (c) => {
  const user = c.get('user');
  const story = await getStoryBySlug(c.env.DB, c.req.param('slug'));
  if (!story) return c.text('Không tìm thấy truyện.', 404);

  const canManage = user ? await canEditStory(c.env.DB, story.id, user.id, isAdminRole(user.role)) : false;
  if (!story.is_published && !canManage) {
    return c.text('Tác phẩm này đang tạm ẩn.', 404);
  }

  const chapterNum = Number(c.req.param('num'));
  if (!Number.isFinite(chapterNum) || chapterNum < 1) {
    return c.text('Số chương không hợp lệ.', 404);
  }
  const nav = await getStoryChapterWithNeighbors(
    c.env.DB,
    story.id,
    chapterNum,
    canManage,
    story.chapter_count
  );
  if (!nav.chapter) return c.text('Không tìm thấy chương này.', 404);

  const chapter = nav.chapter;
  const isOwnerOrAdmin = Boolean(canManage || (user && (user.id === story.author_id || isAdminRole(user.role))));
  const currentUrl = `/story/${story.slug}/chapter/${chapter.chapter_number}`;

  // Content Gating: 1) Age Gate (M/E), 2) VIP Gate, 3) Chapter Password Gate
  if (!isOwnerOrAdmin && (story.rating === 'E' || story.rating === 'M') && getCookie(c, 'omninovel_age_ok') !== '1') {
    return c.html(
      <ContentGatePage
        user={user}
        story={story}
        chapterId={chapter.id}
        chapterNumber={chapter.chapter_number}
        gateType="age"
        redirectTo={currentUrl}
      />
    );
  }
  if (!isOwnerOrAdmin && chapter.is_vip && !user) {
    return c.html(
      <ContentGatePage
        user={user}
        story={story}
        chapterId={chapter.id}
        chapterNumber={chapter.chapter_number}
        gateType="vip"
        redirectTo={currentUrl}
      />
    );
  }
  if (!isOwnerOrAdmin && chapter.password_hash && getCookie(c, `omninovel_unlock_${chapter.id}`) !== '1') {
    return c.html(
      <ContentGatePage
        user={user}
        story={story}
        chapterId={chapter.id}
        chapterNumber={chapter.chapter_number}
        gateType="password"
        redirectTo={currentUrl}
        error={c.req.query('gate_err')}
      />
    );
  }

  // Do NOT increment views on SSR HTML render (prevents bots/crawlers & accidental bounces).
  // Only persist reading history for logged-in readers; actual view counting happens via
  // POST /api/chapters/:id/view once dwell time + scroll depth thresholds are satisfied.
  ensureVisitorCookie(c);

  const [viewToken, viewSettings, comments, paragraphCounts, unread, nominationStatus] = await Promise.all([
    createChapterViewToken(c.env, chapter.id, story.id),
    getViewSettings(c.env.DB),
    listComments(c.env.DB, {
      storyId: story.id,
      chapterId: chapter.id,
      viewerUserId: user?.id || null,
      storyAuthorId: story.author_id,
    }),
    getParagraphCommentCounts(c.env.DB, chapter.id),
    getUnreadNotificationCount(c.env.DB, user?.id),
    user ? getUserNominationStatus(c.env.DB, user.id) : Promise.resolve(null),
    hydrateChapterContent(c.env, chapter),
    recordReadingHistoryOnly(c.env.DB, story.id, chapter.id, chapter.chapter_number, user?.id),
  ]);

  return c.html(
    <ReaderPage
      user={user}
      unreadNotifications={unread}
      story={story}
      chapter={chapter}
      prevNum={nav.prevNum}
      nextNum={nav.nextNum}
      totalChapters={nav.totalChapters}
      comments={comments}
      paragraphCounts={paragraphCounts}
      viewToken={chapter.is_published ? viewToken : ''}
      viewConfig={{
        minReadSeconds: viewSettings.min_read_seconds,
        minScrollPercent: viewSettings.min_scroll_percent,
        minChapterWords: viewSettings.min_chapter_words,
      }}
      nominationStatus={nominationStatus}
      canManage={canManage}
      r2CdnUrl={getR2CdnBaseUrl(c.env)}
    />
  );
});

// --- PHASE 2 SSR PAGES: Library, Collections, Series, Notifications ---
app.get('/library', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [lib, unread] = await Promise.all([
    getUserLibrary(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <LibraryPage
      user={user}
      unreadNotifications={unread}
      history={lib.history}
      following={lib.following}
      bookmarks={lib.bookmarks}
      collections={lib.collections}
      mutes={lib.mutes}
      message={c.req.query('msg')}
    />
  );
});

app.get('/collections', async (c) => {
  const user = c.get('user');
  const rawSort = c.req.query('sort') || 'featured';
  const sort = (['featured', 'likes', 'items', 'recent'].includes(rawSort)
    ? rawSort
    : 'featured') as 'featured' | 'likes' | 'items' | 'recent';
  const taste = String(c.req.query('taste') || '').trim();

  const [collections, unread] = await Promise.all([
    listDiscoverCollections(c.env.DB, {
      viewerUserId: user?.id || null,
      sort,
      taste,
      limit: 48,
    }),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);
  return c.html(
    <CollectionsPage
      user={user}
      unreadNotifications={unread}
      collections={collections}
      sort={sort}
      taste={taste}
      message={c.req.query('msg')}
    />
  );
});

app.get('/collections/:slug', async (c) => {
  const user = c.get('user');
  await ensureCollectionEnhancementsOnce(c.env.DB);
  const col = await c.env.DB.prepare(
    `SELECT col.*,
            u.display_name AS owner_name,
            COALESCE(col.is_featured, 0) AS is_featured,
            COALESCE(col.likes_count, 0) AS likes_count,
            COALESCE(col.taste_tags, '') AS taste_tags,
            CASE WHEN cl.user_id IS NOT NULL THEN 1 ELSE 0 END AS viewer_liked
     FROM collections col
     JOIN users u ON u.id = col.owner_id
     LEFT JOIN collection_likes cl ON cl.collection_id = col.id AND cl.user_id = ?
     WHERE col.slug = ? LIMIT 1`
  )
    .bind(user?.id || '', c.req.param('slug'))
    .first<CollectionRow>();
  if (!col) return c.text('Không tìm thấy bộ sưu tập.', 404);

  const canManage = Boolean(user && (user.id === col.owner_id || isAdminRole(user.role)));
  if (!col.is_public && !canManage) {
    return c.text('Bộ sưu tập này đang ở chế độ riêng tư.', 403);
  }

  const [itemsRes, unread, availRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, ci.curator_note
       FROM collection_items ci
       JOIN stories s ON s.id = ci.story_id
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       WHERE ci.collection_id = ?
       ORDER BY ci.added_at DESC`
    )
      .bind(col.id)
      .all<StoryRow & { curator_note: string }>(),
    getUnreadNotificationCount(c.env.DB, user?.id),
    canManage
      ? c.env.DB.prepare(
          `SELECT s.id, s.slug, s.title, COALESCE(p.name, u.display_name) AS author_name
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           WHERE (s.is_published = 1 OR s.author_id = ?)
             AND s.id NOT IN (SELECT story_id FROM collection_items WHERE collection_id = ?)
           ORDER BY s.updated_at DESC
           LIMIT 150`
        )
          .bind(user?.id || '', col.id)
          .all<{ id: string; slug: string; title: string; author_name: string }>()
      : Promise.resolve({ results: [] as { id: string; slug: string; title: string; author_name: string }[] }),
  ]);

  return c.html(
    <CollectionDetailPage
      user={user}
      unreadNotifications={unread}
      collection={col}
      items={itemsRes.results || []}
      canManage={canManage}
      availableStories={availRes.results || []}
      message={c.req.query('msg')}
    />
  );
});

app.get('/series/:slug', async (c) => {
  const user = c.get('user');
  const ser = await c.env.DB.prepare(
    `SELECT se.*, u.display_name AS author_name
     FROM series se
     JOIN users u ON u.id = se.author_id
     WHERE se.slug = ? LIMIT 1`
  )
    .bind(c.req.param('slug'))
    .first<SeriesRow>();
  if (!ser) return c.text('Không tìm thấy Series.', 404);

  const [storiesRes, unread] = await Promise.all([
    c.env.DB.prepare(
      `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, si.position
       FROM series_items si
       JOIN stories s ON s.id = si.story_id
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       WHERE si.series_id = ?
       ORDER BY si.position ASC`
    )
      .bind(ser.id)
      .all<StoryRow & { position: number }>(),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);

  return c.html(
    <SeriesDetailPage
      user={user}
      unreadNotifications={unread}
      series={ser}
      stories={storiesRes.results || []}
    />
  );
});

app.get('/notifications', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [notifications, unread] = await Promise.all([
    getUserNotifications(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <NotificationsPage user={user} unreadNotifications={unread} notifications={notifications} />
  );
});

// --- PHASE 3 SSR PAGES: Challenges, News CMS, Author Analytics ---
app.get('/challenges', async (c) => {
  const user = c.get('user');
  const [challenges, challengeEntries, recentVotes, userStoriesRes, nominationStatus, unread] =
    await Promise.all([
      listChallenges(c.env.DB),
      listAllChallengeEntries(c.env.DB),
      listRecentChallengeVotes(c.env.DB, null, 25),
      user
        ? c.env.DB.prepare('SELECT id, slug, title FROM stories WHERE author_id = ? ORDER BY updated_at DESC')
            .bind(user.id)
            .all<StoryRow>()
        : Promise.resolve({ results: [] as StoryRow[] }),
      user ? getUserNominationStatus(c.env.DB, user.id) : Promise.resolve(null),
      getUnreadNotificationCount(c.env.DB, user?.id),
    ]);
  return c.html(
    <ChallengesPage
      user={user}
      unreadNotifications={unread}
      challenges={challenges}
      challengeEntries={challengeEntries}
      recentVotes={recentVotes}
      nominationStatus={nominationStatus}
      userStories={userStoriesRes.results || []}
      message={c.req.query('msg')}
    />
  );
});

app.get('/news', async (c) => {
  const user = c.get('user');
  const [posts, unread] = await Promise.all([
    listNewsPosts(c.env.DB),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);
  return c.html(<NewsPage user={user} unreadNotifications={unread} posts={posts} />);
});

app.get('/analytics', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [data, unread] = await Promise.all([
    getAuthorAnalytics(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <AuthorAnalyticsPage
      user={user}
      unreadNotifications={unread}
      summary={data.summary}
      stories={data.stories}
    />
  );
});

// --- ACCOUNT PROFILE (/profile) & PUBLIC PROFILE (/u/:username) ---
app.get('/profile', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const [profile, analytics, fCount, bCount, pseuds, unread, nominationStatus, nominationLedger] =
    await Promise.all([
      c.env.DB.prepare(
        'SELECT id, email, username, display_name, avatar_url, bio, role, created_at FROM users WHERE id = ? LIMIT 1'
      )
        .bind(user.id)
        .first<ProfileDetails>(),
      getAuthorAnalytics(c.env.DB, user.id),
      c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM follows WHERE user_id = ?').bind(user.id).first<{ cnt: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM bookmarks WHERE user_id = ?').bind(user.id).first<{ cnt: number }>(),
      listUserPseuds(c.env.DB, user.id),
      getUnreadNotificationCount(c.env.DB, user.id),
      getUserNominationStatus(c.env.DB, user.id),
      listUserNominationLedger(c.env.DB, user.id, 15),
    ]);

  if (!profile) return c.redirect('/auth');

  return c.html(
    <ProfilePage
      user={user}
      unreadNotifications={unread}
      profile={profile}
      stats={{
        stories: analytics.summary.story_count,
        views: analytics.summary.total_views,
        kudos: analytics.summary.total_kudos,
        following: fCount?.cnt || 0,
        bookmarks: bCount?.cnt || 0,
      }}
      pseuds={pseuds}
      stories={analytics.stories}
      nominationStatus={nominationStatus}
      nominationLedger={nominationLedger}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/u/:username', async (c) => {
  const user = c.get('user');
  const profile = await c.env.DB.prepare(
    'SELECT id, email, username, display_name, avatar_url, bio, role, created_at FROM users WHERE username = ? LIMIT 1'
  )
    .bind(c.req.param('username'))
    .first<ProfileDetails>();
  if (!profile) return c.text('Không tìm thấy hồ sơ thành viên.', 404);

  const [pseuds, storiesRes, seriesRes, colsRes, unread] = await Promise.all([
    listUserPseuds(c.env.DB, profile.id),
    c.env.DB.prepare('SELECT * FROM stories WHERE author_id = ? AND is_published = 1 ORDER BY updated_at DESC LIMIT 30')
      .bind(profile.id)
      .all<StoryRow>(),
    c.env.DB.prepare('SELECT * FROM series WHERE author_id = ? ORDER BY created_at DESC LIMIT 20')
      .bind(profile.id)
      .all<SeriesRow>(),
    c.env.DB.prepare('SELECT * FROM collections WHERE owner_id = ? AND is_public = 1 ORDER BY updated_at DESC LIMIT 20')
      .bind(profile.id)
      .all<CollectionRow>(),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);

  return c.html(
    <PublicProfilePage
      user={user}
      unreadNotifications={unread}
      profile={profile}
      pseuds={pseuds}
      stories={storiesRes.results || []}
      seriesList={seriesRes.results || []}
      collections={colsRes.results || []}
    />
  );
});

const renderAuthHandler = async (c: any) => {
  const user = c.get('user');
  const clerkConfig = await getClerkConfig(c.env);
  return c.html(
    <AuthPage
      user={user}
      googleEnabled={Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET)}
      allowDevAuth={c.env.ALLOW_DEV_AUTH === 'true'}
      clerkConfig={clerkConfig}
      error={c.req.query('error')}
      message={c.req.query('msg')}
    />
  );
};
app.get('/auth', renderAuthHandler);
app.get('/auth/*', renderAuthHandler);

app.get('/forgot-password', (c) => {
  const user = c.get('user');
  return c.html(
    <ForgotPasswordPage
      user={user}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/reset-password', async (c) => {
  const user = c.get('user');
  const token = String(c.req.query('token') || '').trim();
  const verified = token ? await verifyPasswordResetToken(c.env.DB, token) : null;
  return c.html(
    <ResetPasswordPage
      user={user}
      token={token}
      validEmail={verified?.email || null}
      error={c.req.query('err')}
    />
  );
});

// --- PUBLIC LEGAL & OAUTH COMPLIANCE PAGES (Required by Meta / Facebook & Google OAuth Live Mode) ---
app.get('/privacy', (c) => {
  const user = c.get('user');
  return c.html(
    <Layout title="Chính Sách Quyền Riêng Tư" user={user} activePath="/privacy">
      <div class="card" style="max-width:780px;margin:28px auto;line-height:1.75;">
        <h1 style="margin-top:0;">Chính Sách Quyền Riêng Tư — Thế Giới Mới</h1>
        <p class="muted">Cập nhật lần cuối: 26/12/2026 · Tên miền chính thức: thegioimoiomninovel.id.vn</p>
        <h3>1. Thông tin chúng tôi thu thập</h3>
        <p>
          Khi bạn đăng ký hoặc đăng nhập vào <strong>Thế Giới Mới</strong> (qua Email, Google, Facebook hoặc Apple), hệ thống chỉ lưu trữ các thông tin định danh cơ bản gồm: tên hiển thị, ảnh đại diện (nếu có) và địa chỉ email liên hệ để đồng bộ tủ sách, lịch sử đọc truyện và tác phẩm sáng tác của bạn.
        </p>
        <h3>2. Mục đích sử dụng dữ liệu</h3>
        <p>
          Dữ liệu của bạn chỉ được dùng để xác thực tài khoản, lưu tiến độ đọc chương, gửi thông báo chương mới hoặc khôi phục mật khẩu theo yêu cầu của chính bạn. Chúng tôi tuyệt đối không bán hoặc chia sẻ thông tin cá nhân của độc giả cho bên thứ ba vì mục đích quảng cáo.
        </p>
        <h3>3. Bảo mật &amp; Quyền của người dùng</h3>
        <p>
          Mọi kết nối đều được mã hóa qua HTTPS/TLS. Bạn có toàn quyền chỉnh sửa hồ sơ hoặc yêu cầu xóa toàn bộ dữ liệu tài khoản bất cứ lúc nào theo hướng dẫn tại trang{' '}
          <a href="/data-deletion" style="color:var(--accent);font-weight:600;">Yêu cầu xóa dữ liệu người dùng</a>.
        </p>
      </div>
    </Layout>
  );
});

app.get('/terms', (c) => {
  const user = c.get('user');
  return c.html(
    <Layout title="Điều Khoản Dịch Vụ" user={user} activePath="/terms">
      <div class="card" style="max-width:780px;margin:28px auto;line-height:1.75;">
        <h1 style="margin-top:0;">Điều Khoản Dịch Vụ — Thế Giới Mới</h1>
        <p class="muted">Cập nhật lần cuối: 26/12/2026 · Nền tảng đọc &amp; sáng tác tiểu thuyết trực tuyến</p>
        <h3>1. Quy định chung</h3>
        <p>
          Khi truy cập và sử dụng <strong>Thế Giới Mới</strong> (<code>https://thegioimoiomninovel.id.vn</code>), bạn đồng ý tuân thủ các quy tắc cộng đồng văn minh, tôn trọng bản quyền tác giả và không đăng tải nội dung vi phạm pháp luật.
        </p>
        <h3>2. Nội dung &amp; Bản quyền</h3>
        <p>
          Tác giả giữ quyền sở hữu đối với các tác phẩm sáng tác gốc do mình đăng tải. Ban quản trị có quyền ẩn hoặc gỡ bỏ các nội dung vi phạm tiêu chuẩn cộng đồng hoặc nhận được khiếu nại bản quyền hợp lệ.
        </p>
        <h3>3. Tài khoản người dùng</h3>
        <p>
          Người dùng chịu trách nhiệm bảo mật thông tin đăng nhập của mình. Nếu phát hiện truy cập trái phép, vui lòng đổi mật khẩu hoặc liên hệ quản trị viên qua email <code>trungykh2017@gmail.com</code>.
        </p>
      </div>
    </Layout>
  );
});

app.get('/data-deletion', (c) => {
  const user = c.get('user');
  return c.html(
    <Layout title="Hướng Dẫn Xóa Dữ Liệu Người Dùng" user={user} activePath="/data-deletion">
      <div class="card" style="max-width:780px;margin:28px auto;line-height:1.75;">
        <h1 style="margin-top:0;">Hướng Dẫn Xóa Dữ Liệu Người Dùng (User Data Deletion)</h1>
        <p>
          Nếu bạn đã đăng nhập vào <strong>Thế Giới Mới</strong> bằng Facebook, Google, Apple hoặc Email và muốn xóa hoàn toàn tài khoản cùng toàn bộ dữ liệu liên quan khỏi hệ thống của chúng tôi, bạn có thể thực hiện theo 2 cách sau:
        </p>
        <ol>
          <li>
            <strong>Gỡ liên kết trên Facebook:</strong> Vào Facebook của bạn → <em>Cài đặt &amp; quyền riêng tư → Cài đặt → Ứng dụng và trang web</em> → tìm <strong>Thế Giới Mới</strong> và bấm <strong>Gỡ</strong>.
          </li>
          <li>
            <strong>Yêu cầu xóa vĩnh viễn dữ liệu trên Thế Giới Mới:</strong> Gửi email từ địa chỉ tài khoản của bạn tới{' '}
            <code>trungykh2017@gmail.com</code> với tiêu đề <em>"Yêu cầu xóa dữ liệu tài khoản Thế Giới Mới"</em>. Hệ thống quản trị sẽ xóa toàn bộ hồ sơ, lịch sử đọc và liên kết OAuth của bạn trong vòng 24 giờ.
          </li>
        </ol>
      </div>
    </Layout>
  );
});

app.get('/studio', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const [storiesRes, categoriesRes, pseuds, seriesRes, unread, viewSettings] = await Promise.all([
    c.env.DB.prepare(
      `SELECT DISTINCT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       LEFT JOIN story_coauthors sc ON sc.story_id = s.id
       WHERE s.author_id = ? OR sc.user_id = ?
       ORDER BY s.updated_at DESC`
    )
      .bind(user.id, user.id)
      .all<StoryRow>(),
    c.env.DB.prepare(
      "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
    ).all<CategoryItem>(),
    listUserPseuds(c.env.DB, user.id),
    c.env.DB.prepare('SELECT * FROM series WHERE author_id = ? ORDER BY created_at DESC')
      .bind(user.id)
      .all<SeriesRow>(),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
  ]);

  return c.html(
    <StudioPage
      user={user}
      unreadNotifications={unread}
      stories={storiesRes.results || []}
      categories={categoriesRes.results || []}
      pseuds={pseuds}
      seriesList={seriesRes.results || []}
      minChapterWords={viewSettings.min_chapter_words}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/convert-studio', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const [storiesRes, categoriesRes, pseuds, unread, viewSettings] = await Promise.all([
    c.env.DB.prepare(
      `SELECT DISTINCT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug
       FROM stories s
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       LEFT JOIN story_coauthors sc ON sc.story_id = s.id
       WHERE (s.author_id = ? OR sc.user_id = ?) AND s.work_type IN ('convert', 'translated')
       ORDER BY s.updated_at DESC`
    )
      .bind(user.id, user.id)
      .all<StoryRow>(),
    c.env.DB.prepare(
      "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
    ).all<CategoryItem>(),
    listUserPseuds(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
  ]);

  return c.html(
    <ConvertStudioPage
      user={user}
      unreadNotifications={unread}
      stories={storiesRes.results || []}
      categories={categoriesRes.results || []}
      pseuds={pseuds}
      minChapterWords={viewSettings.min_chapter_words}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/translate-studio', (c) => c.redirect('/convert-studio'));

// --- AUTHOR WORK & CHAPTER MANAGEMENT SSR PAGES ---
app.get('/studio/story/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const storyId = c.req.param('id');
  const story = await getStoryById(c.env.DB, storyId);
  if (!story) return c.text('Không tìm thấy tác phẩm.', 404);

  const allowed = await canEditStory(c.env.DB, story.id, user.id, isAdminRole(user.role));
  if (!allowed) return c.text('Bạn không có quyền quản lý tác phẩm này.', 403);

  const canDeleteStory = user.id === story.author_id || isAdminRole(user.role);
  const chPage = Math.max(1, Number(c.req.query('page')) || 1);
  const chSort = c.req.query('sort') === 'desc' ? 'desc' : 'asc';
  const chQuery = String(c.req.query('q') || '').trim();

  const [tags, chapterPage, categoriesRes, pseuds, coauthors, unread, viewSettings] = await Promise.all([
    getStoryTags(c.env.DB, story.id),
    getStoryChaptersPage(c.env.DB, story.id, {
      includeDrafts: true,
      page: chPage,
      pageSize: 50,
      sort: chSort,
      q: chQuery,
      knownPublishedCount: story.chapter_count,
    }),
    c.env.DB.prepare(
      "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
    ).all<CategoryItem>(),
    listUserPseuds(c.env.DB, story.author_id),
    getStoryCoauthors(c.env.DB, story.id),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
  ]);

  return c.html(
    <ManageStoryPage
      user={user}
      unreadNotifications={unread}
      story={story}
      tags={tags}
      chapters={chapterPage.chapters}
      chapterPagination={chapterPage}
      categories={categoriesRes.results || []}
      pseuds={pseuds}
      coauthors={coauthors}
      canDeleteStory={canDeleteStory}
      minChapterWords={viewSettings.min_chapter_words}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/studio/chapter/:id', async (c) => {
  const user = c.get('user');
  if (!user) {
    const reqUrl = new URL(c.req.url);
    return c.redirect('/auth?next=' + encodeURIComponent(reqUrl.pathname + reqUrl.search));
  }

  const chapter = await getChapterById(c.env.DB, c.req.param('id'));
  if (!chapter) return c.text('Không tìm thấy chương.', 404);

  const story = await getStoryById(c.env.DB, chapter.story_id);
  if (!story) return c.text('Không tìm thấy tác phẩm của chương này.', 404);

  const allowed = await canEditStory(c.env.DB, story.id, user.id, isAdminRole(user.role));
  if (!allowed) return c.text('Bạn không có quyền chỉnh sửa chương này.', 403);

  const feedbackId = String(c.req.query('feedback_id') || '').trim();

  const [adjacent, unread, viewSettings, feedbackTicket] = await Promise.all([
    getAdjacentChapterIds(c.env.DB, story.id, chapter.chapter_number),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
    feedbackId ? getFeedbackTicketById(c.env.DB, feedbackId) : Promise.resolve(null),
    hydrateChapterContent(c.env, chapter),
  ]);

  const prevChapterId = adjacent.prevChapterId;
  const nextChapterId = adjacent.nextChapterId;

  return c.html(
    <EditChapterPage
      user={user}
      unreadNotifications={unread}
      story={story}
      chapter={chapter}
      prevChapterId={prevChapterId}
      nextChapterId={nextChapterId}
      minChapterWords={viewSettings.min_chapter_words}
      feedbackTicket={feedbackTicket}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/admin', async (c) => {
  const user = c.get('user');
  if (!user || !isAdminRole(user.role)) {
    return c.redirect('/auth?error=' + encodeURIComponent('Bạn cần đăng nhập bằng tài khoản Gmail có quyền Quản trị viên.'));
  }

  const [uCount, sCount, cCount, vCount, whitelistRes, usersRes, flagsRes, tagsRes, storiesAdminRes, challenges, challengeEntries, allCollections, reportsRes, wfRes, auditRes, unread, viewStats, emailConfig, emailLogs, sentryConfig, errorLogs, clerkConfig, posthogConfig, analyticsLogs, upstashConfig, upstashMetrics, pineconeConfig, pineconeStats, shardingOverview, r2Overview, announcement, feedbackTickets, chatThreads, trollBoxSettings] =
    await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM stories').first<{ cnt: number }>(),
      c.env.DB.prepare(
        `SELECT (SELECT COALESCE(SUM(chapter_count), 0) FROM stories) +
                (SELECT COUNT(*) FROM chapters WHERE pack_shard = 0 AND is_published = 0) AS cnt`
      ).first<{ cnt: number }>(),
      c.env.DB.prepare('SELECT COALESCE(SUM(views), 0) AS cnt FROM stories').first<{ cnt: number }>(),
      c.env.DB.prepare('SELECT email, role, note, added_by_email, created_at FROM admin_whitelist ORDER BY created_at DESC').all<{
        email: string;
        role: string;
        note: string;
        added_by_email: string;
        created_at: string;
      }>(),
      c.env.DB.prepare('SELECT id, email, display_name, role, created_at FROM users ORDER BY created_at DESC LIMIT 20').all<{
        id: string;
        email: string;
        display_name: string;
        role: string;
        created_at: string;
      }>(),
      c.env.DB.prepare('SELECT key, enabled, description FROM feature_flags ORDER BY key ASC').all<{
        key: string;
        enabled: number;
        description: string;
      }>(),
      c.env.DB.prepare('SELECT id, slug, name, tag_type, canonical_tag_id, usage_count FROM tags ORDER BY usage_count DESC LIMIT 100').all<TagRow>(),
      c.env.DB.prepare(
        `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         ORDER BY s.created_at DESC LIMIT 50`
      ).all<StoryRow>(),
      listChallenges(c.env.DB, 100),
      listAllChallengeEntries(c.env.DB),
      listDiscoverCollections(c.env.DB, { viewerUserId: user.id, sort: 'featured', limit: 60 }),
      c.env.DB.prepare('SELECT id, target_type, target_id, reason, status, created_at FROM reports ORDER BY created_at DESC LIMIT 30').all<ReportRow>(),
      c.env.DB.prepare('SELECT id, word, replacement FROM word_filters ORDER BY created_at DESC').all<WordFilterRow>(),
      c.env.DB.prepare('SELECT id, actor_email, action, target, details, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 20').all<AuditLogRow>(),
      getUnreadNotificationCount(c.env.DB, user.id),
      getViewSystemStats(c.env.DB),
      getEmailConfig(c.env),
      getRecentEmailLogs(c.env.DB, 15),
      getSentryConfig(c.env),
      getRecentErrorLogs(c.env.DB, 20),
      getClerkConfig(c.env),
      getPostHogConfig(c.env),
      getRecentAnalyticsLogs(c.env.DB, 20),
      getUpstashConfig(c.env),
      getUpstashLiveMetrics(c.env),
      getPineconeConfig(c.env),
      getPineconeLiveStats(c.env),
      getShardingOverview(c.env),
      getR2Overview(c.env),
      getSiteAnnouncement(c.env.DB),
      listFeedbackTickets(c.env.DB, { limit: 60 }),
      listAdminChatThreads(c.env.DB, 'all', 40),
      getTrollBoxSettings(c.env.DB),
    ]);

  return c.html(
    <AdminPage
      user={user}
      unreadNotifications={unread}
      stats={{
        users: uCount?.cnt || 0,
        stories: sCount?.cnt || 0,
        chapters: cCount?.cnt || 0,
        views: vCount?.cnt || 0,
      }}
      envAdmins={Array.from(getEnvAdminEmails(c.env))}
      whitelist={whitelistRes.results || []}
      users={usersRes.results || []}
      flags={flagsRes.results || []}
      allTags={tagsRes.results || []}
      allStories={storiesAdminRes.results || []}
      challenges={challenges}
      challengeEntries={challengeEntries}
      allCollections={allCollections}
      reports={reportsRes.results || []}
      wordFilters={wfRes.results || []}
      auditLogs={auditRes.results || []}
      viewStats={viewStats}
      emailConfig={emailConfig}
      emailLogs={emailLogs}
      sentryConfig={sentryConfig}
      errorLogs={errorLogs}
      clerkConfig={clerkConfig}
      posthogConfig={posthogConfig}
      analyticsLogs={analyticsLogs}
      upstashConfig={upstashConfig}
      upstashMetrics={upstashMetrics}
      pineconeConfig={pineconeConfig}
      pineconeStats={pineconeStats}
      shardingOverview={shardingOverview}
      r2Overview={r2Overview}
      announcement={announcement}
      feedbackTickets={feedbackTickets}
      chatThreads={chatThreads}
      trollBoxSettings={trollBoxSettings}
      trollBoxDoBound={Boolean(c.env.TROLL_BOX_DO)}
      message={c.req.query('msg')}
    />
  );
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      ensurePerformanceIndexesOnce(env.DB)
        .then(() => flushPendingViews(env))
        .catch((err) =>
          /exceeded D1.*daily row read limit/i.test(String(err))
            ? undefined
            : captureServerException(env, err, {
                source: 'cron',
          url: 'cron://*/5 * * * * (flushPendingViews)',
          method: 'CRON',
        })
      )
    );
  },
};
