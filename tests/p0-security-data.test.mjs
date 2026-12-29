import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('public feedback/chat does not render admin emails', () => {
  const ui = read('src/ui/support-pages.tsx');
  assert.doesNotMatch(ui, /trung\.email|phuc\.email|Gmail:/);
  const svc = read('src/lib/support-service.ts');
  assert.match(svc, /const \{ email, \.\.\.publicProfile \}/);
});

test('admin integrations never render masked key fragments', () => {
  const pages = read('src/ui/pages.tsx');
  assert.doesNotMatch(pages, /\.masked[A-Z]/);
  assert.match(pages, /Đã cấu hình — để trống để giữ nguyên/);
  for (const f of [
    'src/lib/email-service.ts',
    'src/lib/sentry-service.ts',
    'src/lib/clerk-service.ts',
    'src/lib/posthog-service.ts',
    'src/lib/upstash-service.ts',
    'src/lib/pinecone-service.ts',
  ]) {
    assert.doesNotMatch(read(f), /masked[A-Z]/, f);
  }
});

test('profile avatar form never embeds data URLs and API preserves current avatar', () => {
  const ui = read('src/ui/profile-pages.tsx');
  assert.match(ui, /avatar_keep/);
  assert.match(ui, /startsWith\('data:'\)/);
  const api = read('src/routes/phase3-api.ts');
  assert.match(api, /keepCurrentAvatar/);
  assert.match(api, /submittedAvatarUrl\.startsWith\('data:'\)/);
});

test('public rankings API uses a field allowlist', () => {
  const api = read('src/routes/phase3-api.ts');
  assert.match(api, /Public API allowlist/);
  assert.doesNotMatch(api, /return c\.json\(\{ board, period, workType, audience, stories: ranked \}\)/);
});

test('rankings exclude zero metrics and rating uses Bayesian ordering', () => {
  const svc = read('src/lib/novel-service.ts');
  assert.match(svc, /HAVING SUM\(COALESCE\(view_count, 1\)\) > 0/);
  assert.match(svc, /HAVING SUM\(ticket_count\) > 0/);
  assert.match(svc, /rv\.rev_avg \* rv\.rev_cnt \+ 3\.5 \* 5/);
  assert.match(svc, /s\.bookmarks_count > 0/);
  assert.match(svc, /s\.kudos_count > 0/);
  assert.match(svc, /s\.views > 0/);
});

test('creator line separates original author and uploader', () => {
  const labels = read('src/lib/vi-labels.ts');
  assert.match(labels, /Tác giả gốc: \$\{originalAuthor\} · Người đăng: \$\{uploader\}/);
});

test('reconcile migration fixes drifted stats with guards', () => {
  // Ported from reconcile_migration_test.py to node:sqlite so the suite
  // does not depend on python3 existing (absent by default on Windows).
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, chapter_count INTEGER, word_count INTEGER,
      kudos_count INTEGER, bookmarks_count INTEGER, follows_count INTEGER,
      comments_count INTEGER, rating_avg REAL, nominations_count INTEGER
    );
    CREATE TABLE chapters (id TEXT, story_id TEXT, is_published INTEGER, word_count INTEGER);
    CREATE TABLE story_kudos (story_id TEXT);
    CREATE TABLE bookmarks (story_id TEXT);
    CREATE TABLE follows (target_type TEXT, target_id TEXT);
    CREATE TABLE comments (story_id TEXT, is_deleted INTEGER);
    CREATE TABLE reviews (story_id TEXT, rating_score INTEGER);
    CREATE TABLE story_nomination_events (story_id TEXT, ticket_count INTEGER);

    -- Drifted story: stored 134 chapters / stale counters, real published = 2.
    INSERT INTO stories VALUES ('s1', 134, 999999, 99, 99, 99, 99, 1.0, 99);
    INSERT INTO chapters VALUES ('c1','s1',1,1000), ('c2','s1',1,1500), ('c3','s1',0,500);
    INSERT INTO story_kudos VALUES ('s1'), ('s1');
    INSERT INTO bookmarks VALUES ('s1');
    INSERT INTO follows VALUES ('story','s1'), ('author','s1');
    INSERT INTO comments VALUES ('s1',0), ('s1',1);
    INSERT INTO reviews VALUES ('s1',5), ('s1',4);
    INSERT INTO story_nomination_events VALUES ('s1',2), ('s1',3);

    -- R2-only story: no chapter rows, stored counts must be preserved.
    INSERT INTO stories VALUES ('s2', 3909, 8000000, 0, 0, 0, 0, 4.9, 7);
  `);
  db.exec(read('migrations/0025_reconcile_story_stats.sql'));
  const row = db.prepare(
    "SELECT chapter_count, word_count, kudos_count, bookmarks_count, follows_count, comments_count, rating_avg, nominations_count FROM stories WHERE id='s1'",
  ).get();
  assert.deepEqual(
    [row.chapter_count, row.word_count, row.kudos_count, row.bookmarks_count, row.follows_count, row.comments_count, row.rating_avg, row.nominations_count],
    [2, 2500, 2, 1, 1, 1, 4.5, 5],
  );
  const row2 = db.prepare(
    "SELECT chapter_count, word_count, rating_avg, nominations_count FROM stories WHERE id='s2'",
  ).get();
  // chapter/word + nominations preserved by guards; rating reset (no reviews)
  assert.deepEqual([row2.chapter_count, row2.word_count, row2.rating_avg, row2.nominations_count], [3909, 8000000, 0, 7]);
  db.close();
});
