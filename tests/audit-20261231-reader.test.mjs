// Regression tests for the 2026-12-31 reader/TTS audit (Dot B):
//  B17 review eligibility counts only real chapter_reads; no self-review;
//      review route rate-limited; editing a review does not re-notify.
//  B18 search filters run in SQL before the top-80 cut; category matches
//      story_categories; browse/listOriginal use the public-visibility rule.
//  B19 TOC free/locked knows coin lock + VIP early access; totalChapters
//      is counted directly, not from the denormalized chapter_count.
//  B20 trollbox disabled in settings rejects posting.
//  B21 like/follow/bookmark/kudos toggles are conditional (changes = 1).
//  B22 comment anchor/private/mute filters run in SQL before LIMIT.
//  B25 long-chapter TTS caps raised, long tokens hard-split, Range
//      requests are not rate-limited like a fresh meta, prepare de-duped.
//  P3  prefs partial-merge, "false" booleans, listening position does not
//      reset reading progress, pack ETag carries a content hash and a
//      pack of only-free chapters is not 403'd by an unpublished lock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bundle as bundleEntry } from './helpers.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bundleCache = new Map();
function bundle(entry) {
  if (!bundleCache.has(entry)) bundleCache.set(entry, bundleEntry(entry, 'omninovel-reader-'));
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

function baseDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT,
      role TEXT DEFAULT 'reader', is_banned INTEGER DEFAULT 0);
    CREATE TABLE pseuds (id TEXT PRIMARY KEY, user_id TEXT, name TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, slug TEXT, name TEXT);
    CREATE TABLE story_categories (story_id TEXT, category_id TEXT,
      is_primary INTEGER DEFAULT 0, PRIMARY KEY(story_id, category_id));
    CREATE TABLE tags (id TEXT PRIMARY KEY, slug TEXT, name TEXT);
    CREATE TABLE story_tags (story_id TEXT, tag_id TEXT, PRIMARY KEY(story_id, tag_id));
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, summary TEXT DEFAULT '',
      author_id TEXT, pseud_id TEXT, category_id TEXT, rating TEXT DEFAULT 'G',
      status TEXT DEFAULT 'ongoing', work_type TEXT DEFAULT 'original',
      is_exclusive_original INTEGER DEFAULT 0, original_author TEXT DEFAULT '',
      audience TEXT DEFAULT 'male', is_published INTEGER DEFAULT 1,
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT,
      scheduled_publish_at TEXT, cover_url TEXT DEFAULT '',
      chapter_count INTEGER DEFAULT 0, views INTEGER DEFAULT 0,
      rating_avg REAL DEFAULT 0, kudos_count INTEGER DEFAULT 0,
      bookmarks_count INTEGER DEFAULT 0, follows_count INTEGER DEFAULT 0,
      comments_count INTEGER DEFAULT 0, last_chapter_at TEXT DEFAULT '2026-01-01',
      created_at TEXT DEFAULT '2026-01-01', updated_at TEXT DEFAULT '2026-01-01'
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER, title TEXT DEFAULT '',
      slug TEXT DEFAULT '', content_md TEXT DEFAULT '', content_r2_key TEXT,
      content_shard INTEGER DEFAULT 0, pack_shard INTEGER DEFAULT 0,
      author_note_top TEXT DEFAULT '', author_note_bottom TEXT DEFAULT '',
      word_count INTEGER DEFAULT 0, is_published INTEGER DEFAULT 1,
      is_vip INTEGER DEFAULT 0, password_hash TEXT, views INTEGER DEFAULT 0,
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT,
      scheduled_publish_at TEXT, published_at TEXT DEFAULT '2026-01-01 00:00:00',
      created_at TEXT DEFAULT '2026-01-01', updated_at TEXT DEFAULT '2026-01-01'
    );
    CREATE TABLE reviews (
      id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT, rating_score INTEGER,
      title TEXT DEFAULT '', body TEXT DEFAULT '', is_spoiler INTEGER DEFAULT 0,
      chapters_read_at_review INTEGER DEFAULT 0, progress_percent REAL DEFAULT 0,
      upvotes_count INTEGER DEFAULT 0, downvotes_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT,
      UNIQUE(story_id, user_id)
    );
    CREATE TABLE chapter_reads (id TEXT PRIMARY KEY, user_id TEXT, story_id TEXT, chapter_id TEXT);
    CREATE TABLE story_coauthors (story_id TEXT, user_id TEXT, PRIMARY KEY(story_id, user_id));
    CREATE TABLE reading_history (
      user_id TEXT, story_id TEXT, last_chapter_id TEXT,
      last_chapter_number INTEGER NOT NULL DEFAULT 1, scroll_percent REAL DEFAULT 0,
      paragraph_index INTEGER, paragraph_hash TEXT, paragraph_offset REAL DEFAULT 0,
      listening_chapter_id TEXT, listening_chapter_number INTEGER,
      listening_paragraph_index INTEGER, listening_paragraph_id TEXT,
      listening_updated_at TEXT, updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY(user_id, story_id)
    );
    CREATE TABLE comments (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_id TEXT, paragraph_index INTEGER,
      paragraph_id TEXT, paragraph_excerpt TEXT DEFAULT '', parent_id TEXT,
      user_id TEXT, body TEXT, is_private INTEGER DEFAULT 0, is_spoiler INTEGER DEFAULT 0,
      is_deleted INTEGER DEFAULT 0, moderation_status TEXT DEFAULT 'visible',
      likes_count INTEGER DEFAULT 0, edited_at TEXT, updated_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE comment_likes (comment_id TEXT, user_id TEXT, PRIMARY KEY(comment_id, user_id));
    CREATE TABLE collections (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, owner_id TEXT,
      is_public INTEGER DEFAULT 1, likes_count INTEGER DEFAULT 0, is_featured INTEGER DEFAULT 0
    );
    CREATE TABLE collection_likes (collection_id TEXT, user_id TEXT, PRIMARY KEY(collection_id, user_id));
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY, user_id TEXT, type TEXT, title TEXT, body TEXT DEFAULT '',
      link_url TEXT DEFAULT '', is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE user_settings (user_id TEXT PRIMARY KEY, notify_comments INTEGER DEFAULT 1,
      notify_replies INTEGER DEFAULT 1, notify_likes INTEGER DEFAULT 1);
    CREATE TABLE user_mutes (user_id TEXT, target_type TEXT, target_value TEXT);
    CREATE TABLE vip_entitlements (user_id TEXT PRIMARY KEY, plan_id TEXT, vip_until TEXT, updated_at TEXT);
    CREATE TABLE word_filters (id TEXT PRIMARY KEY, word TEXT, replacement TEXT);
    CREATE TABLE user_prefs (
      user_id TEXT PRIMARY KEY, theme TEXT DEFAULT 'dark', font_family TEXT DEFAULT 'serif',
      font_size INTEGER DEFAULT 19, line_height REAL DEFAULT 1.85, max_width INTEGER DEFAULT 720,
      reader_bg TEXT DEFAULT 'theme', reader_align TEXT DEFAULT 'left',
      autoscroll_speed INTEGER DEFAULT 0, focus_mode INTEGER DEFAULT 0,
      reader_mode TEXT DEFAULT 'scroll', tts_rate REAL DEFAULT 1,
      tts_voice TEXT DEFAULT 'online-vi', tts_pitch REAL DEFAULT 1,
      tts_volume REAL DEFAULT 1, tts_continue_next INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE story_coin_config (story_id TEXT PRIMARY KEY, lock_from_chapter INTEGER, price_coins INTEGER);
    CREATE TABLE coin_settings (id INTEGER PRIMARY KEY, early_access_days INTEGER, early_access_from TEXT);
    INSERT INTO users (id, username, display_name) VALUES
      ('author1','author1','Tác Giả'), ('reader1','reader1','Độc Giả'),
      ('coauthor1','coauthor1','Đồng Tác Giả'), ('muted1','muted1','Người Bị Tắt');
  `);
  return { sqlite, db: makeD1(sqlite) };
}

test('B17 eligibility ignores self-declared progress, blocks self-review, edit does not re-notify', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = baseDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id) VALUES ('s1','s1','Truyện Một','author1');
    INSERT INTO story_coauthors (story_id, user_id) VALUES ('s1','coauthor1');
    INSERT INTO reading_history (user_id, story_id, last_chapter_id, last_chapter_number, scroll_percent)
      VALUES ('reader1','s1','c10',10,100);
  `);
  for (let i = 1; i <= 10; i++) {
    sqlite.prepare("INSERT INTO chapters (id, story_id, chapter_number) VALUES (?, 's1', ?)").run(`c${i}`, i);
  }
  // Self-declared last_chapter_number = 10 with zero real reads: not eligible.
  let eligibility = await social.getReviewEligibility(db, 's1', 'reader1');
  assert.equal(eligibility.chaptersRead, 0);
  assert.equal(eligibility.eligible, false);

  sqlite.exec(`
    INSERT INTO chapter_reads (id, user_id, story_id, chapter_id) VALUES
      ('r1','reader1','s1','c1'), ('r2','reader1','s1','c2');
  `);
  eligibility = await social.getReviewEligibility(db, 's1', 'reader1');
  assert.equal(eligibility.chaptersRead, 2);
  assert.equal(eligibility.eligible, true);

  // Author and co-author can never review their own story.
  for (const userId of ['author1', 'coauthor1']) {
    const own = await social.getReviewEligibility(db, 's1', userId);
    assert.equal(own.isOwnStory, true, userId);
    assert.equal(own.eligible, false, userId);
    await assert.rejects(
      social.upsertStoryReview(db, {
        storyId: 's1', userId, userName: 'X', ratingScore: 5, body: 'Truyện của mình rất hay',
      }),
      /tự đánh giá truyện của mình/
    );
  }

  await social.upsertStoryReview(db, {
    storyId: 's1', userId: 'reader1', userName: 'Độc Giả', ratingScore: 5,
    body: 'Truyện hay, nhịp nhanh và nhân vật rõ nét.',
  });
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS c FROM notifications WHERE type='new_review'").get().c, 1
  );
  // Editing the same review must not spam another notification.
  await social.upsertStoryReview(db, {
    storyId: 's1', userId: 'reader1', userName: 'Độc Giả', ratingScore: 4,
    body: 'Sửa lại: vẫn hay nhưng đoạn giữa hơi chậm.',
  });
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS c FROM notifications WHERE type='new_review'").get().c, 1
  );
});

