import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { bundle, root } from './helpers.mjs';

function makeStrictD1(sqlite) {
  const prepare = (sql) => {
    let binds = [];
    const stmt = {
      sql,
      bind(...values) {
        if (values.length > 100) {
          throw new Error(`D1_ERROR: too many SQL variables (${values.length} > 100) in: ${sql.slice(0, 120)}`);
        }
        for (const v of values) {
          if (v === undefined) {
            throw new Error(`D1_TYPE_ERROR: undefined bound in: ${sql.slice(0, 120)}`);
          }
        }
        binds = values;
        return stmt;
      },
      async first(colName) {
        const row = sqlite.prepare(sql).get(...binds) || null;
        if (row && colName) return row[colName] ?? null;
        return row;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...binds), success: true, meta: {} };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...binds);
        return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      },
    };
    return stmt;
  };
  return {
    prepare,
    async exec(sql) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    async batch(stmts) {
      // Real D1 batch returns result rows for SELECT statements.
      const out = [];
      for (const stmt of stmts) {
        out.push(/^\s*(SELECT|PRAGMA|WITH)\b/i.test(stmt.sql || '') ? await stmt.all() : await stmt.run());
      }
      return out;
    },
  };
}

function makeMemoryR2() {
  const store = new Map();
  return {
    store,
    async get(key) {
      const item = store.get(key);
      if (!item) return null;
      return {
        key,
        size: item.body.byteLength,
        etag: item.etag,
        httpEtag: `"${item.etag}"`,
        uploaded: item.uploaded,
        httpMetadata: item.httpMetadata || {},
        customMetadata: item.customMetadata || {},
        body: new ReadableStream({
          start(c) {
            c.enqueue(item.body);
            c.close();
          },
        }),
        async arrayBuffer() {
          return item.body.buffer.slice(item.body.byteOffset, item.body.byteOffset + item.body.byteLength);
        },
        async text() {
          return new TextDecoder().decode(item.body);
        },
        async json() {
          return JSON.parse(new TextDecoder().decode(item.body));
        },
        writeHttpMetadata() {},
      };
    },
    async head(key) {
      const item = store.get(key);
      if (!item) return null;
      return { key, size: item.body.byteLength, etag: item.etag, httpEtag: `"${item.etag}"` };
    },
    async put(key, value, opts = {}) {
      let bytes;
      if (value instanceof Uint8Array) bytes = value;
      else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
      else if (typeof value === 'string') bytes = new TextEncoder().encode(value);
      else bytes = new Uint8Array(0);
      const entry = {
        body: bytes,
        etag: Math.random().toString(36).slice(2),
        uploaded: new Date(),
        httpMetadata: opts.httpMetadata || {},
        customMetadata: opts.customMetadata || {},
      };
      store.set(key, entry);
      return { key, size: bytes.byteLength, etag: entry.etag };
    },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      for (const k of arr) store.delete(k);
    },
    async list(opts = {}) {
      const prefix = opts.prefix || '';
      const objects = [];
      for (const [key, item] of store.entries()) {
        if (key.startsWith(prefix)) {
          objects.push({ key, size: item.body.byteLength, etag: item.etag, uploaded: item.uploaded });
        }
      }
      return { objects, truncated: false };
    },
  };
}

function createTestEnv() {
  const sqlite = new DatabaseSync(':memory:');
  const migDir = path.join(root, 'migrations');
  for (const file of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      sqlite.exec(fs.readFileSync(path.join(migDir, file), 'utf8'));
    } catch {}
  }
  const shards = {};
  const shardMigDir = path.join(root, 'migrations_shard');
  for (let i = 1; i <= 9; i++) {
    const s = new DatabaseSync(':memory:');
    for (const file of fs.readdirSync(shardMigDir).filter((f) => f.endsWith('.sql')).sort()) {
      try {
        s.exec(fs.readFileSync(path.join(shardMigDir, file), 'utf8'));
      } catch {}
    }
    shards[`SHARD_${i}`] = makeStrictD1(s);
  }
  return {
    sqlite,
    env: {
      DB: makeStrictD1(sqlite),
      ...shards,
      MEDIA_BUCKET: makeMemoryR2(),
      APP_NAME: 'Thế Giới Mới',
      APP_URL: 'http://127.0.0.1:8788',
      APP_ENV: 'test',
      SESSION_SECRET: 'audit-regression-test-secret-32-chars!!',
      ALLOW_DEV_AUTH: 'true',
      ADMIN_EMAILS: 'admin@audit.test',
    },
  };
}

