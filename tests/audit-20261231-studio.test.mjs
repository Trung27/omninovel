// Audit 2026-12-31, Đợt C (studio/admin/import): C13 schedule validation,
// C15 import replace/publish/purge/owner/rollback, C26 moderation queue +
// audit SQL filtering, D28 payout paidDate, D29 published_at parsing.
// Real SQLite behind a D1 adapter, fake R2 bucket for packs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { bundle as bundleEntry } from './helpers.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const bundleCache = new Map();
function bundle(entry) {
  if (!bundleCache.has(entry)) bundleCache.set(entry, bundleEntry(entry, 'omninovel-dotc-'));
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
        return { success: true, meta: { changes: Number(info.changes || 0) } };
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
    v: 1, sid: storyId, pIdx: 0, start: 1, end: 50,
    chapters: chapters.map((ch) => ({
      id: ch.id, n: ch.n, title: ch.title || '', slug: '', words: 10, views: 0,
      noteTop: '', noteBottom: '', md: ch.md, html: '',
    })),
  };
  await bucket.put(`packs/${storyId}/p50-0.json.gz`, await gzipText(JSON.stringify(payload)));
  await bucket.put(`toc/${storyId}.json.gz`, await gzipText(JSON.stringify({ v: 1, sid: storyId })));
}

