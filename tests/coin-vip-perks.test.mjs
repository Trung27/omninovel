import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { bundle } from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const svc = await bundle('src/lib/coin-service.ts', 'omninovel-coin-');

const settings = {
  default_price_coins: 5,
  early_access_days: 3,
  early_access_from: '2026-12-30T00:00:00.000Z',
};
const exclusive = { work_type: 'original', is_exclusive_original: 1 };
const translated = { work_type: 'translated', is_exclusive_original: 0 };
const nonHouseOriginal = { work_type: 'original', is_exclusive_original: 0 };
const now = new Date('2026-12-31T00:00:00.000Z');
const access = (over = {}) =>
  svc.evaluateChapterAccess({
    story: exclusive,
    chapterNumber: 15,
    publishedAt: '2026-12-20T00:00:00.000Z', // before epoch: never early-locked
    config: null,
    settings,
    isVipActive: false,
    hasUnlocked: false,
    isOwnerOrAdmin: false,
    now,
    ...over,
  });

test('coin packages: 1 xu = 100đ with top-up bonus', () => {
  assert.equal(svc.COIN_VALUE_VND, 100);
  const byId = Object.fromEntries(svc.COIN_PACKAGES.map((p) => [p.id, p]));
  assert.deepEqual(
    [byId.coin20.priceVnd, byId.coin20.coins + byId.coin20.bonusCoins],
    [20000, 200]
  );
  assert.equal(byId.coin20.bonusCoins, 0);
  assert.deepEqual(
    [byId.coin50.priceVnd, byId.coin50.coins + byId.coin50.bonusCoins],
    [50000, 525]
  );
  assert.deepEqual(
    [byId.coin100.priceVnd, byId.coin100.coins + byId.coin100.bonusCoins],
    [100000, 1100]
  );
  assert.deepEqual(
    [byId.coin200.priceVnd, byId.coin200.coins + byId.coin200.bonusCoins],
    [200000, 2300]
  );
});

test('VIP perks constants: 3-day early access, 20% discount, bonus coins, badges', () => {
  assert.equal(svc.EARLY_ACCESS_DAYS, 3);
  // 20% off rounded DOWN: 3→2, 4→3, 5→4, 6→4.
  assert.equal(svc.vipDiscountPrice(3), 2);
  assert.equal(svc.vipDiscountPrice(4), 3);
  assert.equal(svc.vipDiscountPrice(5), 4);
  assert.equal(svc.vipDiscountPrice(6), 4);
  assert.equal(svc.vipDiscountPrice(1), 1);
  assert.equal(svc.vipBonusCoins('reader'), 50);
  assert.equal(svc.vipBonusCoins('supporter'), 100);
  assert.equal(svc.vipBonusCoins('patron'), 250);
  assert.match(svc.vipBadgeLabel('patron'), /Nhà Bảo Trợ/);
  assert.equal(svc.vipBadgeLabel(null), null);
});

test('translated/convert and non-house originals are never coin-locked', () => {
  const cfg = { story_id: 's1', lock_from_chapter: 1, price_coins: 6 };
  assert.equal(access({ story: translated, config: cfg }).allowed, true);
  assert.equal(access({ story: { work_type: 'convert', is_exclusive_original: 0 }, config: cfg }).allowed, true);
  assert.equal(access({ story: nonHouseOriginal, config: cfg }).allowed, true);
});

test('coin lock from author-chosen chapter, free chapters before it', () => {
  const cfg = { story_id: 's1', lock_from_chapter: 11, price_coins: 6 };
  assert.equal(access({ chapterNumber: 10, config: cfg }).allowed, true);
  const locked = access({ chapterNumber: 11, config: cfg });
  assert.equal(locked.allowed, false);
  assert.equal(locked.reason, 'coin_locked');
  assert.equal(locked.priceCoins, 6);
  assert.equal(locked.vipPriceCoins, 4); // floor(6 * 0.8)
  // VIP does not bypass a coin lock for free, only discounts it.
  assert.equal(access({ chapterNumber: 11, config: cfg, isVipActive: true }).allowed, false);
  // Unlocked / owner always read.
  assert.equal(access({ chapterNumber: 11, config: cfg, hasUnlocked: true }).reason, 'unlocked');
  assert.equal(access({ chapterNumber: 11, config: cfg, isOwnerOrAdmin: true }).allowed, true);
});

test('free sample: chapters 1-10 of exclusive originals always free, 11+ gated', () => {
  assert.equal(svc.FREE_SAMPLE_CHAPTERS, 10);
  const cfg = { story_id: 's1', lock_from_chapter: 1, price_coins: 6 };
  const publishedAt = '2026-12-30T12:00:00.000Z';
  const day1 = new Date('2026-12-31T12:00:00.000Z');
  for (const n of [1, 10]) {
    const a = access({ chapterNumber: n, config: cfg, publishedAt, now: day1 });
    assert.equal(a.allowed, true);
    assert.equal(a.reason, 'free');
  }
  const ch11 = access({ chapterNumber: 11, publishedAt, now: day1 });
  assert.equal(ch11.allowed, false);
  assert.equal(ch11.reason, 'early_access');
  // TOC badge + filters mirror the gate.
  assert.match(read('src/ui/pages.tsx'), /chapter_number <= 10/);
  assert.match(read('src/lib/novel-service.ts'), /chapter_number > 10/);
  assert.match(read('src/lib/dot6-service.ts'), /c\.chapter_number > 10/);
});

