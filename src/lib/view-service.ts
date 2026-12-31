import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { AppVariables, Env, SessionUser } from '../types';
import { renderChapterMarkdown } from './markdown';
import { getStoryBySlug, recalculateStoryStats } from './novel-service';
import {
  computePackIndex,
  deleteChapterContentFromShard,
  hydrateChapterContent,
  hydrateChaptersContent,
  pickBestWriteShard,
  rebuildChapterPack,
  writeChapterContentToShard,
} from './shard-service';
import {
  checkUpstashCooldownKeys,
  invalidateOmniRedisCache,
  storeUpstashCooldownKeys,
} from './upstash-service';
import {
  cleanupOldDailyValidChapterReads,
  recordValidChapterReadForNomination,
  type NominationRewardProgress,
} from './nomination-service';

const encoder = new TextEncoder();
const VISITOR_COOKIE = 'omninovel_vid';

// Isolate-level L1 caches & in-flight mutex to prevent concurrent duplicate hits
const l1CooldownCache = new Map<string, number>(); // dedupKey -> expiresAt (unix seconds)
const inFlightDedupKeys = new Set<string>(); // guards parallel millisecond bursts within isolate
let cachedSettings: { data: ViewSettings; fetchedAt: number } | null = null;

export interface ViewSettings {
  min_read_seconds: number;
  min_scroll_percent: number;
  cooldown_seconds: number;
  cooldown_mode: 'fixed' | 'end_of_day';
  min_chapter_words: number;
  batch_mode: 'buffered' | 'direct';
  batch_flush_interval_seconds: number;
  story_views_sync_mode: 'independent' | 'recalculate_sum';
  velocity_limit_2m: number;
  subnet_velocity_limit_2m: number;
  last_flush_at: number;
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  min_read_seconds: 20,
  min_scroll_percent: 35,
  cooldown_seconds: 3600,
  cooldown_mode: 'fixed',
  min_chapter_words: 500,
  batch_mode: 'buffered',
  batch_flush_interval_seconds: 300,
  story_views_sync_mode: 'independent',
  velocity_limit_2m: 30,
  subnet_velocity_limit_2m: 60,
  last_flush_at: 0,
};

export interface ClientAntiCheatSignals {
  webdriver?: boolean;
  headlessHint?: boolean;
  webglHeadless?: boolean;
  pluginsCount?: number;
  languagesCount?: number;
  viewportW?: number;
  viewportH?: number;
  humanEvents?: number;
  scrollActions?: number;
  pageHiddenMs?: number;
  deviceId?: string;
}

export interface ChapterViewPayload {
  token?: string;
  dwellSeconds?: number;
  scrollPercent?: number;
  pageFlipped?: boolean;
  currentPage?: number;
  totalPages?: number;
  triggerType?: 'scroll_dwell' | 'page_flip' | 'next_chapter' | 'page_leave';
  sessionKey?: string;
  signals?: ClientAntiCheatSignals;
}

export interface OfflineViewEntry {
  chapterId: string;
  dwellSeconds: number;
  scrollPercent: number;
  pageFlipped?: boolean;
  readAt?: number;
  token?: string; // per-chapter viewToken or offlinePackToken
}

export interface ViewRecordResult {
  counted: boolean;
  buffered?: boolean;
  reason:
    | 'counted_buffered'
    | 'counted_direct'
    | 'bot_ua'
    | 'headless_browser'
    | 'no_human_interaction'
    | 'invalid_token'
    | 'insufficient_dwell'
    | 'insufficient_scroll'
    | 'cooldown_active'
    | 'below_min_words'
    | 'velocity_burst_cancelled'
    | 'chapter_not_found';
  message: string;
  cooldownRemainingSeconds?: number;
  nomination?: NominationRewardProgress | null;
}

export interface AntiCheatLogRow {
  id: string;
  story_id: string | null;
  chapter_id: string | null;
  actor_key: string;
  ip_hash: string;
  reason: string;
  details: string;
  created_at: string;
}

export interface OfflineChapterPackItem {
  id: string;
  storyId: string;
  storySlug: string;
  storyTitle: string;
  chapterNumber: number;
  title: string;
  wordCount: number;
  authorNoteTop: string;
  authorNoteBottom: string;
  html: string;
}

// --- CRYPTO HELPERS ---
function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const DEV_APP_ENVS = new Set(['development', 'dev', 'local', 'test']);

function getSecret(env: Env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  // Only a local dev environment may use the insecure fallback. Staging is a
  // real deployed Worker: a hard-coded secret there would let anyone forge
  // view tokens, so it must fail like production when the secret is missing.
  if (DEV_APP_ENVS.has(String(env.APP_ENV || '').trim().toLowerCase())) {
    return 'dev-only-insecure-secret-set-SESSION_SECRET';
  }
  throw new Error('SESSION_SECRET chưa được cấu hình trên máy chủ.');
}

let _viewTokenSecretWarned = false;
function warnViewTokenUnavailable(err: unknown): void {
  if (_viewTokenSecretWarned) return;
  _viewTokenSecretWarned = true;
  console.warn(
    '[view-token] Không tạo được token đếm lượt xem, bỏ qua đếm lượt cho request này:',
    err instanceof Error ? err.message : String(err)
  );
}

async function hmacSign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Computes effective cooldown TTL in seconds:
 * - 'fixed': uses settings.cooldown_seconds (e.g. 1800s = 30m, 3600s = 1h)
 * - 'end_of_day': seconds remaining until 23:59:59 in Vietnam timezone (UTC+7), min 60s
 */
export function resolveCooldownTtlSeconds(settings: ViewSettings, nowSec: number): number {
  if (settings.cooldown_mode === 'end_of_day') {
    const vnOffsetSec = 7 * 3600;
    const vnNow = nowSec + vnOffsetSec;
    const secondsIntoDay = ((vnNow % 86400) + 86400) % 86400;
    const remaining = 86400 - secondsIntoDay;
    return Math.max(60, remaining);
  }
  return Math.max(60, settings.cooldown_seconds);
}

// --- SETTINGS ---
export async function getViewSettings(db: D1Database, forceRefresh = false): Promise<ViewSettings> {
  const now = Date.now();
  if (!forceRefresh && cachedSettings && now - cachedSettings.fetchedAt < 30_000) {
    return cachedSettings.data;
  }

  const out: ViewSettings = { ...DEFAULT_VIEW_SETTINGS };
  try {
    const rows = await db
      .prepare('SELECT key, value FROM view_settings')
      .all<{ key: string; value: string }>();
    for (const r of rows.results || []) {
      switch (r.key) {
        case 'min_read_seconds':
          out.min_read_seconds = clampInt(r.value, 5, 180, DEFAULT_VIEW_SETTINGS.min_read_seconds);
          break;
        case 'min_scroll_percent':
          out.min_scroll_percent = clampInt(r.value, 5, 95, DEFAULT_VIEW_SETTINGS.min_scroll_percent);
          break;
        case 'cooldown_seconds':
          out.cooldown_seconds = clampInt(r.value, 60, 86400, DEFAULT_VIEW_SETTINGS.cooldown_seconds);
          break;
        case 'cooldown_mode':
          out.cooldown_mode = r.value === 'end_of_day' ? 'end_of_day' : 'fixed';
          break;
        case 'min_chapter_words':
          out.min_chapter_words = clampInt(r.value, 0, 5000, DEFAULT_VIEW_SETTINGS.min_chapter_words);
          break;
        case 'batch_mode':
          out.batch_mode = r.value === 'direct' ? 'direct' : 'buffered';
          break;
        case 'batch_flush_interval_seconds':
          out.batch_flush_interval_seconds = clampInt(
            r.value,
            30,
            3600,
            DEFAULT_VIEW_SETTINGS.batch_flush_interval_seconds
          );
          break;
        case 'story_views_sync_mode':
          out.story_views_sync_mode = r.value === 'recalculate_sum' ? 'recalculate_sum' : 'independent';
          break;
        case 'velocity_limit_2m':
          out.velocity_limit_2m = clampInt(r.value, 5, 200, DEFAULT_VIEW_SETTINGS.velocity_limit_2m);
          break;
        case 'subnet_velocity_limit_2m':
          out.subnet_velocity_limit_2m = clampInt(
            r.value,
            10,
            500,
            DEFAULT_VIEW_SETTINGS.subnet_velocity_limit_2m
          );
          break;
        case 'last_flush_at':
          out.last_flush_at = Number(r.value) || 0;
          break;
      }
    }
  } catch {
    // Table may not exist before migration; use defaults safely
  }

  cachedSettings = { data: out, fetchedAt: now };
  return out;
}