const workerPromise = bundle('src/index.tsx', 'omninovel-audit-reg-');
const ctx = { waitUntil() {}, passThroughOnException() {} };

test('draft story checkbox (is_draft=1) keeps story unpublished and redirects to studio manage page', async () => {
  const { default: worker } = await workerPromise;
  const { env } = createTestEnv();

  const loginForm = new URLSearchParams({ email: 'author@audit.test' });
  const loginRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/auth/dev-gmail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://127.0.0.1:8788' },
      body: loginForm,
    }),
    env,
    ctx
  );
  assert.equal(loginRes.status, 302);
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];

  const storyForm = new FormData();
  storyForm.set('title', 'Truyện Bản Nháp Bí Mật');
  storyForm.set('summary', 'Nội dung đang viết dở chưa muốn công khai.');
  storyForm.set('work_type', 'original');
  storyForm.set('is_draft', '1');

  const createRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/stories', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788' },
      body: storyForm,
    }),
    env,
    ctx
  );
  assert.equal(createRes.status, 302);
  const loc = createRes.headers.get('location') || '';
  assert.match(loc, /^\/studio\/story\/sty-/);

  const row = await env.DB.prepare('SELECT id, slug, is_published FROM stories WHERE title = ?')
    .bind('Truyện Bản Nháp Bí Mật')
    .first();
  assert.ok(row);
  assert.equal(row.is_published, 0);

  // Guest must receive 404 when visiting unpublished draft story URL
  const guestView = await worker.fetch(new Request(`http://127.0.0.1:8788/story/${row.slug}`), env, ctx);
  assert.equal(guestView.status, 404);
});

test('ReaderPage and AuthPage escape </script> payloads and activate register mode on /auth?mode=register', async () => {
  const { default: worker } = await workerPromise;
  const { env } = createTestEnv();

  // Check /auth?mode=register activates register tab & displays register form
  const authRes = await worker.fetch(new Request('http://127.0.0.1:8788/auth?mode=register&next=/studio'), env, ctx);
  assert.equal(authRes.status, 200);
  const authHtml = await authRes.text();
  assert.match(authHtml, /id="native-tab-register"[^>]*class="auth-subtab active"/);
  assert.match(authHtml, /id="native-form-login"[^>]*style="gap:14px;display:none;"/);

  // Create author + story + chapter with </script> in title to verify no raw </script> breaks out of inline JSON
  const loginRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/auth/dev-gmail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://127.0.0.1:8788' },
      body: new URLSearchParams({ email: 'xss@audit.test' }),
    }),
    env,
    ctx
  );
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];

  const sf = new FormData();
  sf.set('title', 'Kiếm Tiên </script><script>window.__xss=1</script>');
  sf.set('summary', 'Tóm tắt an toàn.');
  sf.set('work_type', 'original');
  await worker.fetch(
    new Request('http://127.0.0.1:8788/api/stories', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788' },
      body: sf,
    }),
    env,
    ctx
  );
  const story = await env.DB.prepare('SELECT id, slug FROM stories WHERE title LIKE ? LIMIT 1')
    .bind('Kiếm Tiên%')
    .first();
  assert.ok(story);

  const cf = new URLSearchParams({
    story_id: story.id,
    title: 'Chương 1 </script><script>alert(1)</script>',
    content_md: 'Đoạn văn thứ nhất của chương truyện thử nghiệm bảo mật.',
  });
  await worker.fetch(
    new Request('http://127.0.0.1:8788/api/chapters', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cf,
    }),
    env,
    ctx
  );

  const readerRes = await worker.fetch(new Request(`http://127.0.0.1:8788/story/${story.slug}/chapter/1`), env, ctx);
  assert.equal(readerRes.status, 200);
  const readerHtml = await readerRes.text();
  assert.doesNotMatch(readerHtml, /<\/script><script>window\.__xss=1/);
  assert.doesNotMatch(readerHtml, /<\/script><script>alert\(1\)/);
  assert.match(readerHtml, /\\u003c\/script>/);
});

