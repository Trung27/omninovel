// Regression tests for the 2026-12-31 locked-content leak audit (D6, B/D7, D9):
//  D6  hiding/scheduling a story or chapter must pull public R2 packs/TOC/EPUB.
//  B/D7 paragraph comments must not leak locked-chapter excerpts or be
//      postable without chapter read access.
//  D9  owner/co-author/admin self-unlock must not debit coins or pay revenue;
//      hidden/moderated stories cannot be unlocked by readers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bundle as bundleEntry } from './helpers.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bundleCache = new Map();
function bundle(entry) {
  if (!bundleCache.has(entry)) bundleCache.set(entry, bundleEntry(entry, 'omninovel-leak-'));
  return bundleCache.get(entry);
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
  return {
    prepare,
    async batch(stmts) {
      const out = [];
      for (const stmt of stmts) out.push(await stmt.run());
      return out;
    },
  };
}

async function gzipText(text) {
  const stream = new Blob([new TextEncoder().encode(text)])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipText(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new TextDecoder().decode(await new Response(stream).arrayBuffer());
}

function makeBucket() {
  const store = new Map();
  return {
    store,
    async put(key, value) {
      store.set(key, value instanceof Uint8Array ? value : new Uint8Array(value));
      return {};
    },
    async get(key) {
      const value = store.get(key);
      if (!value) return null;
      return {
        customMetadata: {},
        async arrayBuffer() {
          return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
        },
      };
    },
    async delete(keyOrKeys) {
      for (const key of Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys]) store.delete(key);
    },
    async list({ prefix }) {
      return {
        objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
        truncated: false,
      };
    },
  };
}

async function seedPack(bucket, storyId, chapters) {
  const payload = {
    v: 1,
    sid: storyId,
    pIdx: 0,
    start: 1,
    end: 50,
    chapters: chapters.map((ch) => ({
      id: ch.id, n: ch.n, title: ch.title || '', slug: '', words: 10, views: 0,
      noteTop: '', noteBottom: '', md: ch.md, html: '',
    })),
  };
  await bucket.put(`packs/${storyId}/p50-0.json.gz`, await gzipText(JSON.stringify(payload)));
  await bucket.put(`toc/${storyId}.json.gz`, await gzipText(JSON.stringify({ v: 1, sid: storyId })));
}

function seedDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT, username TEXT, display_name TEXT,
      password_hash TEXT, role TEXT DEFAULT 'reader', is_banned INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE categories (id TEXT PRIMARY KEY, slug TEXT, name TEXT, description TEXT DEFAULT '',
      audience_group TEXT DEFAULT 'male', sort_order INTEGER DEFAULT 0);
    CREATE TABLE pseuds (id TEXT PRIMARY KEY, user_id TEXT, name TEXT, bio TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, summary TEXT DEFAULT '', author_id TEXT,
      pseud_id TEXT, category_id TEXT, rating TEXT DEFAULT 'G', status TEXT DEFAULT 'ongoing',
      work_type TEXT DEFAULT 'original', is_exclusive_original INTEGER DEFAULT 0,
      original_author TEXT DEFAULT '', source_url TEXT DEFAULT '', audience TEXT DEFAULT 'male',
      is_published INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0, cover_url TEXT DEFAULT '',
      cover_r2_key TEXT, epub_r2_key TEXT, chapter_count INTEGER DEFAULT 0,
      word_count INTEGER DEFAULT 0, views INTEGER DEFAULT 0, rating_avg REAL DEFAULT 0,
      kudos_count INTEGER DEFAULT 0, bookmarks_count INTEGER DEFAULT 0,
      follows_count INTEGER DEFAULT 0, comments_count INTEGER DEFAULT 0,
      last_chapter_at TEXT, created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER, title TEXT, slug TEXT DEFAULT '',
      content_md TEXT DEFAULT '', content_shard INTEGER DEFAULT 0, pack_shard INTEGER DEFAULT 0,
      author_note_top TEXT DEFAULT '', author_note_bottom TEXT DEFAULT '',
      word_count INTEGER DEFAULT 10, is_published INTEGER DEFAULT 1, is_vip INTEGER DEFAULT 0,
      password_hash TEXT, views INTEGER DEFAULT 0, published_at TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE comments (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_id TEXT, paragraph_index INTEGER,
      paragraph_id TEXT, paragraph_excerpt TEXT DEFAULT '', is_spoiler INTEGER DEFAULT 0,
      likes_count INTEGER DEFAULT 0, edited_at TEXT, updated_at TEXT,
      parent_id TEXT, user_id TEXT, body TEXT, is_private INTEGER DEFAULT 0,
      is_deleted INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE word_filters (word TEXT, replacement TEXT);
    CREATE TABLE comment_likes (comment_id TEXT, user_id TEXT, PRIMARY KEY (comment_id, user_id));
    CREATE TABLE user_mutes (user_id TEXT, target_type TEXT, target_value TEXT);
    CREATE TABLE story_coauthors (story_id TEXT, user_id TEXT, PRIMARY KEY (story_id, user_id));
    CREATE TABLE story_categories (story_id TEXT, category_id TEXT, is_primary INTEGER DEFAULT 0);
    CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, type TEXT, title TEXT,
      body TEXT DEFAULT '', link_url TEXT DEFAULT '', is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE reviews (id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT,
      rating_score INTEGER, title TEXT DEFAULT '', body TEXT DEFAULT '',
      upvotes_count INTEGER DEFAULT 0, downvotes_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE feedback_tickets (id TEXT PRIMARY KEY, ticket_type TEXT DEFAULT 'web',
      assigned_admin_email TEXT DEFAULT '', assigned_admin_name TEXT DEFAULT '',
      category TEXT DEFAULT '', body TEXT, page_url TEXT DEFAULT '', story_id TEXT,
      story_slug TEXT, story_title TEXT, chapter_id TEXT, chapter_number INTEGER,
      chapter_title TEXT, reporter_user_id TEXT, reporter_name TEXT DEFAULT 'Độc giả',
      reporter_contact TEXT DEFAULT '', status TEXT DEFAULT 'open',
      admin_note TEXT DEFAULT '', resolved_by TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE user_prefs (user_id TEXT PRIMARY KEY, theme TEXT DEFAULT 'dark',
      font_family TEXT DEFAULT 'serif', font_size INTEGER DEFAULT 19,
      line_height REAL DEFAULT 1.85, max_width INTEGER DEFAULT 720,
      tts_rate REAL DEFAULT 1, background TEXT DEFAULT 'theme', text_align TEXT DEFAULT 'left',
      autoscroll_speed INTEGER DEFAULT 0, focus_mode INTEGER DEFAULT 0,
      reader_mode TEXT DEFAULT 'scroll', updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE reading_history (user_id TEXT, story_id TEXT, last_chapter_id TEXT,
      last_chapter_number INTEGER DEFAULT 0, scroll_percent REAL DEFAULT 0,
      paragraph_index INTEGER, paragraph_hash TEXT, paragraph_offset REAL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (user_id, story_id));
    CREATE TABLE story_kudos (story_id TEXT, user_id TEXT);
    CREATE TABLE story_view_events (story_id TEXT, view_count INTEGER DEFAULT 0, created_at TEXT);
    CREATE TABLE bookmarks (story_id TEXT, user_id TEXT);
    CREATE TABLE follows (target_type TEXT, target_id TEXT, user_id TEXT,
      notify_updates INTEGER DEFAULT 1);
    CREATE TABLE tags (id TEXT PRIMARY KEY, slug TEXT, name TEXT, usage_count INTEGER DEFAULT 0);
    CREATE TABLE story_tags (story_id TEXT, tag_id TEXT);
    CREATE TABLE audit_logs (id TEXT PRIMARY KEY, actor_email TEXT, action TEXT, target TEXT,
      details TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE reports (id TEXT PRIMARY KEY, reporter_id TEXT, target_type TEXT,
      target_id TEXT, reason TEXT, status TEXT DEFAULT 'open',
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE content_shards (shard_id INTEGER PRIMARY KEY, is_active INTEGER DEFAULT 1,
      chapter_count INTEGER DEFAULT 0, total_bytes INTEGER DEFAULT 0,
      pack_count INTEGER DEFAULT 0, pack_compressed_bytes INTEGER DEFAULT 0,
      pack_raw_bytes INTEGER DEFAULT 0, max_bytes INTEGER DEFAULT 471859200,
      updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE coin_wallets (user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE coin_ledger (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, delta INTEGER NOT NULL,
      balance_after INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL, ref TEXT NOT NULL UNIQUE,
      story_id TEXT, chapter_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE chapter_unlocks (user_id TEXT NOT NULL, chapter_id TEXT NOT NULL,
      story_id TEXT NOT NULL, price_paid INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, chapter_id));
    CREATE TABLE story_coin_config (story_id TEXT PRIMARY KEY,
      lock_from_chapter INTEGER NOT NULL DEFAULT 0, price_coins INTEGER NOT NULL DEFAULT 3,
      updated_by TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE author_revenue_ledger (id TEXT PRIMARY KEY, author_id TEXT, story_id TEXT,
      source TEXT NOT NULL, gross_vnd INTEGER NOT NULL DEFAULT 0,
      share_percent INTEGER NOT NULL DEFAULT 60, author_amount_vnd INTEGER NOT NULL DEFAULT 0,
      ref TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE coin_settings (id INTEGER PRIMARY KEY CHECK (id = 1),
      author_share_percent INTEGER NOT NULL DEFAULT 60,
      vip_pool_share_percent INTEGER NOT NULL DEFAULT 50,
      default_price_coins INTEGER NOT NULL DEFAULT 3,
      early_access_days INTEGER NOT NULL DEFAULT 3,
      early_access_from TEXT NOT NULL DEFAULT '2020-01-01 00:00:00',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO coin_settings (id, early_access_from) VALUES (1, '2020-01-01 00:00:00');
    CREATE TABLE vip_entitlements (user_id TEXT PRIMARY KEY, plan_id TEXT,
      vip_until TEXT, updated_at TEXT DEFAULT (datetime('now')));
    INSERT INTO users (id, email, username, display_name, role) VALUES
      ('author1', 'author@example.test', 'author1', 'Tác Giả', 'author'),
      ('coauthor1', 'co@example.test', 'coauthor1', 'Đồng Tác Giả', 'author'),
      ('reader1', 'reader@example.test', 'reader1', 'Độc Giả', 'reader'),
      ('vip1', 'vip@example.test', 'vip1', 'Độc Giả VIP', 'reader'),
      ('admin1', 'admin@example.test', 'admin1', 'Quản Trị', 'admin');
    INSERT INTO vip_entitlements (user_id, plan_id, vip_until)
      VALUES ('vip1', 'vip30', datetime('now', '+30 days'));
    INSERT INTO categories (id, slug, name) VALUES ('cat1', 'tien-hiep', 'Tiên Hiệp');
  `);
  sqlite.exec(read('migrations/0027_admin_moderation_audit_bulk.sql'));
  return { sqlite, db: makeD1(sqlite) };
}

const futureLocal = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);

// ---------------------------------------------------------------- D6 ------
test('D6 scheduling a published story purges R2 pack/TOC/EPUB and preserves prose privately', async () => {
  const studio = await bundle('src/lib/studio-service.ts');
  const { sqlite, db } = seedDb();
  const bucket = makeBucket();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published, epub_r2_key)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1, 'epub/s1.epub');
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, pack_shard, is_published, published_at)
      VALUES ('c1', 's1', 1, 'Mở đầu', '', 100, 1, '2026-01-01'),
             ('c2', 's1', 2, 'Tiếp', '', 100, 1, '2026-01-02');
  `);
  await seedPack(bucket, 's1', [
    { id: 'c1', n: 1, md: 'Nội dung bí mật chương một.' },
    { id: 'c2', n: 2, md: 'Nội dung bí mật chương hai.' },
  ]);
  await bucket.put('epub/s1.epub', new Uint8Array([1, 2, 3]));

  const res = await studio.saveStoryStudioMetadata(db, 's1', {
    categoryIds: ['cat1'], scheduledPublishAt: futureLocal(),
  }, { DB: db, MEDIA_BUCKET: bucket });

  assert.equal(res.scheduled, true);
  assert.equal(sqlite.prepare("SELECT is_published FROM stories WHERE id='s1'").get().is_published, 0);
  assert.equal(bucket.store.has('packs/s1/p50-0.json.gz'), false, 'public pack removed');
  assert.equal(bucket.store.has('toc/s1.json.gz'), false, 'public TOC removed');
  assert.equal(bucket.store.has('epub/s1.epub'), false, 'EPUB cache removed');
  assert.equal(sqlite.prepare("SELECT epub_r2_key FROM stories WHERE id='s1'").get().epub_r2_key, null);
  // Prose survives in the private store, chapters no longer marked packed.
  assert.equal(await gunzipText(bucket.store.get('private-chapters/s1/c1.md.gz')),
    'Nội dung bí mật chương một.');
  assert.equal(await gunzipText(bucket.store.get('private-chapters/s1/c2.md.gz')),
    'Nội dung bí mật chương hai.');
  assert.deepEqual(
    sqlite.prepare("SELECT pack_shard FROM chapters WHERE story_id='s1' ORDER BY chapter_number").all()
      .map((r) => r.pack_shard),
    [0, 0]
  );
});

test('D6 scheduling a published chapter rebuilds its pack without it and drops EPUB', async () => {
  const studio = await bundle('src/lib/studio-service.ts');
  const { sqlite, db } = seedDb();
  const bucket = makeBucket();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published, epub_r2_key)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1, 'epub/s1.epub');
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, pack_shard, is_published, published_at)
      VALUES ('c1', 's1', 1, 'Mở đầu', '', 100, 1, '2026-01-01'),
             ('c2', 's1', 2, 'Tiếp', '', 100, 1, '2026-01-02');
  `);
  await seedPack(bucket, 's1', [
    { id: 'c1', n: 1, md: 'Chương một công khai.' },
    { id: 'c2', n: 2, md: 'Chương hai sắp hẹn giờ.' },
  ]);
  await bucket.put('epub/s1.epub', new Uint8Array([1]));

  const res = await studio.scheduleChapterPublication(db, 'c2', futureLocal(), {
    DB: db, MEDIA_BUCKET: bucket,
  });

  assert.equal(res.scheduled, true);
  assert.equal(sqlite.prepare("SELECT is_published FROM chapters WHERE id='c2'").get().is_published, 0);
  const pack = JSON.parse(await gunzipText(bucket.store.get('packs/s1/p50-0.json.gz')));
  assert.deepEqual(pack.chapters.map((c) => c.id), ['c1'], 'scheduled chapter left the public pack');
  const toc = JSON.parse(await gunzipText(bucket.store.get('toc/s1.json.gz')));
  assert.deepEqual(toc.chapters.map((c) => c.n), [1], 'TOC re-synced without scheduled chapter');
  assert.ok(toc.chapters.every((c) => !('id' in c)), 'public TOC carries no chapter id (C1)');
  assert.equal(bucket.store.has('epub/s1.epub'), false);
  // Scheduled chapter prose restored (D1 or private store), not lost with the pack.
  const c2 = sqlite.prepare("SELECT content_md, pack_shard FROM chapters WHERE id='c2'").get();
  const privateMd = bucket.store.has('private-chapters/s1/c2.md.gz')
    ? await gunzipText(bucket.store.get('private-chapters/s1/c2.md.gz'))
    : '';
  assert.equal(c2.content_md || privateMd, 'Chương hai sắp hẹn giờ.');
  assert.equal(c2.pack_shard, 0);
});

test('D6 moderation hide and bulk hide of a story purge public packs', async () => {
  const adminSvc = await bundle('src/lib/admin-service.ts');
  const { sqlite, db } = seedDb();
  const bucket = makeBucket();
  const env = { DB: db, MEDIA_BUCKET: bucket };
  const admin = { id: 'admin1', email: 'admin@example.test', display_name: 'Quản Trị', role: 'admin' };
  for (const sid of ['s1', 's2']) {
    sqlite.exec(`
      INSERT INTO stories (id, slug, title, author_id, category_id, is_published, epub_r2_key)
        VALUES ('${sid}', 'truyen-${sid}', 'Truyện ${sid}', 'author1', 'cat1', 1, 'epub/${sid}.epub');
      INSERT INTO chapters (id, story_id, chapter_number, title, content_md, pack_shard, is_published, published_at)
        VALUES ('${sid}c1', '${sid}', 1, 'Mở đầu', '', 100, 1, '2026-01-01');
    `);
    await seedPack(bucket, sid, [{ id: `${sid}c1`, n: 1, md: `Bí mật ${sid}.` }]);
    await bucket.put(`epub/${sid}.epub`, new Uint8Array([1]));
  }

  const mod = await adminSvc.performModerationActions(db, admin, {
    keys: ['story:s1'], action: 'hide', reason: 'Kiểm thử rò pack',
  }, env);
  assert.equal(mod.success, 1);
  assert.equal(bucket.store.has('packs/s1/p50-0.json.gz'), false);
  assert.equal(bucket.store.has('toc/s1.json.gz'), false);
  assert.equal(bucket.store.has('epub/s1.epub'), false);
  assert.equal(await gunzipText(bucket.store.get('private-chapters/s1/s1c1.md.gz')), 'Bí mật s1.');

  const bulk = await adminSvc.bulkAdminAction(db, admin, {
    entity: 'stories', ids: ['s2'], action: 'hide', reason: 'Kiểm thử rò pack',
  }, env);
  assert.equal(bulk.success, 1);
  assert.equal(bucket.store.has('packs/s2/p50-0.json.gz'), false);
  assert.equal(bucket.store.has('toc/s2.json.gz'), false);
  assert.equal(bucket.store.has('epub/s2.epub'), false);
  assert.equal(await gunzipText(bucket.store.get('private-chapters/s2/s2c1.md.gz')), 'Bí mật s2.');
});

// --------------------------------------------------------------- B/D7 -----
function seedCommentStory(sqlite, { rating = 'G', exclusive = 1 } = {}) {
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, rating, work_type,
        is_exclusive_original, is_published)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', '${rating}', 'original',
        ${exclusive}, 1);
    INSERT INTO story_coauthors (story_id, user_id) VALUES ('s1', 'coauthor1');
    -- c1 free sample, c2 coin-locked ch12 (lock from 12), c3 password ch13, c4 VIP ch14
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, is_published, is_vip, password_hash, published_at)
      VALUES ('c1', 's1', 1, 'Một', 'Đoạn mở đầu công khai.', 1, 0, NULL, '2020-06-01'),
             ('c2', 's1', 12, 'Mười hai', 'Đoạn khóa xu bí mật.', 1, 0, NULL, '2020-06-02'),
             ('c3', 's1', 13, 'Mười ba', 'Đoạn mật khẩu bí mật.', 1, 0, 'hash', '2020-06-03'),
             ('c4', 's1', 14, 'Mười bốn', 'Đoạn VIP bí mật.', 1, 1, NULL, '2020-06-04');
    INSERT INTO story_coin_config (story_id, lock_from_chapter, price_coins)
      VALUES ('s1', 12, 3);
  `);
}

test('B/D7 listCommentsPage strips excerpts of locked chapters, keeps free/owner/unlocked', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = seedDb();
  seedCommentStory(sqlite);
  sqlite.exec(`
    INSERT INTO comments (id, story_id, chapter_id, paragraph_index, paragraph_id, paragraph_excerpt, user_id, body)
      VALUES ('m1', 's1', 'c1', 0, 'p1', 'Đoạn mở đầu công khai.', 'reader1', 'Hay'),
             ('m2', 's1', 'c2', 0, 'p2', 'Đoạn khóa xu bí mật.', 'reader1', 'Hay'),
             ('m3', 's1', 'c3', 0, 'p3', 'Đoạn mật khẩu bí mật.', 'reader1', 'Hay'),
             ('m4', 's1', NULL, NULL, NULL, '', 'reader1', 'Bình luận truyện');
  `);

  // Guest story-wide list: only the free chapter excerpt survives.
  const guest = await social.listCommentsPage(db, { storyId: 's1', pageSize: 50 });
  const byId = Object.fromEntries(guest.comments.map((c) => [c.id, c]));
  assert.equal(byId.m1.paragraph_excerpt, 'Đoạn mở đầu công khai.');
  assert.equal(byId.m2.paragraph_excerpt, '', 'coin-locked excerpt stripped');
  assert.equal(byId.m3.paragraph_excerpt, '', 'password excerpt stripped');
  assert.equal(byId.m4.body, 'Bình luận truyện', 'story-level comments unchanged');

  // Reader who unlocked c2 sees its excerpt; password chapter still stripped.
  sqlite.exec(`INSERT INTO chapter_unlocks (user_id, chapter_id, story_id, price_paid)
    VALUES ('reader1', 'c2', 's1', 3), ('reader1', 'c3', 's1', 3)`);
  const reader = await social.listCommentsPage(db, {
    storyId: 's1', viewerUserId: 'reader1', viewerRole: 'reader', pageSize: 50,
  });
  const readerById = Object.fromEntries(reader.comments.map((c) => [c.id, c]));
  assert.equal(readerById.m2.paragraph_excerpt, 'Đoạn khóa xu bí mật.');
  assert.equal(readerById.m3.paragraph_excerpt, '');
  // With the password-unlock cookie fact, the password excerpt is shown.
  const unlockedPw = await social.listCommentsPage(db, {
    storyId: 's1', viewerUserId: 'reader1', viewerRole: 'reader',
    passwordUnlockedChapterIds: ['c3'], pageSize: 50,
  });
  assert.equal(
    unlockedPw.comments.find((c) => c.id === 'm3').paragraph_excerpt,
    'Đoạn mật khẩu bí mật.'
  );

  // Owner sees everything.
  const owner = await social.listCommentsPage(db, {
    storyId: 's1', viewerUserId: 'author1', viewerRole: 'author', pageSize: 50,
  });
  assert.equal(owner.comments.find((c) => c.id === 'm2').paragraph_excerpt, 'Đoạn khóa xu bí mật.');
  assert.equal(owner.comments.find((c) => c.id === 'm3').paragraph_excerpt, 'Đoạn mật khẩu bí mật.');
});

test('B/D7 postComment rejects paragraph comments without read access', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = seedDb();
  seedCommentStory(sqlite);
  const base = { storyId: 's1', userId: 'reader1', userName: 'Độc Giả', viewerRole: 'reader' };

  await assert.rejects(
    social.postComment(db, {
      ...base, chapterId: 'c2', paragraphIndex: 0, paragraphId: 'p2',
      paragraphExcerpt: 'Đoạn khóa xu bí mật.', body: 'Đoạn này hay',
    }),
    /khóa xu/
  );
  await assert.rejects(
    social.postComment(db, {
      ...base, chapterId: 'c3', paragraphIndex: 0, body: 'Đoạn này hay',
    }),
    /mật khẩu/
  );
  // VIP chapter: a logged-in reader may read VIP chapters (mirrors chapter
  // page/TTS gate); c4 is also coin-locked, so grant the coin unlock first.
  sqlite.exec("INSERT INTO chapter_unlocks (user_id, chapter_id, story_id, price_paid) VALUES ('reader1', 'c4', 's1', 3)");
  const vipComment = await social.postComment(db, {
    ...base, chapterId: 'c4', paragraphIndex: 0, paragraphExcerpt: 'Đoạn VIP bí mật.',
    body: 'Đoạn VIP hay',
  });
  assert.equal(vipComment.paragraph_excerpt, 'Đoạn VIP bí mật.');

  // Chapter-level comment on a locked chapter is allowed but stores no excerpt,
  // even if the client forges one.
  const chapterLevel = await social.postComment(db, {
    ...base, chapterId: 'c2', paragraphExcerpt: 'Đoạn khóa xu bí mật.', body: 'Chờ mở khóa',
  });
  assert.equal(chapterLevel.paragraph_excerpt, '');
  assert.equal(
    sqlite.prepare('SELECT paragraph_excerpt FROM comments WHERE id = ?').get(chapterLevel.id)
      .paragraph_excerpt,
    ''
  );

  // Reply to a paragraph comment on a locked chapter inherits the anchor: blocked.
  sqlite.exec(`
    INSERT INTO comments (id, story_id, chapter_id, paragraph_index, paragraph_id, paragraph_excerpt, user_id, body)
      VALUES ('m2', 's1', 'c2', 0, 'p2', 'Đoạn khóa xu bí mật.', 'author1', 'Gốc');
  `);
  await assert.rejects(
    social.postComment(db, { ...base, parentId: 'm2', body: 'Trả lời lén' }),
    /khóa xu/
  );

  // Owner can paragraph-comment on their locked chapter; story-level unchanged.
  const ownerComment = await social.postComment(db, {
    storyId: 's1', userId: 'author1', userName: 'Tác Giả', viewerRole: 'author',
    chapterId: 'c2', paragraphIndex: 0, paragraphExcerpt: 'Đoạn khóa xu bí mật.',
    body: 'Tác giả ghi chú',
  });
  assert.equal(ownerComment.paragraph_excerpt, 'Đoạn khóa xu bí mật.');
  const storyLevel = await social.postComment(db, { ...base, body: 'Truyện hay' });
  assert.equal(storyLevel.chapter_id, null);
});

test('B/D7 age gate and VIP-early access also block paragraph excerpts/comments', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = seedDb();
  seedCommentStory(sqlite, { rating: 'M', exclusive: 1 });
  // Fresh chapter inside the 3-day VIP early-access window, not coin-locked
  // by config alone for a free story check: use chapter 15 published now.
  sqlite.exec(`
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, is_published, published_at)
      VALUES ('c5', 's1', 15, 'Mười lăm', 'Đoạn đọc sớm bí mật.', 1, datetime('now'));
    UPDATE story_coin_config SET lock_from_chapter = 0 WHERE story_id = 's1';
    INSERT INTO comments (id, story_id, chapter_id, paragraph_index, paragraph_excerpt, user_id, body)
      VALUES ('m5', 's1', 'c5', 0, 'Đoạn đọc sớm bí mật.', 'author1', 'Gốc');
  `);
  const base = { storyId: 's1', userId: 'reader1', userName: 'Độc Giả', viewerRole: 'reader' };

  // No age confirmation: blocked even before early-access is considered.
  await assert.rejects(
    social.postComment(db, { ...base, chapterId: 'c5', paragraphIndex: 0, body: 'Hay' }),
    /độ tuổi/
  );
  // Age confirmed but not VIP: early-access blocks.
  await assert.rejects(
    social.postComment(db, {
      ...base, chapterId: 'c5', paragraphIndex: 0, body: 'Hay', ageConfirmed: true,
    }),
    /đọc sớm VIP/
  );
  // VIP + age confirmed: allowed.
  const vip = await social.postComment(db, {
    storyId: 's1', userId: 'vip1', userName: 'Độc Giả VIP', viewerRole: 'reader',
    chapterId: 'c5', paragraphIndex: 0, paragraphExcerpt: 'Đoạn đọc sớm bí mật.',
    body: 'Đọc sớm hay', ageConfirmed: true,
  });
  assert.equal(vip.paragraph_excerpt, 'Đoạn đọc sớm bí mật.');

  const guestList = await social.listCommentsPage(db, {
    storyId: 's1', chapterId: 'c5', paragraphIndex: 0, pageSize: 50,
  });
  assert.equal(guestList.comments.find((c) => c.id === 'm5').paragraph_excerpt, '');
});

// ---------------------------------------------------------------- D9 ------
test('D9 unlock-coin route: owner/co-author/admin free, hidden story blocked, reader charged once', async () => {
  const api = await bundle('src/routes/api.ts');
  const { Hono } = await import('hono');
  const { sqlite, db } = seedDb();
  seedCommentStory(sqlite);
  sqlite.exec(`
    INSERT INTO coin_wallets (user_id, balance) VALUES
      ('author1', 100), ('coauthor1', 100), ('admin1', 100), ('reader1', 100);
  `);
  let currentUser = null;
  const app = new Hono();
  app.use('*', async (c, next) => { c.set('user', currentUser); await next(); });
  app.route('/api', api.apiRoutes);
  const env = { DB: db, SESSION_SECRET: 'test-secret' };
  const unlock = async (user, chapterId) => {
    currentUser = user;
    const res = await app.request(
      `http://localhost/api/chapters/${chapterId}/unlock-coin`,
      { method: 'POST', headers: { origin: 'http://localhost' } },
      env
    );
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const balance = (uid) =>
    sqlite.prepare('SELECT balance FROM coin_wallets WHERE user_id = ?').get(uid).balance;
  const revenueCount = () =>
    sqlite.prepare('SELECT COUNT(*) AS cnt FROM author_revenue_ledger').get().cnt;

  for (const user of [
    { id: 'author1', email: 'author@example.test', display_name: 'Tác Giả', role: 'author' },
    { id: 'coauthor1', email: 'co@example.test', display_name: 'Đồng Tác Giả', role: 'author' },
    { id: 'admin1', email: 'admin@example.test', display_name: 'Quản Trị', role: 'admin' },
  ]) {
    const res = await unlock(user, 'c2');
    assert.equal(res.status, 200, user.id);
    assert.equal(res.body.alreadyUnlocked, true, user.id);
    assert.equal(res.body.pricePaid, 0, user.id);
    assert.equal(balance(user.id), 100, `${user.id} not debited`);
  }
  assert.equal(revenueCount(), 0, 'no self-unlock revenue');
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS cnt FROM chapter_unlocks').get().cnt, 0,
    'no unlock rows for owner/co-author/admin'
  );

  // Reader unlock still works and charges exactly the configured price.
  const reader = { id: 'reader1', email: 'reader@example.test', display_name: 'Độc Giả', role: 'reader' };
  const paid = await unlock(reader, 'c2');
  assert.equal(paid.status, 200);
  assert.equal(paid.body.alreadyUnlocked, false);
  assert.equal(paid.body.pricePaid, 3);
  assert.equal(balance('reader1'), 97);
  assert.equal(revenueCount(), 1);

  // Hidden story: reader cannot unlock another locked chapter.
  sqlite.exec("UPDATE stories SET is_published = 0 WHERE id = 's1'");
  const hidden = await unlock(reader, 'c3');
  assert.equal(hidden.status, 404);
  assert.equal(balance('reader1'), 97, 'hidden unlock did not debit');

  // Moderated chapter on a visible story: blocked too.
  sqlite.exec(`
    UPDATE stories SET is_published = 1 WHERE id = 's1';
    UPDATE chapters SET moderation_status = 'hidden' WHERE id = 'c3';
  `);
  const moderated = await unlock(reader, 'c3');
  assert.equal(moderated.status, 404);
  assert.equal(balance('reader1'), 97);
});
