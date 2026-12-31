import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

const read = (p) => readFileSync(path.join(root, p), 'utf8');

// --- Fakes ---------------------------------------------------------------

class FakeBucket {
  constructor() {
    this.store = new Map();
  }
  async put(key, value, options = {}) {
    const bytes =
      typeof value === 'string'
        ? new TextEncoder().encode(value)
        : value instanceof Uint8Array
          ? value
          : new Uint8Array(value);
    this.store.set(key, {
      bytes,
      httpMetadata: options.httpMetadata || {},
      customMetadata: options.customMetadata || {},
    });
    return { key, size: bytes.length };
  }
  #body(key, entry, range) {
    const bytes = range
      ? entry.bytes.slice(range.offset, range.offset + range.length)
      : entry.bytes;
    return {
      key,
      size: entry.bytes.length,
      httpEtag: `"${key}"`,
      customMetadata: entry.customMetadata,
      body: new Response(bytes).body,
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      text: async () => new TextDecoder().decode(bytes),
      writeHttpMetadata(headers) {
        if (entry.httpMetadata.contentType) headers.set('content-type', entry.httpMetadata.contentType);
        if (entry.httpMetadata.contentEncoding) headers.set('content-encoding', entry.httpMetadata.contentEncoding);
        if (entry.httpMetadata.cacheControl) headers.set('cache-control', entry.httpMetadata.cacheControl);
      },
    };
  }
  async get(key, options) {
    const entry = this.store.get(key);
    return entry ? this.#body(key, entry, options?.range) : null;
  }
  async head(key) {
    const entry = this.store.get(key);
    return entry ? { key, size: entry.bytes.length, httpEtag: `"${key}"` } : null;
  }
  async delete(keys) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.store.delete(k);
  }
  async list({ prefix = '', limit = 1000 } = {}) {
    const objects = [...this.store.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .slice(0, limit)
      .map(([key, v]) => ({ key, size: v.bytes.length, uploaded: new Date() }));
    return { objects, truncated: false, cursor: undefined };
  }
}