test('D1 <= 100 SQL bound parameter limit holds for search and personalized recommendations with > 130 stories', async () => {
  const { default: worker } = await workerPromise;
  const { env, sqlite } = createTestEnv();

  sqlite.exec(`INSERT INTO users (id, email, username, display_name, role) VALUES ('u-bulk', 'bulk@audit.test', 'bulk_u', 'Bulk Author', 'author')`);
  sqlite.exec(`INSERT OR IGNORE INTO tags (id, slug, name, tag_type, usage_count) VALUES ('tag-hh', 'huyen-huyen', 'Huyền Huyễn', 'genre', 135)`);
  const insertStory = sqlite.prepare(
    `INSERT INTO stories (id, slug, title, summary, author_id, status, rating, work_type, is_published, chapter_count, views)
     VALUES (?, ?, ?, 'Hành trình tu tiên vượt thiên kiếp', 'u-bulk', 'ongoing', 'G', 'original', 1, 10, ?)`
  );
  const insertStoryTag = sqlite.prepare(`INSERT INTO story_tags (story_id, tag_id) VALUES (?, 'tag-hh')`);
  for (let i = 1; i <= 135; i++) {
    const sid = `st-many-${i}`;
    insertStory.run(sid, `tien-kiem-ky-${i}`, `Tiên Kiếm Kỳ Hiệp ${i}`, 1000 - i);
    insertStoryTag.run(sid);
  }

  // 1) Browse search matching all 135 stories + category/status/tag filters must NOT exceed 100 D1 bind params
  const browseRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/browse?keyword=tien+kiem&tag=huyen-huyen&status=ongoing'),
    env,
    ctx
  );
  assert.equal(browseRes.status, 200);
  const browseHtml = await browseRes.text();
  assert.match(browseHtml, /Tiên Kiếm Kỳ Hiệp 1/);

  // 2) Homepage recommendations across 135 candidate stories with tags must NOT exceed 100 D1 bind params
  const recSignals = Array.from({ length: 48 }, (_, idx) => `tien-kiem-ky-${idx + 1}`).join(',');
  const recRes = await worker.fetch(
    new Request(`http://127.0.0.1:8788/api/recommendations?limit=8&signals=${encodeURIComponent(recSignals)}`),
    env,
    ctx
  );
  assert.equal(recRes.status, 200);
  const recJson = await recRes.json();
  assert.ok(Array.isArray(recJson.items));
  assert.ok(recJson.items.length > 0);
});

