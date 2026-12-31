import type { StoryRow } from '../types';
import { isExclusiveOriginal } from './monetization-service';
import { schemaSentinelExists } from './d1-resilience';

// ---------------------------------------------------------------------------
// Coin (xu) chapter locking + VIP perks.
//
// Rights-safe hard rule: coins can ONLY lock chapters of exclusive-original
// stories (work_type='original' AND is_exclusive_original=1). Translated /
// convert stories and non-house "original" imports can never be coin-locked;
// setStoryCoinConfig refuses them server-side and the access decision treats
// every non-exclusive story as free.
//
// Money model: 1 xu = 100 VND. Top-ups reuse the SePay order/webhook flow
// (vip_orders.order_type='coin'). Every coin movement lands in coin_ledger
// with a unique ref, so webhook retries / double clicks never double-credit
// or double-charge. Author revenue is recorded in author_revenue_ledger
// (pending/pool) — never auto-paid out.
// ---------------------------------------------------------------------------

export const COIN_VALUE_VND = 100;
export const VIP_UNLOCK_DISCOUNT_PERCENT = 20;
export const DEFAULT_CHAPTER_PRICE_COINS = 3;
/** Author-chosen unlock price range per chapter (user decision 2026-12-30). */
export const MIN_CHAPTER_PRICE_COINS = 3;
export const MAX_CHAPTER_PRICE_COINS = 6;
export const EARLY_ACCESS_DAYS = 3;
/** Free sample: first 10 chapters of an exclusive original are always free
 * (user decision 2026-12-31); VIP early access / coin lock start at 11. */
export const FREE_SAMPLE_CHAPTERS = 10;

export type ChapterPriceValidation =
  | { ok: true; priceCoins: number }
  | { ok: false; error: string };

/** Hard server-side bound: integer 3-6 xu per chapter, nothing else. */
export function validateChapterPriceCoins(value: unknown): ChapterPriceValidation {
  const price = Number(value);
  if (!Number.isInteger(price) || price < MIN_CHAPTER_PRICE_COINS || price > MAX_CHAPTER_PRICE_COINS) {
    return {
      ok: false,
      error: `Giá mở khóa mỗi chương phải là số nguyên từ ${MIN_CHAPTER_PRICE_COINS} đến ${MAX_CHAPTER_PRICE_COINS} xu (tác giả tự chọn trong khoảng này).`,
    };
  }
  return { ok: true, priceCoins: price };
}

function clampChapterPriceCoins(value: number): number {
  const price = Math.round(Number(value) || DEFAULT_CHAPTER_PRICE_COINS);
  return Math.max(MIN_CHAPTER_PRICE_COINS, Math.min(MAX_CHAPTER_PRICE_COINS, price));
}

export interface CoinPackage {
  id: string;
  priceVnd: number;
  coins: number;
  bonusCoins: number;
  label: string;
}

export const COIN_PACKAGES: CoinPackage[] = [
  { id: 'coin20', priceVnd: 20000, coins: 200, bonusCoins: 0, label: 'Gói 20.000đ' },
  { id: 'coin50', priceVnd: 50000, coins: 500, bonusCoins: 25, label: 'Gói 50.000đ' },
  { id: 'coin100', priceVnd: 100000, coins: 1000, bonusCoins: 100, label: 'Gói 100.000đ' },
  { id: 'coin200', priceVnd: 200000, coins: 2000, bonusCoins: 300, label: 'Gói 200.000đ' },
];

export function coinPackageById(id: string): CoinPackage | null {
  return COIN_PACKAGES.find((p) => p.id === id) || null;
}

/** Monthly bonus coins granted on VIP activation/renewal, by plan. */
export const VIP_BONUS_COINS: Record<string, number> = {
  reader: 50,
  supporter: 100,
  patron: 250,
};

export function vipBonusCoins(planId: string): number {
  return VIP_BONUS_COINS[planId] || 0;
}