test('B17/B21/P3 route guards are wired in api.ts and social-api.ts', () => {
  const api = read('src/routes/api.ts');
  const progress = api.slice(api.indexOf("apiRoutes.post('/reader/progress'"));
  assert.match(progress.slice(0, 4000), /evaluateChapterAccess/);
  assert.match(progress.slice(0, 4000), /Chương đang khóa xu/);
  // Toggles: conditional insert + counter only on changes = 1.
  for (const table of ['story_kudos', 'follows', 'bookmarks']) {
    assert.match(api, new RegExp(`INSERT OR IGNORE INTO ${table}`), table);
  }
  assert.match(api, /Number\(removed\.meta\?\.changes \|\| 0\) === 1/);
  assert.match(api, /Number\(inserted\.meta\?\.changes \|\| 0\) === 1/);
  // B25: Range requests skip the chapter-TTS rate limit.
  const audio = api.slice(api.indexOf("apiRoutes.get('/tts/chapter/:slug/:num/audio'"));
  assert.match(audio.slice(0, 1200), /if \(!c\.req\.header\('range'\)\)/);
  // P3 pack: ETag carries a content hash; only published locked chapters 403.
  assert.match(api, /packHash/);
  assert.match(api, /const lockedInPack/);
  assert.doesNotMatch(api, /coinLockedInPack/);

  const socialApi = read('src/routes/social-api.ts');
  assert.match(socialApi, /scope: 'story_review'/);
  assert.match(socialApi, /INSERT OR IGNORE INTO bookmarks/);
});