test('Studio/Admin bulk hiding a packed chapter preserves its text and removes it from public pack', async () => {
  const { default: worker } = await workerPromise;
  const { env } = createTestEnv();

  const loginRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/auth/dev-gmail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://127.0.0.1:8788' },
      body: new URLSearchParams({ email: 'admin@audit.test' }),
    }),
    env,
    ctx
  );
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];

  const sf = new FormData();
  sf.set('title', 'Truyện Đóng Gói Gzip');
  sf.set('summary', 'Kiểm tra bảo toàn nội dung chương khi ẩn hàng loạt.');
  sf.set('work_type', 'original');
  await worker.fetch(
    new Request('http://127.0.0.1:8788/api/stories', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788' },
      body: sf,
    }),
    env,
    ctx
  );
  const story = await env.DB.prepare('SELECT id, slug FROM stories WHERE title = ? LIMIT 1')
    .bind('Truyện Đóng Gói Gzip')
    .first();

  for (const [num, text] of [
    [1, 'Nội dung chương một công khai giữ nguyên.'],
    [2, 'Nội dung chương hai cực kỳ quan trọng không được phép mất khi ẩn!'],
  ]) {
    await worker.fetch(
      new Request('http://127.0.0.1:8788/api/chapters', {
        method: 'POST',
        headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          story_id: story.id,
          title: `Chương ${num}`,
          content_md: text,
        }),
      }),
      env,
      ctx
    );
  }

  const ch2Before = await env.DB.prepare('SELECT id, pack_shard, content_md FROM chapters WHERE story_id = ? AND chapter_number = 2')
    .bind(story.id)
    .first();
  assert.ok(ch2Before);
  assert.ok(Number(ch2Before.pack_shard) >= 1, 'Chapter 2 should be packed into Gzip pack');
  assert.equal(ch2Before.content_md, '', 'Primary D1 content_md is purged after packing');

  // Bulk hide chapter 2 via Studio bulk endpoint
  const hideRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/studio/chapters/bulk', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/json' },
      body: JSON.stringify({ story_id: story.id, ids: [ch2Before.id], action: 'hide', confirm: '1' }),
    }),
    env,
    ctx
  );
  assert.equal(hideRes.status, 200);

  // Public pack 0 must NO LONGER leak chapter 2!
  const decodePackResponse = async (res) => {
    const raw = Buffer.from(await res.arrayBuffer());
    const text = res.headers.get('content-encoding') === 'gzip'
      ? zlib.gunzipSync(raw).toString('utf8')
      : raw.toString('utf8');
    return JSON.parse(text);
  };
  const packRes = await worker.fetch(
    new Request(`http://127.0.0.1:8788/api/stories/${story.id}/chapter-pack/0`),
    env,
    ctx
  );
  assert.equal(packRes.status, 200);
  const packJson = await decodePackResponse(packRes);
  assert.equal(packJson.chapters.some((c) => c.n === 2), false, 'Hidden chapter must be removed from public Gzip pack');

  // Author/Admin opening EditChapterPage or restoring chapter 2 must still have 100% of its text!
  const editRes = await worker.fetch(
    new Request(`http://127.0.0.1:8788/studio/chapter/${ch2Before.id}`, { headers: { Cookie: cookie } }),
    env,
    ctx
  );
  assert.equal(editRes.status, 200);
  const editHtml = await editRes.text();
  assert.match(editHtml, /Nội dung chương hai cực kỳ quan trọng không được phép mất khi ẩn!/);

  // Restore chapter 2 -> back in public pack with full text
  const restoreRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/studio/chapters/bulk', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/json' },
      body: JSON.stringify({ story_id: story.id, ids: [ch2Before.id], action: 'restore', confirm: '1' }),
    }),
    env,
    ctx
  );
  assert.equal(restoreRes.status, 200);
  const packAfter = await decodePackResponse(
    await worker.fetch(new Request(`http://127.0.0.1:8788/api/stories/${story.id}/chapter-pack/0`), env, ctx)
  );
  const restoredCh2 = packAfter.chapters.find((c) => c.n === 2);
  assert.ok(restoredCh2);
  assert.match(restoredCh2.md, /Nội dung chương hai cực kỳ quan trọng/);
});