/** VIP unlock price: 20% off, rounded DOWN (3→2, 4→3, 5→4, 6→4), at least 1 xu. */
export function vipDiscountPrice(priceCoins: number): number {
  return Math.max(1, Math.floor(priceCoins * (100 - VIP_UNLOCK_DISCOUNT_PERCENT) / 100));
}

export function vipBadgeLabel(planId: string | null | undefined): string | null {
  if (planId === 'patron') return '👑 Nhà Bảo Trợ';
  if (planId === 'supporter') return '👑 Người Đồng Hành';
  if (planId === 'reader') return '👑 VIP';
  return null;
}

export interface StoryCoinConfig {
  story_id: string;
  lock_from_chapter: number;
  price_coins: number;
}

export interface CoinSettings {
  author_share_percent: number;
  vip_pool_share_percent: number;
  default_price_coins: number;
  early_access_days: number;
  early_access_from: string;
}

export type ChapterAccessReason = 'free' | 'unlocked' | 'vip_early' | 'coin_locked' | 'early_access';

export interface ChapterAccess {
  allowed: boolean;
  reason: ChapterAccessReason;
  priceCoins: number;
  vipPriceCoins: number;
  /** When early access ends (ISO), for the gate page copy. */
  freeAt: string | null;
}

/**
 * Parse a stored published_at / early_access_from timestamp.
 *
 * Both columns are only ever written by SQLite datetime('now') (column
 * default, publish transitions, coin_settings seed), i.e. naive UTC
 * "YYYY-MM-DD HH:MM:SS" — so a naive value is UTC, never Vietnam time
 * (treating it as +07 would free chapters 7h early; the reverse would
 * lock them 7h too long). The one ISO-with-Z writer is the
 * getCoinSettings fallback (new Date().toISOString()). Explicit
 * timezones are honoured, a bare date is UTC midnight, and impossible
 * calendar dates (31/02) are NaN instead of Date.parse's silent
 * rollover to 03/03.
 */
export function parseStoredTimestampMs(value: string | null | undefined): number {
  const raw = String(value || '').trim();
  const match = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i
  );
  if (!match) return NaN;
  const [, y, m, d, hh = '0', mm = '0', ss = '0', frac = '', tz] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const hour = Number(hh), minute = Number(mm), second = Number(ss);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return NaN;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) return NaN;
  let offsetMinutes = 0;
  if (tz && !/^z$/i.test(tz)) {
    const sign = tz.startsWith('-') ? -1 : 1;
    const digits = tz.slice(1).replace(':', '');
    if (Number(digits.slice(2, 4)) > 59) return NaN;
    offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
    if (Math.abs(offsetMinutes) > 14 * 60) return NaN;
  }
  const millis = frac ? Number(frac.padEnd(3, '0').slice(0, 3)) : 0;
  return (
    Date.UTC(year, month - 1, day, hour, minute, second, millis) -
    offsetMinutes * 60_000
  );
}

/**
 * Pure access decision (unit-testable). Chapters 1-10 of an exclusive
 * original are a free sample. From chapter 11 a chapter needs payment only
 * when BOTH the story is an exclusive original AND (author coin-locked it OR
 * it is inside the VIP early-access window). Chapters published before the coin
 * system existed (published_at <= earlyAccessFrom) are never early-locked.
 */