test('B18 search filters apply before top-80, category via story_categories, public rule everywhere', async () => {
  const novel = await bundle('src/lib/novel-service.ts');
  const monetization = await bundle('src/lib/monetization-service.ts');
  const { sqlite, db } = baseDb();
  sqlite.exec(`
    INSERT INTO categories (id, slug, name) VALUES
      ('cat-a','tien-hiep','Tiên Hiệp'), ('cat-b','huyen-huyen','Huyền Huyễn');
  `);
  // 90 high-view translated stories match the keyword but fail the filters.
  for (let i = 0; i < 90; i++) {
    sqlite.prepare(
      `INSERT INTO stories (id, slug, title, author_id, category_id, work_type, audience, views)
       VALUES (?, ?, 'Kiếm Thánh Truyện', 'author1', 'cat-a', 'translated', 'male', ?)`
    ).run(`t${i}`, `kiem-thanh-${i}`, 10000 - i);
  }
  // The one story that passes lives in the category only via story_categories.
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, work_type, audience, views)
      VALUES ('target','kiem-thanh-goc','Kiếm Thánh Gốc','author1','cat-a','original','female',1);
    INSERT INTO story_categories (story_id, category_id, is_primary) VALUES ('target','cat-b',0);
    INSERT INTO stories (id, slug, title, author_id, work_type, moderation_status)
      VALUES ('hidden1','an','Truyện Ẩn','author1','original','hidden');
    INSERT INTO stories (id, slug, title, author_id, work_type, deleted_at)
      VALUES ('deleted1','xoa','Truyện Xóa','author1','original',datetime('now'));
    INSERT INTO stories (id, slug, title, author_id, work_type, scheduled_publish_at)
      VALUES ('sched1','hen','Truyện Hẹn','author1','original',datetime('now','+2 days'));
    INSERT INTO stories (id, slug, title, author_id, work_type, rating)
      VALUES ('adult1','nguoi-lon','Truyện M','author1','original','M');
  `);
  const found = await novel.browseStories(db, {
    q: 'kiem thanh', category: 'huyen-huyen', workType: 'original', audience: 'female', limit: 24,
  });
  assert.deepEqual(found.map((s) => s.id), ['target']);

  const paginated = await novel.browseStoriesPaginated(db, { category: 'huyen-huyen', limit: 24 });
  assert.deepEqual(paginated.stories.map((s) => s.id), ['target']);

  // Public rule: hidden/deleted/scheduled never list; M rating still lists
  // in the catalog (age policy for catalog display not yet decided).
  const originals = await monetization.listOriginalStories(db, { limit: 60 });
  const originalIds = originals.stories.map((s) => s.id);
  assert.ok(!originalIds.includes('hidden1'));
  assert.ok(!originalIds.includes('deleted1'));
  assert.ok(!originalIds.includes('sched1'));
  assert.ok(originalIds.includes('adult1'));
  assert.ok(originalIds.includes('target'));
});

test('B19 TOC free/locked knows coin + early, totalChapters counted directly', async () => {
  const novel = await bundle('src/lib/novel-service.ts');
  const { sqlite, db } = baseDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, work_type, is_exclusive_original, chapter_count)
      VALUES ('s1','s1','Truyện Gốc','author1','original',1,999);
    INSERT INTO story_coin_config (story_id, lock_from_chapter, price_coins) VALUES ('s1',3,3);
    INSERT INTO coin_settings (id, early_access_days, early_access_from)
      VALUES (1,3,'2020-01-01 00:00:00');
    INSERT INTO chapters (id, story_id, chapter_number, published_at)
      VALUES ('c1','s1',1,'2020-06-01 00:00:00');
    INSERT INTO chapters (id, story_id, chapter_number, published_at)
      VALUES ('c2','s1',2,datetime('now'));
    INSERT INTO chapters (id, story_id, chapter_number, published_at)
      VALUES ('c3','s1',3,'2020-06-01 00:00:00');
    INSERT INTO chapters (id, story_id, chapter_number, is_vip, published_at)
      VALUES ('c4','s1',4,1,'2020-06-01 00:00:00');
    INSERT INTO chapters (id, story_id, chapter_number, password_hash, published_at)
      VALUES ('c5','s1',5,'hash','2020-06-01 00:00:00');
    INSERT INTO chapters (id, story_id, chapter_number, published_at)
      VALUES ('c6','s1',6,'2020-06-01 00:00:00');
  `);
  // Chapter 6 is past lock_from=3, so it is coin-locked too; free = c1 only.
  // (c2 is early-access, c3/c6 coin, c4 vip, c5 password.)
  const free = await novel.getStoryChaptersPage(db, 's1', { access: 'free', knownPublishedCount: 999 });
  assert.deepEqual(free.chapters.map((c) => c.chapter_number), [1]);
  assert.equal(free.totalChapters, 6);
  const locked = await novel.getStoryChaptersPage(db, 's1', { access: 'locked' });
  assert.deepEqual(locked.chapters.map((c) => c.chapter_number), [2, 3, 4, 5, 6]);
  const vip = await novel.getStoryChaptersPage(db, 's1', { access: 'vip' });
  assert.deepEqual(vip.chapters.map((c) => c.chapter_number), [2, 4]);

  const neighbors = await novel.getStoryChapterWithNeighbors(db, 's1', 3, false, 999);
  assert.equal(neighbors.totalChapters, 6);
});