test('Exclusive-original early-access chapter never enters public pack, even via admin pack run', async () => {
  const { default: worker } = await workerPromise;
  const { env, sqlite } = createTestEnv();
  const loginRes = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/auth/dev-gmail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://127.0.0.1:8788' },
      body: new URLSearchParams({ email: 'admin@audit.test' }),
    }),
    env,
    ctx
  );
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];
  const sf = new FormData();
  sf.set('title', 'Truyện Gốc Độc Quyền Đọc Sớm');
  sf.set('summary', 'Kiểm tra chương đọc sớm không rò qua pack công khai.');
  sf.set('work_type', 'original');
  await worker.fetch(
    new Request('http://127.0.0.1:8788/api/stories', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788' },
      body: sf,
    }),
    env,
    ctx
  );
  const story = await env.DB.prepare('SELECT id, slug FROM stories WHERE title = ? LIMIT 1')
    .bind('Truyện Gốc Độc Quyền Đọc Sớm')
    .first();
  assert.ok(story);
  sqlite.prepare('UPDATE stories SET is_exclusive_original = 1 WHERE id = ?').run(story.id);
  sqlite.exec(
    "INSERT OR REPLACE INTO coin_settings (id, author_share_percent, vip_pool_share_percent, default_price_coins, early_access_days, early_access_from) VALUES (1, 60, 50, 3, 3, datetime('now', '-1 day'))"
  );

  // Chapters 1-10 are the free sample; the early-access gate starts at 11.
  for (let n = 1; n <= 10; n++) {
    await worker.fetch(
      new Request('http://127.0.0.1:8788/api/chapters', {
        method: 'POST',
        headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ story_id: story.id, title: `Chương ${n}`, content_md: `Nội dung mẫu chương ${n}.` }),
      }),
      env,
      ctx
    );
  }
  const secret = 'Chính văn đọc sớm tuyệt đối không được nằm trong pack CDN công khai.';
  await worker.fetch(
    new Request('http://127.0.0.1:8788/api/chapters', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ story_id: story.id, title: 'Chương 11', content_md: secret }),
    }),
    env,
    ctx
  );

  const rowAfterPublish = await env.DB.prepare(
    'SELECT pack_shard, content_shard, content_md FROM chapters WHERE story_id = ? AND chapter_number = 11'
  ).bind(story.id).first();
  assert.equal(Number(rowAfterPublish.pack_shard), 0, 'early-access chapter must stay unpacked');
  assert.equal(rowAfterPublish.content_md, secret, 'early-access prose must be preserved in D1');

  const guest = await worker.fetch(new Request(`http://127.0.0.1:8788/story/${story.slug}/chapter/11`), env, ctx);
  assert.equal(guest.status, 402);
  assert.doesNotMatch(await guest.text(), /Chính văn đọc sớm tuyệt đối/);

  // The exact trigger of the 2026-12-30 leak: admin "pack legacy chapters" run.
  const packRun = await worker.fetch(
    new Request('http://127.0.0.1:8788/api/admin/shards/migrate-legacy', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788' },
    }),
    env,
    ctx
  );
  assert.equal(packRun.status, 302);
  const rowAfterPackRun = await env.DB.prepare(
    'SELECT pack_shard, content_md FROM chapters WHERE story_id = ? AND chapter_number = 11'
  ).bind(story.id).first();
  assert.equal(Number(rowAfterPackRun.pack_shard), 0, 'admin pack run must not pack early-access chapter');
  assert.equal(rowAfterPackRun.content_md, secret);

  // After the early-access window expires the chapter packs normally.
  sqlite.prepare("UPDATE chapters SET published_at = datetime('now', '-4 days') WHERE story_id = ?").run(story.id);
  await worker.fetch(
    new Request('http://127.0.0.1:8788/api/admin/shards/migrate-legacy', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'http://127.0.0.1:8788' },
    }),
    env,
    ctx
  );
  const packRes = await worker.fetch(
    new Request(`http://127.0.0.1:8788/api/stories/${story.id}/chapter-pack/0`),
    env,
    ctx
  );
  assert.equal(packRes.status, 200);
  const raw = Buffer.from(await packRes.arrayBuffer());
  const text = packRes.headers.get('content-encoding') === 'gzip' ? zlib.gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  const packJson = JSON.parse(text);
  assert.equal(packJson.chapters.some((c) => c.n === 11 && c.md === secret), true);
});

test('Web, iOS, and Android UI/CSS invariants (anti-copy editable inputs, non-overlapping fixed bars, reader paper contrast)', () => {
  const layout = fs.readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');
  const pages = fs.readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');

  // Anti-copy guard allows copy/cut inside editable inputs & handles iOS Safari Text nodes (nodeType === 3)
  assert.match(layout, /el\.nodeType === 3 \? el\.parentElement : el/);
  assert.match(layout, /document\.addEventListener\('copy',\s*function\(e\)\s*\{\s*if \(isEditableTarget\(e\.target\)\) return;/);
  assert.match(layout, /document\.addEventListener\('cut',\s*function\(e\)\s*\{\s*if \(isEditableTarget\(e\.target\)\) return;/);

  // Mobile fixed bars do not collide (.reader-mobile-bar at 72px, .tts-floating-bar at 138px, focus-exit at top)
  assert.match(layout, /\.reader-mobile-bar \{[\s\S]{0,160}bottom: calc\(72px \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(layout, /\.tts-floating-bar \{\s*bottom: calc\(138px \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(layout, /body\.reader-focus-mode \.reader-focus-exit \{\s*top: calc\(12px \+ env\(safe-area-inset-top, 0px\)\);/);

  // Reader paper scopes surface/text/muted CSS vars so dark theme + light paper never renders white-on-white text
  assert.match(layout, /\.reader-paper\[data-reader-bg="light"\] \{[\s\S]{0,240}--text: #1f2937;/);
  assert.match(layout, /\.reader-paper\[data-reader-bg="dark"\] \{[\s\S]{0,240}--text: #e5e7eb;/);

  // Duplicate #collections-manage removed in AdminPage (only 1 id="collections-manage")
  const colMatches = pages.match(/id="collections-manage"/g) || [];
  assert.equal(colMatches.length, 1);
});