export function evaluateChapterAccess(input: {
  story: Pick<StoryRow, 'work_type' | 'is_exclusive_original'>;
  chapterNumber: number;
  publishedAt: string | null | undefined;
  config: StoryCoinConfig | null;
  settings: Pick<CoinSettings, 'default_price_coins' | 'early_access_days' | 'early_access_from'>;
  isVipActive: boolean;
  hasUnlocked: boolean;
  isOwnerOrAdmin: boolean;
  now?: Date;
}): ChapterAccess {
  const now = input.now || new Date();
  // Clamp defensively so any legacy/out-of-range stored price still charges
  // within the author-chosen 3-6 xu band.
  const priceCoins = clampChapterPriceCoins(
    input.config?.price_coins || input.settings.default_price_coins || DEFAULT_CHAPTER_PRICE_COINS
  );
  const base: ChapterAccess = {
    allowed: true,
    reason: 'free',
    priceCoins,
    vipPriceCoins: vipDiscountPrice(priceCoins),
    freeAt: null,
  };
  if (!isExclusiveOriginal(input.story)) return base;
  if (input.chapterNumber <= FREE_SAMPLE_CHAPTERS) return base;
  if (input.isOwnerOrAdmin) return base;
  if (input.hasUnlocked) return { ...base, reason: 'unlocked' };

  const coinLocked = Boolean(
    input.config && input.config.lock_from_chapter > 0 && input.chapterNumber >= input.config.lock_from_chapter
  );

  let early = false;
  let freeAt: string | null = null;
  const publishedMs = parseStoredTimestampMs(input.publishedAt);
  const epochMs = parseStoredTimestampMs(input.settings.early_access_from);
  if (Number.isFinite(publishedMs) && Number.isFinite(epochMs) && publishedMs > epochMs) {
    const freeMs = publishedMs + input.settings.early_access_days * 24 * 3600 * 1000;
    if (now.getTime() < freeMs) {
      early = true;
      freeAt = new Date(freeMs).toISOString();
    }
  }

  if (!coinLocked && !early) return base;
  // VIP early access only waives the early-access gate. A chapter that is
  // ALSO coin-locked still costs xu (VIP gets the 20% discount, not free).
  if (early && !coinLocked && input.isVipActive) return { ...base, reason: 'vip_early', freeAt };
  return {
    allowed: false,
    reason: coinLocked ? 'coin_locked' : 'early_access',
    priceCoins,
    vipPriceCoins: vipDiscountPrice(priceCoins),
    freeAt,
  };
}

// Boolean flag only — never cache a Promise at module scope.
let coinSchemaReady = false;

