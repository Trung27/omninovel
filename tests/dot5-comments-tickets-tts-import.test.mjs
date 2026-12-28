import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bundleCache = new Map();

function bundle(entry) {
  if (!bundleCache.has(entry)) {
    const dir = mkdtempSync(join(tmpdir(), 'omninovel-dot5-'));
    const out = join(dir, 'bundle.mjs');
    execFileSync(join(root, 'node_modules/.bin/esbuild'), [
      join(root, entry), '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`,
    ], { encoding: 'utf8' });
    bundleCache.set(entry, import(out));
  }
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

function seedDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE, username TEXT UNIQUE, display_name TEXT,
      password_hash TEXT, google_sub TEXT, clerk_id TEXT, avatar_url TEXT, bio TEXT DEFAULT '',
      role TEXT DEFAULT 'reader', is_verified INTEGER DEFAULT 0, is_banned INTEGER DEFAULT 0,
      banned_reason TEXT, banned_by TEXT, banned_at TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE categories (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, description TEXT DEFAULT '',
      audience_group TEXT DEFAULT 'male', sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE pseuds (
      id TEXT PRIMARY KEY, user_id TEXT, name TEXT, bio TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, title TEXT, summary TEXT DEFAULT '', cover_url TEXT DEFAULT '',
      author_id TEXT, pseud_id TEXT, category_id TEXT, rating TEXT DEFAULT 'G', status TEXT DEFAULT 'ongoing',
      language TEXT DEFAULT 'vi', is_published INTEGER DEFAULT 1, is_featured INTEGER DEFAULT 0,
      password_hash TEXT, chapter_count INTEGER DEFAULT 0, word_count INTEGER DEFAULT 0,
      views INTEGER DEFAULT 0, rating_avg REAL DEFAULT 0, kudos_count INTEGER DEFAULT 0,
      bookmarks_count INTEGER DEFAULT 0, follows_count INTEGER DEFAULT 0, comments_count INTEGER DEFAULT 0,
      nominations_count INTEGER DEFAULT 0, epub_r2_key TEXT, work_type TEXT DEFAULT 'original',
      original_author TEXT DEFAULT '', source_url TEXT DEFAULT '', audience TEXT DEFAULT 'male',
      moderation_status TEXT DEFAULT 'visible', deleted_at TEXT, last_chapter_at TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_number INTEGER, title TEXT, slug TEXT DEFAULT '',
      content_md TEXT DEFAULT '', content_r2_key TEXT, author_note_top TEXT DEFAULT '',
      author_note_bottom TEXT DEFAULT '', word_count INTEGER DEFAULT 0, is_published INTEGER DEFAULT 1,
      is_vip INTEGER DEFAULT 0, password_hash TEXT, views INTEGER DEFAULT 0,
      shard_id INTEGER DEFAULT 0, pack_id TEXT, content_shard INTEGER DEFAULT 0, pack_shard INTEGER DEFAULT 0, moderation_status TEXT DEFAULT 'visible', deleted_at TEXT,
      published_at TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(story_id, chapter_number)
    );
    CREATE TABLE comments (
      id TEXT PRIMARY KEY, story_id TEXT, chapter_id TEXT, paragraph_index INTEGER, parent_id TEXT,
      user_id TEXT, body TEXT, is_private INTEGER DEFAULT 0, is_deleted INTEGER DEFAULT 0,
      moderation_status TEXT DEFAULT 'visible', created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE reviews (
      id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT, rating_score INTEGER, title TEXT DEFAULT '',
      body TEXT DEFAULT '', upvotes_count INTEGER DEFAULT 0, downvotes_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')), UNIQUE(story_id, user_id)
    );
    CREATE TABLE feedback_tickets (
      id TEXT PRIMARY KEY, ticket_type TEXT DEFAULT 'web', assigned_admin_email TEXT DEFAULT '',
      assigned_admin_name TEXT DEFAULT '', category TEXT DEFAULT '', body TEXT, page_url TEXT DEFAULT '',
      story_id TEXT, story_slug TEXT, story_title TEXT, chapter_id TEXT, chapter_number INTEGER,
      chapter_title TEXT, reporter_user_id TEXT, reporter_name TEXT DEFAULT 'Độc giả',
      reporter_contact TEXT DEFAULT '', status TEXT DEFAULT 'open', admin_note TEXT DEFAULT '',
      resolved_by TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE user_prefs (
      user_id TEXT PRIMARY KEY, theme TEXT DEFAULT 'dark', font_family TEXT DEFAULT 'serif',
      font_size INTEGER DEFAULT 19, line_height REAL DEFAULT 1.85, max_width INTEGER DEFAULT 720,
      tts_rate REAL DEFAULT 1, background TEXT DEFAULT 'theme', text_align TEXT DEFAULT 'left',
      autoscroll_speed INTEGER DEFAULT 0, focus_mode INTEGER DEFAULT 0, reader_mode TEXT DEFAULT 'scroll',
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE reading_history (
      user_id TEXT, story_id TEXT, last_chapter_id TEXT, last_chapter_number INTEGER DEFAULT 0,
      scroll_percent REAL DEFAULT 0, paragraph_index INTEGER, paragraph_hash TEXT,
      paragraph_offset REAL DEFAULT 0, updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY(user_id, story_id)
    );
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY, user_id TEXT, type TEXT, title TEXT, body TEXT DEFAULT '',
      link_url TEXT DEFAULT '', is_read INTEGER DEFAULT 0, story_id TEXT, group_key TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE follows (
      user_id TEXT, target_type TEXT, target_id TEXT, notify_updates INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY(user_id, target_type, target_id)
    );
    CREATE TABLE reports (
      id TEXT PRIMARY KEY, reporter_id TEXT, target_type TEXT, target_id TEXT, reason TEXT,
      status TEXT DEFAULT 'open', priority INTEGER DEFAULT 50, admin_note TEXT DEFAULT '',
      resolved_by TEXT, created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY, actor_email TEXT, action TEXT, target TEXT, details TEXT,
      actor_id TEXT, actor_role TEXT, target_type TEXT, target_id TEXT, before_json TEXT,
      after_json TEXT, reason TEXT, result TEXT, request_id TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE tags (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, tag_type TEXT DEFAULT 'freeform',
      canonical_tag_id TEXT, usage_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE story_tags (story_id TEXT, tag_id TEXT, PRIMARY KEY(story_id, tag_id));
    CREATE TABLE story_coauthors (story_id TEXT, user_id TEXT, PRIMARY KEY(story_id, user_id));
    CREATE TABLE story_kudos (story_id TEXT, user_id TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE bookmarks (story_id TEXT, user_id TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE chapter_reads (
      id TEXT PRIMARY KEY, user_id TEXT, story_id TEXT, chapter_id TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE user_mutes (
      user_id TEXT, target_type TEXT, target_value TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE word_filters (id TEXT PRIMARY KEY, word TEXT, replacement TEXT);
    CREATE TABLE user_nomination_wallets (
      user_id TEXT PRIMARY KEY, balance INTEGER DEFAULT 0, total_earned INTEGER DEFAULT 0,
      total_spent INTEGER DEFAULT 0, last_login_reward_day TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE story_nomination_events (
      id TEXT PRIMARY KEY, story_id TEXT, user_id TEXT, ticket_count INTEGER DEFAULT 0,
      note TEXT DEFAULT '', day_vn TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE nomination_ticket_ledger (
      id TEXT PRIMARY KEY, user_id TEXT, delta INTEGER, reason TEXT, story_id TEXT,
      day_vn TEXT, details TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE admin_whitelist (
      email TEXT PRIMARY KEY, role TEXT, note TEXT, added_by_email TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  sqlite.exec(read('migrations/0028_comments_tickets_tts_requests_import.sql'));
  sqlite.exec(`
    INSERT INTO users (id, email, username, display_name, role) VALUES
      ('author1', 'author@example.test', 'author1', 'Người Đăng', 'author'),
      ('reader1', 'reader@example.test', 'reader1', 'Độc Giả Một', 'reader'),
      ('reader2', 'reader2@example.test', 'reader2', 'Độc Giả Hai', 'reader'),
      ('admin1', 'admin@example.test', 'admin1', 'Quản Trị', 'admin');
    INSERT INTO categories (id, slug, name) VALUES
      ('cat1', 'tien-hiep', 'Tiên Hiệp'), ('cat2', 'huyen-huyen', 'Huyền Huyễn');
    INSERT INTO pseuds (id, user_id, name) VALUES ('pseud1', 'author1', 'Người Đăng');
    INSERT INTO stories (
      id, slug, title, summary, author_id, pseud_id, category_id, is_published,
      chapter_count, word_count, views, nominations_count, work_type, original_author
    ) VALUES (
      'story1', 'kiem-dao', 'Kiếm Đạo Trường Sinh', 'Tóm tắt', 'author1', 'pseud1', 'cat1',
      1, 20, 20000, 1000, 7, 'convert', 'Tác Giả Gốc'
    );
    INSERT INTO user_nomination_wallets (user_id, balance, total_earned) VALUES
      ('author1', 2, 2), ('reader1', 10, 10), ('reader2', 10, 10);
  `);
  const insertChapter = sqlite.prepare(`
    INSERT INTO chapters (
      id, story_id, chapter_number, title, content_md, word_count, is_published, published_at
    ) VALUES (?, 'story1', ?, ?, ?, 1000, 1, datetime('now'))
  `);
  for (let n = 1; n <= 20; n++) {
    insertChapter.run(
      `ch${n}`,
      n,
      `Chương ${n}: Hành trình`,
      n === 1
        ? 'Đoạn mở đầu yên tĩnh.\n\nLinh kiếm rung lên trong tay thiếu niên.\n\nCánh cửa đá chậm rãi mở ra.'
        : `Nội dung chương ${n} với hành trình tiếp diễn và thử thách mới.`
    );
  }
  return { sqlite, db: makeD1(sqlite) };
}

const author = { id: 'author1', email: 'author@example.test', username: 'author1', display_name: 'Người Đăng', role: 'author' };
const reader = { id: 'reader1', email: 'reader@example.test', username: 'reader1', display_name: 'Độc Giả Một', role: 'reader' };
const reader2 = { id: 'reader2', email: 'reader2@example.test', username: 'reader2', display_name: 'Độc Giả Hai', role: 'reader' };

function storedZip(entries) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const crcTable = [];
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[i] = c >>> 0;
  }
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
  for (const [name, raw] of entries) {
    const nameBytes = encoder.encode(name);
    const data = typeof raw === 'string' ? encoder.encode(raw) : raw;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(10, 0, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, chunk) => sum + chunk.length, 0));
  let pos = 0;
  for (const chunk of all) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

test('migration 0028 adds Đợt 5 tables/columns and rollback note', () => {
  const { sqlite } = seedDb();
  const tables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
  for (const table of [
    'user_settings', 'account_action_tokens', 'comment_likes', 'feedback_ticket_events',
    'story_categories', 'chapter_drafts', 'convert_glossaries', 'story_requests',
    'story_request_ledger', 'import_jobs',
  ]) assert.ok(tables.has(table), table);
  const commentCols = new Set(sqlite.prepare('PRAGMA table_info(comments)').all().map((r) => r.name));
  for (const col of ['paragraph_id', 'paragraph_excerpt', 'is_spoiler', 'likes_count', 'edited_at']) {
    assert.ok(commentCols.has(col), col);
  }
  const importCols = new Set(sqlite.prepare('PRAGMA table_info(import_jobs)').all().map((r) => r.name));
  assert.ok(importCols.has('owner_id'));
  assert.ok(importCols.has('created_story_id'));
  assert.match(read('migrations/0028_comments_tickets_tts_requests_import.sql'), /Rollback/i);
});

test('paragraph anchor falls back after edits and rendered images stay safe', async () => {
  const md = await bundle('src/lib/markdown.ts');
  const before = md.extractParagraphAnchors('Mở đầu.\n\nLinh kiếm rung lên trong tay thiếu niên.\n\nKết thúc.');
  const after = md.extractParagraphAnchors('Đoạn mới chèn trước.\n\nMở đầu.\n\nLinh kiếm rung mạnh lên trong tay thiếu niên trẻ.\n\nKết thúc.');
  const resolved = md.resolveParagraphAnchor(after, {
    paragraphId: before[1].id,
    paragraphIndex: before[1].index,
    paragraphExcerpt: before[1].excerpt,
  });
  assert.equal(resolved.index, 2);
  const html = md.renderChapterMarkdown('Đoạn một.\n\n![Ảnh](https://example.test/a.png)\n\n![Xấu](javascript:alert(1))');
  assert.match(html, /data-p-id=/);
  assert.match(html, /tabindex="0"/);
  assert.match(html, /<img[^>]+https:\/\/example\.test\/a\.png/);
  assert.doesNotMatch(html, /<img[^>]+javascript:/);
});

test('paragraph comments support spoiler, replies, likes, report, edit window and moderation hiding', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const md = await bundle('src/lib/markdown.ts');
  const { sqlite, db } = seedDb();
  const paragraphs = md.extractParagraphAnchors('Đoạn mở đầu yên tĩnh.\n\nLinh kiếm rung lên trong tay thiếu niên.\n\nCánh cửa đá chậm rãi mở ra.');
  const comment = await social.postComment(db, {
    storyId: 'story1', chapterId: 'ch1', paragraphIndex: 1,
    paragraphId: paragraphs[1].id, paragraphExcerpt: paragraphs[1].excerpt,
    userId: reader.id, userName: reader.display_name, body: 'Đoạn này có chi tiết quan trọng.', isSpoiler: true,
  });
  const reply = await social.postComment(db, {
    storyId: 'story1', parentId: comment.id, userId: reader2.id,
    userName: reader2.display_name, body: 'Đồng ý với nhận xét này.',
  });
  assert.equal(reply.parent_id, comment.id);
  assert.equal(reply.paragraph_index, 1);
  assert.deepEqual(await social.toggleCommentLike(db, {
    commentId: comment.id, userId: reader2.id, userName: reader2.display_name,
  }), { liked: true, likesCount: 1 });
  const report1 = await social.reportComment(db, {
    commentId: comment.id, reporterId: reader2.id, reason: 'Cần kiểm tra nội dung này',
  });
  const report2 = await social.reportComment(db, {
    commentId: comment.id, reporterId: reader2.id, reason: 'Báo lại cùng nội dung',
  });
  assert.equal(report1.id, report2.id);
  const edited = await social.updateOwnComment(db, {
    commentId: comment.id, userId: reader.id, body: 'Đoạn này hé lộ chi tiết quan trọng.', isSpoiler: true,
  });
  assert.equal(edited.is_spoiler, 1);
  sqlite.prepare("UPDATE comments SET moderation_status='hidden' WHERE id=?").run(reply.id);
  const page = await social.listCommentsPage(db, {
    storyId: 'story1', chapterId: 'ch1', paragraphIndex: 1, paragraphId: paragraphs[1].id,
    currentParagraphs: paragraphs, viewerUserId: reader2.id, storyAuthorId: author.id,
    sort: 'best', page: 1, pageSize: 10,
  });
  assert.equal(page.total, 1);
  assert.equal(page.comments[0].viewer_liked, 1);
  assert.equal(page.comments[0].is_spoiler, 1);
  sqlite.prepare("UPDATE comments SET created_at=datetime('now','-31 minutes') WHERE id=?").run(comment.id);
  await assert.rejects(
    social.updateOwnComment(db, { commentId: comment.id, userId: reader.id, delete: true }),
    /30 phút/
  );
  for (let i = 0; i < 10; i++) {
    sqlite.prepare(`
      INSERT INTO comments (id, story_id, user_id, body, moderation_status)
      VALUES (?, 'story1', 'reader2', ?, 'visible')
    `).run(`spam-${i}`, `Spam ${i}`);
  }
  await assert.rejects(social.postComment(db, {
    storyId: 'story1', userId: reader2.id, userName: reader2.display_name, body: 'Thêm một bình luận nữa',
  }), /quá nhanh/);
});

test('review eligibility is flexible and edits preserve creation time with spoiler', async () => {
  const social = await bundle('src/lib/social-service.ts');
  const { sqlite, db } = seedDb();
  sqlite.prepare("INSERT INTO chapter_reads (id, user_id, story_id, chapter_id) VALUES ('read1','reader1','story1','ch1')").run();
  const before = await social.getReviewEligibility(db, 'story1', reader.id);
  assert.equal(before.requiredChapters, 2);
  assert.equal(before.eligible, false);
  await assert.rejects(social.upsertStoryReview(db, {
    storyId: 'story1', userId: reader.id, userName: reader.display_name,
    ratingScore: 5, body: 'Truyện rất cuốn hút.', isSpoiler: true,
  }), /ít nhất 2 chương/);
  sqlite.prepare("INSERT INTO chapter_reads (id, user_id, story_id, chapter_id) VALUES ('read2','reader1','story1','ch2')").run();
  await social.upsertStoryReview(db, {
    storyId: 'story1', userId: reader.id, userName: reader.display_name,
    ratingScore: 5, title: 'Hay', body: 'Truyện rất cuốn hút.', isSpoiler: true,
  });
  sqlite.prepare("UPDATE reviews SET created_at='2026-01-01 00:00:00' WHERE story_id='story1' AND user_id='reader1'").run();
  await social.upsertStoryReview(db, {
    storyId: 'story1', userId: reader.id, userName: reader.display_name,
    ratingScore: 4, title: 'Hay', body: 'Truyện cuốn hút, nhịp đầu hơi chậm.', isSpoiler: false,
  });
  const row = sqlite.prepare("SELECT * FROM reviews WHERE story_id='story1' AND user_id='reader1'").get();
  assert.equal(row.created_at, '2026-01-01 00:00:00');
  assert.equal(row.rating_score, 4);
  assert.equal(row.chapters_read_at_review, 2);
  assert.ok(row.updated_at);
});

test('error ticket keeps paragraph context, dedupes, hides private fields and notifies status', async () => {
  const support = await bundle('src/lib/support-service.ts');
  const md = await bundle('src/lib/markdown.ts');
  const { sqlite, db } = seedDb();
  const env = { DB: db };
  const paragraphs = md.extractParagraphAnchors('Đoạn mở đầu yên tĩnh.\n\nLinh kiếm rung lên trong tay thiếu niên.\n\nCánh cửa đá chậm rãi mở ra.');
  const ticket = await support.createFeedbackTicket(env, {
    ticketType: 'chapter', category: 'Báo lỗi chương', body: 'Đoạn này sai một chữ quan trọng.',
    chapterId: 'ch1', storyId: 'story1', reporterUser: reader,
    reporterContact: 'private@example.test', errorType: 'typo', severity: 'high',
    paragraphIndex: 1, paragraphId: paragraphs[1].id, paragraphExcerpt: paragraphs[1].excerpt,
    suggestedFix: 'Sửa thành linh kiếm rung mạnh.',
    attachment: { key: 'private-attachments/feedback/reader1/secret.png', name: 'secret.png', type: 'image/png', size: 123 },
  });
  assert.equal(ticket.paragraph_index, 1);
  assert.equal(ticket.error_type, 'typo');
  const duplicate = await support.createFeedbackTicket(env, {
    ticketType: 'chapter', category: 'Báo lỗi chương', body: 'Tôi cũng thấy lỗi ở đoạn này.',
    chapterId: 'ch1', storyId: 'story1', reporterUser: reader2,
    errorType: 'typo', severity: 'normal', paragraphIndex: 1, paragraphId: paragraphs[1].id,
  });
  assert.equal(duplicate.id, ticket.id);
  assert.equal(duplicate.deduplicated, true);
  assert.equal(sqlite.prepare('SELECT duplicate_count FROM feedback_tickets WHERE id=?').get(ticket.id).duplicate_count, 1);
  const reporterView = await support.getReporterFeedbackTicket(db, ticket.id, reader.id);
  assert.equal(reporterView.ticket.attachment_name, 'secret.png');
  assert.equal('reporter_contact' in reporterView.ticket, false);
  assert.equal('attachment_r2_key' in reporterView.ticket, false);
  await support.resolveFeedbackTicket(db, {
    id: ticket.id, status: 'in_progress', resolvedBy: 'Quản Trị', actorUserId: 'admin1', adminNote: 'Đang kiểm tra.',
  });
  await support.resolveFeedbackTicket(db, {
    id: ticket.id, status: 'resolved', resolvedBy: 'Quản Trị', actorUserId: 'admin1', adminNote: 'Đã sửa.',
  });
  const events = sqlite.prepare('SELECT to_status FROM feedback_ticket_events WHERE ticket_id=? ORDER BY created_at, rowid').all(ticket.id);
  assert.ok(events.some((event) => event.to_status === 'in_progress'));
  assert.ok(events.some((event) => event.to_status === 'resolved'));
  assert.ok(sqlite.prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE user_id='reader1' AND type='feedback_ticket_status'").get().cnt >= 2);
  assert.match(read('src/lib/r2.ts'), /private-attachments\//);
  assert.match(read('src/lib/r2.ts'), /detectImageType/);
});

test('TTS preferences, chunks, voice labels and listening position are normalized', async () => {
  const readerSvc = await bundle('src/lib/reader-service.ts');
  const { sqlite, db } = seedDb();
  const prefs = readerSvc.normalizeTtsPreferences({
    voice: 'sys:Microsoft%20HoaiMy%20Online|vi-VN', rate: 9, pitch: 0.1, volume: 2, continueNext: false,
  });
  assert.equal(prefs.voice, 'sys:Microsoft%20HoaiMy%20Online|vi-VN');
  assert.equal(prefs.rate, 2);
  assert.equal(prefs.pitch, 0.5);
  assert.equal(prefs.volume, 1);
  assert.equal(prefs.continueNext, false);
  await readerSvc.saveTtsPreferences(db, reader.id, prefs);
  assert.deepEqual(await readerSvc.getTtsPreferences(db, reader.id), prefs);
  const chunks = readerSvc.splitTtsText('Câu một rất dài '.repeat(30), 80);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 100));
  assert.equal(readerSvc.classifyVietnameseVoice('Microsoft HoaiMy Online', 'vi-VN').region, 'south');
  assert.equal(readerSvc.classifyVietnameseVoice('Microsoft NamMinh Online', 'vi-VN').gender, 'male');
  assert.equal(readerSvc.resolveListeningParagraphIndex(
    [{ index: 0, id: 'a' }, { index: 1, id: 'b' }],
    { paragraphIndex: 0, paragraphId: 'b' }
  ), 1);
  await readerSvc.saveListeningPosition(db, reader.id, {
    storyId: 'story1', chapterId: 'ch1', chapterNumber: 1, paragraphIndex: 1, paragraphId: 'para-b',
  });
  const row = sqlite.prepare("SELECT listening_paragraph_id FROM reading_history WHERE user_id='reader1' AND story_id='story1'").get();
  assert.equal(row.listening_paragraph_id, 'para-b');
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /showAutoplayPromptBanner\(\)/);
  assert.match(pages, /trang không tự phát âm thanh/);
  assert.match(pages, /mediaSession/);
  assert.match(pages, /tts-pitch/);
  assert.match(pages, /tts-continue-next/);
});

test('public uploader stats/follow and settings privacy do not expose email', async () => {
  const dot5 = await bundle('src/lib/dot5-service.ts');
  const { sqlite, db } = seedDb();
  sqlite.prepare(`
    INSERT INTO story_nomination_events (id, story_id, user_id, ticket_count, day_vn)
    VALUES ('nom1', 'story1', 'reader1', 3, '2026-12-29')
  `).run();
  const stats = await dot5.getPublicUploaderStats(db, author.id);
  assert.deepEqual(stats, {
    storyCount: 1, chapterCount: 20, wordCount: 20000,
    viewCount: 1000, nominationCount: 7, followerCount: 0,
  });
  const followed = await dot5.toggleUploaderFollow(db, reader, author.id);
  assert.equal(followed.following, true);
  assert.equal(followed.followerCount, 1);
  const settings = await dot5.saveUserSettings(db, author.id, { profile_public: false, show_library: false });
  assert.equal(settings.profile_public, 0);
  assert.equal(settings.show_library, 0);
  const profileUi = read('src/ui/profile-pages.tsx');
  const publicSection = profileUi.slice(profileUi.indexOf('export const PublicProfilePage'));
  assert.doesNotMatch(publicSection, /profile\.email/);
  assert.match(publicSection, /Theo dõi người đăng/);
  const exported = await dot5.exportOwnData(db, reader);
  assert.doesNotMatch(JSON.stringify(exported), /password_hash/);
});

test('story requests prevent duplicates and escrow refunds on expiry / releases on completion', async () => {
  const dot5 = await bundle('src/lib/dot5-service.ts');
  const { sqlite, db } = seedDb();
  const request = await dot5.createStoryRequest(db, reader, {
    originalTitle: 'Kiếm Đạo', vietnameseTitle: 'Kiếm Đạo Trường Sinh',
    originalAuthor: 'Tác Giả Gốc', workType: 'convert', deadlineDays: 7,
  });
  await assert.rejects(dot5.createStoryRequest(db, reader2, {
    originalTitle: 'Kiem Dao', vietnameseTitle: 'Kiếm Đạo Trường Sinh',
    originalAuthor: 'Tác Giả Gốc', workType: 'convert',
  }), /yêu cầu tương tự/);
  const donated = await dot5.donateToStoryRequest(db, reader2, request.id, 4);
  assert.equal(donated.escrowTotal, 4);
  assert.equal(donated.balance, 6);
  sqlite.prepare("UPDATE story_requests SET deadline_at=datetime('now','-1 minute') WHERE id=?").run(request.id);
  assert.equal(await dot5.expireStoryRequests(db), 1);
  assert.equal(sqlite.prepare("SELECT balance FROM user_nomination_wallets WHERE user_id='reader2'").get().balance, 10);
  assert.equal(sqlite.prepare('SELECT escrow_total FROM story_requests WHERE id=?').get(request.id).escrow_total, 0);

  const request2 = await dot5.createStoryRequest(db, reader, {
    originalTitle: 'Vạn Giới', vietnameseTitle: 'Vạn Giới Chí Tôn',
    originalAuthor: 'Tác Giả Hai', workType: 'translated', deadlineDays: 14,
  });
  await dot5.donateToStoryRequest(db, reader2, request2.id, 3);
  assert.equal(await dot5.transitionStoryRequest(db, request2.id, 'in_progress', author), true);
  assert.equal(await dot5.transitionStoryRequest(db, request2.id, 'completed', author, '', 'story1'), true);
  assert.equal(sqlite.prepare("SELECT balance FROM user_nomination_wallets WHERE user_id='author1'").get().balance, 5);
  assert.ok(sqlite.prepare("SELECT COUNT(*) AS cnt FROM story_request_ledger WHERE entry_type='escrow_release'").get().cnt >= 1);
  assert.match(read('src/ui/dot5-pages.tsx'), /không phải tiền thật|phiếu đề cử nội bộ/i);
});

test('settings email token is hashed, expiry is enforced and sessions revoke by version', async () => {
  const dot5 = await bundle('src/lib/dot5-service.ts');
  const { sqlite, db } = seedDb();
  const rawToken = 'a'.repeat(64);
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  sqlite.prepare(`
    INSERT INTO account_action_tokens (id, user_id, action_type, token_hash, new_email, expires_at)
    VALUES ('tok1', 'reader1', 'email_change', ?, 'new@example.test', datetime('now','+30 minutes'))
  `).run(tokenHash);
  assert.notEqual(sqlite.prepare("SELECT token_hash FROM account_action_tokens WHERE id='tok1'").get().token_hash, rawToken);
  const confirmed = await dot5.confirmEmailChange(db, rawToken);
  assert.equal(confirmed.userId, reader.id);
  assert.equal(confirmed.sessionVersion, 2);
  assert.equal(sqlite.prepare("SELECT email FROM users WHERE id='reader1'").get().email, 'new@example.test');
  await assert.rejects(dot5.confirmEmailChange(db, rawToken), /hết hạn|đã được dùng/);
  const revoked = await dot5.revokeAllSessions(db, { ...reader, email: 'new@example.test' });
  assert.equal(revoked, 3);
  assert.match(read('src/lib/auth.ts'), /cookieVersion !== currentVersion/);
  assert.match(read('src/ui/dot5-pages.tsx'), /2FA|hai yếu tố/i);
});

test('import preview reports duplicate/missing, commits once and preview rollback clears payload', async () => {
  const importer = await bundle('src/lib/import-service.ts');
  const { sqlite, db } = seedDb();
  const env = { DB: db };
  const source = [
    '# Chương 21: Mở màn mới', 'Nội dung chương hai mươi mốt đủ dài để kiểm thử import.',
    '# Chương 23: Bước ngoặt', 'Nội dung chương hai mươi ba đủ dài để kiểm thử import.',
    '# Chương 23: Trùng số', 'Nội dung khác nhưng trùng số chương trong cùng nguồn.',
  ].join('\n\n');
  const preview = await importer.createImportPreview(env, author, {
    name: 'fixture.md', type: 'text/markdown', bytes: new TextEncoder().encode(source),
    options: {
      targetStoryId: 'story1', publishChapters: true, publishStory: true,
      duplicateStrategy: 'skip', applyGlossary: false,
    },
  });
  assert.deepEqual(preview.report.missingNumbers, [22]);
  assert.equal(preview.report.duplicates, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS cnt FROM chapters WHERE story_id='story1' AND chapter_number IN (21,23)").get().cnt, 0);
  const committed = await importer.commitImportJob(env, author, preview.jobId);
  assert.equal(committed.imported, 2);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS cnt FROM chapters WHERE story_id='story1' AND chapter_number IN (21,23)").get().cnt, 2);
  const again = await importer.commitImportJob(env, author, preview.jobId);
  assert.equal(again.storyId, 'story1');

  const preview2 = await importer.createImportPreview(env, author, {
    name: 'fixture2.txt', type: 'text/plain',
    bytes: new TextEncoder().encode('# Chương 24: Hủy xem trước\n\nNội dung sẽ không được ghi.'),
    options: {
      targetStoryId: 'story1', publishChapters: false, publishStory: true,
      duplicateStrategy: 'skip', applyGlossary: false,
    },
  });
  await importer.rollbackImportPreview(db, author, preview2.jobId);
  const job = sqlite.prepare('SELECT status, payload_json FROM import_jobs WHERE id=?').get(preview2.jobId);
  assert.equal(job.status, 'rolled_back');
  assert.equal(job.payload_json, '[]');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS cnt FROM chapters WHERE story_id='story1' AND chapter_number=24").get().cnt, 0);
});

test('import parsers reject traversal, DOCX macros and EPUB XXE while accepting safe fixtures', async () => {
  const importer = await bundle('src/lib/import-service.ts');
  await assert.rejects(
    importer.parseImportSource({
      name: 'unsafe.zip', bytes: storedZip([['../evil.txt', '# Chương 1\n\nNội dung xấu']]),
    }),
    /không an toàn|traversal|đường dẫn/i
  );
  const docx = storedZip([
    ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="urn:x"><w:body><w:p><w:r><w:t>Chương 1: Khởi đầu</w:t></w:r></w:p><w:p><w:r><w:t>Nội dung DOCX an toàn.</w:t></w:r></w:p></w:body></w:document>'],
  ]);
  const docxChapters = await importer.parseImportSource({ name: 'safe.docx', bytes: docx });
  assert.equal(docxChapters.length, 1);
  assert.match(docxChapters[0].contentMd, /Nội dung DOCX/);
  const macroDocx = storedZip([
    ['word/document.xml', '<w:document xmlns:w="urn:x"><w:body><w:p><w:r><w:t>Chương 1</w:t></w:r></w:p></w:body></w:document>'],
    ['word/vbaProject.bin', 'macro'],
  ]);
  await assert.rejects(importer.parseImportSource({ name: 'macro.docx', bytes: macroDocx }), /macro/i);

  const epub = storedZip([
    ['META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'],
    ['OEBPS/content.opf', '<?xml version="1.0"?><package><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>'],
    ['OEBPS/c1.xhtml', '<html><body><h1>Chương 1: EPUB</h1><p>Nội dung EPUB an toàn.</p></body></html>'],
  ]);
  const epubChapters = await importer.parseImportSource({ name: 'safe.epub', bytes: epub });
  assert.equal(epubChapters.length, 1);
  assert.match(epubChapters[0].contentMd, /Nội dung EPUB/);
  const xxeEpub = storedZip([
    ['META-INF/container.xml', '<?xml version="1.0"?><!DOCTYPE container [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>'],
    ['content.opf', '<package><manifest/><spine/></package>'],
  ]);
  await assert.rejects(importer.parseImportSource({ name: 'xxe.epub', bytes: xxeEpub }), /DOCTYPE|ENTITY|XXE/i);
});

test('autosave, glossary and scheduled publication helpers persist safely', async () => {
  const studio = await bundle('src/lib/studio-service.ts');
  const { sqlite, db } = seedDb();
  const env = { DB: db };
  await studio.saveChapterAutosave(db, author, {
    draftKey: 'chapter:ch1', storyId: 'story1', chapterId: 'ch1',
    title: 'Chương 1 sửa', contentMd: 'Nội dung nháp tự động.',
    authorNoteTop: 'Đầu', authorNoteBottom: 'Cuối',
  });
  const draft = await studio.getChapterAutosave(db, author.id, 'chapter:ch1');
  assert.equal(draft.content_md, 'Nội dung nháp tự động.');
  await studio.upsertGlossaryTerm(db, author, {
    storyId: null, sourceTerm: 'linh kiếm', targetTerm: 'kiếm linh', note: 'Thuật ngữ mẫu',
  });
  const terms = await studio.listGlossaryTerms(db, author.id, 'story1');
  const applied = studio.applyGlossaryTerms('Linh kiếm và linh kiếm.', terms);
  assert.equal(applied.replacements, 2);
  assert.match(applied.text, /kiếm linh/);

  // datetime-local wall time in Asia/Ho_Chi_Minh (UTC+7), one hour ahead.
  const future = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const scheduled = await studio.scheduleChapterPublication(db, 'ch1', future);
  assert.equal(scheduled.scheduled, true);
  assert.equal(sqlite.prepare("SELECT is_published FROM chapters WHERE id='ch1'").get().is_published, 0);
  sqlite.prepare("UPDATE chapters SET scheduled_publish_at=datetime('now','-1 minute') WHERE id='ch1'").run();
  sqlite.prepare(`
    INSERT INTO stories (id, slug, title, summary, author_id, category_id, is_published, scheduled_publish_at)
    VALUES ('story-due', 'truyen-den-han', 'Truyện Đến Hạn', 'Tóm tắt', 'author1', 'cat1', 0, datetime('now','-1 minute'))
  `).run();
  const processed = await studio.processScheduledPublications(env);
  assert.equal(processed.stories, 1);
  assert.equal(processed.chapters, 1);
  assert.equal(sqlite.prepare("SELECT is_published FROM stories WHERE id='story-due'").get().is_published, 1);
  assert.equal(sqlite.prepare("SELECT is_published FROM chapters WHERE id='ch1'").get().is_published, 1);
});