async function readPack(bucket, storyId) {
  const bytes = bucket.store.get(`packs/${storyId}/p50-0.json.gz`);
  if (!bytes) return null;
  return JSON.parse(await gunzipText(bytes));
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
      is_default INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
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
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT,
      scheduled_publish_at TEXT, main_characters TEXT DEFAULT '',
      seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '', cover_crop_json TEXT DEFAULT '',
      last_chapter_at TEXT, created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER, title TEXT, slug TEXT DEFAULT '',
      content_md TEXT DEFAULT '', content_r2_key TEXT, content_shard INTEGER DEFAULT 0,
      pack_shard INTEGER DEFAULT 0, author_note_top TEXT DEFAULT '', author_note_bottom TEXT DEFAULT '',
      word_count INTEGER DEFAULT 10, is_published INTEGER DEFAULT 1, is_vip INTEGER DEFAULT 0,
      password_hash TEXT, views INTEGER DEFAULT 0, published_at TEXT,
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT, scheduled_publish_at TEXT,
      content_hash TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(story_id, chapter_number)
    );
    CREATE TABLE comments (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_id TEXT, paragraph_index INTEGER,
      paragraph_id TEXT, parent_id TEXT, user_id TEXT, body TEXT,
      is_private INTEGER DEFAULT 0, is_deleted INTEGER DEFAULT 0,
      moderation_status TEXT DEFAULT 'visible', created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE reports (
      id TEXT PRIMARY KEY, reporter_id TEXT, target_type TEXT, target_id TEXT, reason TEXT,
      status TEXT DEFAULT 'open', priority INTEGER DEFAULT 50, admin_note TEXT DEFAULT '',
      resolved_by TEXT, created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE feedback_tickets (
      id TEXT PRIMARY KEY, ticket_type TEXT DEFAULT 'web', assigned_admin_email TEXT DEFAULT '',
      assigned_admin_name TEXT DEFAULT '', category TEXT DEFAULT '', body TEXT, page_url TEXT DEFAULT '',
      story_id TEXT, story_slug TEXT, story_title TEXT, chapter_id TEXT, chapter_number INTEGER,
      chapter_title TEXT, reporter_user_id TEXT, reporter_name TEXT DEFAULT 'Độc giả',
      reporter_contact TEXT DEFAULT '', status TEXT DEFAULT 'open', admin_note TEXT DEFAULT '',
      resolved_by TEXT DEFAULT '', paragraph_id TEXT, paragraph_excerpt TEXT DEFAULT '',
      suggested_fix TEXT DEFAULT '', error_type TEXT DEFAULT '', severity TEXT DEFAULT 'normal',
      attachment_name TEXT DEFAULT '', duplicate_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY, actor_email TEXT, action TEXT, target TEXT, details TEXT,
      actor_id TEXT, actor_role TEXT, target_type TEXT, target_id TEXT, before_json TEXT,
      after_json TEXT, reason TEXT, result TEXT, request_id TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE moderation_notes (
      id TEXT PRIMARY KEY, item_type TEXT, item_id TEXT, author_id TEXT, note TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE tags (id TEXT PRIMARY KEY, slug TEXT, name TEXT, usage_count INTEGER DEFAULT 0);
    CREATE TABLE story_tags (story_id TEXT, tag_id TEXT, PRIMARY KEY (story_id, tag_id));
    CREATE TABLE story_categories (story_id TEXT, category_id TEXT, is_primary INTEGER DEFAULT 0,
      PRIMARY KEY (story_id, category_id));
    CREATE TABLE story_coauthors (story_id TEXT, user_id TEXT, PRIMARY KEY (story_id, user_id));
    CREATE TABLE story_kudos (story_id TEXT, user_id TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE bookmarks (story_id TEXT, user_id TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE follows (target_type TEXT, target_id TEXT, user_id TEXT,
      notify_updates INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, type TEXT, title TEXT,
      body TEXT DEFAULT '', link_url TEXT DEFAULT '', is_read INTEGER DEFAULT 0,
      story_id TEXT, group_key TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE reviews (id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT,
      rating_score INTEGER, title TEXT DEFAULT '', body TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE content_shards (shard_id INTEGER PRIMARY KEY, is_active INTEGER DEFAULT 1,
      chapter_count INTEGER DEFAULT 0, total_bytes INTEGER DEFAULT 0,
      pack_count INTEGER DEFAULT 0, pack_compressed_bytes INTEGER DEFAULT 0,
      pack_raw_bytes INTEGER DEFAULT 0, max_bytes INTEGER DEFAULT 471859200,
      updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE import_jobs (
      id TEXT PRIMARY KEY, owner_id TEXT, created_story_id TEXT, target_story_id TEXT,
      status TEXT DEFAULT 'preview', source_name TEXT DEFAULT '', source_type TEXT DEFAULT '',
      source_size INTEGER DEFAULT 0, source_hash TEXT DEFAULT '',
      options_json TEXT DEFAULT '{}', payload_json TEXT DEFAULT '',
      report_json TEXT DEFAULT '{}', chapter_count INTEGER DEFAULT 0,
      imported_count INTEGER DEFAULT 0, skipped_count INTEGER DEFAULT 0,
      error_count INTEGER DEFAULT 0, expires_at TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')),
      completed_at TEXT
    );
    CREATE TABLE vip_entitlements (user_id TEXT PRIMARY KEY, plan_id TEXT,
      vip_until TEXT, updated_at TEXT DEFAULT (datetime('now')));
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
    INSERT INTO users (id, email, username, display_name, role) VALUES
      ('author1', 'author@example.test', 'author1', 'Tác Giả', 'author'),
      ('admin1', 'admin@example.test', 'admin1', 'Quản Trị', 'admin');
    INSERT INTO categories (id, slug, name) VALUES ('cat1', 'tien-hiep', 'Tiên Hiệp');
    CREATE TABLE stories_fts (story_id TEXT, title TEXT, summary TEXT, author_name TEXT, tags_text TEXT);
  `);
  return { sqlite, db: makeD1(sqlite) };
}

const author = { id: 'author1', email: 'author@example.test', username: 'author1', display_name: 'Tác Giả', role: 'author' };
const admin = { id: 'admin1', email: 'admin@example.test', username: 'admin1', display_name: 'Quản Trị', role: 'admin' };
const futureVn = () => {
  const d = new Date(Date.now() + 2 * 24 * 3600 * 1000 + 7 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
const chapterText = (label) => `Nội dung ${label} đủ dài để qua ngưỡng import tối thiểu của hệ thống.`;

// ------------------------------------------------------------------ C13 --
test('C13 normalizeDateTimeInput: 31/02 invalid in every format, date-only consistent', async () => {
  const schema = await bundle('src/lib/dot5-schema.ts');
  for (const bad of [
    '31/02/2027 10:00', '31/02/2027', '2027-02-31T10:00', '2027-02-31 10:00:00',
    '2027-02-31T10:00:00Z', '2027-02-31T10:00:00+07:00', '2027-02-31',
    '2027-13-01T10:00', '01/13/2027 10:00', '2027-01-01T24:00', '2027-01-01T10:60',
    '32/01/2027 10:00', 'không phải ngày', '2027/01/01 10:00',
  ]) {
    assert.equal(schema.normalizeDateTimeInput(bad), null, bad);
  }
  // Date-only means Vietnam midnight in both notations.
  assert.equal(schema.normalizeDateTimeInput('31/12/2027'), '2027-12-30 17:00:00');
  assert.equal(schema.normalizeDateTimeInput('2027-12-31'), '2027-12-30 17:00:00');
  assert.equal(schema.normalizeDateTimeInput('31/12/2027 20:30'), '2027-12-31 13:30:00');
  assert.equal(schema.normalizeDateTimeInput('2027-12-31T20:30'), '2027-12-31 13:30:00');
  assert.equal(schema.normalizeDateTimeInput('2027-12-31T20:30:00+07:00'), '2027-12-31 13:30:00');
  assert.equal(schema.normalizeDateTimeInput('2027-12-31T13:30:00Z'), '2027-12-31 13:30:00');
  assert.equal(schema.normalizeDateTimeInput(''), null);
  assert.equal(schema.isFutureDateTime('2027-02-31 10:00:00'), false);
});

test('C13 typed malformed/past schedule throws and mutates nothing', async () => {
  const schema = await bundle('src/lib/dot5-schema.ts');
  assert.throws(() => schema.requireFutureScheduledPublishAt('31/02/2027 10:00'), /không hợp lệ/);
  assert.throws(() => schema.requireFutureScheduledPublishAt('01/01/2020 10:00'), /tương lai/);
  assert.equal(schema.requireFutureScheduledPublishAt(''), null);
  assert.ok(schema.requireFutureScheduledPublishAt(futureVn()));

  const studio = await bundle('src/lib/studio-service.ts');
  const { sqlite, db } = seedDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1);
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, is_published, published_at)
      VALUES ('c1', 's1', 1, 'Mở đầu', 'Nội dung chương một.', 1, '2026-01-01 00:00:00');
  `);
  await assert.rejects(
    studio.saveStoryStudioMetadata(db, 's1', { categoryIds: ['cat1'], scheduledPublishAt: '01/01/2020 10:00' }),
    /tương lai/
  );
  await assert.rejects(
    studio.scheduleChapterPublication(db, 'c1', '31/02/2027 10:00'),
    /không hợp lệ/
  );
  const story = sqlite.prepare("SELECT is_published, scheduled_publish_at FROM stories WHERE id='s1'").get();
  assert.equal(story.is_published, 1, 'story not silently unpublished/published');
  assert.equal(story.scheduled_publish_at, null);
  const chapter = sqlite.prepare("SELECT is_published, scheduled_publish_at FROM chapters WHERE id='c1'").get();
  assert.equal(chapter.is_published, 1, 'chapter not stranded as draft');
  assert.equal(chapter.scheduled_publish_at, null);

  // Routes validate before any mutation and answer 400.
  const api = read('src/routes/api.ts');
  assert.equal((api.match(/requireFutureScheduledPublishAt\(/g) || []).length, 4);
  assert.equal((api.match(/, 400\)/g) || []).length >= 4, true);
});

// ------------------------------------------------------------------ C15 --
test('C15 import replace keeps moderation/deleted/schedule, published_at on draft->published', async () => {
  const importer = await bundle('src/lib/import-service.ts');
  const { sqlite, db } = seedDb();
  const bucket = makeBucket();
  const env = { DB: db, MEDIA_BUCKET: bucket };
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1);
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, is_published,
        moderation_status, deleted_at, scheduled_publish_at, published_at, content_hash)
      VALUES
        ('c1', 's1', 1, 'Cũ một', '${chapterText('cũ một')}', 0, 'hidden', NULL, NULL, '2020-01-01 00:00:00', 'h1'),
        ('c2', 's1', 2, 'Cũ hai', '${chapterText('cũ hai')}', 0, 'deleted', '2026-01-02 00:00:00', NULL, '2020-01-01 00:00:00', 'h2'),
        ('c3', 's1', 3, 'Cũ ba', '${chapterText('cũ ba')}', 0, 'visible', NULL, datetime('now', '+2 days'), '2020-01-01 00:00:00', 'h3'),
        ('c4', 's1', 4, 'Cũ bốn', '${chapterText('cũ bốn')}', 0, 'visible', NULL, NULL, '2020-01-01 00:00:00', 'h4'),
        ('c5', 's1', 5, 'Cũ năm', '${chapterText('cũ năm')}', 1, 'visible', NULL, NULL, '2026-06-01 00:00:00', 'h5');
  `);
  const source = [1, 2, 3, 4, 5]
    .map((n) => `# Chương ${n}: Mới ${n}\n\n${chapterText(`mới ${n} thay thế hoàn toàn`)}`)
    .join('\n\n');
  const preview = await importer.createImportPreview(env, author, {
    name: 'import.md', type: 'text/markdown',
    bytes: new TextEncoder().encode(source),
    options: {
      targetStoryId: 's1', publishChapters: true, publishStory: true,
      duplicateStrategy: 'replace', applyGlossary: false,
    },
  });
  const before = Date.now();
  const committed = await importer.commitImportJob(env, author, preview.jobId);
  assert.equal(committed.imported, 5);
  const rows = sqlite.prepare(
    'SELECT id, is_published, moderation_status, deleted_at, scheduled_publish_at, published_at, content_md FROM chapters ORDER BY chapter_number'
  ).all();
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.c1.is_published, 0, 'hidden chapter not resurrected');
  assert.equal(byId.c1.moderation_status, 'hidden');
  assert.equal(byId.c2.is_published, 0, 'deleted chapter not resurrected');
  assert.equal(byId.c2.moderation_status, 'deleted');
  assert.equal(byId.c2.deleted_at, '2026-01-02 00:00:00');
  assert.equal(byId.c3.is_published, 0, 'scheduled chapter stays scheduled');
  assert.ok(byId.c3.scheduled_publish_at > new Date(before).toISOString().slice(0, 19).replace('T', ' '));
  assert.equal(byId.c4.is_published, 1, 'plain draft publishes');
  assert.ok(
    Math.abs(Date.parse(`${byId.c4.published_at.replace(' ', 'T')}Z`) - before) < 120_000,
    `draft->published sets published_at=now, got ${byId.c4.published_at}`
  );
  assert.equal(byId.c5.is_published, 1);
  assert.equal(byId.c5.published_at, '2026-06-01 00:00:00', 'already-public replace keeps published_at');
  const pack = await readPack(bucket, 's1');
  assert.deepEqual(pack.chapters.map((c) => c.id).sort(), ['c4', 'c5'],
    'public pack contains only public chapters');
});

test('C15 scheduled/hidden import builds no public pack; admin commit keeps job owner', async () => {
  const importer = await bundle('src/lib/import-service.ts');
  const { sqlite, db } = seedDb();
  const bucket = makeBucket();
  const env = { DB: db, MEDIA_BUCKET: bucket };

  // Invalid schedule is refused at preview, before any story exists.
  await assert.rejects(
    importer.createImportPreview(env, author, {
      name: 'x.md', bytes: new TextEncoder().encode(`# Chương 1\n\n${chapterText('một')}`),
      options: {
        newStory: { title: 'Truyện Lịch Sai', scheduledPublishAt: '31/02/2027 10:00' },
        publishChapters: true, publishStory: true, duplicateStrategy: 'skip', applyGlossary: false,
      },
    }),
    /không hợp lệ/
  );

  const preview = await importer.createImportPreview(env, author, {
    name: 'x.md', bytes: new TextEncoder().encode(`# Chương 1\n\n${chapterText('hẹn giờ bí mật')}`),
    options: {
      newStory: { title: 'Truyện Hẹn Giờ', categoryIds: ['cat1'], scheduledPublishAt: futureVn() },
      publishChapters: true, publishStory: true, duplicateStrategy: 'skip', applyGlossary: false,
    },
  });
  // Admin commits the author's job: story belongs to the author, and the
  // scheduled story gets no public pack/TOC despite publishChapters.
  const committed = await importer.commitImportJob(env, admin, preview.jobId);
  const story = sqlite.prepare('SELECT author_id, is_published, scheduled_publish_at FROM stories WHERE id = ?')
    .get(committed.storyId);
  assert.equal(story.author_id, 'author1');
  assert.equal(story.is_published, 0);
  assert.ok(story.scheduled_publish_at);
  assert.equal(await readPack(bucket, committed.storyId), null, 'no public pack for scheduled story');
  assert.equal(bucket.store.has(`toc/${committed.storyId}.json.gz`), false, 'no public TOC');
  const chapter = sqlite.prepare('SELECT content_md, pack_shard FROM chapters WHERE story_id = ?')
    .get(committed.storyId);
  assert.match(chapter.content_md, /hẹn giờ bí mật/, 'prose preserved privately');
  assert.equal(chapter.pack_shard, 0);
});

test('C15 import rollback restores snapshot fields and rebuilds pack', async () => {
  const importer = await bundle('src/lib/import-service.ts');
  const { sqlite, db } = seedDb();
  const bucket = makeBucket();
  const env = { DB: db, MEDIA_BUCKET: bucket };
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1);
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, is_published,
        moderation_status, deleted_at, scheduled_publish_at, published_at, pack_shard, content_shard, content_hash)
      VALUES
        ('c1', 's1', 1, 'Gốc một', '', 1, 'visible', NULL, NULL, '2026-06-01 00:00:00', 100, 0, 'h1'),
        ('c2', 's1', 2, 'Gốc hai', '${chapterText('gốc hai')}', 0, 'hidden', NULL,
         datetime('now', '+3 days'), '2020-01-01 00:00:00', 0, 0, 'h2');
  `);
  await seedPack(bucket, 's1', [{ id: 'c1', n: 1, md: chapterText('gốc một trong pack') }]);
  const scheduledBefore = sqlite.prepare("SELECT scheduled_publish_at FROM chapters WHERE id='c2'").get()
    .scheduled_publish_at;

  const source = [
    `# Chương 1: Thay một\n\n${chapterText('thay một mới')}`,
    `# Chương 2: Thay hai\n\n${chapterText('thay hai mới')}`,
    `# Chương 3: Mới ba\n\n${chapterText('mới ba')}`,
  ].join('\n\n');
  const preview = await importer.createImportPreview(env, author, {
    name: 'x.md', bytes: new TextEncoder().encode(source),
    options: {
      targetStoryId: 's1', publishChapters: true, publishStory: true,
      duplicateStrategy: 'replace', applyGlossary: false,
    },
  });
  // Fail after chapters + pack are written, at the job-completion update.
  sqlite.exec(`
    CREATE TRIGGER fail_import_complete BEFORE UPDATE OF status ON import_jobs
    WHEN NEW.status = 'completed'
    BEGIN SELECT RAISE(ABORT, 'injected completion failure'); END;
  `);
  await assert.rejects(importer.commitImportJob(env, author, preview.jobId), /injected/);
  sqlite.exec('DROP TRIGGER fail_import_complete');

  const rows = sqlite.prepare('SELECT * FROM chapters ORDER BY chapter_number').all();
  assert.equal(rows.length, 2, 'created chapter removed by rollback');
  const [c1, c2] = rows;
  assert.equal(c1.title, 'Gốc một');
  assert.equal(c1.is_published, 1);
  assert.equal(c1.published_at, '2026-06-01 00:00:00');
  assert.equal(c1.content_hash, 'h1');
  assert.equal(c2.title, 'Gốc hai');
  assert.equal(c2.is_published, 0);
  assert.equal(c2.moderation_status, 'hidden');
  assert.equal(c2.scheduled_publish_at, scheduledBefore);
  assert.match(c2.content_md, /gốc hai/);
  const pack = await readPack(bucket, 's1');
  assert.deepEqual(pack.chapters.map((c) => c.id), ['c1'], 'pack rebuilt from restored rows');
  assert.match(pack.chapters[0].md, /gốc một trong pack/, 'pack prose rolled back');
  assert.equal(
    sqlite.prepare('SELECT status FROM import_jobs WHERE id = ?').get(preview.jobId).status,
    'rolled_back'
  );
});