export async function ensureCoinSchema(db: D1Database): Promise<void> {
  if (coinSchemaReady) return;
  // Migrated DB (production/staging): one sentinel read instead of ~12 DDL
  // writes per cold isolate, duplicated by every concurrent caller.
  const sentinel = await schemaSentinelExists(db, ['coin_settings', 'story_coin_config', 'chapter_unlocks']);
  if (sentinel === true) { coinSchemaReady = true; return; }
  if (sentinel === null) return; // D1 overloaded: never pile DDL on top
  const statements = [
    `CREATE TABLE IF NOT EXISTS coin_wallets (
       user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
       updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS coin_ledger (
       id TEXT PRIMARY KEY, user_id TEXT NOT NULL, delta INTEGER NOT NULL,
       balance_after INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL,
       ref TEXT NOT NULL UNIQUE, story_id TEXT, chapter_id TEXT,
       created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    'CREATE INDEX IF NOT EXISTS idx_coin_ledger_user ON coin_ledger (user_id, created_at DESC)',
    `CREATE TABLE IF NOT EXISTS chapter_unlocks (
       user_id TEXT NOT NULL, chapter_id TEXT NOT NULL, story_id TEXT NOT NULL,
       price_paid INTEGER NOT NULL DEFAULT 0,
       created_at TEXT NOT NULL DEFAULT (datetime('now')),
       PRIMARY KEY (user_id, chapter_id))`,
    `CREATE TABLE IF NOT EXISTS story_coin_config (
       story_id TEXT PRIMARY KEY, lock_from_chapter INTEGER NOT NULL DEFAULT 0,
       price_coins INTEGER NOT NULL DEFAULT 3, updated_by TEXT NOT NULL DEFAULT '',
       updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS author_revenue_ledger (
       id TEXT PRIMARY KEY, author_id TEXT, story_id TEXT, source TEXT NOT NULL,
       gross_vnd INTEGER NOT NULL DEFAULT 0, share_percent INTEGER NOT NULL DEFAULT 60,
       author_amount_vnd INTEGER NOT NULL DEFAULT 0, ref TEXT NOT NULL UNIQUE,
       status TEXT NOT NULL DEFAULT 'pending',
       created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS coin_settings (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       author_share_percent INTEGER NOT NULL DEFAULT 60,
       vip_pool_share_percent INTEGER NOT NULL DEFAULT 50,
       default_price_coins INTEGER NOT NULL DEFAULT 3,
       early_access_days INTEGER NOT NULL DEFAULT 3,
       early_access_from TEXT NOT NULL DEFAULT (datetime('now')),
       updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    "INSERT OR IGNORE INTO coin_settings (id, early_access_from) VALUES (1, datetime('now'))",
    // Also created by payout-service/migration 0034; declared here so the
    // admin totals query below never fails on a pre-payout database.
    `CREATE TABLE IF NOT EXISTS vip_pool_allocations (
       id TEXT PRIMARY KEY, author_id TEXT NOT NULL, story_id TEXT,
       amount_vnd INTEGER NOT NULL, period_label TEXT NOT NULL DEFAULT '',
       note TEXT NOT NULL DEFAULT '', ledger_id TEXT NOT NULL UNIQUE,
       created_by TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  ];
  for (const sql of statements) await db.prepare(sql).run().catch(() => undefined);
  // vip_orders order-type columns (migration 0032); tolerate pre-migration DBs.
  for (const col of [
    "ALTER TABLE vip_orders ADD COLUMN order_type TEXT NOT NULL DEFAULT 'vip'",
    'ALTER TABLE vip_orders ADD COLUMN coin_package_id TEXT',
    'ALTER TABLE vip_orders ADD COLUMN coins_amount INTEGER NOT NULL DEFAULT 0',
  ]) {
    await db.prepare(col).run().catch(() => undefined);
  }
  coinSchemaReady = true;
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

let coinSettingsCache: { data: CoinSettings; fetchedAt: number } | null = null;

export async function getCoinSettings(db: D1Database): Promise<CoinSettings> {
  if (coinSettingsCache && Date.now() - coinSettingsCache.fetchedAt < 30_000) {
    return coinSettingsCache.data;
  }
  await ensureCoinSchema(db);
  const row = await db
    .prepare('SELECT * FROM coin_settings WHERE id = 1')
    .first<CoinSettings>()
    .catch(() => null);
  const settings =
    row || {
      author_share_percent: 60,
      vip_pool_share_percent: 50,
      default_price_coins: DEFAULT_CHAPTER_PRICE_COINS,
      early_access_days: EARLY_ACCESS_DAYS,
      early_access_from: new Date().toISOString(),
    };
  coinSettingsCache = { data: settings, fetchedAt: Date.now() };
  return settings;
}

export async function updateCoinSettings(
  db: D1Database,
  input: { authorSharePercent: number; vipPoolSharePercent: number; defaultPriceCoins: number }
): Promise<{ ok: true; defaultPriceCoins: number } | { ok: false; error: string }> {
  const validated = validateChapterPriceCoins(input.defaultPriceCoins);
  if (!validated.ok) return validated;
  await ensureCoinSchema(db);
  const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  await db
    .prepare(
      `UPDATE coin_settings SET author_share_percent = ?, vip_pool_share_percent = ?,
         default_price_coins = ?, updated_at = datetime('now') WHERE id = 1`
    )
    .bind(clampPct(input.authorSharePercent), clampPct(input.vipPoolSharePercent), validated.priceCoins)
    .run();
  coinSettingsCache = null;
  return { ok: true, defaultPriceCoins: validated.priceCoins };
}

export async function getCoinBalance(db: D1Database, userId: string | null | undefined): Promise<number> {
  if (!userId) return 0;
  await ensureCoinSchema(db);
  const row = await db
    .prepare('SELECT balance FROM coin_wallets WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ balance: number }>()
    .catch(() => null);
  return Number(row?.balance || 0);
}

/**
 * Credit coins idempotently and atomically: ledger row + wallet increment +
 * balance_after land in ONE db.batch() (a single D1 transaction), so a crash
 * or DB error can never leave a ledger claim without the money (or money
 * without a ledger claim). The wallet increment is conditional on THIS
 * call's ledger row having been inserted, so replaying the same ref is a
 * no-op. Returns true when newly credited.
 */
export async function creditCoins(
  db: D1Database,
  input: { userId: string; amount: number; reason: string; ref: string; storyId?: string | null; chapterId?: string | null }
): Promise<boolean> {
  const amount = Math.round(input.amount);
  if (!input.userId || amount <= 0) return false;
  await ensureCoinSchema(db);
  const ledgerId = `coin_${randomHex(10)}`;
  const results = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO coin_ledger (id, user_id, delta, reason, ref, story_id, chapter_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(ledgerId, input.userId, amount, input.reason, input.ref, input.storyId || null, input.chapterId || null),
    db
      .prepare(
        `INSERT INTO coin_wallets (user_id, balance, updated_at)
         SELECT ?, ?, datetime('now')
         WHERE EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)
         ON CONFLICT(user_id) DO UPDATE SET balance = balance + excluded.balance, updated_at = datetime('now')`
      )
      .bind(input.userId, amount, ledgerId),
    db
      .prepare(
        `UPDATE coin_ledger
         SET balance_after = COALESCE((SELECT balance FROM coin_wallets WHERE user_id = ?), 0)
         WHERE id = ?`
      )
      .bind(input.userId, ledgerId),
  ]);
  return Number(results[0]?.meta?.changes || 0) > 0;
}

export async function getStoryCoinConfig(db: D1Database, storyId: string): Promise<StoryCoinConfig | null> {
  await ensureCoinSchema(db);
  // No catch: a DB error must fail closed (500) rather than silently
  // treating a coin-locked chapter as free.
  return db
    .prepare('SELECT story_id, lock_from_chapter, price_coins FROM story_coin_config WHERE story_id = ? LIMIT 1')
    .bind(storyId)
    .first<StoryCoinConfig>();
}

/**
 * Enable/update coin locking for a story. Server-side rights gate: refuses
 * every story that is not an exclusive original, no matter who asks.
 */
export async function setStoryCoinConfig(
  db: D1Database,
  input: { storyId: string; lockFromChapter: number; priceCoins: number; updatedBy: string }
): Promise<{ ok: true; priceCoins: number } | { ok: false; error: string }> {
  const validated = validateChapterPriceCoins(input.priceCoins);
  if (!validated.ok) return validated;
  await ensureCoinSchema(db);
  const story = await db
    .prepare('SELECT id, work_type, is_exclusive_original FROM stories WHERE id = ? LIMIT 1')
    .bind(input.storyId)
    .first<Pick<StoryRow, 'id' | 'work_type' | 'is_exclusive_original'>>()
    .catch(() => null);
  if (!story) return { ok: false, error: 'Không tìm thấy truyện.' };
  if (!isExclusiveOriginal(story)) {
    return {
      ok: false,
      error: 'Chỉ truyện sáng tác gốc độc quyền mới khóa chương bằng xu được. Truyện dịch/convert không thu phí.',
    };
  }
  const lockFrom = Math.max(0, Math.round(Number(input.lockFromChapter) || 0));
  const price = validated.priceCoins;
  await db
    .prepare(
      `INSERT INTO story_coin_config (story_id, lock_from_chapter, price_coins, updated_by, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(story_id) DO UPDATE SET lock_from_chapter = excluded.lock_from_chapter,
         price_coins = excluded.price_coins, updated_by = excluded.updated_by, updated_at = datetime('now')`
    )
    .bind(input.storyId, lockFrom, price, input.updatedBy)
    .run();
  return { ok: true, priceCoins: price };
}

export async function hasUnlockedChapter(db: D1Database, userId: string | null | undefined, chapterId: string): Promise<boolean> {
  if (!userId) return false;
  await ensureCoinSchema(db);
  const row = await db
    .prepare('SELECT 1 AS ok FROM chapter_unlocks WHERE user_id = ? AND chapter_id = ? LIMIT 1')
    .bind(userId, chapterId)
    .first<{ ok: number }>()
    .catch(() => null);
  return Boolean(row);
}

export type UnlockResult =
  | { ok: true; alreadyUnlocked: boolean; pricePaid: number; balance: number }
  | { ok: false; error: string; code: 'not_exclusive' | 'insufficient' | 'not_found' | 'free' };

/**
 * Unlock one chapter permanently. The spend is ONE db.batch() transaction:
 * ledger claim (conditional on sufficient balance and no existing unlock),
 * wallet debit, unlock row and author-revenue row — all conditional on this
 * call's ledger row, so they land together or not at all. Money errors are
 * never swallowed: if the batch fails, nothing was charged and the chapter
 * stays locked; the caller sees the error. A pre-existing ledger row without
 * an unlock (partial state left by the old non-atomic code) is repaired by
 * inserting the missing unlock/revenue rows without charging again.
 */
export async function unlockChapterWithCoins(
  db: D1Database,
  input: {
    userId: string;
    story: Pick<StoryRow, 'id' | 'work_type' | 'is_exclusive_original' | 'author_id'>;
    chapterId: string;
    chapterNumber: number;
    publishedAt: string | null | undefined;
    isVipActive: boolean;
  }
): Promise<UnlockResult> {
  await ensureCoinSchema(db);
  if (!isExclusiveOriginal(input.story)) {
    return { ok: false, error: 'Truyện này không khóa chương bằng xu.', code: 'not_exclusive' };
  }
  if (await hasUnlockedChapter(db, input.userId, input.chapterId)) {
    return { ok: true, alreadyUnlocked: true, pricePaid: 0, balance: await getCoinBalance(db, input.userId) };
  }
  const [config, settings] = await Promise.all([
    getStoryCoinConfig(db, input.story.id),
    getCoinSettings(db),
  ]);
  const access = evaluateChapterAccess({
    story: input.story,
    chapterNumber: input.chapterNumber,
    publishedAt: input.publishedAt,
    config,
    settings,
    isVipActive: input.isVipActive,
    hasUnlocked: false,
    isOwnerOrAdmin: false,
  });
  if (access.allowed) {
    return { ok: false, error: 'Chương này đang đọc miễn phí, không cần mở khóa.', code: 'free' };
  }
  const price = input.isVipActive ? access.vipPriceCoins : access.priceCoins;
  const ledgerRef = `unlock:${input.userId}:${input.chapterId}`;
  const revenueRef = `coin_unlock:${input.userId}:${input.chapterId}`;
  const grossVnd = price * COIN_VALUE_VND;
  const authorAmount = Math.floor(grossVnd * settings.author_share_percent / 100);
  const ledgerId = `coin_${randomHex(10)}`;

  // Wallet row must exist so the ledger claim can read the balance.
  await db
    .prepare("INSERT OR IGNORE INTO coin_wallets (user_id, balance) VALUES (?, 0)")
    .bind(input.userId)
    .run();

  // One transaction: ledger claim -> debit -> unlock -> author revenue.
  // Every step after the claim is conditional on this call's ledger row,
  // and the claim itself requires sufficient balance and no prior unlock,
  // so concurrent unlocks charge exactly once and a failure anywhere
  // rolls the whole spend back (chapter stays locked, balance untouched).
  const results = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO coin_ledger (id, user_id, delta, balance_after, reason, ref, story_id, chapter_id)
         SELECT ?, ?, ?, (SELECT balance - ? FROM coin_wallets WHERE user_id = ?), 'unlock', ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM coin_wallets WHERE user_id = ? AND balance >= ?)
           AND NOT EXISTS (SELECT 1 FROM chapter_unlocks WHERE user_id = ? AND chapter_id = ?)`
      )
      .bind(
        ledgerId, input.userId, -price, price, input.userId, ledgerRef, input.story.id, input.chapterId,
        input.userId, price, input.userId, input.chapterId
      ),
    db
      .prepare(
        `UPDATE coin_wallets SET balance = balance - ?, updated_at = datetime('now')
         WHERE user_id = ? AND balance >= ?
           AND EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`
      )
      .bind(price, input.userId, price, ledgerId),
    db
      .prepare(
        `INSERT OR IGNORE INTO chapter_unlocks (user_id, chapter_id, story_id, price_paid)
         SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`
      )
      .bind(input.userId, input.chapterId, input.story.id, price, ledgerId),
    db
      .prepare(
        `INSERT OR IGNORE INTO author_revenue_ledger
           (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
         SELECT ?, ?, ?, 'coin_unlock', ?, ?, ?, ?, 'pending'
         WHERE EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`
      )
      .bind(
        `rev_${randomHex(10)}`, input.story.author_id || null, input.story.id,
        grossVnd, settings.author_share_percent, authorAmount, revenueRef, ledgerId
      ),
  ]);

  if (Number(results[0]?.meta?.changes || 0) > 0) {
    return { ok: true, alreadyUnlocked: false, pricePaid: price, balance: await getCoinBalance(db, input.userId) };
  }

  // Claim lost: either a parallel unlock won, the balance is insufficient,
  // or a legacy partial spend left a ledger row without an unlock.
  if (await hasUnlockedChapter(db, input.userId, input.chapterId)) {
    return { ok: true, alreadyUnlocked: true, pricePaid: 0, balance: await getCoinBalance(db, input.userId) };
  }
  const priorSpend = await db
    .prepare('SELECT delta FROM coin_ledger WHERE ref = ? LIMIT 1')
    .bind(ledgerRef)
    .first<{ delta: number }>()
    .catch(() => null);
  if (priorSpend) {
    // Already charged by an earlier (partial) attempt: grant the unlock and
    // author revenue now, without charging again. Errors propagate so the
    // state stays visible for reconciliation instead of silently diverging.
    const paid = Math.abs(Number(priorSpend.delta || price));
    const repairGross = paid * COIN_VALUE_VND;
    await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO chapter_unlocks (user_id, chapter_id, story_id, price_paid)
           VALUES (?, ?, ?, ?)`
        )
        .bind(input.userId, input.chapterId, input.story.id, paid),
      db
        .prepare(
          `INSERT OR IGNORE INTO author_revenue_ledger
             (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
           VALUES (?, ?, ?, 'coin_unlock', ?, ?, ?, ?, 'pending')`
        )
        .bind(
          `rev_${randomHex(10)}`, input.story.author_id || null, input.story.id,
          repairGross, settings.author_share_percent,
          Math.floor(repairGross * settings.author_share_percent / 100), revenueRef
        ),
    ]);
    return { ok: true, alreadyUnlocked: true, pricePaid: 0, balance: await getCoinBalance(db, input.userId) };
  }
  return { ok: false, error: 'Số dư xu không đủ. Hãy nạp thêm xu để mở khóa chương.', code: 'insufficient' };
}

/**
 * Record the author-pool share of a VIP payment (allocated later by admin).
 * Idempotent by ref; errors propagate so fulfilment can be retried instead
 * of silently losing author-pool money.
 */
export async function recordVipPoolRevenue(
  db: D1Database,
  input: { orderId: string; amountVnd: number }
): Promise<void> {
  await ensureCoinSchema(db);
  const settings = await getCoinSettings(db);
  const poolAmount = Math.floor(input.amountVnd * settings.vip_pool_share_percent / 100);
  await db
    .prepare(
      `INSERT OR IGNORE INTO author_revenue_ledger
         (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
       VALUES (?, NULL, NULL, 'vip_pool', ?, ?, ?, ?, 'pool')`
    )
    .bind(`rev_${randomHex(10)}`, input.amountVnd, settings.vip_pool_share_percent, poolAmount, `vip_pool:${input.orderId}`)
    .run();
}

export interface CoinLedgerRow {
  id: string;
  delta: number;
  balance_after: number;
  reason: string;
  ref: string;
  story_id: string | null;
  chapter_id: string | null;
  created_at: string;
}

export async function listCoinLedger(db: D1Database, userId: string, limit = 30): Promise<CoinLedgerRow[]> {
  await ensureCoinSchema(db);
  const res = await db
    // vip_grant rows are zero-delta idempotency claims, not coin movements.
    .prepare("SELECT * FROM coin_ledger WHERE user_id = ? AND reason <> 'vip_grant' ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(userId, Math.max(1, Math.min(100, limit)))
    .all<CoinLedgerRow>()
    .catch(() => ({ results: [] as CoinLedgerRow[] }));
  return res.results || [];
}

export interface CoinAdminData {
  settings: CoinSettings;
  exclusiveStories: Array<{
    id: string; slug: string; title: string; author_name: string; chapter_count: number;
    lock_from_chapter: number; price_coins: number;
  }>;
  revenue: Array<Record<string, unknown>>;
  totals: { coinRevenueVnd: number; authorPendingVnd: number; vipPoolVnd: number; unlockCount: number; coinsIssued: number };
}

export async function listCoinAdminData(db: D1Database): Promise<CoinAdminData> {
  await ensureCoinSchema(db);
  const [settings, stories, revenue, totals] = await Promise.all([
    getCoinSettings(db),
    db
      .prepare(
        `SELECT s.id, s.slug, s.title, COALESCE(s.author_name, '') AS author_name, s.chapter_count,
                COALESCE(cfg.lock_from_chapter, 0) AS lock_from_chapter,
                COALESCE(cfg.price_coins, 3) AS price_coins
         FROM stories s LEFT JOIN story_coin_config cfg ON cfg.story_id = s.id
         WHERE s.work_type = 'original' AND COALESCE(s.is_exclusive_original, 0) = 1
         ORDER BY s.updated_at DESC LIMIT 50`
      )
      .all<CoinAdminData['exclusiveStories'][number]>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT r.*, s.title AS story_title, u.username AS author_username
         FROM author_revenue_ledger r
         LEFT JOIN stories s ON s.id = r.story_id
         LEFT JOIN users u ON u.id = r.author_id
         ORDER BY r.created_at DESC LIMIT 30`
      )
      .all<Record<string, unknown>>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN source = 'coin_unlock' THEN gross_vnd ELSE 0 END), 0) AS coin_revenue,
           COALESCE(SUM(CASE WHEN status IN ('pending', 'in_batch') THEN author_amount_vnd ELSE 0 END), 0) AS author_pending,
           COALESCE(SUM(CASE WHEN source = 'vip_pool' AND status = 'pool' THEN author_amount_vnd ELSE 0 END), 0)
             - COALESCE((SELECT SUM(amount_vnd) FROM vip_pool_allocations), 0) AS vip_pool
         FROM author_revenue_ledger`
      )
      .first<{ coin_revenue: number; author_pending: number; vip_pool: number }>()
      .catch(() => null),
  ]);
  const [unlockRow, issuedRow] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS cnt FROM chapter_unlocks').first<{ cnt: number }>().catch(() => null),
    db
      .prepare("SELECT COALESCE(SUM(delta), 0) AS total FROM coin_ledger WHERE delta > 0")
      .first<{ total: number }>()
      .catch(() => null),
  ]);
  return {
    settings,
    exclusiveStories: stories.results || [],
    revenue: revenue.results || [],
    totals: {
      coinRevenueVnd: Number(totals?.coin_revenue || 0),
      authorPendingVnd: Number(totals?.author_pending || 0),
      vipPoolVnd: Number(totals?.vip_pool || 0),
      unlockCount: Number(unlockRow?.cnt || 0),
      coinsIssued: Number(issuedRow?.total || 0),
    },
  };
}
