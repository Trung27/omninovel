import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
let bundlePromise;
function bundle() {
  if (!bundlePromise) {
    const dir = mkdtempSync(join(tmpdir(), 'omninovel-dot6-'));
    const out = join(dir, 'bundle.mjs');
    execFileSync(join(root, 'node_modules/.bin/esbuild'), [
      join(root, 'src/lib/dot6-service.ts'), '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`,
    ], { encoding: 'utf8' });
    bundlePromise = import(out);
  }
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
    CREATE TABLE users (id TEXT PRIMARY KEY, display_name TEXT, username TEXT);
    CREATE TABLE pseuds (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, slug TEXT, name TEXT, sort_order INTEGER DEFAULT 0);
    CREATE TABLE tags (id TEXT PRIMARY KEY, slug TEXT, name TEXT, tag_type TEXT DEFAULT 'genre', usage_count INTEGER DEFAULT 0, canonical_tag_id TEXT);
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, summary TEXT, seo_description TEXT, cover_url TEXT, cover_r2_key TEXT,
      author_id TEXT, pseud_id TEXT, original_author TEXT, category_id TEXT, status TEXT DEFAULT 'ongoing',
      work_type TEXT DEFAULT 'original', rating TEXT DEFAULT 'G', language TEXT DEFAULT 'vi',
      is_published INTEGER DEFAULT 1, moderation_status TEXT DEFAULT 'visible', deleted_at TEXT,
      scheduled_publish_at TEXT, chapter_count INTEGER DEFAULT 0, views INTEGER DEFAULT 0,
      rating_avg REAL DEFAULT 0, last_chapter_at TEXT, updated_at TEXT DEFAULT '2026-01-01 00:00:00'
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER, title TEXT, content_md TEXT,
      is_published INTEGER DEFAULT 1, is_vip INTEGER DEFAULT 0, password_hash TEXT,
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT, scheduled_publish_at TEXT,
      published_at TEXT DEFAULT '2026-01-01 00:00:00', updated_at TEXT DEFAULT '2026-01-01 00:00:00', word_count INTEGER DEFAULT 10
    );
    CREATE TABLE story_tags (story_id TEXT, tag_id TEXT);
    CREATE TABLE story_categories (story_id TEXT, category_id TEXT);
    CREATE TABLE reviews (id TEXT PRIMARY KEY, story_id TEXT);
    CREATE TABLE reading_history (user_id TEXT, story_id TEXT, last_chapter_number INTEGER, scroll_percent REAL, updated_at TEXT);
    CREATE TABLE bookmarks (user_id TEXT, story_id TEXT, updated_at TEXT);
    CREATE TABLE follows (user_id TEXT, target_type TEXT, target_id TEXT, created_at TEXT);
    CREATE TABLE story_coauthors (story_id TEXT, user_id TEXT);
    CREATE TABLE user_mutes (user_id TEXT, target_type TEXT, target_value TEXT);
    INSERT INTO users VALUES ('u1','Người Đăng Một','uploader1'),('u2','Người Đăng Hai','uploader2');
    INSERT INTO categories VALUES ('c1','tien-hiep','Tiên Hiệp',1);
    INSERT INTO tags VALUES ('t1','tu-luyen','Tu luyện','genre',5,NULL);
    INSERT INTO stories (id,slug,title,summary,author_id,original_author,category_id,chapter_count,views,rating_avg,last_chapter_at)
      VALUES ('s1','truyen-mot','Truyện Một','Tóm tắt một','u1','Tác Giả Gốc','c1',3,1000,4.5,'2026-01-02 00:00:00'),
             ('s2','truyen-hai','Truyện Hai','Tóm tắt hai','u1','Tác Giả Gốc','c1',10,500,0,'2026-01-03 00:00:00'),
             ('s3','truyen-an','Truyện Ẩn','Không lộ','u2','','c1',1,9999,0,'2026-01-04 00:00:00'),
             ('s4','truyen-xong','Truyện Đã Xong','Đã đọc xong','u2','','c1',2,800,0,'2026-01-05 00:00:00');
    UPDATE stories SET is_published=0 WHERE id='s3';
    INSERT INTO reviews VALUES ('r1','s1'),('r2','s1');
    INSERT INTO story_tags VALUES ('s1','t1'),('s2','t1');
    INSERT INTO chapters (id,story_id,chapter_number,title,content_md) VALUES
      ('ch1','s1',1,'Mở đầu','Nội dung chương một.'),
      ('ch2','s1',2,'Chương VIP','Nội dung VIP bí mật.'),
      ('ch3','s1',3,'Chương mật khẩu','Nội dung mật khẩu bí mật.');
    UPDATE chapters SET is_vip=1 WHERE id='ch2';
    UPDATE chapters SET password_hash='hash' WHERE id='ch3';
  `);
  return { sqlite, db: makeD1(sqlite) };
}

test('SEO: robots, sitemap segments, noindex and locked JSON-LD do not leak', async () => {
  const svc = await bundle();
  const { db } = seedDb();
  const env = { DB: db, APP_URL: 'https://thegioimoiomninovel.id.vn' };
  const robots = svc.robotsTxt(env);
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Sitemap: https:\/\/thegioimoiomninovel\.id\.vn\/sitemap\.xml/);
  const index = await svc.buildSitemapIndex(env);
  assert.match(index, /sitemaps\/stories-1\.xml/);
  assert.match(index, /sitemaps\/chapters-1\.xml/);
  const stories = await svc.buildSitemapSegment(env, 'stories', 1);
  assert.match(stories, /\/story\/truyen-mot/);
  assert.doesNotMatch(stories, /truyen-an/);
  const chapters = await svc.buildSitemapSegment(env, 'chapters', 1);
  assert.match(chapters, /\/story\/truyen-mot\/chapter\/1/);
  assert.doesNotMatch(chapters, /chapter\/2|chapter\/3/);
  assert.equal(svc.shouldNoIndexPath('/admin'), true);
  assert.equal(svc.shouldNoIndexPath('/browse', '?q=abc'), true);
  assert.equal(svc.shouldNoIndexPath('/browse', '?category=tien-hiep'), false);
  const locked = svc.chapterJsonLd(env, { slug: 'truyen-mot', title: 'Truyện Một', summary: 'Tóm tắt', rating: 'G' }, { chapter_number: 2, title: 'VIP' }, { locked: true });
  assert.equal(locked.description, undefined);
  assert.equal(locked.isAccessibleForFree, false);
  assert.doesNotMatch(JSON.stringify(locked), /bí mật/);
});

test('canonical slug history redirects old slug without loops', async () => {
  const svc = await bundle();
  const { sqlite, db } = seedDb();
  await svc.ensureDot6Schema(db);
  sqlite.prepare("INSERT INTO story_slug_history (old_slug, story_id) VALUES ('slug-cu','s1')").run();
  assert.equal(await svc.resolveStorySlugRedirect(db, 'slug-cu'), 'truyen-mot');
  assert.equal(await svc.resolveStorySlugRedirect(db, 'truyen-mot'), null);
  const index = read('src/index.tsx');
  assert.match(index, /resolveStorySlugRedirect/);
  assert.match(index, /301/);
});

test('EPUB export only includes authorized chapters in range and audits download', async () => {
  const svc = await bundle();
  const { sqlite, db } = seedDb();
  const story = sqlite.prepare("SELECT * FROM stories WHERE id='s1'").get();
  story.author_name = 'Người Đăng Một';
  story.category_name = 'Tiên Hiệp';
  const env = { DB: db };
  const guest = await svc.buildAuthorizedEpub(env, story, { user: { id: 'admin1', role: 'admin' }, ageConfirmed: false, fromChapter: 1, toChapter: 3, actorKey: 'ip:test' });
  assert.equal(guest.chapterCount, 3); // admin canManage: giữ kiểm quyền cũ cho admin
  const text = new TextDecoder().decode(guest.binary);
  assert.match(text, /mimetype/);
  assert.match(text, /application\/epub\+zip/);
  assert.match(text, /OEBPS\/content\.opf/);
  assert.match(text, /toc\.ncx/);
  assert.match(text, /Tác Giả Gốc/);

  const audit = sqlite.prepare('SELECT * FROM epub_download_audit').all();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].chapter_count, 3);
  await assert.rejects(
    () => svc.buildAuthorizedEpub(env, story, { user: { id: 'admin1', role: 'super_admin' }, ageConfirmed: false, fromChapter: 1, toChapter: 500, actorKey: 'ip:test2' }),
    /tối đa 200 chương/
  );
  const member = await svc.buildAuthorizedEpub(env, story, {
    user: { id: 'admin1', role: 'admin' }, ageConfirmed: false,
    unlockedChapterIds: new Set(['ch3']), fromChapter: 1, toChapter: 3, actorKey: 'u:member1',
  });
  assert.equal(member.chapterCount, 3);
  for (const deniedUser of [null, { id: 'm1', role: 'member' }, { id: 'a1', role: 'author' }, { id: 'mod1', role: 'moderator' }]) {
    await assert.rejects(
      () => svc.buildAuthorizedEpub(env, story, { user: deniedUser, ageConfirmed: true, fromChapter: 1, toChapter: 3, actorKey: 'u:denied' }),
      /Chỉ Quản trị viên mới được tải EPUB/
    );
  }
  const phase3 = read('src/routes/phase3-api.ts');
  assert.match(phase3, /export\/epub[\s\S]{0,300}isAdminRole\(user\.role\)[\s\S]{0,120}403/);
  const api = read('src/routes/api.ts');
  assert.match(api, /offline-pack[\s\S]{0,400}isAdminRole\(user\.role\)[\s\S]{0,160}403/);
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /isAdminRole\(user\.role\) && \(\s*<form action=\{`\/api\/stories\/\$\{story\.slug\}\/export\/epub`/);
  assert.match(pages, /isAdminRole\(user\.role\) && \(\s*<button[\s\S]{0,80}id="btn-offline-pack"/);
});

test('personalization explains reasons, hides, skips finished and can be disabled', async () => {
  const svc = await bundle();
  const { sqlite, db } = seedDb();
  await svc.ensureDot6Schema(db);
  sqlite.exec(`
    INSERT INTO reading_history VALUES ('member1','s1',1,10,'2026-01-06 00:00:00');
    INSERT INTO reading_history VALUES ('member1','s4',2,100,'2026-01-06 00:00:00');
    INSERT INTO personalization_hidden VALUES ('member1','s2','2026-01-06 00:00:00');
  `);
  const user = { id: 'member1', role: 'member' };
  const items = await svc.getRecommendations(db, { user, limit: 8 });
  assert.ok(!items.some((i) => i.story.id === 's2'), 'hidden story must not be recommended');
  assert.ok(!items.some((i) => i.story.id === 's4'), 'finished story must not be recommended');
  assert.ok(!items.some((i) => i.story.id === 's3'), 'unpublished story must not be recommended');
  sqlite.exec("DELETE FROM personalization_hidden WHERE story_id='s2'");
  const items2 = await svc.getRecommendations(db, { user, limit: 8 });
  const s2 = items2.find((i) => i.story.id === 's2');
  assert.ok(s2);
  assert.match(s2.reason, /Vì bạn đọc|Cùng tác giả gốc|Cùng người đăng|Cùng gu/);
  sqlite.exec("INSERT INTO personalization_settings (user_id, enabled) VALUES ('member1',0)");
  assert.deepEqual(await svc.getRecommendations(db, { user }), []);
});

test('PWA manifest/SW rules, logout purge and guest cache safety are wired', () => {
  const index = read('src/index.tsx');
  const layout = read('src/ui/layout.tsx');
  assert.match(index, /manifest\.webmanifest/);
  assert.match(index, /omninovel-shell-v4/);
  assert.match(index, /PRIVATE_PREFIXES/);
  assert.match(index, /PURGE_PERSONAL/);
  assert.match(index, /x-omni-offline-cacheable/);
  assert.match(index, /Chapter HTML is never guest-edge cached/);
  assert.match(layout, /rel="manifest"/);
  assert.match(layout, /PURGE_PERSONAL/);
  assert.match(layout, /omni_personalization_signals/);
  const icon192 = readFileSync(new URL('../public/icons/icon-192.png', import.meta.url));
  assert.equal(icon192.subarray(1, 4).toString(), 'PNG');
});

test('push validation, A/B assignment, cover attrs and migration are safe', async () => {
  const svc = await bundle();
  assert.equal(svc.validatePushSubscription({ endpoint: 'http://bad', keys: { p256dh: 'x'.repeat(50), auth: 'y'.repeat(20) } }), null);
  assert.ok(svc.validatePushSubscription({ endpoint: 'https://push.example/sub', keys: { p256dh: 'A'.repeat(50), auth: 'B'.repeat(20) } }));
  assert.equal(svc.assignAbVariant('user-1'), svc.assignAbVariant('user-1'));
  const attrs = svc.coverImageAttrs('https://cdn.example/cdn-cgi/image/width=360/cover.jpg', true);
  assert.match(attrs.srcSet, /240w/);
  assert.equal(attrs.loading, 'eager');
  assert.equal(svc.coverImageAttrs('https://example.com/cover.jpg').srcSet, undefined);
  const migration = read('migrations/0029_seo_pwa_personalization.sql');
  for (const table of ['story_slug_history', 'personalization_settings', 'push_subscriptions', 'epub_download_audit', 'ab_events', 'fts_resync_state']) {
    assert.match(migration, new RegExp(table));
  }
  assert.match(migration, /Rollback/);
});

test('staging noindex and canonical follow APP_URL without affecting production', async () => {
  const svc = await bundle();
  const { db } = seedDb();
  const staging = { DB: db, APP_URL: 'https://omninovel-staging.thegioimoi.workers.dev', APP_ENV: 'staging', NOINDEX_SITE: 'true' };
  const production = { DB: db, APP_URL: 'https://thegioimoiomninovel.id.vn', APP_ENV: 'production', NOINDEX_SITE: 'false' };
  assert.equal(svc.isNoIndexSite(staging), true);
  assert.equal(svc.isNoIndexSite({ APP_ENV: 'preview' }), true);
  assert.equal(svc.isNoIndexSite(production), false);
  assert.equal(svc.isNoIndexSite({ APP_ENV: 'production' }), false);
  assert.equal(svc.canonicalUrl(staging, 'https://thegioimoiomninovel.id.vn/story/truyen-mot'), 'https://omninovel-staging.thegioimoi.workers.dev/story/truyen-mot');
  assert.equal(svc.canonicalUrl(production, '/browse'), 'https://thegioimoiomninovel.id.vn/browse');
  const html = '<html><head><meta name="robots" content="index,follow,max-image-preview:large" /><link rel="canonical" href="https://thegioimoiomninovel.id.vn/" /><meta property="og:url" content="https://thegioimoiomninovel.id.vn/" /></head><body>https://thegioimoiomninovel.id.vn</body></html>';
  const stagingHtml = svc.applySeoEnvironmentToHtml(html, staging);
  assert.match(stagingHtml, /<meta name="robots" content="noindex,nofollow" \/>/);
  assert.match(stagingHtml, /rel="canonical" href="https:\/\/omninovel-staging\.thegioimoi\.workers\.dev\/"/);
  assert.match(stagingHtml, /property="og:url" content="https:\/\/omninovel-staging\.thegioimoi\.workers\.dev\/"/);
  assert.match(stagingHtml, /<body>https:\/\/thegioimoiomninovel\.id\.vn<\/body>/);
  assert.equal(svc.applySeoEnvironmentToHtml(html, production), html);
  assert.equal(svc.robotsTxt(staging), 'User-agent: *\nDisallow: /\n');
  assert.doesNotMatch(await svc.buildSitemapIndex(staging), /<sitemap>/);
  assert.doesNotMatch(await svc.buildSitemapSegment(staging, 'stories', 1), /<url>/);
  const index = read('src/index.tsx');
  assert.match(index, /X-Robots-Tag/);
  assert.match(index, /applySeoEnvironmentToHtml/);
});

test('library queries join stories before reading history (SQLite ON-clause order)', () => {
  const social = read('src/lib/social-service.ts');
  assert.doesNotMatch(social, /LEFT JOIN reading_history rh ON rh\.user_id = [fb]\.user_id AND rh\.story_id = s\.id\s+JOIN stories s/);
  assert.match(social, /JOIN stories s ON s\.id = f\.target_id\s+LEFT JOIN reading_history rh/);
  assert.match(social, /JOIN stories s ON s\.id = b\.story_id\s+LEFT JOIN reading_history rh/);
});