test('C15 toggleChapterPublishState restarts published_at when publishing', async () => {
  const view = await bundle('src/lib/view-service.ts');
  const { sqlite, db } = seedDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1);
    INSERT INTO chapters (id, story_id, chapter_number, title, content_md, is_published, published_at)
      VALUES ('c1', 's1', 1, 'Nháp cũ', '${chapterText('nháp')}', 0, '2020-01-01 00:00:00');
    CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT);
  `);
  const before = Date.now();
  const result = await view.toggleChapterPublishState({ DB: db }, 'c1');
  assert.equal(result.isPublished, 1);
  const row = sqlite.prepare("SELECT published_at FROM chapters WHERE id='c1'").get();
  assert.ok(
    Math.abs(Date.parse(`${row.published_at.replace(' ', 'T')}Z`) - before) < 120_000,
    `published_at reset to now, got ${row.published_at}`
  );
});

// ------------------------------------------------------------------ C26 --
test('C26 moderation queue filters in SQL before LIMIT 1000', async () => {
  const adminSvc = await bundle('src/lib/admin-service.ts');
  const { sqlite, db } = seedDb();
  sqlite.exec(`
    INSERT INTO stories (id, slug, title, author_id, category_id, is_published)
      VALUES ('s1', 'truyen-1', 'Truyện Một', 'author1', 'cat1', 1);
  `);
  const insert = sqlite.prepare(
    `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at, updated_at)
     VALUES (?, 'author1', 'story', 's1', ?, ?, ?, ?)`
  );
  sqlite.exec('BEGIN');
  // 1005 newer resolved reports would fill the old unfiltered LIMIT 1000.
  for (let i = 0; i < 1005; i++) {
    insert.run(`rep-new-${i}`, 'Spam quảng cáo', 'resolved', '2026-12-30 00:00:00', '2026-12-30 00:00:00');
  }
  insert.run('rep-old-dmca', 'Khiếu nại bản quyền tác phẩm', 'open', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
  sqlite.exec('COMMIT');

  const dmca = await adminSvc.listModerationQueue(db, {
    type: 'dmca', status: 'open', q: 'ban quyen', pageSize: 5,
  });
  assert.equal(dmca.total, 1);
  assert.equal(dmca.items[0].key, 'report:rep-old-dmca');

  const open = await adminSvc.listModerationQueue(db, { status: 'open', pageSize: 5 });
  assert.equal(open.total, 1, 'resolved reports filtered in SQL, not after LIMIT');
});

test('C26 audit search + pagination in SQL beyond 2000 rows; writeAdminAudit retries and logs', async () => {
  const adminSvc = await bundle('src/lib/admin-service.ts');
  const { sqlite, db } = seedDb();
  const insert = sqlite.prepare(
    `INSERT INTO audit_logs (id, actor_email, action, target, details, actor_id, actor_role,
       target_type, target_id, reason, result, created_at)
     VALUES (?, 'admin@example.test', ?, ?, ?, 'admin1', 'admin', 'story', ?, '', 'success', ?)`
  );
  sqlite.exec('BEGIN');
  for (let i = 0; i < 2005; i++) {
    insert.run(`aud-new-${i}`, 'story.update', `story:s${i}`, 'Cập nhật thường', `s${i}`, '2026-12-30 00:00:00');
  }
  insert.run('aud-old', 'moderation.hide', 'story:s-old', 'Ẩn vì bản quyền', 's-old', '2026-01-01 00:00:00');
  sqlite.exec('COMMIT');

  const found = await adminSvc.listAdminAuditLogs(db, { q: 'ban quyen', pageSize: 10 });
  assert.equal(found.total, 1);
  assert.equal(found.items[0].id, 'aud-old');
  const all = await adminSvc.listAdminAuditLogs(db, { page: 2, pageSize: 100 });
  assert.equal(all.total, 2006, 'total not capped at 2000');
  assert.equal(all.items.length, 100);

  // First insert fails transiently: one retry lands the audit row.
  let failuresLeft = 1;
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    const flaky = {
      prepare(sql) {
        const stmt = db.prepare(sql);
        if (/INSERT INTO audit_logs/.test(sql)) {
          const run = stmt.run.bind(stmt);
          stmt.run = async () => {
            if (failuresLeft > 0) { failuresLeft--; throw new Error('transient D1 failure'); }
            return run();
          };
        }
        return stmt;
      },
      batch: db.batch,
    };
    await adminSvc.writeAdminAudit(flaky, admin, {
      action: 'moderation.hide', targetType: 'story', targetId: 's-retry',
    });
  } finally {
    console.warn = originalWarn;
  }
  assert.ok(sqlite.prepare("SELECT id FROM audit_logs WHERE target_id='s-retry'").get());
  assert.ok(warnings.some((w) => w.includes('retrying once')), 'failure logged, not swallowed');

  // Permanent failure: logged as lost, never throws into the admin action.
  const errors = [];
  const originalError = console.error;
  const originalWarn2 = console.warn;
  console.error = (...args) => errors.push(args.join(' '));
  console.warn = () => {};
  try {
    const dead = {
      prepare(sql) {
        const stmt = db.prepare(sql);
        if (/INSERT INTO audit_logs/.test(sql)) {
          stmt.run = async () => { throw new Error('D1 down'); };
        }
        return stmt;
      },
      batch: db.batch,
    };
    await adminSvc.writeAdminAudit(dead, admin, {
      action: 'moderation.hide', targetType: 'story', targetId: 's-lost',
    });
  } finally {
    console.error = originalError;
    console.warn = originalWarn2;
  }
  assert.ok(errors.some((e) => e.includes('AUDIT LOST')), 'permanent audit loss is logged');
});

// ------------------------------------------------------------- D28/D29 --
test('D28 markPayoutItemPaid validates paidDate: real date, not future', async () => {
  const payout = await bundle('src/lib/payout-service.ts');
  const { sqlite, db } = seedDb();
  await payout.ensurePayoutSchema(db);
  sqlite.exec(`
    INSERT INTO payout_batches (id, period_label, status) VALUES ('b1', '12/2026', 'open');
    INSERT INTO payout_items (id, batch_id, author_id, amount_vnd, status)
      VALUES ('i1', 'b1', 'author1', 150000, 'pending');
  `);
  for (const bad of ['2026-02-31', '31/01/2026', 'không phải ngày']) {
    const res = await payout.markPayoutItemPaid(db, {
      itemId: 'i1', method: 'bank', txnRef: 'FT1', paidDate: bad,
    });
    assert.equal(res.ok, false, bad);
    assert.match(res.error, /Ngày chi không hợp lệ/);
  }
  const future = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const futureRes = await payout.markPayoutItemPaid(db, {
    itemId: 'i1', method: 'bank', txnRef: 'FT1', paidDate: future,
  });
  assert.equal(futureRes.ok, false);
  assert.match(futureRes.error, /tương lai/);
  assert.equal(sqlite.prepare("SELECT status FROM payout_items WHERE id='i1'").get().status, 'pending');

  const ok = await payout.markPayoutItemPaid(db, {
    itemId: 'i1', method: 'bank', txnRef: 'FT1', paidDate: '',
  });
  assert.equal(ok.ok, true, 'empty paidDate defaults to today (VN)');
  const row = sqlite.prepare("SELECT paid_date FROM payout_items WHERE id='i1'").get();
  const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  assert.equal(row.paid_date, todayVn);
});

test('D29 evaluateChapterAccess parses stored published_at as UTC consistently', async () => {
  const coin = await bundle('src/lib/coin-service.ts');
  // DB writes are SQLite datetime('now'): naive UTC. Same instant in
  // naive / T-naive / Z / +07 forms must give the same decision.
  const published = '2026-12-31 00:00:00';
  const base = {
    story: { work_type: 'original', is_exclusive_original: 1 },
    chapterNumber: 10,
    config: null,
    settings: {
      default_price_coins: 3, early_access_days: 3,
      early_access_from: '2026-01-01 00:00:00',
    },
    isVipActive: false, hasUnlocked: false, isOwnerOrAdmin: false,
  };
  const justBeforeFree = new Date(Date.parse('2027-01-03T00:00:00Z') - 60_000);
  const justAfterFree = new Date(Date.parse('2027-01-03T00:00:00Z') + 60_000);
  for (const form of [
    published,
    '2026-12-31T00:00:00',
    '2026-12-31T00:00:00Z',
    '2026-12-31T07:00:00+07:00',
  ]) {
    const early = coin.evaluateChapterAccess({ ...base, publishedAt: form, now: justBeforeFree });
    assert.equal(early.allowed, false, `${form} still early-locked 1m before free`);
    assert.equal(early.freeAt, '2027-01-03T00:00:00.000Z', form);
    const free = coin.evaluateChapterAccess({ ...base, publishedAt: form, now: justAfterFree });
    assert.equal(free.allowed, true, `${form} free 1m after window (not locked +7h)`);
  }
  assert.equal(coin.parseStoredTimestampMs('2026-02-31 00:00:00'), NaN);
  assert.equal(
    coin.parseStoredTimestampMs('2026-12-31'),
    Date.parse('2026-12-31T00:00:00Z')
  );
});
