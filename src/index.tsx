/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppVariables, CategoryItem, CollectionRow, Env, SeriesRow, StoryRow, TagRow } from './types';
import { createSessionCookie, getEnvAdminEmails, getSessionUser, isAdminRole, verifyChapterUnlockValue } from './lib/auth';
import { getR2CdnBaseUrl, serveMediaFromR2 } from './lib/r2';
import { isD1OverloadError, optionalD1, withD1Retry } from './lib/d1-resilience';
import { BUILD_VERSION } from './lib/build-version';
import {
  collectStoryIds,
  isCompleteHomeLatest,
  isCompleteHomeShared,
  isHomeDegraded,
  withFreshChapterCounts,
} from './lib/home-health';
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
  SECONDARY_CATEGORIES_SQL,
  browseStories,
  browseStoriesPaginated,
  ensurePerformanceIndexesOnce,
  getAdjacentChapterIds,
  getBoardRankedStories,
  getChapterById,
  getRankedStories,
  getStoryById,
  getStoryBySlug,
  getRelatedStories,
  getStoryChaptersPage,
  getChapterPageCore,
  getStoryChapterWithNeighbors,
  type ChapterAccessFilter,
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
  listCommentsPage,
  getReviewEligibility,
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
  NotFoundPage,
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
  maybeSyncAllStoriesToPinecone,
  searchPineconeSemanticStories,
} from './lib/pinecone-service';
import { getShardingOverview, hydrateChapterContent } from './lib/shard-service';
import { getR2Overview, migratePrivateR2Batch } from './lib/r2';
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
import { FeedbackTicketDetailPage, FeedbackTicketsPage, ImportPreviewPage, SettingsPage, StoryRequestDetailPage, StoryRequestsPage } from './ui/dot5-pages';
import { confirmEmailChange, expireStoryRequests, getPublicUploaderStats, getStoryRequest, getUserSettings, listRecentUploaderNominations, listStoryRequests, processDueAccountDeletions } from './lib/dot5-service';
import { expireImportJobs, getImportJob } from './lib/import-service';
import { getTtsPreferences } from './lib/reader-service';
import { getChapterAutosave, getStoryCategoryIds, listGlossaryTerms, listTagSuggestions, processScheduledPublications } from './lib/studio-service';
import { getReporterFeedbackTicket, listReporterFeedbackTickets } from './lib/support-service';
import { ensureDot5Schema, isSameOriginRequest, safeLocalPath } from './lib/dot5-schema';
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
import {
  applySeoEnvironmentToHtml,
  assignAbVariant,
  buildSitemapIndex,
  buildSitemapSegment,
  ensureDot6Schema,
  etagForBody,
  getPersonalizationEnabled,
  getRecommendations,
  ifNoneMatchMatches,
  isNoIndexSite,
  publicCacheHeaders,
  resyncFtsBatch,
  resolveStorySlugRedirect,
  robotsTxt,
} from './lib/dot6-service';
import { syncStoryFts } from './lib/novel-service';
import { getAdminDashboard, getAuthorAnalyticsPeriod, getChapterIntegrity, listAdminTable, listModerationQueue, listStudioStories, type AdminEntity } from './lib/admin-service';
import { getVipPaymentConfig, listOriginalStories } from './lib/monetization-service';
import { getVipEntitlement } from './lib/sepay-service';
import { getPayosStatus, listPayosAdminData } from './lib/payos-service';
import {
  evaluateChapterAccess,
  getCoinBalance,
  getCoinSettings,
  getStoryCoinConfig,
  hasUnlockedChapter,
  listCoinAdminData,
  listCoinLedger,
} from './lib/coin-service';
import { CoinGatePage, CoinPage, ContactPage, CopyrightPage, OriginalStoriesPage, VipPage } from './ui/monetization-pages';
import {
  getAuthorPayoutSummary,
  getPayoutProfile,
  getPayoutSettings,
  listAuthorPayoutItems,
  listAuthorRevenueRows,
  listPayoutAdminData,
} from './lib/payout-service';
import { AuthorPayoutPage } from './ui/payout-pages';

export { TrollBoxRoom };

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// Environment SEO guard: staging/preview must never be indexed, and canonical/OG
// URLs follow APP_URL instead of the production origin hard-coded in page props.
app.use('*', async (c, next) => {
  await next();
  if (!c.res) return;
  // WebSocket upgrades (101) and any other 1xx response must pass through
  // untouched: `new Response(body, { status: 101 })` throws RangeError
  // (only 200-599 may be constructed) and rebuilding/cloning would drop
  // the webSocket. Return the original response exactly as produced.
  if (c.res.status < 200 || (c.res as Response & { webSocket?: unknown }).webSocket) return;
  const headers = new Headers(c.res.headers);
  // Security headers on every response. CSP is intentionally limited to
  // framing/object/base restrictions that cannot break the inline-script UI.
  if (!headers.has('X-Content-Type-Options')) headers.set('X-Content-Type-Options', 'nosniff');
  if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!headers.has('X-Frame-Options')) headers.set('X-Frame-Options', 'SAMEORIGIN');
  if (!headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
  }
  if (!headers.has('Permissions-Policy')) {
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  }
  if ((c.env.APP_URL || '').startsWith('https://') && !headers.has('Strict-Transport-Security')) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  // Open-redirect guard: many form handlers echo a user-supplied redirect_to.
  // Only same-host redirects (and the Google OAuth entry point) may leave.
  const location = headers.get('Location');
  if (location && c.res.status >= 300 && c.res.status < 400) {
    try {
      const target = new URL(location, new URL(c.req.url).origin);
      const sameHost = target.host === new URL(c.req.url).host;
      const allowedExternal = target.protocol === 'https:' && target.hostname === 'accounts.google.com';
      if (!sameHost && !allowedExternal) headers.set('Location', '/');
    } catch {
      headers.set('Location', '/');
    }
  }
  if (isNoIndexSite(c.env)) headers.set('X-Robots-Tag', 'noindex, nofollow');
  // Signed-in/private pages (studio forms especially) must never be served
  // from a stale browser cache after a deploy.
  if (/^\/(admin|settings|studio|convert-studio|library|notifications|profile|auth)/.test(c.req.path)) {
    headers.set('Cache-Control', 'private, no-store');
  }
  const contentType = headers.get('Content-Type') || '';
  if (!contentType.includes('text/html')) {
    c.res = new Response(c.res.body, { status: c.res.status, statusText: c.res.statusText, headers });
    return;
  }
  const html = await c.res.clone().text().catch(() => '');
  if (!html) return;
  headers.delete('Content-Length');
  headers.delete('ETag');
  c.res = new Response(applySeoEnvironmentToHtml(html, c.env), {
    status: c.res.status,
    statusText: c.res.statusText,
    headers,
  });
});

// CSRF guard: every state-changing API call must be same-origin. Browsers
// always send Origin on cross-site POSTs, so this blocks forged form posts
// even where individual handlers forgot the check. SameSite=Lax session
// cookies remain as a second layer.
app.use('/api/*', async (c, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method) && !isSameOriginRequest(c.req)) {
    return c.json({ error: 'Yêu cầu không cùng nguồn.' }, 403);
  }
  await next();
});