test('VIP early access: 3 days, then free for everyone', () => {
  const publishedAt = '2026-12-30T12:00:00.000Z';
  const day1 = new Date('2026-12-31T12:00:00.000Z');
  const guest = access({ publishedAt, now: day1 });
  assert.equal(guest.allowed, false);
  assert.equal(guest.reason, 'early_access');
  assert.equal(guest.freeAt, '2027-01-02T12:00:00.000Z');
  assert.equal(access({ publishedAt, now: day1, isVipActive: true }).reason, 'vip_early');
  const day4 = new Date('2027-01-03T12:00:00.000Z');
  assert.equal(access({ publishedAt, now: day4 }).allowed, true);
  // Chapters published before the coin system existed are never retro-locked.
  assert.equal(access({ publishedAt: '2026-12-29T12:00:00.000Z', now: day1 }).allowed, true);
});

test('wiring: server-side rights gate, idempotent refs, leak paths closed', () => {
  const coin = read('src/lib/coin-service.ts');
  assert.match(coin, /isExclusiveOriginal\(story\)/);
  assert.match(coin, /Chỉ truyện sáng tác gốc độc quyền mới khóa chương bằng xu/);
  assert.match(coin, /balance >= \?/); // conditional debit, never negative
  assert.match(coin, /unlock:\$\{input\.userId\}:\$\{input\.chapterId\}/);
  const sepay = read('src/lib/sepay-service.ts');
  assert.match(sepay, /order_type === 'coin'/);
  assert.match(sepay, /topup:\$\{order\.id\}/);
  assert.match(sepay, /vip_bonus:\$\{order\.id\}/);
  const api = read('src/routes/api.ts');
  assert.match(api, /\/coin\/orders/);
  assert.match(api, /unlock-coin/);
  assert.match(api, /chứa chương khóa xu\/đọc sớm VIP/); // chapter-pack leak gate
  assert.match(api, /tts_proxy_vip/);
  const index = read('src/index.tsx');
  assert.match(index, /CoinGatePage/);
  assert.match(index, /app\.get\('\/xu'/);
  // Gate runs before hydration in the reader route.
  assert.ok(index.indexOf('CoinGatePage') < index.indexOf('await hydrateChapterContent(c.env, chapter)'));
  const migration = read('migrations/0032_coin_vip_perks.sql');
  assert.match(migration, /early_access_days INTEGER NOT NULL DEFAULT 3/);
  assert.match(migration, /CHECK \(balance >= 0\)/);
  assert.match(migration, /ref TEXT NOT NULL UNIQUE/);
});

test('chapter unlock price: author chooses integer 3-6 xu, hard server bound', async () => {
  assert.equal(svc.MIN_CHAPTER_PRICE_COINS, 3);
  assert.equal(svc.MAX_CHAPTER_PRICE_COINS, 6);
  assert.equal(svc.DEFAULT_CHAPTER_PRICE_COINS, 3);
  // Boundary values.
  assert.equal(svc.validateChapterPriceCoins(2).ok, false);
  assert.deepEqual(svc.validateChapterPriceCoins(3), { ok: true, priceCoins: 3 });
  assert.deepEqual(svc.validateChapterPriceCoins(6), { ok: true, priceCoins: 6 });
  assert.equal(svc.validateChapterPriceCoins(7).ok, false);
  // Non-integers / junk are refused too, with a clear message.
  for (const bad of [3.5, 0, -3, NaN, 'abc', undefined, null]) {
    const res = svc.validateChapterPriceCoins(bad);
    assert.equal(res.ok, false, String(bad));
    assert.match(res.error, /từ 3 đến 6 xu/);
  }
  // Write paths enforce it before touching the DB.
  const noDb = null;
  assert.equal(
    (await svc.setStoryCoinConfig(noDb, { storyId: 's1', lockFromChapter: 1, priceCoins: 2, updatedBy: 'a' })).ok,
    false
  );
  assert.equal(
    (await svc.setStoryCoinConfig(noDb, { storyId: 's1', lockFromChapter: 1, priceCoins: 7, updatedBy: 'a' })).ok,
    false
  );
  assert.equal(
    (await svc.updateCoinSettings(noDb, { authorSharePercent: 60, vipPoolSharePercent: 50, defaultPriceCoins: 2 })).ok,
    false
  );
  assert.equal(
    (await svc.updateCoinSettings(noDb, { authorSharePercent: 60, vipPoolSharePercent: 50, defaultPriceCoins: 7 })).ok,
    false
  );
  // 3 and 6 are accepted on the story-config write path (mock D1).
  const bound = [];
  const mockDb = {
    prepare(sql) {
      return {
        bind(...args) {
          bound.push([sql, args]);
          return this;
        },
        async run() {
          return { meta: { changes: 1 } };
        },
        async first() {
          return { id: 's1', work_type: 'original', is_exclusive_original: 1 };
        },
      };
    },
  };
  for (const price of [3, 6]) {
    const res = await svc.setStoryCoinConfig(mockDb, {
      storyId: 's1',
      lockFromChapter: 3,
      priceCoins: price,
      updatedBy: 'author',
    });
    assert.deepEqual(res, { ok: true, priceCoins: price });
  }
  // Legacy out-of-range stored prices are clamped into the 3-6 band at charge time.
  const low = access({ config: { story_id: 's1', lock_from_chapter: 1, price_coins: 2 } });
  assert.equal(low.priceCoins, 3);
  assert.equal(low.vipPriceCoins, 2);
  const high = access({ config: { story_id: 's1', lock_from_chapter: 1, price_coins: 10 } });
  assert.equal(high.priceCoins, 6);
  assert.equal(high.vipPriceCoins, 4);
  // Admin UI exposes the 3-6 range.
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /name="price_coins" type="number" min="3" max="6"/);
  assert.match(pages, /name="default_price_coins" type="number" min="3" max="6"/);
  assert.match(pages, /300đ–600đ/);
});
