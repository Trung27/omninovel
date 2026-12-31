import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bundle as bundleEntry, root } from './helpers.mjs';
import path from 'node:path';

// Audit 2026-12-31, Đợt E+F (UI / hiệu năng / SEO). Render evidence:
// genre dropdown right=1059 at 1024px, header search placeholder clipped
// at 1024px, landscape reader chrome ~70% of 844x390, chat widget over
// mobile content, plain-text 33-byte chapter 404, homepage title/og,
// sitemap advertising 402 coin/early chapters, free chapter uncached.

const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');
const pages = read('src/ui/pages.tsx');
const index = read('src/index.tsx');
const dot6 = read('src/lib/dot6-service.ts');

let bundlePromise;
function bundle() {
  if (!bundlePromise) bundlePromise = bundleEntry('src/lib/dot6-service.ts', 'omninovel-audit-ef-');
  return bundlePromise;
}

function makeD1(sqlite) {
  const prepare = (sql) => {
    let binds = [];
    const stmt = {
      bind(...values) { binds = values; return stmt; },
      async first() { return sqlite.prepare(sql).get(...binds) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...binds) }; },
      async run() {
        const info = sqlite.prepare(sql).run(...binds);
        return { success: true, meta: { changes: Number(info.changes) } };
      },
    };
    return stmt;
  };
  return { prepare, async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; } };
}

function seedDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, slug TEXT, name TEXT, sort_order INTEGER DEFAULT 0);
    CREATE TABLE tags (id TEXT PRIMARY KEY, slug TEXT, name TEXT, usage_count INTEGER DEFAULT 0, canonical_tag_id TEXT);
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, work_type TEXT DEFAULT 'original',
      is_exclusive_original INTEGER DEFAULT 0, rating TEXT DEFAULT 'G',
      is_published INTEGER DEFAULT 1, moderation_status TEXT DEFAULT 'visible',
      deleted_at TEXT, scheduled_publish_at TEXT,
      last_chapter_at TEXT, updated_at TEXT DEFAULT '2026-01-01 00:00:00'
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER,
      is_published INTEGER DEFAULT 1, is_vip INTEGER DEFAULT 0, password_hash TEXT,
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT,
      scheduled_publish_at TEXT, published_at TEXT, updated_at TEXT
    );
    CREATE TABLE story_coin_config (
      story_id TEXT PRIMARY KEY, lock_from_chapter INTEGER NOT NULL DEFAULT 0,
      price_coins INTEGER NOT NULL DEFAULT 3
    );
    CREATE TABLE coin_settings (
      id INTEGER PRIMARY KEY, early_access_days INTEGER NOT NULL DEFAULT 3,
      early_access_from TEXT NOT NULL
    );
    INSERT INTO coin_settings VALUES (1, 3, datetime('now', '-30 days'));
    INSERT INTO stories (id, slug, title, work_type, is_exclusive_original) VALUES
      ('ex', 'truyen-doc-quyen', 'Độc Quyền', 'original', 1),
      ('tr', 'truyen-dich', 'Truyện Dịch', 'translated', 0),
      ('nh', 'truyen-goc-nha-khac', 'Gốc Nhà Khác', 'original', 0);
    INSERT INTO story_coin_config VALUES ('ex', 5, 3), ('tr', 1, 3), ('nh', 1, 3);
    -- Exclusive original: 1-10 free sample (incl. 2 early, 5 coin, 6
    -- coin+early), 7 VIP, 8 password; bulk 100+ coin-locked.
    INSERT INTO chapters (id, story_id, chapter_number, published_at, updated_at) VALUES
      ('ex1', 'ex', 1, datetime('now', '-20 days'), datetime('now', '-20 days')),
      ('ex2', 'ex', 2, datetime('now', '-1 day'), datetime('now', '-1 day')),
      ('ex3', 'ex', 3, datetime('now', '-10 days'), datetime('now', '-10 days')),
      ('ex5', 'ex', 5, datetime('now', '-20 days'), datetime('now', '-20 days')),
      ('ex6', 'ex', 6, datetime('now', '-1 day'), datetime('now', '-1 day')),
      ('ex7', 'ex', 7, datetime('now', '-20 days'), datetime('now', '-20 days')),
      ('ex8', 'ex', 8, datetime('now', '-20 days'), datetime('now', '-20 days')),
      ('tr1', 'tr', 1, datetime('now', '-1 day'), datetime('now', '-1 day')),
      ('nh1', 'nh', 1, datetime('now', '-1 day'), datetime('now', '-1 day'));
    UPDATE chapters SET is_vip = 1 WHERE id = 'ex7';
    UPDATE chapters SET password_hash = 'hash' WHERE id = 'ex8';
    -- 1005 more coin-locked chapters: if the index count included locked
    -- chapters it would advertise a chapters-2 segment.
    WITH RECURSIVE seq(n) AS (
      SELECT 100 UNION ALL SELECT n + 1 FROM seq WHERE n < 1104
    )
    INSERT INTO chapters (id, story_id, chapter_number, published_at, updated_at)
    SELECT 'bulk' || n, 'ex', n, datetime('now', '-20 days'), datetime('now', '-20 days') FROM seq;
  `);
  return { sqlite, db: makeD1(sqlite) };
}

test('F2: sitemap excludes coin-locked and early-access chapters (query + count)', async () => {
  const svc = await bundle();
  const { db } = seedDb();
  const env = { DB: db, APP_URL: 'https://thegioimoiomninovel.id.vn' };
  const chapters = await svc.buildSitemapSegment(env, 'chapters', 1);
  // Free chapters stay: old, early-window-expired, translated and
  // non-exclusive originals are never coin/early locked.
  assert.match(chapters, /\/story\/truyen-doc-quyen\/chapter\/1</);
  assert.match(chapters, /\/story\/truyen-doc-quyen\/chapter\/3</);
  assert.match(chapters, /\/story\/truyen-dich\/chapter\/1</);
  assert.match(chapters, /\/story\/truyen-goc-nha-khac\/chapter\/1</);
  // Free sample 1-10 stays even when early/coin-locked.
  for (const n of [2, 5, 6]) {
    assert.match(chapters, new RegExp(`/story/truyen-doc-quyen/chapter/${n}<`), `free-sample chapter ${n} in sitemap`);
  }
  // Locked chapters are gone: VIP (7), password (8), bulk coin-locked.
  for (const n of [7, 8, 100, 1104]) {
    assert.doesNotMatch(chapters, new RegExp(`/story/truyen-doc-quyen/chapter/${n}<`), `chapter ${n} must not be in sitemap`);
  }
  const sitemapIndex = await svc.buildSitemapIndex(env);
  assert.match(sitemapIndex, /sitemaps\/chapters-1\.xml/);
  assert.doesNotMatch(sitemapIndex, /sitemaps\/chapters-2\.xml/, 'count must exclude locked chapters too');
  // Both the count and the segment query share the same FROM/WHERE.
  assert.equal((dot6.match(/PUBLIC_CHAPTER_FROM/g) || []).length >= 3, true);
  assert.match(dot6, /NOT \$\{GUEST_LOCKED_CHAPTER_SQL\}/);
});

test('F2: chapter JSON-LD locked flag covers coin/early via lockedForGuests', async () => {
  const svc = await bundle();
  const env = { APP_URL: 'https://thegioimoiomninovel.id.vn' };
  const story = { slug: 'truyen-doc-quyen', title: 'Độc Quyền', summary: 'Tóm tắt', rating: 'G' };
  const locked = svc.chapterJsonLd(env, story, { chapter_number: 6, title: 'Khóa' }, { locked: true });
  assert.equal(locked.isAccessibleForFree, false);
  assert.equal(locked.description, undefined);
  const free = svc.chapterJsonLd(env, story, { chapter_number: 1, title: 'Mở' }, { locked: false });
  assert.equal(free.isAccessibleForFree, true);
  // Route evaluates access as a guest and passes it to the reader page,
  // which folds it into both JSON-LD and noindex.
  assert.match(index, /lockedForGuests = !evaluateChapterAccess\(/);
  assert.match(index, /isVipActive: false,\s+hasUnlocked: false,\s+isOwnerOrAdmin: false,/);
  assert.match(index, /lockedForGuests=\{lockedForGuests\}/);
  assert.match(pages, /locked: Boolean\(chapter\.is_vip \|\| chapter\.password_hash \|\| !chapter\.is_published \|\| lockedForGuests\)/);
  assert.match(pages, /Boolean\(chapter\.password_hash\) \|\| lockedForGuests \|\| story\.rating === 'M'/);
});

test('F3: only free guest chapters get the shared CDN cache header', () => {
  assert.match(index, /const guestCacheableChapter = Boolean\(/);
  for (const guard of [
    '!user && story.is_published && chapter.is_published && !chapter.is_vip',
    '!chapter.password_hash && story.rating !== \'M\' && story.rating !== \'E\'',
    '!lockedForGuests && !c.req.query(\'msg\')',
  ]) {
    assert.ok(index.includes(guard), `cache guard: ${guard}`);
  }
  assert.match(index, /c\.header\('CDN-Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300'\)/);
  assert.match(index, /c\.header\('Cache-Control', 'no-cache, must-revalidate'\)/);
  // Every non-cacheable path (age/VIP/password/coin gates + the reader
  // render itself) goes through the private no-store helper.
  assert.match(index, /const noStoreChapter = \(\) => \{\s+c\.header\('Cache-Control', 'private, no-store'\);\s+c\.header\('CDN-Cache-Control', 'no-store'\);\s+\};/);
  assert.ok((index.match(/noStoreChapter\(\);/g) || []).length >= 5, 'all gate + render paths set no-store');
});

test('E9: missing chapter/story returns the standard HTML 404 with noindex', () => {
  assert.match(pages, /export const NotFoundPage/);
  assert.match(pages, /<Layout title="Không Tìm Thấy Trang" user=\{user\} activePath="" noIndex>/);
  assert.match(index, /<NotFoundPage user=\{user\} message="Không tìm thấy chương này\." \/>, 404/);
  assert.match(index, /<NotFoundPage user=\{user\} message="Số chương không hợp lệ\." \/>, 404/);
  assert.doesNotMatch(index, /c\.text\('Không tìm thấy chương này\.', 404\)/);
});

test('E10: homepage title has the đọc-truyện keyword and a fixed brand og:image', () => {
  assert.match(pages, /title="Đọc Truyện Online — Tiên Hiệp, Huyền Huyễn, Truyện Gốc"/);
  assert.match(pages, /ogImage="https:\/\/thegioimoiomninovel\.id\.vn\/icons\/icon-512\.png"/);
  assert.match(pages, /ogImageWidth=\{512\}/);
  assert.match(pages, /ogImageHeight=\{512\}/);
  assert.doesNotMatch(pages, /ogImage=\{featured\[0\]\?\.cover_url/);
  assert.match(layout, /og:image:width/);
  assert.match(layout, /ogImageAlt \|\| `Bìa truyện \$\{title\}`/);
});

test('E4/E5: genre dropdown stays in frame and header search breathes at <=1100px', () => {
  const block = layout.slice(layout.indexOf('AUDIT 2026-12-31 E4-E7'));
  assert.match(block, /@media \(min-width: 1101px\) and \(max-width: 1200px\) \{\s+\.genre-menu \.dropdown-panel \{ left: auto; right: 0; \}/);
  assert.match(block, /@media \(min-width: 981px\) and \(max-width: 1200px\)/);
  assert.match(block, /@media \(min-width: 981px\) and \(max-width: 1100px\)/);
  assert.match(block, /\.main-nav > a\[href="\/browse"\],\s+\.main-nav > a\[href="\/ranking"\] \{ display: none; \}/);
  // Truyện Gốc / VIP are not hidden by the <=1100px rule.
  assert.doesNotMatch(block, /a\[href="\/truyen-goc"\][^}]*display: none/);
  assert.doesNotMatch(block, /a\[href="\/vip"\][^}]*display: none/);
  assert.match(layout, /placeholder="Tìm truyện, tác giả…"/);
});

test('E6: short-landscape reader compacts header, toolbar and bottom nav', () => {
  const block = layout.slice(layout.indexOf('AUDIT 2026-12-31 E4-E7'));
  assert.match(block, /@media \(max-height: 500px\) and \(orientation: landscape\)/);
  assert.match(block, /body:has\(\.reader-shell\) \.topbar-inner \{\s+min-height: 46px;/);
  assert.match(block, /body:has\(\.reader-shell\) \.mobile-bottom-nav a \{ min-height: 40px; \}/);
  assert.match(block, /\.reader-tool-tabs \{\s+display: flex; flex-wrap: nowrap; overflow-x: auto;/);
  assert.match(block, /\.reader-shell > nav\[aria-label="Đường dẫn"\] \{ display: none; \}/);
});

test('E7 + touch targets: chat widget shrinks above bottom nav, 40px targets', () => {
  const block = layout.slice(layout.indexOf('AUDIT 2026-12-31 E4-E7'));
  assert.match(block, /body \.admin-chat-dock \{[^}]*bottom: calc\(84px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(block, /body \.admin-avt-trigger > span \{ width: 32px !important; height: 32px !important; \}/);
  assert.match(block, /#omni-home-announcement button\[aria-label="Đóng thông báo"\] \{[^}]*min-width: 40px; min-height: 40px;/);
  assert.match(block, /\.auth-switch-link \{\s+display: inline-flex; align-items: center; min-height: 40px;/);
  assert.equal((pages.match(/class="auth-switch-link"/g) || []).length, 2);
});

test('alt text and cover dimensions: no empty-alt cover templates remain', () => {
  assert.doesNotMatch(layout, /search-suggest-cover[^>]*alt=""/);
  assert.match(layout, /alt="Bìa truyện ' \+ escHtml\(story\.title\) \+ '" width="32" height="46"/);
  assert.doesNotMatch(pages, /alt=""/);
  assert.match(pages, /alt="Bìa truyện ' \+ escHot\(s\.title\) \+ '" class="story-cover" width="360" height="540"/);
  assert.ok((pages.match(/class="story-cover" width="360" height="540" loading="lazy"/g) || []).length >= 3);
  assert.match(layout, /\.reader-content img \{ max-width: 100%; height: auto;/);
});