// Guest Edge HTML Cache (180s Edge TTL for unauthenticated public pages -> ~0 D1 reads & ~0ms CPU)
app.use('*', async (c, next) => {
  if (c.req.method === 'GET') {
    const path = c.req.path;
    const isChapterPath = /^\/story\/[^/]+\/chapter\/\d+$/.test(path);
    const hasUnlockCookie = String(c.req.header('cookie') || '').includes('omninovel_unlock_');
    const isThinBrowse = path === '/browse' && Boolean(c.req.query('q') || c.req.query('keyword') || Number(c.req.query('page') || 1) > 1);
    // Chapter HTML is never guest-edge cached: VIP/password/age gates and view tokens
    // make it unsafe to share one cached copy between visitors.
    const isPublicCacheablePath =
      !isChapterPath && !hasUnlockCookie && !isThinBrowse &&
      (path === '/' || path === '/browse' || path === '/ranking' || /^\/story\/[^/]+$/.test(path));

    if (
      isPublicCacheablePath &&
      !getCookie(c, 'omninovel_session') &&
      !getCookie(c, '__session') &&
      !c.req.query('__home_refresh') &&
      !c.req.query('__omni_refresh') &&
      !c.req.query('msg') &&
      !c.req.query('err') &&
      !c.req.query('gate_err')
    ) {
      const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
      if (cache) {
        const ageOk = getCookie(c, 'omninovel_age_ok') === '1' ? '1' : '0';
        const urlObj = new URL(c.req.url);
        // Build-versioned key: a new deploy never replays the previous
        // build's HTML from the guest edge cache.
        urlObj.searchParams.set('__guest_edge_v11', ageOk + '-' + BUILD_VERSION);
        const cacheKey = new Request(urlObj.toString(), { method: 'GET' });

        let cached = await cache.match(cacheKey).catch(() => undefined);
        // A degraded render must never be replayed from the edge cache.
        if (cached && cached.headers.get('x-omni-home-degraded') === '1') {
          await cache.delete(cacheKey).catch(() => false);
          cached = undefined;
        }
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

        const resCacheControl = (c.res?.headers.get('Cache-Control') || '').toLowerCase();
        if (
          c.res &&
          c.res.status === 200 &&
          (c.res.headers.get('Content-Type') || '').includes('text/html') &&
          c.res.headers.get('x-omni-home-degraded') !== '1' &&
          !resCacheControl.includes('no-store') &&
          !resCacheControl.includes('private')
        ) {
          const clone = c.res.clone();
          const cacheHeaders = new Headers(clone.headers);
          cacheHeaders.delete('Set-Cookie');
          // Browser must revalidate every visit (no-cache); only the shared
          // edge copy may serve stale-while-revalidate. A plain public
          // max-age gets rewritten by the zone Browser Cache TTL to 4h,
          // which trapped iPhone Safari on an old homepage.
          cacheHeaders.set('Cache-Control', 'no-cache, must-revalidate');
          cacheHeaders.set('CDN-Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300');
          cacheHeaders.set('X-Omni-Public-Page', '1');
          const toStore = new Response(clone.body, { status: 200, headers: cacheHeaders });
          const clientHeaders = new Headers(c.res.headers);
          clientHeaders.set('Cache-Control', 'no-cache, must-revalidate');
          clientHeaders.set('CDN-Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300');
          clientHeaders.set('X-Omni-Public-Page', '1');
          c.res = new Response(c.res.body, { status: c.res.status, headers: clientHeaders });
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

// Lightweight build-version probe for open-tab freshness checks. Registered
// before the session middleware so it never touches D1 or personal data;
// long-lived Safari tabs poll it when they become visible again and
// self-refresh once if a newer build was deployed meanwhile.
app.get('/api/build-version', (c) =>
  c.json(
    { version: BUILD_VERSION, now: Date.now() },
    200,
    { 'Cache-Control': 'no-store, max-age=0', 'CDN-Cache-Control': 'no-store' }
  )
);

// Attach current session user to all requests & ensure D1 partial indexes once per isolate
app.use('*', async (c, next) => {
  try {
    if (
      String(c.env.APP_ENV || '').toLowerCase() !== 'production' &&
      c.executionCtx && typeof c.executionCtx.waitUntil === 'function'
    ) {
      c.executionCtx.waitUntil(
        Promise.all([
          ensurePerformanceIndexesOnce(c.env.DB),
          ensureNominationTablesOnce(c.env.DB),
          ensureChallengeVotingSchemaOnce(c.env.DB),
          ensureCollectionEnhancementsOnce(c.env.DB),
          ensureDot5Schema(c.env.DB),
          ensureDot6Schema(c.env.DB),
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

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Không tìm thấy tài nguyên.' }, 404);
  }
  // Full site layout (header/footer/nav) like every other page, instead
  // of a bare standalone document that strands the reader.
  return c.html(<NotFoundPage user={c.get('user') || null} />, 404);
});

// Global Server Exception Handler -> Non-blocking Sentry + D1 Error Logs
app.onError((err, c) => {
  const errMsg = String((err as Error)?.message || err || '');
  const isD1QuotaExceeded = /exceeded D1.*daily row read limit/i.test(errMsg);
  // Transient D1 states (long-running import holding the DB, overload,
  // 429/throttle, SQLite lock) are infrastructure weather, not code bugs:
  // Sentry 2027-01-01 06:49 VN fired on POST /api/telemetry/posthog during
  // a bulk import. Answer 503 (retryable) and keep Sentry for real bugs.
  const isTransientD1 = !isD1QuotaExceeded && isD1OverloadError(err);

  if (!isD1QuotaExceeded && !isTransientD1) {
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
          : isTransientD1
            ? 'Hệ thống đang bận xử lý dữ liệu, bạn thử lại sau ít phút nhé.'
            : 'Đã xảy ra lỗi hệ thống nội bộ. Đội ngũ kỹ thuật đã được thông báo tự động.',
      },
      isD1QuotaExceeded || isTransientD1 ? 503 : 500
    );
  }
  return c.html(
    <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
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
    isTransientD1 ? 503 : 500
  );
});

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <!-- Button face: lighter at the top, deep Khoa Huyen dark at the bottom -->
    <linearGradient id="face" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#163845"/>
      <stop offset="45%" stop-color="#0C222C"/>
      <stop offset="100%" stop-color="#071014"/>
    </linearGradient>
    <!-- Rim: gold melting into jade -->
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F7D98C"/>
      <stop offset="55%" stop-color="#D99E3F"/>
      <stop offset="100%" stop-color="#2DD4BF"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F9E2A6"/>
      <stop offset="100%" stop-color="#D99E3F"/>
    </linearGradient>
    <linearGradient id="jade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#5EEAD4"/>
      <stop offset="100%" stop-color="#14B8A6"/>
    </linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="buttonClip">
      <circle cx="256" cy="256" r="248"/>
    </clipPath>
  </defs>

  <!-- Round button: full circle face with a bright circular rim -->
  <circle cx="256" cy="256" r="248" fill="url(#face)"/>
  <g clip-path="url(#buttonClip)">
    <!-- Top gloss for the raised-button feel -->
    <ellipse cx="256" cy="66" rx="250" ry="150" fill="url(#gloss)"/>
    <!-- Gentle inner shadow pooling at the bottom -->
    <ellipse cx="256" cy="512" rx="270" ry="130" fill="#000000" opacity="0.28"/>
  </g>
  <!-- Rim + inner hairline highlight, both full circles -->
  <circle cx="256" cy="256" r="243" fill="none" stroke="url(#rim)" stroke-width="10"/>
  <circle cx="256" cy="256" r="229" fill="none" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="3"/>

  <!-- Soft mark from phuong-an-b-mem, scaled to sit inside the circle with margin -->
  <g transform="translate(256 256) scale(0.92) translate(-256 -256)">
    <!-- Jade four-point star with curved, softened points -->
    <path fill="url(#jade)" stroke="#14B8A6" stroke-width="12" stroke-linejoin="round"
          d="M256 78 Q267 130 332 152 Q267 174 256 226 Q245 174 180 152 Q245 130 256 78 Z"/>
    <!-- Soft shadow under the book -->
    <ellipse cx="256" cy="428" rx="138" ry="16" fill="#000000" opacity="0.35"/>
    <!-- Open book: gold cover, generously rounded corners -->
    <path fill="url(#gold)" stroke="#D99E3F" stroke-width="10" stroke-linejoin="round"
          d="M256 274 C221 249 171 239 128 246 Q106 250 106 272 V380 Q106 403 129 398 C174 389 221 399 256 424 C291 399 338 389 383 398 Q406 403 406 380 V272 Q406 250 384 246 C341 239 291 249 256 274 Z"/>
    <!-- Cream pages inset, also rounded -->
    <path fill="#FFF3D6" stroke="#FFF3D6" stroke-width="8" stroke-linejoin="round"
          d="M256 298 C226 277 184 269 150 274 Q134 277 134 293 V366 Q134 382 151 379 C187 373 226 381 256 402 C286 381 325 373 361 379 Q378 382 378 366 V293 Q378 277 362 274 C328 269 286 277 256 298 Z"/>
    <!-- Rounded spine -->
    <path fill="#0A1E28" opacity="0.88"
          d="M247 300 Q256 293 265 300 L263 390 Q256 397 249 390 Z"/>
  </g>
</svg>`;

app.get('/favicon.svg', () =>
  new Response(FAVICON_SVG, {
    headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' },
  })
);
// /favicon.ico và /favicon-{48,96,192}.png là file thật trong public/ (assets binding phục vụ).

const OFFLINE_SW_JS = `
// v6 (2026-12-31): iPhone still opened on an old build until manual
// reload. Navigation stays network-first with one retry and a short-lived
// offline fallback only; /sw.js and /api/build-version are never cached,
// and every page probes the build version on load/return (see layout).
const SHELL_CACHE = 'omninovel-shell-v6';
const RUNTIME_CACHE = 'omninovel-runtime-v6';
const PERSONAL_CACHE = 'omninovel-personal-v6';
const NAV_FALLBACK_MAX_AGE_MS = 60 * 60 * 1000;
const SHELL_URLS = ['/offline', '/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
const PRIVATE_PREFIXES = ['/api/', '/admin', '/settings', '/studio', '/convert-studio', '/library', '/notifications', '/profile', '/auth', '/feedback/tickets'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)).catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => ![SHELL_CACHE, RUNTIME_CACHE, PERSONAL_CACHE].includes(k)).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data.type === 'PURGE_PERSONAL') {
    event.waitUntil(Promise.all([caches.delete(PERSONAL_CACHE), caches.delete(RUNTIME_CACHE)]));
  }
  if (event.data.type === 'CACHE_CHAPTER' && event.data.url) {
    // Only chapters the page explicitly marks public-cacheable may be stored.
    event.waitUntil(
      fetch(event.data.url, { credentials: 'same-origin' }).then(async (res) => {
        if (res.ok && res.headers.get('x-omni-offline-cacheable') === '1') {
          const cache = await caches.open(PERSONAL_CACHE);
          await cache.put(event.data.url, res.clone());
        }
      }).catch(() => {})
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {}
  const title = data.title || 'Thế Giới Mới';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'Có chương mới đang chờ bạn.',
    icon: '/icons/icon-192.png',
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(clients.openWindow(url));
});

function isStorableNavigation(res, url) {
  if (!res.ok) return false;
  if (/^\/story\/[^/]+\/chapter\//.test(url.pathname)) return false;
  if (res.headers.get('x-omni-home-degraded') === '1') return false;
  const cc = (res.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  const cdnCc = (res.headers.get('cdn-cache-control') || '').toLowerCase();
  return cc.includes('public') || cdnCc.includes('public') ||
    res.headers.get('x-omni-public-page') === '1';
}

async function storeNavigationFallback(req, res) {
  const headers = new Headers(res.headers);
  headers.set('x-omni-sw-cached-at', String(Date.now()));
  const stored = new Response(res.clone().body, { status: res.status, statusText: res.statusText, headers });
  const cache = await caches.open(RUNTIME_CACHE);
  await cache.put(req, stored);
}

async function freshNavigationFallback(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req);
  if (!cached) return null;
  const cachedAt = Number(cached.headers.get('x-omni-sw-cached-at') || 0);
  if (!cachedAt || Date.now() - cachedAt > NAV_FALLBACK_MAX_AGE_MS) {
    await cache.delete(req).catch(() => false);
    return null;
  }
  return cached;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Update machinery must always hit the network.
  if (url.pathname === '/sw.js' || url.pathname === '/api/build-version') return;
  if (PRIVATE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      // Network-first, bypassing the HTTP cache so a stale HTML copy can
      // never win over the live page; one retry absorbs transient failures
      // instead of replaying an old cached homepage.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          // Second attempt drops the cache-mode override in case an older
          // Safari rejects it; HTML is max-age=0/must-revalidate anyway.
          const res = attempt === 0 ? await fetch(req, { cache: 'no-store' }) : await fetch(req);
          if (isStorableNavigation(res, url)) {
            event.waitUntil(storeNavigationFallback(req, res).catch(() => {}));
          }
          if (res.ok && res.headers.get('x-omni-offline-cacheable') === '1') {
            const clone = res.clone();
            event.waitUntil(caches.open(PERSONAL_CACHE).then((c) => c.put(req, clone)).catch(() => {}));
          }
          return res;
        } catch (e) {
          if (attempt === 0) await new Promise((r) => setTimeout(r, 300));
        }
      }
      return (await freshNavigationFallback(req)) || (await caches.match('/offline')) ||
        new Response('Ngoại tuyến', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  if (['style', 'script', 'image', 'font'].includes(req.destination) || url.pathname.startsWith('/icons/')) {
    // Stale-while-revalidate: instant from cache, refreshed in background
    // so covers/icons never stay stale forever.
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req).then((res) => {
          if (res.ok) event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
`;

app.get('/sw.js', () =>
  new Response(OFFLINE_SW_JS, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'CDN-Cache-Control': 'no-store',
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


app.get('/robots.txt', (c) => new Response(robotsTxt(c.env), {
  headers: { 'Content-Type': 'text/plain; charset=utf-8', ...publicCacheHeaders(3600, 86400) },
}));

app.get('/sitemap.xml', async (c) => {
  const body = await buildSitemapIndex(c.env);
  const etag = await etagForBody(body);
  if (ifNoneMatchMatches(c.req.header('if-none-match') || null, etag)) return new Response(null, { status: 304, headers: { ETag: etag } });
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', ETag: etag, ...publicCacheHeaders(300, 3600) } });
});

app.get('/sitemaps/:file', async (c) => {
  const match = c.req.param('file').match(/^(static|stories|chapters|categories|tags)(?:-(\d+))?\.xml$/);
  if (!match) return c.text('Không tìm thấy sitemap.', 404);
  const body = await buildSitemapSegment(c.env, match[1], Number(match[2] || 1));
  if (!body) return c.text('Không tìm thấy sitemap.', 404);
  const etag = await etagForBody(body);
  if (ifNoneMatchMatches(c.req.header('if-none-match') || null, etag)) return new Response(null, { status: 304, headers: { ETag: etag } });
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', ETag: etag, ...publicCacheHeaders(300, 3600) } });
});

app.get('/manifest.webmanifest', (c) => c.json({
  id: '/',
  name: 'Thế Giới Mới — Đọc Truyện',
  short_name: 'Thế Giới Mới',
  description: 'Thế Giới Mới — nơi bước vào thế giới mộng tưởng của bạn. Đọc truyện hot, chương mới và truyện hoàn thành.',
  lang: 'vi',
  dir: 'ltr',
  start_url: '/?source=pwa',
  scope: '/',
  display: 'standalone',
  display_override: ['standalone', 'minimal-ui'],
  background_color: '#050814',
  theme_color: '#050814',
  prefer_related_applications: false,
  categories: ['books', 'entertainment'],
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts: [
    { name: 'Kho truyện', short_name: 'Kho truyện', description: 'Duyệt kho truyện', url: '/browse', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
    { name: 'Bảng xếp hạng', short_name: 'Xếp hạng', description: 'Truyện đang hot', url: '/ranking', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
    { name: 'Tủ sách', short_name: 'Tủ sách', description: 'Truyện đang đọc dở', url: '/library', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
  ],
}, 200, { 'Content-Type': 'application/manifest+json; charset=utf-8', ...publicCacheHeaders(3600, 86400) }));

app.get('/icons/:file', async (c) => {
  const iconFile = c.req.param('file');
  const size = iconFile === 'icon-512.png' || iconFile === 'icon-maskable-512.png' ? 512 : iconFile === 'icon-192.png' ? 192 : iconFile === 'icon-180.png' ? 180 : 0;
  if (!size) return c.text('Không tìm thấy biểu tượng.', 404);
  const assets = (c.env as Env & { ASSETS?: { fetch: (req: Request) => Promise<Response> } }).ASSETS;
  if (assets) {
    const assetRes = await assets.fetch(new Request(new URL(`/icons/${iconFile}`, c.req.url))).catch(() => null);
    if (assetRes && assetRes.ok) {
      const headers = new Headers(assetRes.headers);
      headers.set('Content-Type', 'image/png');
      headers.set('Cache-Control', 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=300');
      return new Response(assetRes.body, { status: 200, headers });
    }
  }
  const svg = FAVICON_SVG.replace('<svg ', `<svg width="${size}" height="${size}" `);
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', ...publicCacheHeaders(86400, 86400) } });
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
  const rawHot = c.req.query('hot') || 'day';
  const hotPeriod = (['hour', 'day', 'week', 'month'].includes(rawHot) ? rawHot : 'day') as
    | 'hour'
    | 'day'
    | 'week'
    | 'month';
  const emptyHomeShared = {
    featured: [], topRanked: [], completed: [], recentComments: [], announcement: null,
    supportAdmins: [], categories: [], tags: [], featuredCollections: [], challengeSpotlight: null,
    topNominated: [], topRated: [], topBookmarked: [],
  } as any;
  const emptyTrollBox = {
    enabled: false, messages: [], latestSeq: 0, onlineCount: 0,
    transportMode: 'light_poll' as const, doBound: false, recommendWs: false, doThreshold: 0,
  } as any;
  // Track home block failures: a degraded render (empty fallback after a
  // D1 hiccup) is served no-store and never enters L1/Redis/edge/SW caches.
  const homeHealth = { queryFailed: false };
  const tracked = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      homeHealth.queryFailed = true;
      return fallback;
    }
  };
  const [homeShared, trollBox, latest, newest, hotStories, unread, originalHome] = await Promise.all([
    tracked(() => getOrSetOmniCache(c.env, OMNI_REDIS_CACHE_KEYS.HOME_SHARED, 60, async () => {
      const [featuredRes, topRankedRes, completedRes, recentCommentsRes, announcementRes, supportAdminsRes, categoriesRes, tagsRes, featuredCollectionsRes, challengeSpotlightRes, topNominatedRes, topRatedRes, topBookmarkedRes] = await Promise.all([
        c.env.DB.prepare(
          `SELECT s.*, COALESCE(p.name, u.display_name) AS author_name, c.name AS category_name, c.slug AS category_slug,
                  (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           LEFT JOIN categories c ON c.id = s.category_id
           WHERE s.is_published = 1 AND s.is_featured = 1
           ORDER BY s.last_chapter_at DESC LIMIT 10`
        ).all<StoryRow>(),
        getRankedStories(c.env.DB, { period: 'day', workType: 'all', limit: 10 }),
        browseStories(c.env.DB, { status: 'completed', sort: 'updated', limit: 6, throwOnError: true }),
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
        getBoardRankedStories(c.env.DB, { board: 'nominations', period: 'week', limit: 5 }),
        getBoardRankedStories(c.env.DB, { board: 'rating', limit: 5 }),
        getBoardRankedStories(c.env.DB, { board: 'bookmarks', limit: 5 }),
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
        topNominated: topNominatedRes,
        topRated: topRatedRes,
        topBookmarked: topBookmarkedRes,
      };
    }, 60_000, { shouldCache: isCompleteHomeShared }), emptyHomeShared),
    optionalD1(() => getTrollBoxSnapshot(c.env), emptyTrollBox),
    tracked(
      () =>
        user
          ? browseStories(c.env.DB, { sort: 'updated', limit: 6, viewerUserId: user.id, throwOnError: true })
          : getOrSetOmniCache(c.env, OMNI_REDIS_CACHE_KEYS.HOME_GUEST_LATEST, 45, () =>
              browseStories(c.env.DB, { sort: 'updated', limit: 6, throwOnError: true })
            , 45_000, { shouldCache: isCompleteHomeLatest }),
      [] as StoryRow[]
    ),
    tracked(() => browseStories(c.env.DB, { sort: 'newest', limit: 6, viewerUserId: user?.id, throwOnError: true }), [] as StoryRow[]),
    hotPeriod === 'day'
      ? Promise.resolve(null)
      : tracked(() => getRankedStories(c.env.DB, { period: hotPeriod, workType: 'all', limit: 10 }), null),
    optionalD1(() => getUnreadNotificationCount(c.env.DB, user?.id), 0),
    tracked(
      () => listOriginalStories(c.env.DB, { limit: 4, exclusiveOnly: true, throwOnError: true }),
      { stories: [] as StoryRow[], total: 0, page: 1, totalPages: 1 }
    ),
  ]);

  const homeDegraded = isHomeDegraded({
    queryFailed: homeHealth.queryFailed,
    shared: homeShared,
    latest,
    newest,
  });
  if (homeDegraded) {
    c.header('Cache-Control', 'no-store');
    c.header('X-Omni-Home-Degraded', '1');
  } else if (user) {
    c.header('Cache-Control', 'private, no-store');
  } else {
    // Browser revalidates every visit; only the shared edge copy may SWR.
    c.header('Cache-Control', 'no-cache, must-revalidate');
    c.header('CDN-Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300');
    c.header('X-Omni-Public-Page', '1');
    c.header('Vary', 'Cookie');
  }

  const [recommendations, personalizationEnabled] = user
    ? await Promise.all([
        getRecommendations(c.env.DB, { user, ageConfirmed: getCookie(c, 'omninovel_age_ok') === '1', limit: 8 }).catch(() => []),
        getPersonalizationEnabled(c.env.DB, user.id).catch(() => true),
      ])
    : [[], true] as [never[], boolean];
  // One fresh chapter_count snapshot for every homepage block: the
  // blocks above are cached with different TTLs (shared 60s, guest
  // latest 45s, newest/originals uncached), so a just-published chapter
  // used to show different counts per block on the same render.
  const homeStoryGroups = [
    homeShared.featured, homeShared.topRanked, homeShared.completed,
    homeShared.topNominated, homeShared.topRated, homeShared.topBookmarked,
    latest, newest, hotStories, originalHome.stories,
    recommendations.map((r) => r.story),
  ];
  const homeStoryIds = collectStoryIds(homeStoryGroups);
  const freshCounts = new Map<string, number>();
  if (homeStoryIds.length > 0) {
    const placeholders = homeStoryIds.map(() => '?').join(',');
    const rows = await optionalD1(
      () =>
        c.env.DB.prepare(`SELECT id, chapter_count FROM stories WHERE id IN (${placeholders})`)
          .bind(...homeStoryIds)
          .all<{ id: string; chapter_count: number }>()
          .then((r) => r.results || []),
      [] as { id: string; chapter_count: number }[]
    );
    for (const row of rows) freshCounts.set(row.id, Number(row.chapter_count) || 0);
  }
  const fresh = <T extends { id?: unknown; chapter_count?: unknown }>(
    items: ReadonlyArray<T> | null | undefined
  ): T[] => withFreshChapterCounts(items, freshCounts);
  return c.html(
    <HomePage
      recommendations={recommendations.map((r) => ({ ...r, story: fresh([r.story])[0] }))}
      personalizationEnabled={personalizationEnabled}
      abVariant={user ? assignAbVariant(user.id) : 'A'}
      user={user}
      featured={fresh(homeShared.featured)}
      latest={fresh(latest)}
      newestStories={fresh(newest)}
      hotStories={fresh(hotStories || homeShared.topRanked)}
      hotPeriod={hotPeriod}
      topNominatedPreview={fresh(homeShared.topNominated || [])}
      topRatedPreview={fresh(homeShared.topRated || [])}
      topBookmarkedPreview={fresh(homeShared.topBookmarked || [])}
      completedStories={fresh(homeShared.completed || [])}
      originalStories={fresh(originalHome.stories || [])}
      recentComments={homeShared.recentComments || []}
      announcement={homeShared.announcement || null}
      supportAdmins={homeShared.supportAdmins || []}
      trollBox={trollBox}
      topRanked={fresh(homeShared.topRanked)}
      categories={homeShared.categories}
      tags={homeShared.tags}
      featuredCollections={homeShared.featuredCollections || []}
      challengeSpotlight={homeShared.challengeSpotlight || null}
      unreadNotifications={unread}
      degraded={homeDegraded}
    />
  );
});

app.get('/truyen-goc', async (c) => {
  const user = c.get('user');
  // Ready-gate: the original-stories area only surfaces originals an admin
  // has explicitly marked exclusive/ready. Unmarked originals (including
  // works still being completed) are never featured here automatically.
  const exclusiveOnly = true;
  const page = Math.max(1, Math.floor(Number(c.req.query('page')) || 1));
  const [result, unread] = await Promise.all([
    listOriginalStories(c.env.DB, { limit: 24, page, exclusiveOnly }),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);
  return c.html(
    <OriginalStoriesPage
      user={user}
      stories={result.stories}
      total={result.total}
      page={result.page}
      totalPages={result.totalPages}
      exclusiveOnly={exclusiveOnly}
      unreadNotifications={unread}
    />
  );
});

app.get('/vip', async (c) => {
  const user = c.get('user');
  const [payment, unread, entitlement, coinBalance, payosStatus] = await Promise.all([
    getVipPaymentConfig(c.env),
    getUnreadNotificationCount(c.env.DB, user?.id),
    getVipEntitlement(c.env.DB, user?.id),
    getCoinBalance(c.env.DB, user?.id),
    getPayosStatus(c.env),
  ]);
  return c.html(<VipPage user={user} payment={payment} payosConfigured={payosStatus.configured} entitlement={entitlement} coinBalance={coinBalance} unreadNotifications={unread} />);
});

app.get('/xu', async (c) => {
  const user = c.get('user');
  const [payment, unread, entitlement, balance, ledger, payosStatus] = await Promise.all([
    getVipPaymentConfig(c.env),
    getUnreadNotificationCount(c.env.DB, user?.id),
    getVipEntitlement(c.env.DB, user?.id),
    getCoinBalance(c.env.DB, user?.id),
    user ? listCoinLedger(c.env.DB, user.id, 30) : Promise.resolve([]),
    getPayosStatus(c.env),
  ]);
  return c.html(
    <CoinPage user={user} payment={payment} payosConfigured={payosStatus.configured} balance={balance} ledger={ledger} entitlement={entitlement} unreadNotifications={unread} />
  );
});

app.get('/ban-quyen', async (c) => {
  const user = c.get('user');
  const unread = await getUnreadNotificationCount(c.env.DB, user?.id);
  return c.html(<CopyrightPage user={user} unreadNotifications={unread} />);
});
app.get('/copyright', (c) => c.redirect('/ban-quyen', 301));

app.get('/lien-he', async (c) => {
  const user = c.get('user');
  const unread = await getUnreadNotificationCount(c.env.DB, user?.id);
  return c.html(<ContactPage user={user} unreadNotifications={unread} />);
});
app.get('/contact', (c) => c.redirect('/lien-he', 301));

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
  const searchQuery = c.req.query('q') || c.req.query('keyword');
  // A keyword search with no explicit sort ranks by relevance (exact title
  // first), not by recency; browsing without a keyword stays 'updated'.
  const rawSort = c.req.query('sort') || (searchQuery && searchQuery.trim() ? 'relevance' : 'updated');
  const sort = (
    [
      'relevance',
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

  const filters = {
    q: searchQuery,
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
  // Semantic "cùng chủ đề" matches are suggestions only: they must not join
  // the result list or inflate its total, otherwise a nonsense keyword
  // still reports "N kết quả" with no empty state.
  let semanticStories: StoryRow[] = [];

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
                c.slug AS category_slug,
                ${SECONDARY_CATEGORIES_SQL}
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
        if (found) orderedSemStories.push(found);
      }
      semanticStories = orderedSemStories;
    }
  }

  return c.html(
    <BrowsePage
      user={user}
      stories={keywordStories}
      categories={categories}
      tags={browseTagsRes.results || []}
      filters={filters}
      pagination={{
        page: browseResult.page,
        pageSize: browseResult.pageSize,
        total: browseResult.total,
        totalPages: browseResult.totalPages,
      }}
      aiSearchActive={Boolean(pineconeCfg.isReady && pineconeCfg.enableSemanticSearch)}
      semanticStories={semanticStories}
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
  const period = (['hour', 'day', 'week', 'month', 'all'].includes(rawPeriod)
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

  const category = c.req.query('category') || '';
  const status = c.req.query('status') || '';
  const [stories, topNominatedPreview, topRatedPreview, topBookmarkedPreview, nominationStatus, unread, categories] =
    await Promise.all([
      getBoardRankedStories(c.env.DB, { board, period, workType, audience, category, status, limit: 20 }),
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
      getOrSetOmniCache(c.env, OMNI_REDIS_CACHE_KEYS.CATEGORIES, 180, async () => {
        const res = await c.env.DB.prepare(
          "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
        ).all<CategoryItem>();
        return res.results || [];
      }),
    ]);

  return c.html(
    <RankingPage
      user={user}
      board={board}
      period={period}
      workType={workType}
      audience={audience}
      category={category}
      status={status}
      categories={categories}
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
      paragraphContext={{
        paragraphIndex: c.req.query('paragraph_index') ? Number(c.req.query('paragraph_index')) : null,
        paragraphId: c.req.query('paragraph_id') || null,
        paragraphExcerpt: c.req.query('paragraph_excerpt') || '',
      }}
    />
  );
});

app.get('/feedback/tickets', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [tickets, unread] = await Promise.all([
    listReporterFeedbackTickets(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(<FeedbackTicketsPage user={user} unreadNotifications={unread} tickets={tickets} />);
});

app.get('/feedback/tickets/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [result, unread] = await Promise.all([
    getReporterFeedbackTicket(c.env.DB, c.req.param('id'), user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  if (!result) return c.text('Không tìm thấy phiếu báo lỗi của bạn.', 404);
  return c.html(
    <FeedbackTicketDetailPage
      user={user}
      unreadNotifications={unread}
      ticket={result.ticket}
      events={result.events as any}
      message={c.req.query('msg')}
      error={c.req.query('err') || c.req.query('error')}
    />
  );
});

app.get('/settings', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [settings, account, unread] = await Promise.all([
    getUserSettings(c.env.DB, user.id),
    c.env.DB.prepare('SELECT deletion_scheduled_at FROM users WHERE id = ? LIMIT 1')
      .bind(user.id)
      .first<{ deletion_scheduled_at: string | null }>()
      .catch(() => null),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <SettingsPage
      user={user}
      unreadNotifications={unread}
      settings={settings}
      deletionScheduledAt={account?.deletion_scheduled_at || null}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/settings/email/confirm', async (c) => {
  const user = c.get('user');
  try {
    const result = await confirmEmailChange(c.env.DB, String(c.req.query('token') || ''));
    if (user && user.id === result.userId) {
      const fresh = await c.env.DB.prepare(
        'SELECT id, email, username, display_name, avatar_url, role, is_verified, session_version FROM users WHERE id = ? LIMIT 1'
      ).bind(user.id).first<any>();
      if (fresh) await createSessionCookie(c, fresh);
    }
    return c.redirect('/settings?msg=' + encodeURIComponent('Đã xác minh và đổi email thành công. Các phiên cũ đã bị thu hồi.'));
  } catch (error) {
    return c.redirect('/settings?err=' + encodeURIComponent(error instanceof Error ? error.message : 'Không thể xác minh email.'));
  }
});

app.get('/requests', async (c) => {
  const user = c.get('user');
  const [result, unread] = await Promise.all([
    listStoryRequests(c.env.DB, {
      status: c.req.query('status'),
      workType: c.req.query('work_type'),
      query: c.req.query('q'),
      page: Number(c.req.query('page') || 1),
      pageSize: 20,
    }),
    getUnreadNotificationCount(c.env.DB, user?.id),
  ]);
  return c.html(
    <StoryRequestsPage
      user={user}
      unreadNotifications={unread}
      requests={result.requests}
      total={result.total}
      page={result.page}
      totalPages={result.totalPages}
      filters={{ status: c.req.query('status'), workType: c.req.query('work_type'), query: c.req.query('q') }}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/requests/:id', async (c) => {
  const user = c.get('user');
  const [request, unread, ownStories] = await Promise.all([
    getStoryRequest(c.env.DB, c.req.param('id')),
    getUnreadNotificationCount(c.env.DB, user?.id),
    user
      ? c.env.DB.prepare('SELECT id, title FROM stories WHERE author_id = ? AND is_published = 1 ORDER BY updated_at DESC LIMIT 100')
          .bind(user.id)
          .all<Record<string, unknown>>()
      : Promise.resolve({ results: [] as Array<Record<string, unknown>> }),
  ]);
  if (!request) return c.text('Không tìm thấy yêu cầu truyện.', 404);
  return c.html(
    <StoryRequestDetailPage
      user={user}
      unreadNotifications={unread}
      request={request}
      ownStories={ownStories.results || []}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/story/:slug', async (c) => {
  const user = c.get('user');
  const story = await withD1Retry(() => getStoryBySlug(c.env.DB, c.req.param('slug')));
  if (!story) {
    const redirectSlug = await resolveStorySlugRedirect(c.env.DB, c.req.param('slug')).catch(() => null);
    if (redirectSlug) {
      const query = new URL(c.req.url).search;
      return c.redirect(`/story/${redirectSlug}${query}`, 301);
    }
    return c.html(<NotFoundPage user={user} message="Không tìm thấy truyện này." />, 404);
  }

  const canManageChapters = user ? await canEditStory(c.env.DB, story.id, user.id, isAdminRole(user.role)) : false;
  if (!story.is_published && !canManageChapters) {
    return c.html(<NotFoundPage user={user} message="Tác phẩm này đang tạm ẩn." />, 404);
  }
  const canDeleteStory = Boolean(user && (user.id === story.author_id || isAdminRole(user.role)));

  const tocPage = Math.max(1, Number(c.req.query('page')) || 1);
  const tocSort = c.req.query('sort') === 'desc' ? 'desc' : 'asc';
  const tocQuery = String(c.req.query('q') || '').trim();
  const tocAccessRaw = String(c.req.query('access') || 'all');
  const tocAccess = (['free', 'locked', 'vip', 'password'].includes(tocAccessRaw)
    ? tocAccessRaw
    : 'all') as ChapterAccessFilter;
  const tocFocus = Number(c.req.query('focus') || '0') || undefined;
  const detailTabRaw = String(c.req.query('tab') || 'intro');
  const detailTab = (['intro', 'toc', 'reviews', 'comments'].includes(detailTabRaw)
    ? detailTabRaw
    : tocQuery || tocPage > 1 || tocAccess !== 'all' || tocFocus
      ? 'toc'
      : 'intro') as 'intro' | 'toc' | 'reviews' | 'comments';

  const [tags, chapterPage, reviews, seriesList, coauthors, unread, similarStories, relatedStories, storyCommentPage, recentNominations, nominationStatus, reviewEligibility, storyCategories] =
    await Promise.all([
      getStoryTags(c.env.DB, story.id),
      getStoryChaptersPage(c.env.DB, story.id, {
        includeDrafts: canManageChapters,
        page: tocPage,
        pageSize: 50,
        sort: tocSort,
        q: tocQuery,
        access: tocAccess,
        focusChapter: tocFocus,
        knownPublishedCount: story.chapter_count,
      }),
      listStoryReviews(c.env.DB, story.id, user?.id),
      getStorySeries(c.env.DB, story.id),
      getStoryCoauthors(c.env.DB, story.id),
      getUnreadNotificationCount(c.env.DB, user?.id),
      getSimilarStoriesByVector(c.env, story.id, 4),
      getRelatedStories(c.env.DB, story, 4),
      listCommentsPage(c.env.DB, {
        storyId: story.id,
        storyOnly: true,
        viewerUserId: user?.id || null,
        storyAuthorId: story.author_id,
        sort: (c.req.query('comment_sort') as 'best' | 'newest' | 'oldest') || 'best',
        page: Number(c.req.query('comment_page') || 1),
        pageSize: 20,
      }),
      listRecentStoryNominations(c.env.DB, story.id, 8),
      user ? getUserNominationStatus(c.env.DB, user.id) : Promise.resolve(null),
      user ? getReviewEligibility(c.env.DB, story.id, user.id) : Promise.resolve(null),
      c.env.DB.prepare(
        `SELECT c.id, c.slug, c.name FROM story_categories sc
         JOIN categories c ON c.id = sc.category_id
         WHERE sc.story_id = ? ORDER BY sc.is_primary DESC, c.name ASC`
      ).bind(story.id).all<{ id: string; slug: string; name: string }>().catch(() => ({ results: [] })),
    ]);
  const chapters = chapterPage.chapters;
  const storyComments = storyCommentPage.comments;

  const readChapterIds = new Set<string>();
  const storyCollectionIds = new Set<string>();
  let lastReadChapterNum: number | null = null;
  let lastReadScrollPercent = 0;
  let lastReadParagraphIndex: number | null = null;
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
      c.env.DB.prepare(
        'SELECT last_chapter_number, scroll_percent, paragraph_index FROM reading_history WHERE user_id = ? AND story_id = ?'
      )
        .bind(user.id, story.id)
        .first<{ last_chapter_number: number; scroll_percent: number; paragraph_index: number | null }>(),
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
    lastReadScrollPercent = histRow?.scroll_percent || 0;
    lastReadParagraphIndex = histRow?.paragraph_index ?? null;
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
      lastReadScrollPercent={lastReadScrollPercent}
      lastReadParagraphIndex={lastReadParagraphIndex}
      activeTab={detailTab}
      storyComments={storyComments}
      storyCommentPage={storyCommentPage}
      reviewEligibility={reviewEligibility}
      storyCategories={storyCategories.results || []}
      error={c.req.query('err')}
      relatedStories={relatedStories}
      isFollowing={isFollowing}
      isBookmarked={isBookmarked}
      hasKudos={Boolean(kudosRow)}
      reviews={reviews}
      seriesList={seriesList}
      coauthors={coauthors}
      userCollections={userCollections}
      storyCollectionIds={storyCollectionIds}
      similarStories={
        story.work_type === 'original' && Number(story.is_exclusive_original) === 1
          ? similarStories.filter(
              (s) => s.work_type === 'original' && Number(s.is_exclusive_original) === 1
            )
          : similarStories
      }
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
  const chapterNum = Number(c.req.param('num'));
  if (!Number.isFinite(chapterNum) || chapterNum < 1) {
    return c.html(<NotFoundPage user={user} message="Số chương không hợp lệ." />, 404);
  }
  // One D1 batch for story + chapter + neighbors + coin gate data.
  // Fallback to the sequential path on partially migrated DBs.
  let core: Awaited<ReturnType<typeof getChapterPageCore>> | null = null;
  try {
    core = await withD1Retry(() => getChapterPageCore(c.env.DB, c.req.param('slug'), chapterNum));
  } catch {
    core = null;
  }
  const story = core ? core.story : await withD1Retry(() => getStoryBySlug(c.env.DB, c.req.param('slug')));
  if (!story) {
    const redirectSlug = await resolveStorySlugRedirect(c.env.DB, c.req.param('slug')).catch(() => null);
    if (redirectSlug) {
      const query = new URL(c.req.url).search;
      return c.redirect(`/story/${redirectSlug}/chapter/${c.req.param('num')}${query}`, 301);
    }
    return c.html(<NotFoundPage user={user} message="Không tìm thấy truyện này." />, 404);
  }

  const canManage = user
    ? user.id === story.author_id || isAdminRole(user.role)
      ? true
      : await canEditStory(c.env.DB, story.id, user.id, false)
    : false;
  if (!story.is_published && !canManage) {
    return c.html(<NotFoundPage user={user} message="Tác phẩm này đang tạm ẩn." />, 404);
  }

  let nav: { chapter: typeof core extends null ? never : NonNullable<typeof core>['chapter']; prevNum: number | null; nextNum: number | null; totalChapters: number };
  if (core && !canManage) {
    nav = {
      chapter: core.chapter && core.chapter.is_published ? core.chapter : null,
      prevNum: core.prevNum,
      nextNum: core.nextNum,
      totalChapters: Math.max(1, story.chapter_count || 0),
    };
  } else {
    nav = await withD1Retry(() =>
      getStoryChapterWithNeighbors(c.env.DB, story.id, chapterNum, canManage, story.chapter_count)
    );
  }
  if (!nav.chapter) return c.html(<NotFoundPage user={user} message="Không tìm thấy chương này." />, 404);

  const chapter = nav.chapter;
  const isOwnerOrAdmin = Boolean(canManage || (user && (user.id === story.author_id || isAdminRole(user.role))));
  const currentUrl = `/story/${story.slug}/chapter/${chapter.chapter_number}`;
  // F3: locked/gated/personalized chapter responses are never shared-cacheable.
  const noStoreChapter = () => {
    c.header('Cache-Control', 'private, no-store');
    c.header('CDN-Cache-Control', 'no-store');
  };
  let lockedForGuests = false;

  // Content Gating: 1) Age Gate (M/E), 2) VIP Gate, 3) Chapter Password Gate
  if (!isOwnerOrAdmin && (story.rating === 'E' || story.rating === 'M') && getCookie(c, 'omninovel_age_ok') !== '1') {
    noStoreChapter();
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
    noStoreChapter();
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
  if (!isOwnerOrAdmin && chapter.password_hash && !(await verifyChapterUnlockValue(c.env, chapter.id, getCookie(c, `omninovel_unlock_${chapter.id}`)))) {
    noStoreChapter();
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

  // Coin lock / VIP early-access gate (exclusive originals only). Runs
  // before content hydration so locked text never reaches the page.
  if (story.work_type === 'original' && Number(story.is_exclusive_original) === 1 && chapter.is_published) {
    const [coinConfig, coinSettings, entitlement, unlocked, coinBalance, gateUnread] = await Promise.all([
      core ? Promise.resolve(core.coinConfig) : withD1Retry(() => getStoryCoinConfig(c.env.DB, story.id)),
      core?.coinSettings
        ? Promise.resolve(core.coinSettings)
        : withD1Retry(() => getCoinSettings(c.env.DB)),
      getVipEntitlement(c.env.DB, user?.id),
      hasUnlockedChapter(c.env.DB, user?.id, chapter.id),
      optionalD1(() => getCoinBalance(c.env.DB, user?.id), 0),
      optionalD1(() => getUnreadNotificationCount(c.env.DB, user?.id), 0),
    ]);
    const access = evaluateChapterAccess({
      story,
      chapterNumber: chapter.chapter_number,
      publishedAt: chapter.published_at,
      config: coinConfig,
      settings: coinSettings,
      isVipActive: Boolean(entitlement?.active),
      hasUnlocked: unlocked,
      isOwnerOrAdmin,
    });
    lockedForGuests = !evaluateChapterAccess({
      story,
      chapterNumber: chapter.chapter_number,
      publishedAt: chapter.published_at,
      config: coinConfig,
      settings: coinSettings,
      isVipActive: false,
      hasUnlocked: false,
      isOwnerOrAdmin: false,
    }).allowed;
    if (!access.allowed) {
      noStoreChapter();
      return c.html(
        <CoinGatePage
          user={user}
          story={story}
          chapter={chapter}
          reason={access.reason === 'early_access' ? 'early_access' : 'coin_locked'}
          priceCoins={access.priceCoins}
          vipPriceCoins={access.vipPriceCoins}
          balance={coinBalance}
          isVipActive={Boolean(entitlement?.active)}
          freeAt={access.freeAt}
          unreadNotifications={gateUnread}
        />,
        402
      );
    }
  }

  // Do NOT increment views on SSR HTML render (prevents bots/crawlers & accidental bounces).
  // Only persist reading history for logged-in readers; actual view counting happens via
  // POST /api/chapters/:id/view once dwell time + scroll depth thresholds are satisfied.
  ensureVisitorCookie(c);

  await hydrateChapterContent(c.env, chapter);
  const emptyCommentPage = { comments: [], total: 0, page: 1, pageSize: 20, totalPages: 1, sort: 'best' as const };
  const [viewToken, viewSettings, commentPage, paragraphCounts, unread, nominationStatus, ttsPreferences] = await Promise.all([
    createChapterViewToken(c.env, chapter.id, story.id),
    getViewSettings(c.env.DB),
    optionalD1(() => listCommentsPage(c.env.DB, {
      storyId: story.id,
      chapterId: chapter.id,
      viewerUserId: user?.id || null,
      storyAuthorId: story.author_id,
      sort: (c.req.query('comment_sort') as 'best' | 'newest' | 'oldest') || 'best',
      page: Number(c.req.query('comment_page') || 1),
      pageSize: 20,
    }), emptyCommentPage),
    optionalD1(() => getParagraphCommentCounts(c.env.DB, chapter.id, chapter.content_md || ''), {} as Record<number, number>),
    optionalD1(() => getUnreadNotificationCount(c.env.DB, user?.id), 0),
    user ? optionalD1(() => getUserNominationStatus(c.env.DB, user.id), null) : Promise.resolve(null),
    user ? getTtsPreferences(c.env.DB, user.id).catch(() => null) : Promise.resolve(null),
  ]);
  // Reading-history write must not block or break rendering; run it in the
  // background when possible.
  const historyWrite = recordReadingHistoryOnly(c.env.DB, story.id, chapter.id, chapter.chapter_number, user?.id).catch(() => {});
  try {
    if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') c.executionCtx.waitUntil(historyWrite);
    else await historyWrite;
  } catch { await historyWrite; }
  const comments = commentPage.comments;

  const readerProgress = user
    ? await c.env.DB.prepare(
        `SELECT last_chapter_number, scroll_percent, paragraph_index, paragraph_hash, paragraph_offset,
                listening_chapter_id, listening_chapter_number, listening_paragraph_index, listening_paragraph_id
         FROM reading_history WHERE user_id = ? AND story_id = ? LIMIT 1`
      )
        .bind(user.id, story.id)
        .first<{
          last_chapter_number: number;
          scroll_percent: number;
          paragraph_index: number | null;
          paragraph_hash: string | null;
          paragraph_offset: number;
          listening_chapter_id?: string | null;
          listening_chapter_number?: number | null;
          listening_paragraph_index?: number | null;
          listening_paragraph_id?: string | null;
        }>()
        .catch(() => null)
    : null;

  // F3: only a free chapter rendered for a guest may be shared-cached
  // (same CDN policy as the homepage; browsers still revalidate).
  // Logged-in, VIP, password, age-gated (M/E), coin/early-locked, draft
  // and flash-message renders stay private + no-store.
  const guestCacheableChapter = Boolean(
    !user && story.is_published && chapter.is_published && !chapter.is_vip &&
    !chapter.password_hash && story.rating !== 'M' && story.rating !== 'E' &&
    !lockedForGuests && !c.req.query('msg') && !c.req.query('err') && !c.req.query('error')
  );
  if (guestCacheableChapter) {
    c.header('Cache-Control', 'no-cache, must-revalidate');
    c.header('CDN-Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300');
    c.header('Vary', 'Cookie');
  } else {
    noStoreChapter();
  }
  return c.html(
    <ReaderPage
      user={user}
      unreadNotifications={unread}
      story={story}
      chapter={chapter}
      lockedForGuests={lockedForGuests}
      serverProgress={readerProgress}
      prevNum={nav.prevNum}
      nextNum={nav.nextNum}
      totalChapters={nav.totalChapters}
      comments={comments}
      commentPage={commentPage}
      paragraphCounts={paragraphCounts}
      ttsPreferences={ttsPreferences}
      viewToken={chapter.is_published ? viewToken : ''}
      viewConfig={{
        minReadSeconds: viewSettings.min_read_seconds,
        minScrollPercent: viewSettings.min_scroll_percent,
        minChapterWords: viewSettings.min_chapter_words,
      }}
      nominationStatus={nominationStatus}
      canManage={canManage}
      r2CdnUrl={getR2CdnBaseUrl(c.env)}
      message={c.req.query('msg')}
      error={c.req.query('err') || c.req.query('error')}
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
      error={c.req.query('err') || c.req.query('error')}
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
      error={c.req.query('err') || c.req.query('error')}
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
         AND (
           ? = 1
           OR (s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL)
           OR s.author_id = ?
         )
       ORDER BY ci.added_at DESC`
    )
      .bind(col.id, user && isAdminRole(user.role) ? 1 : 0, user?.id || '')
      .all<StoryRow & { curator_note: string }>(),
    getUnreadNotificationCount(c.env.DB, user?.id),
    canManage
      ? c.env.DB.prepare(
          `SELECT s.id, s.slug, s.title, COALESCE(p.name, u.display_name) AS author_name
           FROM stories s
           JOIN users u ON u.id = s.author_id
           LEFT JOIN pseuds p ON p.id = s.pseud_id
           WHERE (
             (s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL)
             OR s.author_id = ?
           )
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
      error={c.req.query('err') || c.req.query('error')}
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
         AND (
           ? = 1
           OR (s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL)
           OR s.author_id = ?
         )
       ORDER BY si.position ASC`
    )
      .bind(ser.id, user && isAdminRole(user.role) ? 1 : 0, user?.id || '')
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
  const notifFilter = String(c.req.query('filter') || 'all');
  const notifType = String(c.req.query('type') || 'all');
  const [notifications, unread] = await Promise.all([
    getUserNotifications(c.env.DB, user.id, 100, {
      unreadOnly: notifFilter === 'unread',
      type: notifType,
    }),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <NotificationsPage
      user={user}
      unreadNotifications={unread}
      notifications={notifications}
      activeFilter={notifFilter}
      activeType={notifType}
    />
  );
});

// --- PHASE 3 SSR PAGES: Challenges, News CMS, Author Analytics ---
app.get('/challenges', async (c) => {
  const user = c.get('user');
  const [challenges, challengeEntries, recentVotes, userStoriesRes, nominationStatus, unread] =
    await Promise.all([
      listChallenges(c.env.DB),
      listAllChallengeEntries(c.env.DB, {
        viewerId: user?.id,
        isAdmin: Boolean(user && isAdminRole(user.role)),
      }),
      listRecentChallengeVotes(c.env.DB, null, 25, {
        viewerId: user?.id,
        isAdmin: Boolean(user && isAdminRole(user.role)),
      }),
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
      error={c.req.query('err') || c.req.query('error')}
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
  const [data, period, unread] = await Promise.all([
    getAuthorAnalytics(c.env.DB, user.id),
    getAuthorAnalyticsPeriod(c.env.DB, user.id, c.req.query('from'), c.req.query('to')),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <AuthorAnalyticsPage
      user={user}
      unreadNotifications={unread}
      summary={data.summary}
      stories={data.stories}
      period={period}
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
    "SELECT id, '' AS email, username, display_name, avatar_url, bio, role, created_at FROM users WHERE username = ? LIMIT 1"
  )
    .bind(c.req.param('username'))
    .first<ProfileDetails>();
  if (!profile) return c.text('Không tìm thấy hồ sơ thành viên.', 404);

  const settings = await getUserSettings(c.env.DB, profile.id);
  const isSelf = user?.id === profile.id;
  if (!settings.profile_public && !isSelf && !(user && isAdminRole(user.role))) {
    return c.text('Hồ sơ này đang ở chế độ riêng tư.', 404);
  }
  const [pseuds, storiesRes, seriesRes, colsRes, unread, uploaderStats, recentNominations, followRow] = await Promise.all([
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
    getPublicUploaderStats(c.env.DB, profile.id),
    listRecentUploaderNominations(c.env.DB, profile.id, 8),
    user
      ? c.env.DB.prepare("SELECT 1 FROM follows WHERE user_id = ? AND target_type = 'author' AND target_id = ? LIMIT 1")
          .bind(user.id, profile.id)
          .first()
      : Promise.resolve(null),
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
      uploaderStats={uploaderStats}
      recentNominations={recentNominations as any}
      isFollowingUploader={Boolean(followRow)}
      profileSettings={settings}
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
      initialMode={c.req.query('mode') === 'register' ? 'register' : 'login'}
      error={c.req.query('error') || c.req.query('err')}
      message={c.req.query('msg')}
      nextPath={safeLocalPath(c.req.query('next'), '') || undefined}
    />
  );
};
app.get('/auth', renderAuthHandler);
app.get('/auth/*', renderAuthHandler);
// Habitual URLs people type/bookmark; the real auth page is /auth.
app.get('/login', (c) => c.redirect('/auth' + (c.req.query('next') ? '?next=' + encodeURIComponent(c.req.query('next')!) : ''), 301));
app.get('/register', (c) =>
  c.redirect(
    '/auth?mode=register' + (c.req.query('next') ? '&next=' + encodeURIComponent(c.req.query('next')!) : ''),
    301
  )
);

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
        <p class="muted">Cập nhật lần cuối: 30/12/2026 · Tên miền chính thức: thegioimoiomninovel.id.vn</p>
        <h3>1. Thông tin chúng tôi thu thập</h3>
        <p>
          Khi bạn đăng ký hoặc đăng nhập vào <strong>Thế Giới Mới</strong> (qua Email, Google, Facebook hoặc Apple), hệ thống chỉ lưu trữ các thông tin định danh cơ bản gồm: tên hiển thị, ảnh đại diện (nếu có) và địa chỉ email liên hệ để đồng bộ tủ sách, lịch sử đọc truyện và tác phẩm sáng tác của bạn.
        </p>
        <h3>2. Mục đích sử dụng dữ liệu</h3>
        <p>
          Dữ liệu của bạn chỉ được dùng để xác thực tài khoản, lưu tiến độ đọc chương, gửi thông báo chương mới hoặc khôi phục mật khẩu theo yêu cầu của chính bạn. Chúng tôi tuyệt đối không bán hoặc chia sẻ thông tin cá nhân của độc giả cho bên thứ ba vì mục đích quảng cáo.
        </p>
        <h3>3. Đo lường &amp; phân tích</h3>
        <p>
          Thế Giới Mới có thể dùng công cụ phân tích hành vi (ví dụ PostHog) và tham số nguồn truy cập
          (UTM) trên liên kết từ mạng xã hội để hiểu độc giả đến từ đâu và cải thiện trải nghiệm. Dữ liệu
          đo lường dùng cho thống kê tổng hợp, không bán cho bên thứ ba.
        </p>
        <h3>4. Bảo mật &amp; Quyền của người dùng</h3>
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
        <p class="muted">Cập nhật lần cuối: 30/12/2026 · Nền tảng đọc &amp; sáng tác tiểu thuyết trực tuyến</p>
        <h3>1. Quy định chung</h3>
        <p>
          Khi truy cập và sử dụng <strong>Thế Giới Mới</strong> (<code>https://thegioimoiomninovel.id.vn</code>), bạn đồng ý tuân thủ các quy tắc cộng đồng văn minh, tôn trọng bản quyền tác giả và không đăng tải nội dung vi phạm pháp luật.
        </p>
        <h3>2. Nội dung &amp; Bản quyền</h3>
        <p>
          Tác giả giữ quyền sở hữu đối với các tác phẩm sáng tác gốc do mình đăng tải. Ban quản trị có quyền ẩn hoặc gỡ bỏ các nội dung vi phạm tiêu chuẩn cộng đồng hoặc nhận được khiếu nại bản quyền hợp lệ.
        </p>
        <h3>3. Truyện gốc, VIP &amp; ủng hộ</h3>
        <p>
          Gói VIP/ủng hộ tại <a href="/vip">/vip</a> chỉ mở quyền lợi trên truyện sáng tác gốc và độc
          quyền có quyền đăng tải tại Thế Giới Mới (đọc sớm, huy hiệu, TTS ưu tiên). Thế Giới Mới không
          thu phí đọc truyện dịch/convert. VIP không tự động gia hạn; chuyển khoản ngân hàng theo mã QR của đơn được kích hoạt tự động
          ngay khi tiền vào tài khoản, kênh thủ công (MoMo) kích hoạt sau đối soát tối đa 24 giờ. Nếu không kích hoạt được do lỗi của Thế Giới Mới, người
          dùng được hoàn lại hoặc cộng bù thời gian. Quy trình bản quyền và gỡ bỏ nội dung xem tại{' '}
          <a href="/ban-quyen">Bản quyền &amp; gỡ bỏ nội dung</a>.
        </p>
        <h3>4. Tài khoản người dùng</h3>
        <p>
          Người dùng chịu trách nhiệm bảo mật thông tin đăng nhập của mình. Nếu phát hiện truy cập trái phép, vui lòng đổi mật khẩu hoặc liên hệ quản trị viên qua trang <a href="/feedback">Góp ý / Báo lỗi</a>.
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
            <strong>Yêu cầu xóa vĩnh viễn dữ liệu trên Thế Giới Mới:</strong> Đăng nhập rồi vào <a href="/settings">Cài đặt tài khoản</a> để yêu cầu xóa có thời gian chờ 30 ngày, hoặc gửi phiếu tại <a href="/feedback">Góp ý / Báo lỗi</a> nếu không đăng nhập được.
          </li>
        </ol>
      </div>
    </Layout>
  );
});

app.get('/studio', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const studioFilters = {
    q: c.req.query('q') || '', status: c.req.query('status') || 'all',
    workType: c.req.query('work_type') || 'all', sort: c.req.query('sort') || 'newest',
  };
  const [storiesPage, categoriesRes, pseuds, seriesRes, unread, viewSettings, tagSuggestions] = await Promise.all([
    listStudioStories(c.env.DB, user.id, {
      ...studioFilters,
      page: Number(c.req.query('page')) || 1,
      pageSize: Number(c.req.query('page_size')) || 20,
    }),
    c.env.DB.prepare(
      "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
    ).all<CategoryItem>(),
    listUserPseuds(c.env.DB, user.id),
    c.env.DB.prepare('SELECT * FROM series WHERE author_id = ? ORDER BY created_at DESC')
      .bind(user.id)
      .all<SeriesRow>(),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
    listTagSuggestions(c.env.DB, '', 50),
  ]);

  return c.html(
    <StudioPage
      user={user}
      unreadNotifications={unread}
      stories={storiesPage.items as StoryRow[]}
      studioFilters={studioFilters}
      studioPagination={storiesPage}
      categories={categoriesRes.results || []}
      pseuds={pseuds}
      seriesList={seriesRes.results || []}
      minChapterWords={viewSettings.min_chapter_words}
      tagSuggestions={tagSuggestions as any}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/studio/payout', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const settings = await getPayoutSettings(c.env.DB);
  const [profile, summary, items, revenueRows, unread] = await Promise.all([
    getPayoutProfile(c.env.DB, user.id),
    getAuthorPayoutSummary(c.env.DB, user.id, settings.payout_min_vnd),
    listAuthorPayoutItems(c.env.DB, user.id),
    listAuthorRevenueRows(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  return c.html(
    <AuthorPayoutPage
      user={user}
      unreadNotifications={unread}
      settings={settings}
      profile={profile}
      summary={summary}
      items={items}
      revenueRows={revenueRows}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/convert-studio', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');

  const [storiesPage, categoriesRes, pseuds, unread, viewSettings, glossaryTerms, tagSuggestions] = await Promise.all([
    listStudioStories(c.env.DB, user.id, {
      q: c.req.query('q') || '', status: c.req.query('status') || 'all',
      sort: c.req.query('sort') || 'newest', page: Number(c.req.query('page')) || 1,
      pageSize: Number(c.req.query('page_size')) || 50, convertOnly: true,
    }),
    c.env.DB.prepare(
      "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC"
    ).all<CategoryItem>(),
    listUserPseuds(c.env.DB, user.id),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
    listGlossaryTerms(c.env.DB, user.id),
    listTagSuggestions(c.env.DB, '', 50),
  ]);

  return c.html(
    <ConvertStudioPage
      user={user}
      unreadNotifications={unread}
      stories={storiesPage.items as StoryRow[]}
      categories={categoriesRes.results || []}
      pseuds={pseuds}
      minChapterWords={viewSettings.min_chapter_words}
      glossaryTerms={glossaryTerms}
      tagSuggestions={tagSuggestions as any}
      message={c.req.query('msg')}
      error={c.req.query('err')}
    />
  );
});

app.get('/studio/import/:jobId', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/auth');
  const [job, unread] = await Promise.all([
    getImportJob(c.env.DB, user, c.req.param('jobId')),
    getUnreadNotificationCount(c.env.DB, user.id),
  ]);
  if (!job) return c.text('Không tìm thấy phiên import.', 404);
  return c.html(
    <ImportPreviewPage
      user={user}
      unreadNotifications={unread}
      job={job}
      report={JSON.parse(String(job.report_json || '{}'))}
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
  const chapterIntegrity = await getChapterIntegrity(c.env.DB, story.id).catch(() => null);
  const chPage = Math.max(1, Number(c.req.query('page')) || 1);
  const chSort = c.req.query('sort') === 'desc' ? 'desc' : 'asc';
  const chQuery = String(c.req.query('q') || '').trim();

  const [tags, chapterPage, categoriesRes, pseuds, coauthors, unread, viewSettings, categoryIds, tagSuggestions] = await Promise.all([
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
    getStoryCategoryIds(c.env.DB, story.id),
    listTagSuggestions(c.env.DB, '', 50),
  ]);

  return c.html(
    <ManageStoryPage
      user={user}
      unreadNotifications={unread}
      story={story}
      tags={tags}
      chapters={chapterPage.chapters}
      chapterPagination={chapterPage}
      chapterIntegrity={chapterIntegrity}
      categories={categoriesRes.results || []}
      pseuds={pseuds}
      coauthors={coauthors}
      canDeleteStory={canDeleteStory}
      categoryIds={categoryIds}
      tagSuggestions={tagSuggestions as any}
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

  const [adjacent, unread, viewSettings, feedbackTicket, autosaveDraft] = await Promise.all([
    getAdjacentChapterIds(c.env.DB, story.id, chapter.chapter_number),
    getUnreadNotificationCount(c.env.DB, user.id),
    getViewSettings(c.env.DB),
    feedbackId ? getFeedbackTicketById(c.env.DB, feedbackId) : Promise.resolve(null),
    getChapterAutosave(c.env.DB, user.id, `chapter:${chapter.id}`),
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
      autosaveDraft={autosaveDraft as any}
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

  const [uCount, sCount, cCount, vCount, whitelistRes, usersRes, flagsRes, tagsRes, storiesAdminRes, challenges, challengeEntries, allCollections, reportsRes, wfRes, auditRes, unread, viewStats, emailConfig, emailLogs, sentryConfig, errorLogs, clerkConfig, posthogConfig, analyticsLogs, upstashConfig, upstashMetrics, pineconeConfig, pineconeStats, shardingOverview, r2Overview, announcement, feedbackTickets, chatThreads, trollBoxSettings, vipSettings, payosAdmin, payosStatus, coinAdmin, payoutAdmin] =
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
      listAllChallengeEntries(c.env.DB, { viewerId: user.id, isAdmin: true }),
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
      getVipPaymentConfig(c.env),
      listPayosAdminData(c.env.DB),
      // Only masked payOS status reaches the page; keys never render back.
      getPayosStatus(c.env),
      listCoinAdminData(c.env.DB),
      listPayoutAdminData(c.env.DB),
    ]);

  const query = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  const admEntityRaw = String(query.adm_entity || 'stories');
  const admEntity = (['stories', 'chapters', 'users', 'categories', 'tags', 'collections', 'challenges', 'news', 'audit'].includes(admEntityRaw)
    ? admEntityRaw
    : 'stories') as AdminEntity;
  const moderationFilters = {
    q: query.mod_q || '', type: query.mod_type || 'all', status: query.mod_status || 'open',
    sort: query.mod_sort || 'priority', reporter: query.mod_reporter || '', story: query.mod_story || '',
    from: query.mod_from || '', to: query.mod_to || '',
  };
  const tableFilters = {
    q: query.adm_q || '', status: query.adm_status || 'all', work_type: query.adm_work_type || 'all',
    category_id: query.adm_category_id || '', story_id: query.adm_story_id || '',
    role: query.adm_role || 'all', sort: query.adm_sort || 'newest',
  };
  const [dashboard, moderation, adminTable, categoriesAdminRes] = await Promise.all([
    getAdminDashboard(c.env.DB, query.from, query.to),
    listModerationQueue(c.env.DB, {
      ...moderationFilters,
      page: Number(query.mod_page) || 1,
      pageSize: Number(query.mod_page_size) || 25,
    }),
    listAdminTable(c.env.DB, admEntity, {
      q: tableFilters.q, status: tableFilters.status, workType: tableFilters.work_type,
      categoryId: tableFilters.category_id, storyId: tableFilters.story_id, role: tableFilters.role,
      sort: tableFilters.sort, page: Number(query.adm_page) || 1,
      pageSize: Number(query.adm_page_size) || 25, actorRole: user.role,
    }),
    c.env.DB.prepare(
      "SELECT id, slug, name, COALESCE(audience_group, 'male') AS audience_group FROM categories ORDER BY sort_order ASC, name ASC"
    ).all<CategoryItem>(),
  ]);

  return c.html(
    <AdminPage
      user={user}
      unreadNotifications={unread}
      operations={{
        dashboard,
        moderation,
        moderationFilters,
        entity: admEntity,
        table: adminTable,
        tableFilters,
        categories: categoriesAdminRes.results || [],
        tags: tagsRes.results || [],
        query,
      }}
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
      vipSettings={vipSettings}
      payosAdmin={payosAdmin}
      payosStatus={payosStatus}
      coinAdmin={coinAdmin}
      payoutAdmin={payoutAdmin}
      message={c.req.query('msg')}
      error={c.req.query('err') || c.req.query('error')}
    />
  );
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const isProd = String(env.APP_ENV || '').toLowerCase() === 'production';
    // Each cron job is isolated: one failing job must never block the rest.
    const runJob = async (name: string, job: () => Promise<unknown>): Promise<void> => {
      try {
        await job();
      } catch (err) {
        // Transient D1 states (overload, long-running import, 429
        // throttling): skip this tick quietly, next cron run retries.
        // Not a code bug, so no Sentry exception.
        if (isD1OverloadError(err)) {
          console.warn(`[cron] ${name} skipped, transient D1: ${String((err as Error)?.message || err).slice(0, 200)}`);
          return;
        }
        await captureServerException(env, err, {
          source: 'cron',
          url: `cron://*/5 * * * * (${name})`,
          method: 'CRON',
        }).catch(() => {});
      }
    };
    ctx.waitUntil(
      (async () => {
        if (!isProd) {
          await runJob('ensurePerformanceIndexesOnce', () => ensurePerformanceIndexesOnce(env.DB));
        }
        await runJob('flushPendingViews', () => flushPendingViews(env));
        if (!isProd) {
          await runJob('ensureDot5Schema', () => ensureDot5Schema(env.DB));
        }
        await Promise.all([
          runJob('processScheduledPublications', () => processScheduledPublications(env)),
          runJob('expireStoryRequests', () => expireStoryRequests(env.DB)),
          runJob('expireImportJobs', () => expireImportJobs(env.DB)),
          runJob('processDueAccountDeletions', () => processDueAccountDeletions(env.DB)),
          runJob('resyncFtsBatch', async () => {
            if (!isProd) await ensureDot6Schema(env.DB);
            return resyncFtsBatch(env.DB, syncStoryFts, 10);
          }),
          // Move legacy private objects off the public-CDN bucket, ~200 per
          // tick; self-terminates once the legacy prefixes are empty.
          runJob('migratePrivateR2Batch', () => migratePrivateR2Batch(env, 200)),
          // Pinecone self-heal: full cursor-paged sync when the last bulk
          // sync covered fewer stories than are published (throttled 6h).
          runJob('maybeSyncAllStoriesToPinecone', () => maybeSyncAllStoriesToPinecone(env)),
        ]);
      })()
    );
  },
};