test('B20 trollbox disabled rejects posting, enabled still posts', async () => {
  const trollbox = await bundle('src/lib/trollbox-service.ts');
  const { sqlite, db } = baseDb();
  sqlite.exec(`
    CREATE TABLE trollbox_messages (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, user_id TEXT,
      author_name TEXT, author_role TEXT DEFAULT 'reader', body TEXT,
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE trollbox_settings (
      id INTEGER PRIMARY KEY, enabled INTEGER DEFAULT 1,
      transport_mode TEXT DEFAULT 'auto', do_online_threshold INTEGER DEFAULT 15,
      updated_at TEXT DEFAULT (datetime('now')));
    INSERT INTO trollbox_settings (id, enabled) VALUES (1, 0);
  `);
  const env = { DB: db };
  const user = { id: 'reader1', display_name: 'Độc Giả', role: 'reader' };
  await assert.rejects(trollbox.postTrollBoxMessage(env, user, 'xin chào'), /đang tạm tắt/);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM trollbox_messages').get().c, 0);
  sqlite.exec('UPDATE trollbox_settings SET enabled = 1 WHERE id = 1');
  const created = await trollbox.postTrollBoxMessage(env, user, 'xin chào');
  assert.equal(created.body, 'xin chào');
});

test('B21 comment/collection like double-click cannot drift counters', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = baseDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id) VALUES ('s1','s1','Truyện','author1');
    INSERT INTO comments (id, story_id, user_id, body) VALUES ('cmt1','s1','author1','hay');
    INSERT INTO collections (id, slug, title, owner_id) VALUES ('col1','col1','Bộ','author1');
  `);
  // Two concurrent likes from the same user: one row, counter 1.
  const [a, b] = await Promise.all([
    social.toggleCommentLike(db, { commentId: 'cmt1', userId: 'reader1', userName: 'Độc Giả' }),
    social.toggleCommentLike(db, { commentId: 'cmt1', userId: 'reader1', userName: 'Độc Giả' }),
  ]);
  assert.equal(a.liked, true);
  assert.equal(b.liked, true);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM comment_likes').get().c, 1);
  assert.equal(sqlite.prepare("SELECT likes_count FROM comments WHERE id='cmt1'").get().likes_count, 1);
  // Unlike returns to zero.
  const off = await social.toggleCommentLike(db, { commentId: 'cmt1', userId: 'reader1', userName: 'Độc Giả' });
  assert.equal(off.liked, false);
  assert.equal(off.likesCount, 0);

  const [x, y] = await Promise.all([
    social.toggleCollectionLike(db, { collectionId: 'col1', userId: 'reader1', userName: 'Độc Giả' }),
    social.toggleCollectionLike(db, { collectionId: 'col1', userId: 'reader1', userName: 'Độc Giả' }),
  ]);
  assert.equal(x.active, true);
  assert.equal(y.active, true);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM collection_likes').get().c, 1);
  assert.equal(sqlite.prepare("SELECT likes_count FROM collections WHERE id='col1'").get().likes_count, 1);
});

test('B22 paragraph anchor/private/mute filters run in SQL before LIMIT', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = baseDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id) VALUES ('s1','s1','Truyện','author1');
    INSERT INTO chapters (id, story_id, chapter_number) VALUES ('ch1','s1',1);
    INSERT INTO user_mutes (user_id, target_type, target_value) VALUES ('reader1','user','muted1');
  `);
  // 1005 high-like comments on another paragraph would fill the old
  // LIMIT 1000 scan and push the target comment out.
  const insert = sqlite.prepare(
    `INSERT INTO comments (id, story_id, chapter_id, paragraph_index, paragraph_id,
       paragraph_excerpt, user_id, body, likes_count)
     VALUES (?, 's1', 'ch1', 99, 'other-anchor', 'đoạn khác hẳn', 'author1', 'x', 100)`
  );
  for (let i = 0; i < 1005; i++) insert.run(`noise${i}`);
  sqlite.exec(`
    INSERT INTO comments (id, story_id, chapter_id, paragraph_index, paragraph_id,
      paragraph_excerpt, user_id, body, likes_count)
      VALUES ('target','s1','ch1',3,'hashabc-3','kiếm quang lóe lên','reader1','đoạn này hay',0);
    INSERT INTO comments (id, story_id, chapter_id, paragraph_index, paragraph_id,
      paragraph_excerpt, user_id, body, likes_count, is_private)
      VALUES ('priv','s1','ch1',3,'hashabc-3','kiếm quang lóe lên','author1','riêng tư',50,1);
  `);
  const paragraphs = [
    { index: 3, id: 'hashabc-3', hash: 'hashabc', text: 'Kiếm quang lóe lên giữa đêm dài tĩnh lặng', excerpt: 'Kiếm quang lóe lên', kind: 'paragraph' },
  ];
  const page = await social.listCommentsPage(db, {
    storyId: 's1', chapterId: 'ch1', paragraphIndex: 3, paragraphId: 'hashabc-3',
    currentParagraphs: paragraphs, viewerUserId: 'reader1', storyAuthorId: 'author1',
    page: 1, pageSize: 20,
  });
  assert.deepEqual(page.comments.map((c) => c.id), ['target']);

  // Replies: private and muted replies are filtered before LIMIT too.
  sqlite.exec(`
    INSERT INTO comments (id, story_id, user_id, body) VALUES ('top','s1','author1','gốc');
    INSERT INTO comments (id, story_id, parent_id, user_id, body)
      VALUES ('rep-ok','s1','top','reader1','trả lời');
    INSERT INTO comments (id, story_id, parent_id, user_id, body, is_private)
      VALUES ('rep-priv','s1','top','author1','riêng',1);
    INSERT INTO comments (id, story_id, parent_id, user_id, body)
      VALUES ('rep-muted','s1','top','muted1','bị tắt tiếng');
  `);
  const storyPage = await social.listCommentsPage(db, {
    storyId: 's1', storyOnly: true, viewerUserId: 'reader1', storyAuthorId: 'author1',
    page: 1, pageSize: 20,
  });
  const ids = storyPage.comments.map((c) => c.id);
  assert.ok(ids.includes('top') && ids.includes('rep-ok'));
  assert.ok(!ids.includes('rep-priv'));
  assert.ok(!ids.includes('rep-muted'));
});