function fakeD1(db) {
  return {
    prepare(sql) {
      const stmt = {
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async first() {
          return db.prepare(sql).get(...this.args) ?? null;
        },
        async all() {
          return { results: db.prepare(sql).all(...this.args) };
        },
        async run() {
          const r = db.prepare(sql).run(...this.args);
          return { meta: { changes: Number(r.changes || 0) } };
        },
      };
      return stmt;
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

// --- C1: private bucket ----------------------------------------------------

test('C1 wrangler binds PRIVATE_BUCKET in production and staging', () => {
  const prod = read('wrangler.toml');
  assert.match(prod, /binding = "PRIVATE_BUCKET"\s*\nbucket_name = "omninovel-private"/);
  const staging = readFileSync(path.join(root, '..', 'wrangler.staging.toml'), 'utf8');
  assert.match(staging, /binding = "PRIVATE_BUCKET"\s*\nbucket_name = "omninovel-private-staging"/);
  assert.match(read('src/types.ts'), /PRIVATE_BUCKET\?: R2Bucket/);
});

test('C1 private writes go to PRIVATE_BUCKET and clear the legacy CDN copy', async () => {
  const r2 = await bundle('src/lib/r2.ts');
  const media = new FakeBucket();
  const priv = new FakeBucket();
  const env = { MEDIA_BUCKET: media, PRIVATE_BUCKET: priv };
  await media.put('private-chapters/s1/c1.md.gz', 'old-secret');
  await r2.putR2Object(env, 'private-chapters/s1/c1.md.gz', 'new-secret');
  assert.equal(media.store.has('private-chapters/s1/c1.md.gz'), false);
  assert.equal(new TextDecoder().decode(priv.store.get('private-chapters/s1/c1.md.gz').bytes), 'new-secret');
  // Public keys still go to the media bucket.
  await r2.putR2Object(env, 'covers/x.webp', 'img');
  assert.equal(media.store.has('covers/x.webp'), true);
  assert.equal(priv.store.has('covers/x.webp'), false);
});

test('C1 private reads fall back to legacy bucket and migrate on read', async () => {
  const r2 = await bundle('src/lib/r2.ts');
  const media = new FakeBucket();
  const priv = new FakeBucket();
  const env = { MEDIA_BUCKET: media, PRIVATE_BUCKET: priv };
  await media.put('epubs/story1-c10-w100.epub', 'epub-bytes', {
    httpMetadata: { contentType: 'application/epub+zip' },
  });
  const obj = await r2.getR2Object(env, 'epubs/story1-c10-w100.epub');
  assert.equal(await obj.text(), 'epub-bytes');
  assert.equal(media.store.has('epubs/story1-c10-w100.epub'), false, 'legacy copy deleted');
  assert.equal(priv.store.has('epubs/story1-c10-w100.epub'), true, 'copied to private');
  assert.equal(
    priv.store.get('epubs/story1-c10-w100.epub').httpMetadata.cacheControl,
    'private, no-store'
  );
});

test('C1 range read of legacy TTS audio migrates the full object first', async () => {
  const r2 = await bundle('src/lib/r2.ts');
  const media = new FakeBucket();
  const priv = new FakeBucket();
  const env = { MEDIA_BUCKET: media, PRIVATE_BUCKET: priv };
  await media.put('private-tts/chapter/s/c/hash.mp3', '0123456789');
  const obj = await r2.getR2Object(env, 'private-tts/chapter/s/c/hash.mp3', {
    range: { offset: 2, length: 3 },
  });
  assert.equal(await obj.text(), '234');
  assert.equal(new TextDecoder().decode(priv.store.get('private-tts/chapter/s/c/hash.mp3').bytes), '0123456789');
  assert.equal(media.store.has('private-tts/chapter/s/c/hash.mp3'), false);
});

test('C1 delete removes private keys from both buckets; serveMedia blocks them', async () => {
  const r2 = await bundle('src/lib/r2.ts');
  const media = new FakeBucket();
  const priv = new FakeBucket();
  const env = { MEDIA_BUCKET: media, PRIVATE_BUCKET: priv, R2_CDN_URL: 'https://cdn.example.test' };
  await media.put('private-attachments/feedback/u/1.png', 'a');
  await priv.put('private-attachments/feedback/u/1.png', 'a');
  await r2.deleteR2Object(env, 'private-attachments/feedback/u/1.png');
  assert.equal(media.store.size + priv.store.size, 0);
  for (const key of [
    'private-chapters/s/c.md.gz',
    'private-tts/chapter/s/c/h.mp3',
    'private-attachments/feedback/u/1.png',
    'epubs/s.epub',
  ]) {
    const res = await r2.serveMediaFromR2(env, key);
    assert.equal(res.status, 403, key);
  }
});

test('C1 cron batch migrates at most the limit and reports remaining', async () => {
  const r2 = await bundle('src/lib/r2.ts');
  const media = new FakeBucket();
  const priv = new FakeBucket();
  const env = { MEDIA_BUCKET: media, PRIVATE_BUCKET: priv };
  for (let i = 0; i < 5; i++) await media.put(`private-chapters/s/c${i}.md.gz`, `x${i}`);
  await media.put('packs/s/p50-0.json.gz', 'public');
  const first = await r2.migratePrivateR2Batch(env, 2);
  assert.equal(first.moved, 2);
  const second = await r2.migratePrivateR2Batch(env, 200);
  assert.equal(second.moved, 3);
  assert.equal(second.remaining, false);
  assert.equal(media.store.has('packs/s/p50-0.json.gz'), true, 'public packs untouched');
  const third = await r2.migratePrivateR2Batch(env, 200);
  assert.deepEqual(third, { moved: 0, failed: 0, remaining: false });
});

test('C1 public TOC object carries no chapter id; read state matches by number', () => {
  const shard = read('src/lib/shard-service.ts');
  const toc = shard.slice(shard.indexOf('syncStoryTocToR2'), shard.indexOf('buildPackKey'));
  assert.doesNotMatch(toc, /id: c\.id/);
  assert.doesNotMatch(toc, /SELECT id, chapter_number/);
  const api = read('src/routes/api.ts');
  assert.match(api, /readSet\.has\(ch\.chapter_number\)/);
});

test('C1 scheduled handler isolates jobs and runs the private migration', () => {
  const index = read('src/index.tsx');
  assert.match(index, /runJob\('migratePrivateR2Batch', \(\) => migratePrivateR2Batch\(env, 200\)\)/);
  assert.match(index, /runJob\('processScheduledPublications'/);
  assert.match(index, /runJob\('flushPendingViews'/);
});

// --- T2 --------------------------------------------------------------------

test('T2 chapter update only resolves a feedback ticket for that chapter/manager', () => {
  const api = read('src/routes/api.ts');
  assert.match(api, /SELECT chapter_id, story_id FROM feedback_tickets WHERE id = \?/);
  assert.match(api, /ticket\.chapter_id === chapterId/);
  assert.match(api, /feedbackResolved/);
});

// --- T4 --------------------------------------------------------------------

test('T4 challenge leaderboard/entries/votes filter draft-hidden-deleted stories', () => {
  const svc = read('src/lib/advanced-service.ts');
  assert.match(svc, /challengeStoryVisibilityClause/);
  assert.match(svc, /s\.deleted_at IS NULL\) OR s\.author_id = \?/);
  assert.match(svc, /entry\.moderation_status !== 'visible'/);
  const phase3 = read('src/routes/phase3-api.ts');
  // submit requires public story or own story
  assert.match(phase3, /Chỉ gửi được truyện đã xuất bản công khai hoặc truyện của chính bạn/);
});

test('T4 collection/series items filter and add-item eligibility', () => {
  const social = read('src/lib/social-service.ts');
  assert.match(social, /export async function isStoryAddableBy/);
  assert.match(social, /if \(!\(await isStoryAddableBy\(db, storyId, actorId\)\)\) return false;/g);
  const index = read('src/index.tsx');
  // collection + series detail queries carry the visibility clause
  assert.equal((index.match(/OR s\.author_id = \?/g) || []).length >= 2, true);
  const socialApi = read('src/routes/social-api.ts');
  assert.match(socialApi, /addStoryToCollection\(c\.env\.DB, col\.id, storyId, curatorNote, user\.id\)/);
  assert.match(socialApi, /addStoryToSeries\(c\.env\.DB, seriesId, storyId, user\.id\)/);
});

// --- T6 --------------------------------------------------------------------

test('T6 scheduled publications respect moderation/deleted and empty chapters', () => {
  const studio = read('src/lib/studio-service.ts');
  const fn = studio.slice(studio.indexOf('processScheduledPublications'));
  assert.match(fn, /COALESCE\(moderation_status, 'visible'\) = 'visible'\s*\n\s*AND deleted_at IS NULL\s*\n\s*ORDER BY scheduled_publish_at ASC/);
  assert.match(fn, /COALESCE\(s\.moderation_status, 'visible'\) = 'visible'/);
  assert.match(fn, /ORDER BY c\.scheduled_publish_at ASC/);
  // empty chapter clears its schedule instead of blocking the queue
  assert.match(fn, /Empty chapter: clear its schedule/);
});

// --- T7 --------------------------------------------------------------------

test('T7 safeLocalPath blocks // and /\\ open redirects', async () => {
  const { safeLocalPath } = await bundle('src/lib/dot5-schema.ts');
  assert.equal(safeLocalPath('/story/abc', ''), '/story/abc');
  assert.equal(safeLocalPath('//evil.example', ''), '');
  assert.equal(safeLocalPath('/\\evil.example', ''), '');
  assert.equal(safeLocalPath('\\\\evil.example', ''), '');
  assert.equal(safeLocalPath('https://evil.example', ''), '');
  assert.equal(safeLocalPath('', '/'), '/');
  // No inline safeNext checks remain outside the helper itself.
  for (const f of ['src/routes/api.ts', 'src/index.tsx']) {
    assert.doesNotMatch(read(f), /startsWith\('\/'\) && !\w+\.startsWith\('\/\/'\)/, f);
  }
  const api = read('src/routes/api.ts');
  assert.match(api, /redirectTo: safeNext \|\|/, 'Clerk JSON redirectTo uses safeLocalPath result');
});

// --- T3 --------------------------------------------------------------------

test('T3 sensitive rate limits fall back to D1 and fail closed without migration', async () => {
  const upstash = await bundle('src/lib/upstash-service.ts');
  const db = new DatabaseSync(':memory:');
  const env = { DB: fakeD1(db), APP_ENV: 'production' };
  // No Upstash configured + migration not applied: sensitive scope fails closed.
  const closed = await upstash.checkUpstashRateLimit(env, {
    scope: 'auth_login', actor: '1.2.3.4', limit: 15, windowSeconds: 60,
  });
  assert.equal(closed.allowed, false);
  // Non-sensitive scope still fails open.
  const open = await upstash.checkUpstashRateLimit(env, {
    scope: 'submit_feedback', actor: '1.2.3.4', limit: 8, windowSeconds: 300,
  });
  assert.equal(open.allowed, true);
  // Apply migration 0035: D1 fallback enforces the limit.
  db.exec(read('migrations/0035_rate_limit_buckets.sql'));
  const input = { scope: 'chapter_unlock', actor: '1.2.3.4:ch1', limit: 2, windowSeconds: 600 };
  assert.equal((await upstash.checkUpstashRateLimit(env, input)).allowed, true);
  assert.equal((await upstash.checkUpstashRateLimit(env, input)).allowed, true);
  const blocked = await upstash.checkUpstashRateLimit(env, input);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
  // Actor is hashed, never stored raw.
  const keys = db.prepare('SELECT bucket_key FROM rate_limit_buckets').all().map((r) => r.bucket_key);
  assert.ok(keys.every((k) => !k.includes('1.2.3.4')));
});

// --- T5 --------------------------------------------------------------------

test('T5 money/key/whitelist admin routes require super_admin', () => {
  const api = read('src/routes/api.ts');
  const superRoutes = [
    '/admin/whitelist', '/admin/whitelist/remove',
    '/admin/email/settings', '/admin/sentry/settings', '/admin/clerk/settings',
    '/admin/posthog/settings', '/admin/upstash/settings', '/admin/pinecone/settings',
    '/admin/vip/settings', '/admin/coin/settings', '/admin/payos/manual-activate',
    '/admin/payout/settings', '/admin/payout/batches', '/admin/payout/vip-pool/allocate',
    '/admin/payout/items/:itemId/reveal', '/admin/payout/batches/:batchId/csv',
  ];
  for (const route of superRoutes) {
    const at = api.indexOf(`'${route}'`);
    assert.ok(at >= 0, route);
    const guard = api.slice(at, at + 400);
    assert.match(guard, /user\.role !== 'super_admin'/, route);
  }
  // Plain admin keeps moderation/story/member surfaces.
  const adminApi = read('src/routes/admin-api.ts');
  assert.match(adminApi, /adminApiRoutes\.post\('\/admin\/moderation\/action'/);
  assert.match(adminApi, /function requireAdmin/);
  // Bulk role grants are supreme-only too.
  assert.match(adminApi, /action === 'role' && user\.role !== 'super_admin'/);
});

// --- Low -------------------------------------------------------------------

test('announcement cta_url only allows internal/http(s)/mailto', async () => {
  const { sanitizeAnnouncementCtaUrl } = await bundle('src/lib/support-service.ts');
  assert.equal(sanitizeAnnouncementCtaUrl('/feedback'), '/feedback');
  assert.equal(sanitizeAnnouncementCtaUrl('https://example.com/x'), 'https://example.com/x');
  assert.equal(sanitizeAnnouncementCtaUrl('mailto:a@b.com'), 'mailto:a@b.com');
  assert.equal(sanitizeAnnouncementCtaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAnnouncementCtaUrl('//evil.example'), '');
  assert.equal(sanitizeAnnouncementCtaUrl('/\\evil.example'), '');
  assert.equal(sanitizeAnnouncementCtaUrl('data:text/html,x'), '');
});

test('avatar URL rejects protocol-relative //host', () => {
  const phase3 = read('src/routes/phase3-api.ts');
  assert.match(phase3, /submittedAvatarUrl/);
  assert.match(phase3, /protocol-relative/);
  const re = /^(https:\/\/|\/(?![/\\]))/i;
  assert.equal(re.test('//evil.example/x.png'), false);
  assert.equal(re.test('/\\evil.example/x.png'), false);
  assert.equal(re.test('https://cdn.example/x.png'), true);
  assert.equal(re.test('/media/avatars/x.png'), true);
});

test('markdown blockquote renders <br /> instead of literal text', async () => {
  const { renderChapterMarkdown } = await bundle('src/lib/markdown.ts');
  const html = renderChapterMarkdown('> dòng một\n> dòng hai **đậm**');
  assert.match(html, /<blockquote[^>]*>dòng một<br \/>dòng hai <strong>đậm<\/strong><\/blockquote>/);
  assert.doesNotMatch(html, /&lt;br/);
});
