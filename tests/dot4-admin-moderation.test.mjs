import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function bundle(entry) {
  const dir = mkdtempSync(join(tmpdir(), 'omninovel-dot4-'));
  const out = join(dir, 'bundle.mjs');
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [
    join(root, entry), '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`,
  ], { encoding: 'utf8' });
  return import(out);
}

function makeD1(sqlite) {
  const prepare = (sql) => {
    let binds = [];
    const stmt = {
      bind(...values) { binds = values; return stmt; },
      async first() { return sqlite.prepare(sql).get(...binds) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...binds) }; },
      async run() { const info = sqlite.prepare(sql).run(...binds); return { success: true, meta: { changes: info.changes } }; },
      _sql: sql,
      _binds: () => binds,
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

function seedDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT, username TEXT, display_name TEXT, role TEXT,
      is_banned INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE pseuds (id TEXT PRIMARY KEY, user_id TEXT, name TEXT);
    CREATE TABLE categories (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, description TEXT,
      audience_group TEXT DEFAULT 'male', sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, summary TEXT, author_id TEXT, pseud_id TEXT,
      category_id TEXT, work_type TEXT DEFAULT 'original', original_author TEXT DEFAULT '',
      status TEXT DEFAULT 'ongoing', is_published INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0,
      cover_url TEXT DEFAULT '', chapter_count INTEGER DEFAULT 0, word_count INTEGER DEFAULT 0,
      views INTEGER DEFAULT 0, rating_avg REAL DEFAULT 0, kudos_count INTEGER DEFAULT 0,
      bookmarks_count INTEGER DEFAULT 0, follows_count INTEGER DEFAULT 0, comments_count INTEGER DEFAULT 0,
      last_chapter_at TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER, title TEXT,
      is_published INTEGER DEFAULT 1, is_vip INTEGER DEFAULT 0, password_hash TEXT,
      word_count INTEGER DEFAULT 1000, views INTEGER DEFAULT 0,
      published_at TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE comments (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_id TEXT, paragraph_index INTEGER,
      user_id TEXT, body TEXT, is_private INTEGER DEFAULT 0, is_deleted INTEGER DEFAULT 0,
      created_at TEXT
    );
    CREATE TABLE reports (
      id TEXT PRIMARY KEY, reporter_id TEXT, target_type TEXT, target_id TEXT,
      reason TEXT, status TEXT DEFAULT 'open', created_at TEXT
    );
    CREATE TABLE feedback_tickets (
      id TEXT PRIMARY KEY, reporter_user_id TEXT, reporter_name TEXT, category TEXT,
      ticket_type TEXT, body TEXT, status TEXT DEFAULT 'open', story_id TEXT, story_slug TEXT,
      story_title TEXT, chapter_id TEXT, chapter_number INTEGER, admin_note TEXT,
      resolved_by TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY, actor_email TEXT, action TEXT, target TEXT, details TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE tags (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, tag_type TEXT DEFAULT 'freeform',
      canonical_tag_id TEXT, usage_count INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE story_tags (story_id TEXT, tag_id TEXT, PRIMARY KEY (story_id, tag_id));
    CREATE TABLE collections (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, description TEXT, owner_id TEXT,
      collection_type TEXT, is_public INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0,
      likes_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE collection_items (collection_id TEXT, story_id TEXT);
    CREATE TABLE challenges (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, prompt TEXT, creator_id TEXT,
      deadline TEXT, is_open INTEGER DEFAULT 1, created_at TEXT
    );
    CREATE TABLE challenge_entries (id TEXT PRIMARY KEY, challenge_id TEXT);
    CREATE TABLE news_posts (
      id TEXT PRIMARY KEY, slug TEXT, title TEXT, author_id TEXT,
      is_published INTEGER DEFAULT 1, created_at TEXT
    );
    CREATE TABLE admin_whitelist (
      email TEXT PRIMARY KEY, role TEXT, note TEXT, added_by_email TEXT, created_at TEXT
    );
    CREATE TABLE story_view_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, story_id TEXT, view_count INTEGER DEFAULT 1, created_at TEXT
    );
    CREATE TABLE reviews (id TEXT PRIMARY KEY, story_id TEXT, rating_score REAL, created_at TEXT);
    CREATE TABLE story_kudos (story_id TEXT, user_id TEXT, created_at TEXT);
    CREATE TABLE bookmarks (story_id TEXT, user_id TEXT);
    CREATE TABLE follows (target_type TEXT, target_id TEXT, user_id TEXT, notify_updates INTEGER DEFAULT 1);
    CREATE TABLE story_coauthors (story_id TEXT, user_id TEXT);
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY, user_id TEXT, type TEXT, title TEXT, body TEXT, link_url TEXT,
      is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  sqlite.exec(read('migrations/0027_admin_moderation_audit_bulk.sql'));
  sqlite.exec(`
    INSERT INTO users (id, email, username, display_name, role, is_banned, created_at, updated_at) VALUES
      ('admin1', 'admin@example.test', 'admin1', 'Quản Trị', 'admin', 0, '2026-01-01', '2026-01-01'),
      ('super1', 'super@example.test', 'super1', 'Tối Cao', 'super_admin', 0, '2026-01-01', '2026-01-01'),
      ('reader1', 'reader@example.test', 'reader1', 'Độc Giả Một', 'reader', 0, '2026-01-10', '2026-01-10'),
      ('author1', 'author@example.test', 'author1', 'Người Đăng', 'author', 0, '2026-01-02', '2026-01-02'),
      ('protected1', 'root@example.test', 'root1', 'Quản Trị Gốc', 'super_admin', 0, '2026-01-01', '2026-01-01');
    INSERT INTO categories VALUES ('cat1', 'tien-hiep', 'Tiên Hiệp', '', 'male', 1);
    INSERT INTO stories (
      id, slug, title, summary, author_id, category_id, work_type, original_author,
      status, is_published, cover_url, chapter_count, word_count, views, created_at, updated_at
    ) VALUES
      ('story1', 'kiem-dao', 'Kiếm Đạo Trường Sinh', 'Tóm tắt', 'author1', 'cat1', 'convert', 'Tác Giả Gốc', 'ongoing', 1, '', 3, 3000, 100, '2026-01-05', '2026-01-20'),
      ('story2', 'truyen-nhap', 'Truyện Nháp', 'Nháp', 'author1', 'cat1', 'original', '', 'ongoing', 0, '', 0, 0, 0, '2026-01-06', '2026-01-21');
    INSERT INTO chapters (id, story_id, chapter_number, title, is_published, word_count, published_at, created_at, updated_at) VALUES
      ('ch1', 'story1', 1, 'Chương 1: Mở đầu', 1, 1000, '2026-01-10', '2026-01-10', '2026-01-10'),
      ('ch2', 'story1', 2, 'Chương 9: Lệch số', 1, 1000, '2026-01-11', '2026-01-11', '2026-01-11'),
      ('ch2b', 'story1', 2, 'Chương 2: Trùng', 1, 1000, '2026-01-11', '2026-01-11', '2026-01-11'),
      ('ch4', 'story1', 4, 'Chương 4: Nháp', 0, 1000, NULL, '2026-01-12', '2026-01-12');
    INSERT INTO comments (id, story_id, chapter_id, paragraph_index, user_id, body, is_deleted, moderation_status, created_at) VALUES
      ('cmt1', 'story1', 'ch1', 2, 'reader1', 'Bình luận chờ duyệt', 0, 'pending', '2026-01-15'),
      ('cmt2', 'story1', 'ch1', NULL, 'reader1', 'Bình luận thường', 0, 'visible', '2026-01-15');
    INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at) VALUES
      ('rep1', 'reader1', 'comment', 'cmt2', 'DMCA bản quyền cần kiểm tra', 'open', '2026-01-16'),
      ('rep2', 'reader1', 'story', 'story1', 'Nội dung không phù hợp', 'open', '2026-01-17'),
      ('rep3', 'reader1', 'story', 'story1', 'Spam', 'open', '2026-01-17'),
      ('rep4', 'reader1', 'story', 'story1', 'Quảng cáo', 'open', '2026-01-17');
    INSERT INTO feedback_tickets (
      id, reporter_user_id, reporter_name, category, ticket_type, body, status,
      story_id, story_slug, story_title, chapter_id, chapter_number, created_at, updated_at
    ) VALUES (
      'fb1', 'reader1', 'Độc Giả Một', 'Báo lỗi chương', 'chapter', 'Sai chính tả đoạn đầu',
      'open', 'story1', 'kiem-dao', 'Kiếm Đạo Trường Sinh', 'ch1', 1, '2026-01-18', '2026-01-18'
    );
    INSERT INTO tags (id, slug, name, usage_count) VALUES
      ('tag1', 'tu-tien', 'Tu Tiên', 1), ('tag2', 'tien-hiep', 'Tiên Hiệp', 1);
    INSERT INTO story_tags VALUES ('story1', 'tag1'), ('story1', 'tag2'), ('story2', 'tag1');
    INSERT INTO story_view_events (story_id, view_count, created_at) VALUES
      ('story1', 10, '2026-01-20'), ('story1', 4, '2025-12-20');
    INSERT INTO reviews VALUES ('rev1', 'story1', 5, '2026-01-19');
  `);
  return { sqlite, db: makeD1(sqlite) };
}

const admin = { id: 'admin1', email: 'admin@example.test', display_name: 'Quản Trị', role: 'admin' };
const superAdmin = { id: 'super1', email: 'super@example.test', display_name: 'Tối Cao', role: 'super_admin' };

test('migration 0027 adds moderation/audit columns and notes table', () => {
  const { sqlite } = seedDb();
  const auditCols = new Set(sqlite.prepare('PRAGMA table_info(audit_logs)').all().map((r) => r.name));
  for (const col of ['actor_id', 'actor_role', 'target_type', 'target_id', 'before_json', 'after_json', 'reason', 'result', 'request_id']) {
    assert.ok(auditCols.has(col), col);
  }
  assert.ok(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='moderation_notes'").get());
  assert.match(read('migrations/0027_admin_moderation_audit_bulk.sql'), /Rollback/i);
});

test('moderation queue filters, accent search, pagination and bulk audit', async () => {
  const svc = await bundle('src/lib/admin-service.ts');
  const { sqlite, db } = seedDb();
  const dmca = await svc.listModerationQueue(db, { type: 'dmca', status: 'open', q: 'ban quyen', pageSize: 5 });
  assert.equal(dmca.total, 1);
  assert.equal(dmca.items[0].key, 'report:rep1');
  const page = await svc.listModerationQueue(db, { status: 'open', page: 1, pageSize: 5 });
  assert.ok(page.total >= 4);
  assert.equal(page.items.length, 5);
  const result = await svc.performModerationActions(db, admin, {
    keys: ['comment:cmt1', 'feedback:fb1', 'comment:missing'],
    action: 'hide', note: 'Ẩn chờ rà soát', reason: 'Kiểm thử Đợt 4',
  });
  assert.equal(result.success, 2);
  assert.equal(result.failed, 1);
  assert.equal(sqlite.prepare("SELECT moderation_status FROM comments WHERE id='cmt1'").get().moderation_status, 'hidden');
  assert.equal(sqlite.prepare("SELECT status FROM feedback_tickets WHERE id='fb1'").get().status, 'resolved');
  const audit = await svc.listAdminAuditLogs(db, { q: 'moderation.hide', pageSize: 10 });
  assert.equal(audit.total, 3);
  assert.ok(audit.items.every((row) => !String(row.actor_name).includes('@')));
});

test('admin tables mask email, bulk role/ban guards and audit partial failures', async () => {
  const svc = await bundle('src/lib/admin-service.ts');
  const { sqlite, db } = seedDb();
  const users = await svc.listAdminTable(db, 'users', { q: 'doc gia', actorRole: 'admin', pageSize: 10 });
  assert.equal(users.total, 1);
  assert.match(users.items[0].email, /\*\*\*@/);
  const role = await svc.bulkAdminAction(db, admin, {
    entity: 'users', ids: ['reader1', 'admin1', 'super1', 'protected1'],
    action: 'role', value: 'moderator', reason: 'Cấp kiểm duyệt',
    protectedEmails: new Set(['root@example.test']),
  });
  assert.equal(role.success, 1);
  assert.equal(role.failed, 3);
  assert.equal(sqlite.prepare("SELECT role FROM users WHERE id='reader1'").get().role, 'moderator');
  assert.ok(sqlite.prepare("SELECT email FROM admin_whitelist WHERE email='reader@example.test'").get());
  const ban = await svc.bulkAdminAction(db, superAdmin, {
    entity: 'users', ids: ['reader1'], action: 'ban', reason: 'Spam',
    protectedEmails: new Set(['root@example.test']),
  });
  assert.equal(ban.success, 1);
  const row = sqlite.prepare("SELECT is_banned, banned_reason, banned_by FROM users WHERE id='reader1'").get();
  assert.deepEqual({ ...row }, { is_banned: 1, banned_reason: 'Spam', banned_by: 'super1' });
  const audit = await svc.listAdminAuditLogs(db, { targetType: 'users', pageSize: 20 });
  assert.ok(audit.items.some((x) => x.action === 'admin.users.role' && x.result === 'failed'));
  assert.ok(audit.items.some((x) => x.action === 'admin.users.ban' && x.result === 'success'));
});

test('chapter integrity finds missing, duplicate and title mismatch', async () => {
  const svc = await bundle('src/lib/admin-service.ts');
  const { db } = seedDb();
  const report = await svc.getChapterIntegrity(db, 'story1');
  assert.deepEqual(report.missingRanges, [{ from: 3, to: 3 }]);
  assert.deepEqual(report.duplicates, [{ chapter_number: 2, count: 2 }]);
  assert.equal(report.titleMismatches.length, 1);
  assert.equal(report.titleMismatches[0].title_number, 9);
  assert.equal(report.unpublished.length, 1);
});

test('tag merge preview/apply and taxonomy slug guard', async () => {
  const svc = await bundle('src/lib/admin-service.ts');
  const { sqlite, db } = seedDb();
  const preview = await svc.previewTagMerge(db, 'tag1', 'tag2');
  assert.deepEqual(
    { affected: preview.affectedStories, overlap: preview.alreadyHasTarget, move: preview.willMove },
    { affected: 2, overlap: 1, move: 1 }
  );
  await svc.mergeTags(db, admin, 'tag1', 'tag2', 'Gộp gần nghĩa');
  assert.equal(sqlite.prepare("SELECT canonical_tag_id FROM tags WHERE id='tag1'").get().canonical_tag_id, 'tag2');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS cnt FROM story_tags WHERE tag_id='tag2'").get().cnt, 2);
  await assert.rejects(
    () => svc.saveTaxonomyItem(db, admin, { entity: 'tags', name: 'Trùng', slug: 'tien-hiep' }),
    /Slug đã trùng/
  );
});

test('dashboard compares date ranges and CSV is formula-safe', async () => {
  const svc = await bundle('src/lib/admin-service.ts');
  const { db } = seedDb();
  const dashboard = await svc.getAdminDashboard(db, '2026-01-01', '2026-01-31');
  const views = dashboard.metrics.find((m) => m.key === 'views');
  assert.equal(views.current, 10);
  assert.equal(views.previous, 4);
  assert.equal(views.change, 6);
  assert.equal(dashboard.queue.open_reports, 4);
  const csv = svc.rowsToCsv([{ title: '=SUM(A1:A2)', email: 'hidden@example.test' }], ['title']);
  assert.match(csv, /"'=SUM/);
  assert.doesNotMatch(csv, /hidden@example/);
});

test('admin API enforces guest/member/admin, origin and confirm gates', async () => {
  const api = await bundle('src/routes/admin-api.ts');
  const { db } = seedDb();
  // Middleware giả lập biến user như src/index.tsx.
  const { Hono } = await import('hono');
  const appFor = (user) => {
    const app = new Hono();
    app.use('*', async (c, next) => { c.set('user', user); await next(); });
    app.route('/api', api.adminApiRoutes);
    return app;
  };
  const env = { DB: db, ADMIN_EMAILS: 'root@example.test' };
  for (const user of [null, { ...admin, id: 'reader1', role: 'reader' }]) {
    const res = await appFor(user).request('/api/admin/dashboard', {}, env);
    assert.equal(res.status, 403);
  }
  const ok = await appFor(admin).request('/api/admin/dashboard?from=2026-01-01&to=2026-01-31', {}, env);
  assert.equal(ok.status, 200);
  const noConfirm = await appFor(admin).request('/api/admin/bulk/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: JSON.stringify({ ids: ['reader1'], action: 'ban', format: 'json' }),
  }, env);
  assert.equal(noConfirm.status, 400);
  const crossOrigin = await appFor(admin).request('/api/admin/bulk/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ ids: ['reader1'], action: 'ban', confirm: '1', format: 'json' }),
  }, env);
  assert.equal(crossOrigin.status, 403);
  const exportUsers = await appFor(admin).request('/api/admin/export/users', {}, env);
  assert.equal(exportUsers.status, 200);
  assert.doesNotMatch(await exportUsers.text(), /reader@example\.test/);
});

test('admin/studio/analytics UI wiring is present and public comments hide pending', () => {
  const adminPages = read('src/ui/admin-pages.tsx');
  const pages = read('src/ui/pages.tsx');
  const manage = read('src/ui/manage-pages.tsx');
  const phase3 = read('src/ui/phase3-pages.tsx');
  const social = read('src/lib/social-service.ts');
  assert.match(adminPages, /Hàng đợi kiểm duyệt tập trung/);
  assert.match(adminPages, /Quản trị hàng loạt/);
  assert.match(adminPages, /Xem trước gộp/);
  assert.match(pages, /data-admin-tab="operations"/);
  assert.match(pages, /studioFilters/);
  assert.match(manage, /chapter-bulk-form/);
  assert.match(manage, /Kiểm tra mục lục/);
  assert.ok(manage.indexOf('id="new-chapter"') < manage.indexOf('id="chapters-manager"'));
  assert.match(phase3, /Hiệu suất theo khoảng ngày/);
  assert.match(phase3, /không tính thành thành tích sáng tác/);
  assert.match(social, /COALESCE\(c\.moderation_status, 'visible'\) = 'visible'/);
});