export async function updateViewSettings(
  db: D1Database,
  patch: Partial<ViewSettings>
): Promise<ViewSettings> {
  const prev = await getViewSettings(db, true);
  const entries: [string, string][] = [];

  if (patch.min_read_seconds !== undefined) {
    entries.push(['min_read_seconds', String(clampInt(patch.min_read_seconds, 5, 180, 20))]);
  }
  if (patch.min_scroll_percent !== undefined) {
    entries.push(['min_scroll_percent', String(clampInt(patch.min_scroll_percent, 5, 95, 35))]);
  }
  if (patch.cooldown_seconds !== undefined) {
    entries.push(['cooldown_seconds', String(clampInt(patch.cooldown_seconds, 60, 86400, 3600))]);
  }
  if (patch.cooldown_mode !== undefined) {
    entries.push(['cooldown_mode', patch.cooldown_mode === 'end_of_day' ? 'end_of_day' : 'fixed']);
  }
  if (patch.min_chapter_words !== undefined) {
    entries.push(['min_chapter_words', String(clampInt(patch.min_chapter_words, 0, 5000, 500))]);
  }
  if (patch.batch_mode !== undefined) {
    entries.push(['batch_mode', patch.batch_mode === 'direct' ? 'direct' : 'buffered']);
  }
  if (patch.batch_flush_interval_seconds !== undefined) {
    entries.push([
      'batch_flush_interval_seconds',
      String(clampInt(patch.batch_flush_interval_seconds, 30, 3600, 300)),
    ]);
  }
  if (patch.story_views_sync_mode !== undefined) {
    entries.push([
      'story_views_sync_mode',
      patch.story_views_sync_mode === 'recalculate_sum' ? 'recalculate_sum' : 'independent',
    ]);
  }
  if (patch.velocity_limit_2m !== undefined) {
    entries.push(['velocity_limit_2m', String(clampInt(patch.velocity_limit_2m, 5, 200, 30))]);
  }
  if (patch.subnet_velocity_limit_2m !== undefined) {
    entries.push([
      'subnet_velocity_limit_2m',
      String(clampInt(patch.subnet_velocity_limit_2m, 10, 500, 60)),
    ]);
  }

  if (entries.length > 0) {
    await db.batch(
      entries.map(([k, v]) =>
        db
          .prepare(
            `INSERT INTO view_settings (key, value, updated_at)
             VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
          )
          .bind(k, v)
      )
    );
  }

  const updated = await getViewSettings(db, true);

  // If admin switched sync policy to SUM(chapters.views), reconcile story totals immediately
  if (prev.story_views_sync_mode !== 'recalculate_sum' && updated.story_views_sync_mode === 'recalculate_sum') {
    await recalculateAllStoryViews(db);
  }

  return updated;
}

// --- SIGNED CHAPTER VIEW TOKEN & OFFLINE PACK TOKEN ---
interface ViewTokenPayload {
  cid: string; // chapterId (or '*' for story-wide offline pack / 10-chapter pack token)
  sid: string; // storyId
  iat: number; // unix seconds
  n: string;   // nonce
  kind?: 'chapter' | 'offline_pack' | 'chapter_pack';
  ps?: number; // pack start chapter_number
  pe?: number; // pack end chapter_number
}

export async function createChapterViewToken(
  env: Env,
  _chapterId: string,
  storyId: string
): Promise<string> {
  const payload: ViewTokenPayload = {
    cid: '*',
    sid: storyId,
    iat: Math.floor(Date.now() / 1000),
    n: crypto.randomUUID().slice(0, 8),
    kind: 'chapter_pack',
    ps: 1,
    pe: 999999,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  try {
    const sig = await hmacSign(getSecret(env), `viewtok:${body}`);
    return `${body}.${sig}`;
  } catch (err) {
    // View counting is auxiliary: a missing SESSION_SECRET must never take
    // the chapter page down with it. Render without a token instead.
    warnViewTokenUnavailable(err);
    return '';
  }
}

export async function createOfflinePackToken(env: Env, storyId: string): Promise<string> {
  const payload: ViewTokenPayload = {
    cid: '*',
    sid: storyId,
    iat: Math.floor(Date.now() / 1000),
    n: crypto.randomUUID().slice(0, 8),
    kind: 'offline_pack',
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  try {
    const sig = await hmacSign(getSecret(env), `viewtok:${body}`);
    return `${body}.${sig}`;
  } catch (err) {
    // View counting is auxiliary: a missing SESSION_SECRET must never take
    // the chapter page down with it. Render without a token instead.
    warnViewTokenUnavailable(err);
    return '';
  }
}

export async function createChapterPackViewToken(
  env: Env,
  storyId: string,
  startChapter: number,
  endChapter: number
): Promise<string> {
  const payload: ViewTokenPayload = {
    cid: '*',
    sid: storyId,
    iat: Math.floor(Date.now() / 1000),
    n: crypto.randomUUID().slice(0, 8),
    kind: 'chapter_pack',
    ps: startChapter,
    pe: endChapter,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  try {
    const sig = await hmacSign(getSecret(env), `viewtok:${body}`);
    return `${body}.${sig}`;
  } catch (err) {
    // View counting is auxiliary: a missing SESSION_SECRET must never take
    // the chapter page down with it. Render without a token instead.
    warnViewTokenUnavailable(err);
    return '';
  }
}

export async function verifyChapterViewToken(
  env: Env,
  token: string | undefined,
  expectedChapterId: string,
  expectedStoryId?: string,
  expectedChapterNumber?: number
): Promise<ViewTokenPayload | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  let expectedSig: string;
  try {
    expectedSig = await hmacSign(getSecret(env), `viewtok:${body}`);
  } catch (err) {
    // Fail closed for counting (no token verifies), but never throw into
    // the request path just because the secret is missing.
    warnViewTokenUnavailable(err);
    return null;
  }
  if (sig !== expectedSig) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as ViewTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    // Chapter / 10-chapter pack token valid up to 24 hours (covers IndexedDB cached 10-chapter packs)
    if (parsed.iat > nowSec + 30 || nowSec - parsed.iat > 60 * 60 * 24) return null;
    if (parsed.kind === 'chapter_pack') {
      if (!expectedStoryId || parsed.sid !== expectedStoryId) return null;
      if (
        typeof expectedChapterNumber === 'number' &&
        typeof parsed.ps === 'number' &&
        typeof parsed.pe === 'number' &&
        (expectedChapterNumber < parsed.ps || expectedChapterNumber > parsed.pe)
      ) {
        return null;
      }
      return parsed;
    }
    if (!parsed.cid || parsed.cid !== expectedChapterId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function verifyOfflineSyncToken(
  env: Env,
  token: string | undefined,
  expectedChapterId: string,
  expectedStoryId: string
): Promise<ViewTokenPayload | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  let expectedSig: string;
  try {
    expectedSig = await hmacSign(getSecret(env), `viewtok:${body}`);
  } catch (err) {
    // Fail closed for counting (no token verifies), but never throw into
    // the request path just because the secret is missing.
    warnViewTokenUnavailable(err);
    return null;
  }
  if (sig !== expectedSig) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as ViewTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    // Offline pack tokens valid up to 14 days so readers can read 50 chapters offline over days
    if (parsed.iat > nowSec + 60 || nowSec - parsed.iat > 86400 * 14) return null;
    if (parsed.kind === 'offline_pack' || parsed.kind === 'chapter_pack') {
      if (parsed.sid !== expectedStoryId) return null;
      return parsed;
    }
    if (parsed.cid === expectedChapterId) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

// --- CLIENT IDENTITY, IP SUBNET (/24 | /48) & VISITOR COOKIE ---
export function getClientIp(c: Context<{ Bindings: Env; Variables: AppVariables }>): string {
  const cfIp = c.req.header('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const xff = c.req.header('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const realIp = c.req.header('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}

export function extractIpSubnet(ip: string): string {
  const clean = ip.trim().toLowerCase();
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length >= 3) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    }
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return clean;
}

export async function hashIp(env: Env, ip: string): Promise<string> {
  const digest = await sha256Hex(`${getSecret(env)}:ip:${ip}`);
  return digest.slice(0, 16);
}

export async function hashIpSubnet(env: Env, ip: string): Promise<string> {
  const subnet = extractIpSubnet(ip);
  const digest = await sha256Hex(`${getSecret(env)}:subnet:${subnet}`);
  return digest.slice(0, 14);
}

export function ensureVisitorCookie(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): string {
  const existing = getCookie(c, VISITOR_COOKIE);
  if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
    return existing;
  }
  const fresh = `v_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
  setCookie(c, VISITOR_COOKIE, fresh, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: (c.env.APP_URL || '').startsWith('https://'),
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return fresh;
}

// --- ANTI-CHEAT: BOT, CRAWLER & HEADLESS DETECTION ---
const BOT_UA_PATTERN =
  /(googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|sogou|exabot|facebot|ia_archiver|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|applebot|twitterbot|linkedinbot|discordbot|telegrambot|whatsapp|headlesschrome|phantomjs|slimerjs|puppeteer|playwright|selenium|webdriver|cypress|electron\/.*headless|curl\/|wget\/|python-requests|python-urllib|httpx|aiohttp|scrapy|go-http-client|java\/|okhttp|axios\/|node-fetch|undici|postmanruntime|insomnia)/i;

export function detectBotRequest(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): { isBot: boolean; reason: string } {
  const ua = (c.req.header('user-agent') || '').trim();
  if (!ua || ua.length < 12) {
    return { isBot: true, reason: 'Thiếu hoặc User-Agent quá ngắn' };
  }
  const match = ua.match(BOT_UA_PATTERN);
  if (match) {
    return { isBot: true, reason: `Bot/Crawler UA (${match[1]})` };
  }
  const cfBotScore = c.req.header('cf-bot-score');
  if (cfBotScore && Number(cfBotScore) > 0 && Number(cfBotScore) < 15) {
    return { isBot: true, reason: `Cloudflare Bot Score thấp (${cfBotScore})` };
  }
  // Browsers sending fetch/sendBeacon always include Accept-Language or Sec-Fetch-Mode on HTTPS
  const secFetchMode = c.req.header('sec-fetch-mode');
  if (secFetchMode && secFetchMode === 'navigate') {
    return { isBot: true, reason: 'Gọi trực tiếp endpoint view qua điều hướng trình duyệt thay vì XHR/Beacon' };
  }
  return { isBot: false, reason: '' };
}

export function evaluateClientSignals(signals?: ClientAntiCheatSignals): {
  suspicious: boolean;
  reason?: 'headless_browser' | 'no_human_interaction';
  details: string;
} {
  if (!signals) {
    return { suspicious: false, details: '' };
  }
  if (signals.webdriver === true) {
    return {
      suspicious: true,
      reason: 'headless_browser',
      details: 'Phát hiện navigator.webdriver = true (trình duyệt tự động hóa)',
    };
  }
  if (signals.headlessHint === true) {
    return {
      suspicious: true,
      reason: 'headless_browser',
      details: 'Phát hiện dấu hiệu Headless Browser (thiếu môi trường cửa sổ trình duyệt thật)',
    };
  }
  if (signals.webglHeadless === true) {
    return {
      suspicious: true,
      reason: 'headless_browser',
      details: 'Phát hiện GPU ảo hóa Headless (SwiftShader / llvmpipe / OffScreen)',
    };
  }
  if (
    typeof signals.viewportW === 'number' &&
    typeof signals.viewportH === 'number' &&
    (signals.viewportW <= 0 || signals.viewportH <= 0)
  ) {
    return {
      suspicious: true,
      reason: 'headless_browser',
      details: `Kích thước viewport bất thường (${signals.viewportW}x${signals.viewportH})`,
    };
  }
  if (typeof signals.languagesCount === 'number' && signals.languagesCount === 0) {
    return {
      suspicious: true,
      reason: 'headless_browser',
      details: 'navigator.languages rỗng (nghi vấn trình duyệt ảo)',
    };
  }
  if (typeof signals.humanEvents === 'number' && signals.humanEvents <= 0) {
    return {
      suspicious: true,
      reason: 'no_human_interaction',
      details: 'Không ghi nhận tương tác người dùng thật (cuộn/chạm/lật trang/phím)',
    };
  }
  return { suspicious: false, details: '' };
}

// --- COOLDOWN / DEDUPLICATION (Atomic SET NX EX across L1 + Optional KV + D1) ---
export function buildReaderDedupKeys(input: {
  chapterId: string;
  user: SessionUser | null;
  ipHash: string;
  visitorId: string;
  deviceId?: string;
}): {
  enforceKeys: string[]; // Checked before counting & atomically locked
  storeKeys: string[];   // All keys persisted on valid view
} {
  const { chapterId, user, ipHash, visitorId, deviceId } = input;
  if (user) {
    // Logged-in:
    // - Enforce per user_id (`view:chap_{id}:user_{user_id}`) so 2 distinct logged-in users on same Wi-Fi both count.
    // - Also store `view:chap_{id}:ip_${ipHash}` so if the same user immediately opens an Incognito tab (guest) on the same IP, guest check blocks it!
    const userKey = `view:chap_${chapterId}:user_${user.id}`;
    const shadowIpKey = `view:chap_${chapterId}:ip_${ipHash}`;
    return {
      enforceKeys: [userKey],
      storeKeys: [userKey, shadowIpKey],
    };
  }

  // Guest (not logged in):
  // Combine IP + cookie/session_id + optional device_id:
  // - `ip_...` blocks Incognito tab farming (cookie wiped, IP unchanged).
  // - `cookie_...` & `dev_...` block IP-hopping / VPN-toggling on the same browser or mobile device.
  const keys = [
    `view:chap_${chapterId}:ip_${ipHash}`,
    `view:chap_${chapterId}:cookie_${visitorId}`,
  ];
  if (deviceId && deviceId !== visitorId) {
    keys.push(`view:chap_${chapterId}:dev_${deviceId}`);
  }
  return {
    enforceKeys: keys,
    storeKeys: keys,
  };
}

async function checkCooldownKeys(
  env: Env,
  keys: string[],
  nowSec: number
): Promise<{ active: boolean; remainingSeconds: number }> {
  if (keys.length === 0) return { active: false, remainingSeconds: 0 };

  // 1) L1 isolate memory cache check
  for (const k of keys) {
    const exp = l1CooldownCache.get(k);
    if (exp && exp > nowSec) {
      return { active: true, remainingSeconds: exp - nowSec };
    }
    if (exp && exp <= nowSec) {
      l1CooldownCache.delete(k);
    }
  }

  // 2) Distributed L2 Upstash Redis check
  const redisHit = await checkUpstashCooldownKeys(env, keys, nowSec);
  if (redisHit) {
    l1CooldownCache.set(redisHit.hitKey, redisHit.expiresAt);
    return { active: true, remainingSeconds: redisHit.expiresAt - nowSec };
  }

  // 3) Optional Cloudflare KV check
  if (env.VIEW_CACHE) {
    for (const k of keys) {
      try {
        const val = await env.VIEW_CACHE.get(k);
        if (val) {
          const exp = Number(val) || nowSec + 60;
          if (exp > nowSec) {
            l1CooldownCache.set(k, exp);
            return { active: true, remainingSeconds: exp - nowSec };
          }
        }
      } catch {
        // Fallback to D1
      }
    }
  }

  // 3) D1 cooldown table check
  const placeholders = keys.map(() => '?').join(',');
  const row = await env.DB.prepare(
    `SELECT dedup_key, expires_at FROM chapter_view_cooldowns
     WHERE dedup_key IN (${placeholders}) AND expires_at > ?
     ORDER BY expires_at DESC LIMIT 1`
  )
    .bind(...keys, nowSec)
    .first<{ dedup_key: string; expires_at: number }>();

  if (row) {
    l1CooldownCache.set(row.dedup_key, row.expires_at);
    return { active: true, remainingSeconds: row.expires_at - nowSec };
  }

  return { active: false, remainingSeconds: 0 };
}

/**
 * Atomically reserves cooldown keys (Redis `SET key 1 EX ttl NX` equivalent on D1).
 * Returns `false` if another concurrent request already locked the primary key.
 */
async function reserveCooldownKeysAtomically(
  env: Env,
  enforceKeys: string[],
  storeKeys: string[],
  chapterId: string,
  actorKey: string,
  ttlSeconds: number,
  nowSec: number
): Promise<boolean> {
  const expiresAt = nowSec + ttlSeconds;
  const primaryKey = enforceKeys[0];
  if (!primaryKey) return true;

  // Atomic conditional upsert on primary enforce key:
  // Succeeds (changes === 1) ONLY if row did not exist OR previous cooldown already expired (expires_at <= nowSec).
  const claimRes = await env.DB.prepare(
    `INSERT INTO chapter_view_cooldowns (dedup_key, chapter_id, actor_key, expires_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(dedup_key) DO UPDATE
       SET expires_at = excluded.expires_at,
           actor_key = excluded.actor_key,
           created_at = datetime('now')
       WHERE chapter_view_cooldowns.expires_at <= ?`
  )
    .bind(primaryKey, chapterId, actorKey, expiresAt, nowSec)
    .run();

  if ((claimRes.meta?.changes ?? 1) === 0) {
    l1CooldownCache.set(primaryKey, expiresAt);
    return false;
  }

  // Keep L1 cache bounded to avoid unbounded isolate memory growth
  if (l1CooldownCache.size > 5000) {
    for (const [k, exp] of l1CooldownCache) {
      if (exp <= nowSec || l1CooldownCache.size > 3000) l1CooldownCache.delete(k);
    }
  }

  l1CooldownCache.set(primaryKey, expiresAt);
  const secondaryKeys = storeKeys.filter((k) => k !== primaryKey);
  if (secondaryKeys.length > 0) {
    await env.DB.batch(
      secondaryKeys.map((k) => {
        l1CooldownCache.set(k, expiresAt);
        return env.DB.prepare(
          `INSERT INTO chapter_view_cooldowns (dedup_key, chapter_id, actor_key, expires_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(dedup_key) DO UPDATE
             SET expires_at = MAX(chapter_view_cooldowns.expires_at, excluded.expires_at),
                 created_at = datetime('now')`
        ).bind(k, chapterId, actorKey, expiresAt);
      })
    );
  }

  await storeUpstashCooldownKeys(env, storeKeys, expiresAt, ttlSeconds);

  if (env.VIEW_CACHE) {
    const kvTtl = Math.max(60, ttlSeconds);
    for (const k of storeKeys) {
      try {
        await env.VIEW_CACHE.put(k, String(expiresAt), { expirationTtl: kvTtl });
      } catch {
        // D1 is authoritative fallback
      }
    }
  }

  return true;
}

async function logAntiCheat(
  db: D1Database,
  entry: {
    storyId?: string | null;
    chapterId?: string | null;
    actorKey: string;
    ipHash: string;
    reason: string;
    details?: string;
  }
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO view_anticheat_logs (id, story_id, chapter_id, actor_key, ip_hash, reason, details)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `vac-${crypto.randomUUID().slice(0, 12)}`,
        entry.storyId || null,
        entry.chapterId || null,
        entry.actorKey,
        entry.ipHash,
        entry.reason,
        (entry.details || '').slice(0, 280)
      )
      .run();
  } catch {
    // Non-fatal logging error
  }
}

/**
 * Cancels ALL buffered pending views belonging to a suspicious session, account, IP, or IP subnet
 * so zero cheated views from that session ever reach `chapters.views` or `stories.views`.
 */
async function quarantinePendingSession(
  db: D1Database,
  target: {
    ipHash: string;
    sessionKey: string;
    actorKey: string;
    subnetHash?: string;
    quarantineWholeSubnet?: boolean;
  }
): Promise<number> {
  try {
    if (target.quarantineWholeSubnet && target.subnetHash) {
      const res = await db
        .prepare(
          `UPDATE pending_view_events
           SET status = 'rejected_cheat'
           WHERE status = 'pending' AND (subnet_hash = ? OR ip_hash = ? OR session_key = ? OR actor_key = ?)`
        )
        .bind(target.subnetHash, target.ipHash, target.sessionKey, target.actorKey)
        .run();
      return res.meta?.changes || 0;
    }
    const res = await db
      .prepare(
        `UPDATE pending_view_events
         SET status = 'rejected_cheat'
         WHERE status = 'pending' AND (ip_hash = ? OR session_key = ? OR actor_key = ?)`
      )
      .bind(target.ipHash, target.sessionKey, target.actorKey)
      .run();
    return res.meta?.changes || 0;
  } catch {
    return 0;
  }
}

// --- VELOCITY / BURST ANTI-CHEAT (Account + IP + Session + /24 IP Subnet) ---
async function checkVelocityAndQuarantine(
  db: D1Database,
  input: {
    storyId: string;
    chapterId: string;
    actorKey: string;
    ipHash: string;
    subnetHash: string;
    sessionKey: string;
    source: 'web' | 'offline_sync';
    velocityLimit2m: number;
    subnetVelocityLimit2m: number;
    nowSec: number;
  }
): Promise<boolean> {
  // Record velocity event (with graceful fallback if migration 0008 subnet_hash column isn't applied yet)
  try {
    await db
      .prepare(
        `INSERT INTO view_velocity_events (actor_key, ip_hash, subnet_hash, session_key, chapter_id, source, created_at_ts)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.actorKey,
        input.ipHash,
        input.subnetHash,
        input.sessionKey,
        input.chapterId,
        input.source,
        input.nowSec
      )
      .run();
  } catch {
    await db
      .prepare(
        `INSERT INTO view_velocity_events (actor_key, ip_hash, session_key, chapter_id, source, created_at_ts)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(input.actorKey, input.ipHash, input.sessionKey, input.chapterId, input.source, input.nowSec)
      .run();
  }

  // Offline batch sync: apply hourly cap rather than 2-minute real-time burst check
  if (input.source === 'offline_sync') {
    const oneHourAgo = input.nowSec - 3600;
    const offlineCnt = await db
      .prepare(
        `SELECT COUNT(DISTINCT chapter_id) AS cnt FROM view_velocity_events
         WHERE (ip_hash = ? OR actor_key = ?) AND source = 'offline_sync' AND created_at_ts >= ?`
      )
      .bind(input.ipHash, input.actorKey, oneHourAgo)
      .first<{ cnt: number }>();

    if ((offlineCnt?.cnt || 0) > 120) {
      const cancelled = await quarantinePendingSession(db, {
        ipHash: input.ipHash,
        sessionKey: input.sessionKey,
        actorKey: input.actorKey,
      });
      await logAntiCheat(db, {
        storyId: input.storyId,
        chapterId: input.chapterId,
        actorKey: input.actorKey,
        ipHash: input.ipHash,
        reason: 'velocity_burst_cancelled',
        details: `Đồng bộ offline vượt ngưỡng (${offlineCnt?.cnt} chương/giờ) — hủy ${cancelled} lượt chờ trong phiên`,
      });
      return true;
    }
    return false;
  }

  // Real-time web burst detection:
  // 1) 1 account, 1 IP, or 1 session opening >= velocityLimit2m (default 30) chapters in 2 minutes
  // 2) 1 IP subnet (/24) opening >= subnetVelocityLimit2m (default 60) chapters in 2 minutes
  const twoMinAgo = input.nowSec - 120;
  const tenMinAgo = input.nowSec - 600;

  let subnet2mCount = 0;
  const [win2m, win10m] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(DISTINCT chapter_id) AS cnt FROM view_velocity_events
         WHERE (ip_hash = ? OR actor_key = ? OR session_key = ?) AND source = 'web' AND created_at_ts >= ?`
      )
      .bind(input.ipHash, input.actorKey, input.sessionKey, twoMinAgo)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT COUNT(DISTINCT chapter_id) AS cnt FROM view_velocity_events
         WHERE (ip_hash = ? OR actor_key = ? OR session_key = ?) AND source = 'web' AND created_at_ts >= ?`
      )
      .bind(input.ipHash, input.actorKey, input.sessionKey, tenMinAgo)
      .first<{ cnt: number }>(),
  ]);

  if (input.subnetHash) {
    try {
      const subRow = await db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM view_velocity_events
           WHERE subnet_hash = ? AND source = 'web' AND created_at_ts >= ?`
        )
        .bind(input.subnetHash, twoMinAgo)
        .first<{ cnt: number }>();
      subnet2mCount = subRow?.cnt || 0;
    } catch {
      subnet2mCount = 0;
    }
  }

  const c2m = win2m?.cnt || 0;
  const c10m = win10m?.cnt || 0;
  const limit10m = input.velocityLimit2m * 3;
  const isSubnetBurst = subnet2mCount >= input.subnetVelocityLimit2m;

  if (c2m >= input.velocityLimit2m || c10m >= limit10m || isSubnetBurst) {
    const cancelled = await quarantinePendingSession(db, {
      ipHash: input.ipHash,
      sessionKey: input.sessionKey,
      actorKey: input.actorKey,
      subnetHash: input.subnetHash,
      quarantineWholeSubnet: isSubnetBurst,
    });

    await logAntiCheat(db, {
      storyId: input.storyId,
      chapterId: input.chapterId,
      actorKey: input.actorKey,
      ipHash: input.ipHash,
      reason: 'velocity_burst_cancelled',
      details: isSubnetBurst
        ? `Dải IP (/24) mở bất thường (${subnet2mCount} chương/2 phút) — đã hủy ${cancelled} lượt chờ đồng bộ`
        : `Tốc độ chuyển chương bất thường (${c2m} chương/2 phút, ${c10m} chương/10 phút) — đã hủy ${cancelled} lượt chờ đồng bộ`,
    });
    return true;
  }

  return false;
}

// --- READING HISTORY (Lightweight, separated from view counting) ---
export async function recordReadingHistoryOnly(
  db: D1Database,
  storyId: string,
  chapterId: string,
  chapterNumber: number,
  userId?: string | null,
  scrollPercent = 0,
  paragraph?: { index: number | null; hash: string | null; offset: number } | null
): Promise<void> {
  if (!userId) return;
  const pct = Math.max(0, Math.min(100, Number(scrollPercent) || 0));
  await db.batch([
    db
      .prepare(
        `INSERT INTO reading_history (
           user_id, story_id, last_chapter_id, last_chapter_number, scroll_percent,
           paragraph_index, paragraph_hash, paragraph_offset, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id, story_id) DO UPDATE SET
           last_chapter_id = excluded.last_chapter_id,
           last_chapter_number = excluded.last_chapter_number,
           scroll_percent = CASE
             WHEN excluded.last_chapter_number != reading_history.last_chapter_number THEN excluded.scroll_percent
             WHEN excluded.scroll_percent > 0 THEN excluded.scroll_percent
             ELSE reading_history.scroll_percent END,
           paragraph_index = CASE
             WHEN excluded.paragraph_index IS NOT NULL THEN excluded.paragraph_index
             WHEN excluded.last_chapter_number != reading_history.last_chapter_number THEN NULL
             ELSE reading_history.paragraph_index END,
           paragraph_hash = CASE
             WHEN excluded.paragraph_hash IS NOT NULL THEN excluded.paragraph_hash
             WHEN excluded.last_chapter_number != reading_history.last_chapter_number THEN NULL
             ELSE reading_history.paragraph_hash END,
           paragraph_offset = CASE
             WHEN excluded.paragraph_index IS NOT NULL THEN excluded.paragraph_offset
             WHEN excluded.last_chapter_number != reading_history.last_chapter_number THEN 0
             ELSE reading_history.paragraph_offset END,
           updated_at = datetime('now')`
      )
      .bind(
        userId,
        storyId,
        chapterId,
        chapterNumber,
        pct,
        paragraph?.index ?? null,
        paragraph?.hash ?? null,
        Math.max(0, Math.min(1, Number(paragraph?.offset) || 0))
      ),
    db
      .prepare('INSERT OR IGNORE INTO chapter_reads (user_id, story_id, chapter_id) VALUES (?, ?, ?)')
      .bind(userId, storyId, chapterId),
  ]);
}

// --- MAIN VALID VIEW ENTRYPOINT (POST /api/chapters/:id/view) ---
export async function processChapterView(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  chapterId: string,
  payload: ChapterViewPayload
): Promise<ViewRecordResult> {
  const env = c.env;
  const user: SessionUser | null = c.get('user');
  const nowSec = Math.floor(Date.now() / 1000);
  const ip = getClientIp(c);
  const [ipHash, subnetHash] = await Promise.all([hashIp(env, ip), hashIpSubnet(env, ip)]);
  const visitorId = ensureVisitorCookie(c);
  const deviceId = (payload.signals?.deviceId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const actorKey = user ? `user_${user.id}` : `ip_${ipHash}`;
  const sessionKey =
    (payload.sessionKey || visitorId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || visitorId;

  const settings = await getViewSettings(env.DB);

  // 1. Server-side Bot / Crawler / Headless UA filter
  const botCheck = detectBotRequest(c);
  if (botCheck.isBot) {
    await logAntiCheat(env.DB, {
      chapterId,
      actorKey,
      ipHash,
      reason: 'bot_ua',
      details: botCheck.reason,
    });
    return { counted: false, reason: 'bot_ua', message: 'Bỏ qua yêu cầu từ bot/crawler.' };
  }

  // 2. Client-side Headless Browser & Human Interaction filter
  const signalCheck = evaluateClientSignals(payload.signals);
  if (signalCheck.suspicious && signalCheck.reason) {
    // If headless browser is detected, cancel ALL pending buffered views of this session!
    let extraNote = '';
    if (signalCheck.reason === 'headless_browser') {
      const cancelled = await quarantinePendingSession(env.DB, { ipHash, sessionKey, actorKey });
      if (cancelled > 0) extraNote = ` (đã hủy ${cancelled} lượt đọc chờ trong phiên)`;
    }
    await logAntiCheat(env.DB, {
      chapterId,
      actorKey,
      ipHash,
      reason: signalCheck.reason,
      details: signalCheck.details + extraNote,
    });
    return { counted: false, reason: signalCheck.reason, message: signalCheck.details };
  }

  // 3. Verify chapter exists and is published
  const chapter = await env.DB.prepare(
    'SELECT id, story_id, chapter_number, word_count, is_published FROM chapters WHERE id = ? LIMIT 1'
  )
    .bind(chapterId)
    .first<{
      id: string;
      story_id: string;
      chapter_number: number;
      word_count: number;
      is_published: number;
    }>();

  if (!chapter || !chapter.is_published) {
    return { counted: false, reason: 'chapter_not_found', message: 'Chương không tồn tại hoặc đang ẩn.' };
  }

  // 4. Verify signed view token issued when the chapter HTML or 10-chapter Gzip BLOB pack was served
  const tokenData = await verifyChapterViewToken(
    env,
    payload.token,
    chapterId,
    chapter.story_id,
    chapter.chapter_number
  );
  if (!tokenData) {
    await logAntiCheat(env.DB, {
      storyId: chapter.story_id,
      chapterId,
      actorKey,
      ipHash,
      reason: 'invalid_token',
      details: 'Thiếu hoặc sai chữ ký view_token (nghi vấn gọi thẳng API không tải trang)',
    });
    return { counted: false, reason: 'invalid_token', message: 'Phiên đọc không hợp lệ hoặc đã hết hạn.' };
  }

  // 5. Verify simultaneous Dwell Time (20-30s) AND (Scroll Depth >= 30-50% OR Page Flip on App/Reader)
  // For 10-chapter prefetched packs, tokenData.iat is when the pack was fetched (potentially minutes earlier),
  // so serverElapsed naturally exceeds clientDwell without false positives.
  const serverElapsed = Math.max(0, nowSec - tokenData.iat);
  const clientDwell = Math.max(0, Math.min(3600, Math.round(Number(payload.dwellSeconds) || 0)));
  const effectiveDwell = Math.min(clientDwell, serverElapsed + 2); // Server-enforced ceiling (+2s network tolerance)
  const scrollPct = Math.max(0, Math.min(100, Number(payload.scrollPercent) || 0));
  const hasValidPageFlip =
    payload.pageFlipped === true &&
    (typeof payload.currentPage !== 'number' || payload.currentPage >= 2);

  if (effectiveDwell < settings.min_read_seconds) {
    await logAntiCheat(env.DB, {
      storyId: chapter.story_id,
      chapterId: chapter.id,
      actorKey,
      ipHash,
      reason: 'insufficient_dwell',
      details: `Thời gian đọc thực ${effectiveDwell}s < ngưỡng ${settings.min_read_seconds}s (client ${clientDwell}s, server ${serverElapsed}s)`,
    });
    return {
      counted: false,
      reason: 'insufficient_dwell',
      message: `Cần đọc tối thiểu ${settings.min_read_seconds} giây.`,
    };
  }

  if (scrollPct < settings.min_scroll_percent && !hasValidPageFlip) {
    await logAntiCheat(env.DB, {
      storyId: chapter.story_id,
      chapterId: chapter.id,
      actorKey,
      ipHash,
      reason: 'insufficient_scroll',
      details: `Tỷ lệ cuộn ${scrollPct.toFixed(1)}% < ngưỡng ${settings.min_scroll_percent}% và chưa lật trang`,
    });
    return {
      counted: false,
      reason: 'insufficient_scroll',
      message: `Cần cuộn qua ít nhất ${settings.min_scroll_percent}% chương hoặc lật sang trang tiếp theo.`,
    };
  }

  const effectiveProgressPct = hasValidPageFlip
    ? Math.max(scrollPct, settings.min_scroll_percent)
    : scrollPct;

  // Update reading progress for logged-in readers
  if (user) {
    await recordReadingHistoryOnly(
      env.DB,
      chapter.story_id,
      chapter.id,
      chapter.chapter_number,
      user.id,
      effectiveProgressPct
    );
  }

  // 6. Build Deduplication Keys & Guard Concurrent In-Flight Requests
  const { enforceKeys, storeKeys } = buildReaderDedupKeys({
    chapterId: chapter.id,
    user,
    ipHash,
    visitorId,
    deviceId,
  });

  for (const k of enforceKeys) {
    if (inFlightDedupKeys.has(k)) {
      return {
        counted: false,
        reason: 'cooldown_active',
        message: 'Yêu cầu ghi nhận lượt đọc đang được xử lý.',
      };
    }
  }
  for (const k of enforceKeys) inFlightDedupKeys.add(k);

  try {
    const cooldown = await checkCooldownKeys(env, enforceKeys, nowSec);
    if (cooldown.active) {
      await logAntiCheat(env.DB, {
        storyId: chapter.story_id,
        chapterId: chapter.id,
        actorKey,
        ipHash,
        reason: 'cooldown_active',
        details: `Khóa chống trùng đang hiệu lực (còn ${cooldown.remainingSeconds}s)`,
      });
      return {
        counted: false,
        reason: 'cooldown_active',
        message: 'Lượt đọc cho chương này đã được ghi nhận trong khung thời gian chờ.',
        cooldownRemainingSeconds: cooldown.remainingSeconds,
      };
    }

    // 7. Velocity / Click-tool Anti-Cheat check (Account + IP + Session + /24 Subnet)
    const isBurstCheat = await checkVelocityAndQuarantine(env.DB, {
      storyId: chapter.story_id,
      chapterId: chapter.id,
      actorKey,
      ipHash,
      subnetHash,
      sessionKey,
      source: 'web',
      velocityLimit2m: settings.velocity_limit_2m,
      subnetVelocityLimit2m: settings.subnet_velocity_limit_2m,
      nowSec,
    });
    if (isBurstCheat) {
      return {
        counted: false,
        reason: 'velocity_burst_cancelled',
        message: 'Phát hiện tốc độ chuyển chương bất thường; toàn bộ phiên đọc đã bị hủy.',
      };
    }

    const ttlSeconds = resolveCooldownTtlSeconds(settings, nowSec);

    // 8. Atomically reserve Cooldown TTL Key (`SET NX EX`)
    const reserved = await reserveCooldownKeysAtomically(
      env,
      enforceKeys,
      storeKeys,
      chapter.id,
      actorKey,
      ttlSeconds,
      nowSec
    );
    if (!reserved) {
      return {
        counted: false,
        reason: 'cooldown_active',
        message: 'Lượt đọc cho chương này vừa được ghi nhận.',
        cooldownRemainingSeconds: ttlSeconds,
      };
    }

    // 9. Minimum Chapter Word Count (anti chapter-splitting abuse)
    const wordsRead = Math.round((chapter.word_count * Math.min(100, effectiveProgressPct)) / 100);
    if (settings.min_chapter_words > 0 && chapter.word_count < settings.min_chapter_words) {
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE chapters SET total_read_seconds = total_read_seconds + ?, total_words_read = total_words_read + ? WHERE id = ?'
        ).bind(effectiveDwell, wordsRead, chapter.id),
        env.DB.prepare(
          'UPDATE stories SET total_read_seconds = total_read_seconds + ?, total_words_read = total_words_read + ? WHERE id = ?'
        ).bind(effectiveDwell, wordsRead, chapter.story_id),
      ]);
      await logAntiCheat(env.DB, {
        storyId: chapter.story_id,
        chapterId: chapter.id,
        actorKey,
        ipHash,
        reason: 'below_min_words',
        details: `Chương có ${chapter.word_count} từ < ngưỡng ${settings.min_chapter_words} từ (chỉ cộng thời gian đọc & số chữ đã đọc)`,
      });
      return {
        counted: false,
        reason: 'below_min_words',
        message: `Chương dưới ${settings.min_chapter_words} từ không cộng lượt đọc thô, nhưng đã ghi nhận thời gian đọc & số chữ.`,
      };
    }

    // 10. Aggregation: Direct vs Batch Buffer
    if (settings.batch_mode === 'direct') {
      const stmts: D1PreparedStatement[] = [
        env.DB.prepare(
          `UPDATE chapters
           SET views = views + 1,
               total_read_seconds = total_read_seconds + ?,
               total_words_read = total_words_read + ?
           WHERE id = ?`
        ).bind(effectiveDwell, wordsRead, chapter.id),
        env.DB.prepare(
          `UPDATE stories
           SET views = views + 1,
               total_read_seconds = total_read_seconds + ?,
               total_words_read = total_words_read + ?
           WHERE id = ?`
        ).bind(effectiveDwell, wordsRead, chapter.story_id),
      ];
      try {
        await env.DB.batch([
          ...stmts,
          env.DB.prepare(
            'INSERT INTO story_view_events (story_id, view_count, read_seconds, words_read) VALUES (?, 1, ?, ?)'
          ).bind(chapter.story_id, effectiveDwell, wordsRead),
        ]);
      } catch {
        await env.DB.batch([
          ...stmts,
          env.DB.prepare('INSERT INTO story_view_events (story_id, view_count) VALUES (?, 1)').bind(
            chapter.story_id
          ),
        ]);
      }

      if (settings.story_views_sync_mode === 'recalculate_sum') {
        await syncStoryViewsFromChapters(env.DB, chapter.story_id);
      }

      const nomination = user
        ? await recordValidChapterReadForNomination(env.DB, user.id, chapter.id, chapter.story_id).catch(
            () => null
          )
        : null;

      return {
        counted: true,
        buffered: false,
        reason: 'counted_direct',
        message: 'Đã cộng +1 lượt đọc trực tiếp.',
        nomination,
      };
    }

    // Buffered batch mode: stage into pending_view_events; Cron/Worker aggregates in batches
    const pendingId = `pve-${crypto.randomUUID().slice(0, 12)}`;
    try {
      await env.DB.prepare(
        `INSERT INTO pending_view_events (
          id, story_id, chapter_id, actor_key, ip_hash, subnet_hash, session_key,
          read_seconds, words_read, scroll_percent, source, status, created_at_ts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'web', 'pending', ?)`
      )
        .bind(
          pendingId,
          chapter.story_id,
          chapter.id,
          actorKey,
          ipHash,
          subnetHash,
          sessionKey,
          effectiveDwell,
          wordsRead,
          effectiveProgressPct,
          nowSec
        )
        .run();
    } catch {
      await env.DB.prepare(
        `INSERT INTO pending_view_events (
          id, story_id, chapter_id, actor_key, ip_hash, session_key,
          read_seconds, words_read, scroll_percent, source, status, created_at_ts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'web', 'pending', ?)`
      )
        .bind(
          pendingId,
          chapter.story_id,
          chapter.id,
          actorKey,
          ipHash,
          sessionKey,
          effectiveDwell,
          wordsRead,
          effectiveProgressPct,
          nowSec
        )
        .run();
    }

    // Piggyback lazy flush if batch interval has elapsed (guarantees flushing even in dev without Cron)
    if (nowSec - settings.last_flush_at >= settings.batch_flush_interval_seconds) {
      try {
        c.executionCtx.waitUntil(flushPendingViews(env));
      } catch {
        await flushPendingViews(env);
      }
    }

    const nomination = user
      ? await recordValidChapterReadForNomination(env.DB, user.id, chapter.id, chapter.story_id).catch(
          () => null
        )
      : null;

    return {
      counted: true,
      buffered: true,
      reason: 'counted_buffered',
      message: 'Đã ghi nhận +1 lượt đọc vào bộ đệm chờ đồng bộ theo lô.',
      nomination,
    };
  } finally {
    for (const k of enforceKeys) inFlightDedupKeys.delete(k);
  }
}

// --- OFFLINE 50-CHAPTER PACK GENERATOR (GET /api/stories/:slug/offline-pack) ---
export async function buildOfflineStoryPack(
  env: Env,
  slug: string,
  user: SessionUser | null,
  fromChapter = 1,
  maxChapters = 50,
  ageGateAccepted = false
): Promise<{
  story: { id: string; slug: string; title: string; authorName: string; totalChapters: number };
  chapters: OfflineChapterPackItem[];
  offlineToken: string;
  issuedAt: number;
  viewConfig: { minReadSeconds: number; minScrollPercent: number; minChapterWords: number };
} | null> {
  const story = await getStoryBySlug(env.DB, slug);
  if (!story || !story.is_published) return null;
  if ((story.rating === 'E' || story.rating === 'M') && !ageGateAccepted) return null;

  const startNum = Math.max(1, Math.round(Number(fromChapter) || 1));
  const cap = Math.max(1, Math.min(50, Math.round(Number(maxChapters) || 50)));
  const allowVip = user ? 1 : 0;

  // Age-gated M/E stories still require normal access; fetch ONLY up to `cap` eligible chapters via composite index
  const [eligibleRes, settings] = await Promise.all([
    env.DB.prepare(
      `SELECT * FROM chapters
       WHERE story_id = ?
         AND is_published = 1
         AND chapter_number >= ?
         AND (password_hash IS NULL OR password_hash = '')
         AND (? = 1 OR is_vip = 0)
       ORDER BY chapter_number ASC
       LIMIT ?`
    )
      .bind(story.id, startNum, allowVip, cap)
      .all<import('../types').ChapterRow>(),
    getViewSettings(env.DB),
  ]);

  const eligible = eligibleRes.results || [];

  await hydrateChaptersContent(env, eligible);

  const offlineToken = await createOfflinePackToken(env, story.id);
  const packed: OfflineChapterPackItem[] = eligible.map((ch) => ({
    id: ch.id,
    storyId: story.id,
    storySlug: story.slug,
    storyTitle: story.title,
    chapterNumber: ch.chapter_number,
    title: ch.title,
    wordCount: ch.word_count,
    authorNoteTop: ch.author_note_top || '',
    authorNoteBottom: ch.author_note_bottom || '',
    html: renderChapterMarkdown(ch.content_md),
  }));

  return {
    story: {
      id: story.id,
      slug: story.slug,
      title: story.title,
      authorName: story.author_name || 'Ẩn danh',
      totalChapters: story.chapter_count || eligible.length,
    },
    chapters: packed,
    offlineToken,
    issuedAt: Math.floor(Date.now() / 1000),
    viewConfig: {
      minReadSeconds: settings.min_read_seconds,
      minScrollPercent: settings.min_scroll_percent,
      minChapterWords: settings.min_chapter_words,
    },
  };
}

// --- OFFLINE READING BATCH SYNC (POST /api/chapters/views/sync) ---
export async function syncOfflineChapterViews(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  entries: OfflineViewEntry[],
  opts?: { deviceId?: string; offlineToken?: string }
): Promise<{
  accepted: number;
  skipped: number;
  details: { chapterId: string; status: string }[];
  nominationTicketsAwarded?: number;
}> {
  const env = c.env;
  const user: SessionUser | null = c.get('user');
  const nowSec = Math.floor(Date.now() / 1000);
  const ip = getClientIp(c);
  const [ipHash, subnetHash] = await Promise.all([hashIp(env, ip), hashIpSubnet(env, ip)]);
  const visitorId = ensureVisitorCookie(c);
  const deviceId = (opts?.deviceId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const actorKey = user ? `user_${user.id}` : `ip_${ipHash}`;
  const sessionKey = `offline_${deviceId || visitorId}`;

  const botCheck = detectBotRequest(c);
  if (botCheck.isBot) {
    return { accepted: 0, skipped: entries.length, details: [{ chapterId: '*', status: 'bot_ua' }] };
  }

  const settings = await getViewSettings(env.DB);
  const ttlSeconds = resolveCooldownTtlSeconds(settings, nowSec);
  // Cap at 50 chapters per sync batch (matches 50-chapter offline download scenario)
  const limited = entries.slice(0, 50);
  const details: { chapterId: string; status: string }[] = [];
  let accepted = 0;
  let skipped = 0;
  let nominationTicketsAwarded = 0;
  let cumulativeClaimedDwell = 0;
  let earliestTokenIat = nowSec;

  const seenInBatch = new Set<string>();

  for (const item of limited) {
    const chapterId = String(item.chapterId || '').trim();
    if (!chapterId || seenInBatch.has(chapterId)) {
      skipped++;
      if (chapterId) details.push({ chapterId, status: 'duplicate_in_batch' });
      continue;
    }
    seenInBatch.add(chapterId);

    const dwell = Math.max(0, Math.min(3600, Math.round(Number(item.dwellSeconds) || 0)));
    const scroll = Math.max(0, Math.min(100, Number(item.scrollPercent) || 0));
    const pageFlipped = item.pageFlipped === true;

    if (dwell < settings.min_read_seconds || (scroll < settings.min_scroll_percent && !pageFlipped)) {
      skipped++;
      details.push({ chapterId, status: 'below_threshold' });
      continue;
    }

    const chapter = await env.DB.prepare(
      'SELECT id, story_id, chapter_number, word_count, is_published FROM chapters WHERE id = ? LIMIT 1'
    )
      .bind(chapterId)
      .first<{
        id: string;
        story_id: string;
        chapter_number: number;
        word_count: number;
        is_published: number;
      }>();

    if (!chapter || !chapter.is_published) {
      skipped++;
      details.push({ chapterId, status: 'not_found' });
      continue;
    }

    // Verify cryptographic proof that the chapter or offline pack was genuinely downloaded prior to reading
    const candidateToken = item.token || opts?.offlineToken;
    const verifiedTok = await verifyOfflineSyncToken(env, candidateToken, chapter.id, chapter.story_id);
    if (!verifiedTok) {
      skipped++;
      details.push({ chapterId, status: 'invalid_offline_token' });
      await logAntiCheat(env.DB, {
        storyId: chapter.story_id,
        chapterId: chapter.id,
        actorKey,
        ipHash,
        reason: 'invalid_token',
        details: 'Đồng bộ offline thiếu hoặc sai chữ ký offline_token / view_token',
      });
      continue;
    }

    if (verifiedTok.iat < earliestTokenIat) earliestTokenIat = verifiedTok.iat;
    cumulativeClaimedDwell += dwell;
    const maxWallClockSinceDownload = Math.max(0, nowSec - earliestTokenIat) + 15;
    if (cumulativeClaimedDwell > maxWallClockSinceDownload * 1.25) {
      skipped++;
      details.push({ chapterId, status: 'impossible_timeline' });
      await logAntiCheat(env.DB, {
        storyId: chapter.story_id,
        chapterId: chapter.id,
        actorKey,
        ipHash,
        reason: 'velocity_burst_cancelled',
        details: `Tổng thời gian đọc offline khai báo (${cumulativeClaimedDwell}s) lớn hơn thời gian thực kể từ lúc tải (${maxWallClockSinceDownload}s)`,
      });
      break;
    }

    const { enforceKeys, storeKeys } = buildReaderDedupKeys({
      chapterId: chapter.id,
      user,
      ipHash,
      visitorId,
      deviceId,
    });

    const cooldown = await checkCooldownKeys(env, enforceKeys, nowSec);
    if (cooldown.active) {
      skipped++;
      details.push({ chapterId, status: 'cooldown' });
      continue;
    }

    const isAbuse = await checkVelocityAndQuarantine(env.DB, {
      storyId: chapter.story_id,
      chapterId: chapter.id,
      actorKey,
      ipHash,
      subnetHash,
      sessionKey,
      source: 'offline_sync',
      velocityLimit2m: settings.velocity_limit_2m,
      subnetVelocityLimit2m: settings.subnet_velocity_limit_2m,
      nowSec,
    });
    if (isAbuse) {
      skipped++;
      details.push({ chapterId, status: 'rate_limited' });
      break;
    }

    const reserved = await reserveCooldownKeysAtomically(
      env,
      enforceKeys,
      storeKeys,
      chapter.id,
      actorKey,
      ttlSeconds,
      nowSec
    );
    if (!reserved) {
      skipped++;
      details.push({ chapterId, status: 'cooldown' });
      continue;
    }

    const effectiveProgress = pageFlipped ? Math.max(scroll, settings.min_scroll_percent) : scroll;
    if (user) {
      await recordReadingHistoryOnly(
        env.DB,
        chapter.story_id,
        chapter.id,
        chapter.chapter_number,
        user.id,
        effectiveProgress
      );
    }

    const wordsRead = Math.round((chapter.word_count * Math.min(100, effectiveProgress)) / 100);

    if (settings.min_chapter_words > 0 && chapter.word_count < settings.min_chapter_words) {
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE chapters SET total_read_seconds = total_read_seconds + ?, total_words_read = total_words_read + ? WHERE id = ?'
        ).bind(dwell, wordsRead, chapter.id),
        env.DB.prepare(
          'UPDATE stories SET total_read_seconds = total_read_seconds + ?, total_words_read = total_words_read + ? WHERE id = ?'
        ).bind(dwell, wordsRead, chapter.story_id),
      ]);
      skipped++;
      details.push({ chapterId, status: 'below_min_words' });
      continue;
    }

    const pendingId = `pve-${crypto.randomUUID().slice(0, 12)}`;
    try {
      await env.DB.prepare(
        `INSERT INTO pending_view_events (
          id, story_id, chapter_id, actor_key, ip_hash, subnet_hash, session_key,
          read_seconds, words_read, scroll_percent, source, status, created_at_ts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'offline_sync', 'pending', ?)`
      )
        .bind(
          pendingId,
          chapter.story_id,
          chapter.id,
          actorKey,
          ipHash,
          subnetHash,
          sessionKey,
          dwell,
          wordsRead,
          effectiveProgress,
          nowSec
        )
        .run();
    } catch {
      await env.DB.prepare(
        `INSERT INTO pending_view_events (
          id, story_id, chapter_id, actor_key, ip_hash, session_key,
          read_seconds, words_read, scroll_percent, source, status, created_at_ts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'offline_sync', 'pending', ?)`
      )
        .bind(
          pendingId,
          chapter.story_id,
          chapter.id,
          actorKey,
          ipHash,
          sessionKey,
          dwell,
          wordsRead,
          effectiveProgress,
          nowSec
        )
        .run();
    }

    accepted++;
    details.push({ chapterId, status: 'accepted' });
    if (user) {
      const nomProg = await recordValidChapterReadForNomination(
        env.DB,
        user.id,
        chapter.id,
        chapter.story_id
      ).catch(() => null);
      if (nomProg && nomProg.ticketsAwarded > 0) {
        nominationTicketsAwarded += nomProg.ticketsAwarded;
      }
    }
  }

  if (accepted > 0 && settings.batch_mode === 'direct') {
    await flushPendingViews(env);
  }

  return { accepted, skipped, details, nominationTicketsAwarded };
}

// --- CONCURRENCY-SAFE BATCH AGGREGATION FLUSH (Cronjob / Background Worker) ---
interface PendingViewRow {
  id: string;
  story_id: string;
  chapter_id: string;
  actor_key: string;
  ip_hash: string;
  subnet_hash?: string;
  session_key: string;
  read_seconds: number;
  words_read: number;
  source: 'web' | 'offline_sync';
  created_at_ts: number;
}

export async function flushPendingViews(env: Env): Promise<{
  flushedViews: number;
  rejectedViews: number;
  chaptersUpdated: number;
  storiesUpdated: number;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const settings = await getViewSettings(env.DB, true);
  const claimToken = `claim-${crypto.randomUUID()}`;
  const staleCutoff = nowSec - 300; // Recover claims from crashed workers older than 5m

  let rows: PendingViewRow[] = [];
  let usedAtomicClaim = false;

  // Atomically claim up to 2000 pending rows so concurrent Cron + lazy flushes NEVER double-count
  try {
    const claimUpdate = await env.DB.prepare(
      `UPDATE pending_view_events
       SET claim_token = ?, claimed_at_ts = ?
       WHERE id IN (
         SELECT id FROM pending_view_events
         WHERE status = 'pending' AND (claim_token IS NULL OR claimed_at_ts < ?)
         ORDER BY created_at_ts ASC
         LIMIT 2000
       )`
    )
      .bind(claimToken, nowSec, staleCutoff)
      .run();

    usedAtomicClaim = true;
    if ((claimUpdate.meta?.changes || 0) > 0) {
      const claimedRes = await env.DB.prepare(
        `SELECT id, story_id, chapter_id, actor_key, ip_hash, subnet_hash, session_key,
                read_seconds, words_read, source, created_at_ts
         FROM pending_view_events
         WHERE status = 'pending' AND claim_token = ?
         ORDER BY created_at_ts ASC`
      )
        .bind(claimToken)
        .all<PendingViewRow>();
      rows = claimedRes.results || [];
    }
  } catch {
    // Fallback if migration 0008 (claim_token) hasn't been applied yet
    const pendingRes = await env.DB.prepare(
      `SELECT id, story_id, chapter_id, actor_key, ip_hash, session_key,
              read_seconds, words_read, source, created_at_ts
       FROM pending_view_events
       WHERE status = 'pending'
       ORDER BY created_at_ts ASC
       LIMIT 2000`
    ).all<PendingViewRow>();
    rows = pendingRes.results || [];
  }

  if (rows.length === 0) {
    await cleanupExpiredTrackingData(env.DB, nowSec);
    return { flushedViews: 0, rejectedViews: 0, chaptersUpdated: 0, storiesUpdated: 0 };
  }

  // Pre-flush Session Anti-Cheat Audit:
  // Scan 2-minute sliding windows across IP, Account (actor_key), Session, AND /24 IP Subnet!
  const byIp = new Map<string, PendingViewRow[]>();
  const byActor = new Map<string, PendingViewRow[]>();
  const bySession = new Map<string, PendingViewRow[]>();
  const bySubnet = new Map<string, PendingViewRow[]>();

  for (const r of rows) {
    if (r.source !== 'web') continue;
    pushMap(byIp, r.ip_hash, r);
    pushMap(byActor, r.actor_key, r);
    pushMap(bySession, r.session_key, r);
    if (r.subnet_hash) pushMap(bySubnet, r.subnet_hash, r);
  }

  const cheatRowIds = new Set<string>();
  const cheatSessions = new Set<string>();
  const cheatIps = new Set<string>();
  const cheatActors = new Set<string>();

  const flagBurstGroup = async (
    groups: Map<string, PendingViewRow[]>,
    threshold: number,
    label: string
  ) => {
    for (const [key, events] of groups) {
      if (events.length < threshold) continue;
      events.sort((a, b) => a.created_at_ts - b.created_at_ts);
      let left = 0;
      for (let right = 0; right < events.length; right++) {
        while (events[right].created_at_ts - events[left].created_at_ts > 120) left++;
        if (right - left + 1 >= threshold) {
          for (const ev of events) {
            cheatRowIds.add(ev.id);
            cheatSessions.add(ev.session_key);
            cheatIps.add(ev.ip_hash);
            cheatActors.add(ev.actor_key);
          }
          await logAntiCheat(env.DB, {
            actorKey: events[0].actor_key,
            ipHash: events[0].ip_hash,
            reason: 'velocity_burst_cancelled',
            details: `Hậu kiểm lô đồng bộ: ${label} (${key.slice(0, 12)}) mở ${right - left + 1} chương/2 phút — hủy toàn bộ phiên`,
          });
          break;
        }
      }
    }
  };

  await flagBurstGroup(byIp, settings.velocity_limit_2m, 'IP');
  await flagBurstGroup(byActor, settings.velocity_limit_2m, 'Tài khoản');
  await flagBurstGroup(bySession, settings.velocity_limit_2m, 'Phiên đọc');
  await flagBurstGroup(bySubnet, settings.subnet_velocity_limit_2m, 'Dải IP /24');

  const validIds: string[] = [];
  const rejectedIds: string[] = [];
  const chapterAgg = new Map<string, { views: number; secs: number; words: number }>();
  const storyAgg = new Map<string, { views: number; secs: number; words: number }>();

  for (const r of rows) {
    if (
      cheatRowIds.has(r.id) ||
      cheatIps.has(r.ip_hash) ||
      cheatSessions.has(r.session_key) ||
      cheatActors.has(r.actor_key)
    ) {
      rejectedIds.push(r.id);
      continue;
    }
    validIds.push(r.id);

    const ch = chapterAgg.get(r.chapter_id) || { views: 0, secs: 0, words: 0 };
    ch.views += 1;
    ch.secs += r.read_seconds;
    ch.words += r.words_read;
    chapterAgg.set(r.chapter_id, ch);

    const st = storyAgg.get(r.story_id) || { views: 0, secs: 0, words: 0 };
    st.views += 1;
    st.secs += r.read_seconds;
    st.words += r.words_read;
    storyAgg.set(r.story_id, st);
  }

  const stmts: D1PreparedStatement[] = [];

  for (const [chapterId, delta] of chapterAgg) {
    stmts.push(
      env.DB.prepare(
        `UPDATE chapters
         SET views = views + ?,
             total_read_seconds = total_read_seconds + ?,
             total_words_read = total_words_read + ?
         WHERE id = ?`
      ).bind(delta.views, delta.secs, delta.words, chapterId)
    );
  }

  for (const [storyId, delta] of storyAgg) {
    stmts.push(
      env.DB.prepare(
        `UPDATE stories
         SET views = views + ?,
             total_read_seconds = total_read_seconds + ?,
             total_words_read = total_words_read + ?
         WHERE id = ?`
      ).bind(delta.views, delta.secs, delta.words, storyId)
    );
  }

  // Mark pending rows as flushed / rejected in chunks of 70 (SQLite parameter limit safety)
  for (let i = 0; i < validIds.length; i += 70) {
    const chunk = validIds.slice(i, i + 70);
    const ph = chunk.map(() => '?').join(',');
    stmts.push(
      usedAtomicClaim
        ? env.DB.prepare(
            `UPDATE pending_view_events SET status = 'flushed' WHERE claim_token = ? AND id IN (${ph})`
          ).bind(claimToken, ...chunk)
        : env.DB.prepare(`UPDATE pending_view_events SET status = 'flushed' WHERE id IN (${ph})`).bind(
            ...chunk
          )
    );
  }
  for (let i = 0; i < rejectedIds.length; i += 70) {
    const chunk = rejectedIds.slice(i, i + 70);
    const ph = chunk.map(() => '?').join(',');
    stmts.push(
      usedAtomicClaim
        ? env.DB.prepare(
            `UPDATE pending_view_events SET status = 'rejected_cheat' WHERE claim_token = ? AND id IN (${ph})`
          ).bind(claimToken, ...chunk)
        : env.DB.prepare(
            `UPDATE pending_view_events SET status = 'rejected_cheat' WHERE id IN (${ph})`
          ).bind(...chunk)
    );
  }

  stmts.push(
    env.DB.prepare(
      `INSERT INTO view_settings (key, value, updated_at)
       VALUES ('last_flush_at', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).bind(String(nowSec))
  );

  if (stmts.length > 0) {
    await env.DB.batch(stmts);
  }

  // Record period ranking events with quality metrics (read_seconds + words_read)
  if (storyAgg.size > 0) {
    try {
      await env.DB.batch(
        Array.from(storyAgg.entries()).map(([storyId, delta]) =>
          env.DB.prepare(
            'INSERT INTO story_view_events (story_id, view_count, read_seconds, words_read) VALUES (?, ?, ?, ?)'
          ).bind(storyId, delta.views, delta.secs, delta.words)
        )
      );
    } catch {
      await env.DB.batch(
        Array.from(storyAgg.entries()).map(([storyId, delta]) =>
          env.DB.prepare('INSERT INTO story_view_events (story_id, view_count) VALUES (?, ?)').bind(
            storyId,
            delta.views
          )
        )
      );
    }
  }

  // If platform uses SUM(chapters.views) mode, keep affected stories strictly synchronized
  if (settings.story_views_sync_mode === 'recalculate_sum') {
    for (const storyId of storyAgg.keys()) {
      await syncStoryViewsFromChapters(env.DB, storyId);
    }
  }

  cachedSettings = null;
  await cleanupExpiredTrackingData(env.DB, nowSec);
  if (validIds.length > 0) {
    await invalidateOmniRedisCache(env).catch(() => {});
  }

  return {
    flushedViews: validIds.length,
    rejectedViews: rejectedIds.length,
    chaptersUpdated: chapterAgg.size,
    storiesUpdated: storyAgg.size,
  };
}

function pushMap<T>(map: Map<string, T[]>, key: string, item: T): void {
  const arr = map.get(key);
  if (arr) arr.push(item);
  else map.set(key, [item]);
}

async function cleanupExpiredTrackingData(db: D1Database, nowSec: number): Promise<void> {
  try {
    await db.batch([
      db.prepare('DELETE FROM chapter_view_cooldowns WHERE expires_at <= ?').bind(nowSec),
      db.prepare('DELETE FROM view_velocity_events WHERE created_at_ts < ?').bind(nowSec - 86400),
      db
        .prepare("DELETE FROM pending_view_events WHERE status != 'pending' AND created_at_ts < ?")
        .bind(nowSec - 86400 * 7),
    ]);
    await cleanupOldDailyValidChapterReads(db);
  } catch {
    // Non-fatal cleanup error
  }
}

// --- CHAPTER HIDE / SHOW / DELETE & STORY TOTAL VIEWS SYNC ---
export async function syncStoryViewsFromChapters(db: D1Database, storyId: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(views), 0) AS total_views,
              COALESCE(SUM(total_read_seconds), 0) AS total_secs,
              COALESCE(SUM(total_words_read), 0) AS total_words
       FROM chapters
       WHERE story_id = ? AND is_published = 1`
    )
    .bind(storyId)
    .first<{ total_views: number; total_secs: number; total_words: number }>();

  const totalViews = row?.total_views || 0;
  await db
    .prepare(
      `UPDATE stories
       SET views = ?,
           total_read_seconds = ?,
           total_words_read = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(totalViews, row?.total_secs || 0, row?.total_words || 0, storyId)
    .run();

  return totalViews;
}

async function reconcileDriftedStoryViews(db: D1Database): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE stories
         SET views = COALESCE((
           SELECT SUM(c.views) FROM chapters c
           WHERE c.story_id = stories.id AND c.is_published = 1
         ), 0)
         WHERE views != COALESCE((
           SELECT SUM(c.views) FROM chapters c
           WHERE c.story_id = stories.id AND c.is_published = 1
         ), 0)`
      )
      .run();
  } catch {
    // Non-fatal reconciliation error
  }
}

export async function recalculateAllStoryViews(db: D1Database): Promise<number> {
  const stories = await db.prepare('SELECT id FROM stories').all<{ id: string }>();
  const list = stories.results || [];
  for (const s of list) {
    await syncStoryViewsFromChapters(db, s.id);
  }
  return list.length;
}

export async function toggleChapterPublishState(
  env: Env,
  chapterId: string
): Promise<{ storyId: string; storySlug: string; isPublished: number } | null> {
  const db = env.DB;
  const row = await db
    .prepare(
      `SELECT c.*, s.slug AS story_slug
       FROM chapters c
       JOIN stories s ON s.id = c.story_id
       WHERE c.id = ? LIMIT 1`
    )
    .bind(chapterId)
    .first<import('../types').ChapterRow & { story_slug: string }>();

  if (!row) return null;
  const nextPublished = row.is_published ? 0 : 1;

  // Before moving a public packed chapter to hidden draft, preserve its text in a plain shard!
  if (nextPublished === 0 && Number(row.pack_shard || 0) >= 1 && Number(row.content_shard || 0) < 1) {
    await hydrateChapterContent(env, row);
    if (row.content_md) {
      const targetShard = await pickBestWriteShard(env);
      if (targetShard >= 1) {
        const w = await writeChapterContentToShard(env, {
          shardId: targetShard,
          chapterId: row.id,
          storyId: row.story_id,
          contentMd: row.content_md,
          isNew: true,
        });
        if (w.ok) {
          await db.prepare('UPDATE chapters SET content_shard = ?, pack_shard = 0 WHERE id = ?')
            .bind(targetShard, row.id)
            .run();
        }
      } else {
        await db.prepare('UPDATE chapters SET content_md = ?, pack_shard = 0 WHERE id = ?')
          .bind(row.content_md, row.id)
          .run();
      }
    }
  }

  await db
    .prepare(
      // Draft -> published restarts the early-access clock: published_at
      // must be now, not the draft's creation time (column default).
      `UPDATE chapters SET is_published = ?,
              pack_shard = CASE WHEN ? = 0 THEN 0 ELSE pack_shard END,
              published_at = CASE WHEN ? = 1 THEN datetime('now') ELSE published_at END,
              updated_at = datetime('now') WHERE id = ?`
    )
    .bind(nextPublished, nextPublished, nextPublished, chapterId)
    .run();

  await rebuildChapterPack(env, row.story_id, computePackIndex(row.chapter_number), {
    purgePlainAfterPack: true,
  }).catch(() => {});

  await recalculateStoryStats(db, row.story_id);

  // Respect configured policy when hiding/unhiding (moving chapter to/from draft)
  const settings = await getViewSettings(db, true);
  if (settings.story_views_sync_mode === 'recalculate_sum') {
    await syncStoryViewsFromChapters(db, row.story_id);
  }

  return { storyId: row.story_id, storySlug: row.story_slug, isPublished: nextPublished };
}

export async function deleteChapterById(
  env: Env,
  chapterId: string
): Promise<{ storyId: string; storySlug: string; chapterNumber: number } | null> {
  const db = env.DB;
  const row = await db
    .prepare(
      `SELECT c.id, c.story_id, c.chapter_number, COALESCE(c.content_shard, 0) AS content_shard, s.slug AS story_slug
       FROM chapters c
       JOIN stories s ON s.id = c.story_id
       WHERE c.id = ? LIMIT 1`
    )
    .bind(chapterId)
    .first<{ id: string; story_id: string; chapter_number: number; content_shard: number; story_slug: string }>();

  if (!row) return null;

  await db.prepare('DELETE FROM chapters WHERE id = ?').bind(chapterId).run();
  await deleteChapterContentFromShard(
    env,
    row.content_shard || 0,
    chapterId,
    row.story_id,
    row.chapter_number
  );
  await recalculateStoryStats(db, row.story_id);

  // Respect configured policy when deleting a chapter:
  // - independent: keep cover total_views untouched
  // - recalculate_sum: recompute stories.views = SUM(chapters.views)
  const settings = await getViewSettings(db, true);
  if (settings.story_views_sync_mode === 'recalculate_sum') {
    await syncStoryViewsFromChapters(db, row.story_id);
  }

  return { storyId: row.story_id, storySlug: row.story_slug, chapterNumber: row.chapter_number };
}

// --- ADMIN MONITORING STATS ---
export async function getViewSystemStats(db: D1Database): Promise<{
  settings: ViewSettings;
  pendingCount: number;
  flushed24h: number;
  rejectedCheat24h: number;
  cooldownBlocked24h: number;
  activeCooldownKeys: number;
  recentAntiCheatLogs: AntiCheatLogRow[];
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const settings = await getViewSettings(db);

  try {
    const [pendingRow, flushedRow, cheatRow, cdBlockedRow, activeCdRow, logsRes] = await Promise.all([
      db
        .prepare("SELECT COUNT(*) AS cnt FROM pending_view_events WHERE status = 'pending'")
        .first<{ cnt: number }>(),
      db
        .prepare("SELECT COUNT(*) AS cnt FROM pending_view_events WHERE status = 'flushed' AND created_at_ts >= ?")
        .bind(nowSec - 86400)
        .first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM view_anticheat_logs
           WHERE reason IN ('bot_ua','headless_browser','no_human_interaction','invalid_token','velocity_burst_cancelled')
             AND created_at >= datetime('now', '-1 day')`
        )
        .first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM view_anticheat_logs
           WHERE reason = 'cooldown_active' AND created_at >= datetime('now', '-1 day')`
        )
        .first<{ cnt: number }>(),
      db
        .prepare('SELECT COUNT(*) AS cnt FROM chapter_view_cooldowns WHERE expires_at > ?')
        .bind(nowSec)
        .first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT id, story_id, chapter_id, actor_key, ip_hash, reason, details, created_at
           FROM view_anticheat_logs
           ORDER BY created_at DESC LIMIT 30`
        )
        .all<AntiCheatLogRow>(),
    ]);

    return {
      settings,
      pendingCount: pendingRow?.cnt || 0,
      flushed24h: flushedRow?.cnt || 0,
      rejectedCheat24h: cheatRow?.cnt || 0,
      cooldownBlocked24h: cdBlockedRow?.cnt || 0,
      activeCooldownKeys: activeCdRow?.cnt || 0,
      recentAntiCheatLogs: logsRes.results || [],
    };
  } catch {
    return {
      settings,
      pendingCount: 0,
      flushed24h: 0,
      rejectedCheat24h: 0,
      cooldownBlocked24h: 0,
      activeCooldownKeys: 0,
      recentAntiCheatLogs: [],
    };
  }
}