test('B25 TTS caps raised, long tokens hard-split, prepare de-duplicated + R2 cache first', async () => {
  const tts = await bundle('src/lib/tts-chapter-service.ts');
  assert.ok(tts.TTS_CHAPTER_MAX_CHARS > 24000);
  assert.ok(tts.TTS_CHAPTER_MAX_SEGMENTS > 220);

  const longWord = 'a'.repeat(500);
  for (const chunk of tts.splitVietnameseChunks(`Mở đầu ${longWord} kết thúc.`)) {
    assert.ok(chunk.length <= 175, `chunk ${chunk.length}`);
  }

  // A >24k-char chapter now prepares instead of losing background audio.
  const sentence = 'Kiếm quang lóe lên giữa đêm dài, hắn bước đi không ngoái đầu lại. ';
  const contentMd = Array.from({ length: 50 }, () => sentence.repeat(8).trim()).join('\n\n');
  assert.ok(contentMd.length > 24000);

  const store = new Map();
  const bucket = {
    async head(key) { return store.has(key) ? { key } : null; },
    async get(key) {
      const value = store.get(key);
      if (!value) return null;
      return {
        async text() { return typeof value === 'string' ? value : new TextDecoder().decode(value); },
        async arrayBuffer() {
          const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      };
    },
    async put(key, value) { store.set(key, value); return {}; },
    async delete(key) { store.delete(key); },
  };
  let upstreamCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    upstreamCalls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return {
      ok: true,
      status: 200,
      async arrayBuffer() { return new Uint8Array(200).buffer; },
    };
  };
  try {
    const env = { MEDIA_BUCKET: bucket };
    const [first, second] = await Promise.all([
      tts.ensureChapterTtsAudio(env, 's1', 'ch1', 'Chương 1', contentMd),
      tts.ensureChapterTtsAudio(env, 's1', 'ch1', 'Chương 1', contentMd),
    ]);
    assert.equal(first.key, second.key);
    assert.ok(first.timings.length > 0);
    // One prepare only: upstream calls equal the segment count once.
    assert.equal(upstreamCalls, first.timings.length);
    // Next call is served from the R2 cache with no upstream synthesis.
    const cached = await tts.ensureChapterTtsAudio(env, 's1', 'ch1', 'Chương 1', contentMd);
    assert.equal(cached.cached, true);
    assert.equal(upstreamCalls, first.timings.length);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('P3 prefs partial-merge, "false" booleans, listening keeps reading progress', async () => {
  const reader = await bundle('src/lib/reader-service.ts');
  const { sqlite, db } = baseDb();

  assert.equal(reader.normalizeTtsPreferences({ continueNext: 'false' }).continueNext, false);
  assert.equal(reader.normalizeTtsPreferences({ tts_continue_next: '0' }).continueNext, false);
  assert.equal(reader.normalizeTtsPreferences({}).continueNext, true);
  assert.equal(reader.normalizeReaderPreferences({ focusMode: 'false' }).focusMode, false);
  assert.equal(reader.normalizeReaderPreferences({ focusMode: 'true' }).focusMode, true);

  const full = await reader.saveReaderPreferences(db, 'reader1', {
    font: reader.READER_FONTS[2], size: 21, lineHeight: 2, width: 800,
    background: 'sepia', align: 'justify', autoscrollSpeed: 30, focusMode: true, mode: 'paged',
  });
  assert.equal(full.size, 21);
  const partial = await reader.saveReaderPreferences(db, 'reader1', { size: 17 });
  assert.equal(partial.size, 17);
  assert.equal(partial.font, reader.READER_FONTS[2]);
  assert.equal(partial.background, 'sepia');
  assert.equal(partial.focusMode, true);
  assert.equal(partial.mode, 'paged');

  await reader.saveTtsPreferences(db, 'reader1', {
    voice: 'voice-x', rate: 1.4, pitch: 1.2, volume: 0.8, continueNext: false,
  });
  const ttsPartial = await reader.saveTtsPreferences(db, 'reader1', { rate: 1.1 });
  assert.equal(ttsPartial.rate, 1.1);
  assert.equal(ttsPartial.voice, 'voice-x');
  assert.equal(ttsPartial.continueNext, false);
  const ttsStringFalse = await reader.saveTtsPreferences(db, 'reader1', { continueNext: 'false' });
  assert.equal(ttsStringFalse.continueNext, false);

  for (const chunk of reader.splitTtsText(`Đầu ${'b'.repeat(400)} cuối.`)) {
    assert.ok(chunk.length <= 175, `chunk ${chunk.length}`);
  }

  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id) VALUES ('s1','s1','Truyện','author1');
    INSERT INTO chapters (id, story_id, chapter_number) VALUES ('c5','s1',5), ('c7','s1',7);
    INSERT INTO reading_history (user_id, story_id, last_chapter_id, last_chapter_number, scroll_percent)
      VALUES ('reader1','s1','c5',5,80);
  `);
  await reader.saveListeningPosition(db, 'reader1', {
    storyId: 's1', chapterId: 'c7', chapterNumber: 7, paragraphIndex: 12, paragraphId: 'hash-12',
  });
  let row = sqlite.prepare(
    "SELECT last_chapter_id, last_chapter_number, scroll_percent, listening_chapter_number FROM reading_history WHERE user_id='reader1'"
  ).get();
  assert.equal(row.last_chapter_id, 'c5');
  assert.equal(row.last_chapter_number, 5);
  assert.equal(row.scroll_percent, 80);
  assert.equal(row.listening_chapter_number, 7);

  // First-ever row from listening only: no fabricated reading progress.
  await reader.saveListeningPosition(db, 'author1', {
    storyId: 's1', chapterId: 'c7', chapterNumber: 7, paragraphIndex: 3, paragraphId: null,
  });
  row = sqlite.prepare(
    "SELECT last_chapter_id, listening_chapter_number FROM reading_history WHERE user_id='author1'"
  ).get();
  assert.equal(row.last_chapter_id, null);
  assert.equal(row.listening_chapter_number, 7);
});
