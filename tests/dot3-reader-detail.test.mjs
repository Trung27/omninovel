import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('story detail exposes four deep-linked accessible tabs', () => {
  const pages = read('src/ui/pages.tsx');
  const index = read('src/index.tsx');
  for (const tab of ['intro', 'toc', 'reviews', 'comments']) {
    assert.match(pages, new RegExp(`\\['${tab}',`));
    assert.match(pages, new RegExp(`data-tab-panel="${tab}"`));
  }
  assert.match(pages, /role="tablist"/);
  assert.match(pages, /switchStoryTab/);
  assert.match(index, /activeTab/);
  assert.match(pages, /Đọc tiếp Chương/);
  assert.match(pages, /overallProgressPercent/);
  assert.match(pages, /Chưa có đánh giá nào/);
  assert.doesNotMatch(pages, /★ \{avgRating\.toFixed\(1\)\}/);
});

test('TOC supports accent-insensitive search, access filters, focus and pagination', () => {
  const service = read('src/lib/novel-service.ts');
  const pages = read('src/ui/pages.tsx');
  const api = read('src/routes/api.ts');
  assert.match(service, /ChapterAccessFilter/);
  assert.match(service, /chapterAccessWhere/);
  assert.match(service, /scoreSearchFields/);
  assert.match(service, /focusChapter/);
  assert.match(service, /latestChapters/);
  assert.match(pages, /name="access"/);
  assert.match(pages, /jumpToStoryChapter/);
  assert.match(pages, /Chương mới nhất/);
  assert.match(api, /page_size/);
  assert.match(api, /totalPages/);
  assert.match(pages, /loadReaderTocPage/);
  assert.match(pages, /page_size', '50'/);
  assert.doesNotMatch(pages, /load full TOC \.json\.gz/);
});

test('markdown merge repairs broken plain paragraphs but keeps dialogue and hashes', () => {
  const markdown = read('src/lib/markdown.ts');
  assert.match(markdown, /mergeBrokenParagraphBlocks/);
  assert.match(markdown, /isDialogueBlock/);
  assert.match(markdown, /paragraphHash/);
  assert.match(markdown, /data-p-id/);
  assert.match(markdown, /data-p-index/);
});

test('reader preferences and paragraph progress are normalized and gated', () => {
  const reader = read('src/lib/reader-service.ts');
  const api = read('src/routes/api.ts');
  const pages = read('src/ui/pages.tsx');
  for (const bg of ['light', 'paper', 'sepia', 'dark-blue', 'dark']) {
    assert.match(reader, new RegExp(`'${bg}'`));
    assert.match(pages, new RegExp(`value="${bg}"`));
  }
  assert.match(reader, /normalizeReaderPreferences/);
  assert.match(reader, /normalizeReadingProgress/);
  assert.match(api, /\/reader\/preferences/);
  assert.match(api, /\/reader\/progress/);
  assert.match(api, /omninovel_age_ok/);
  assert.match(api, /omninovel_unlock_/);
  assert.match(api, /chapter_published/);
  assert.match(pages, /omni_progress:/);
  assert.match(pages, /paragraphHash/);
  assert.match(pages, /restoreReaderProgress/);
  assert.match(pages, /toggleReaderAutoscroll/);
  assert.match(pages, /toggleReaderFocusMode/);
  assert.match(pages, /reader-mobile-bar/);
  assert.match(pages, /findInReaderChapter/);
});

test('library and notifications show progress, new chapters and grouping', () => {
  const social = read('src/ui/social-pages.tsx');
  const service = read('src/lib/social-service.ts');
  const novel = read('src/lib/novel-service.ts');
  assert.match(social, /chương mới/);
  assert.match(social, /next_unread_chapter/);
  assert.match(social, /group_count/);
  assert.match(social, /filter=unread/);
  assert.match(service, /new_chapters_count/);
  assert.match(novel, /group_key/);
  assert.match(novel, /group_count = notifications\.group_count \+ 1/);
});

test('migration 0026 adds progress, prefs and grouped notification columns idempotently in sqlite', () => {
  const migration = read('migrations/0026_reader_progress_prefs_notifications.sql');
  assert.match(migration, /Rollback/i);
  // node:sqlite instead of python3: Windows has no real python3 by default
  // (only the Microsoft Store stub), and Node >= 22 ships SQLite built in.
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE reading_history (user_id TEXT, story_id TEXT, last_chapter_number INTEGER, scroll_percent REAL, updated_at TEXT);
    CREATE TABLE user_prefs (user_id TEXT PRIMARY KEY, reader_font TEXT, reader_size INTEGER, reader_lh REAL, reader_width INTEGER);
    CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT, type TEXT, title TEXT, body TEXT, link_url TEXT, is_read INTEGER, created_at TEXT);
  `);
  db.exec(migration);
  const expected = {
    reading_history: ['paragraph_index', 'paragraph_hash', 'paragraph_offset'],
    user_prefs: ['reader_bg', 'reader_align', 'autoscroll_speed', 'focus_mode', 'reader_mode'],
    notifications: ['story_id', 'group_key', 'group_count'],
  };
  for (const [table, columns] of Object.entries(expected)) {
    const actual = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
    for (const column of columns) assert.ok(actual.has(column), `${table}.${column} missing`);
  }
  db.prepare("INSERT INTO notifications VALUES ('n1','u1','new_chapter','A','','',0,'2026-01-01','s1','g1',1)").run();
  assert.throws(
    () => db.prepare("INSERT INTO notifications VALUES ('n2','u1','new_chapter','B','','',0,'2026-01-01','s1','g1',1)").run(),
    /UNIQUE|unique/,
    'unique unread group index missing',
  );
  db.close();
});
