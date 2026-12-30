import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// Incident 2026-12-30: D1 overloaded on GET chapter 22. Non-essential
// queries must degrade, essential access queries retry then fail closed,
// and ensure-schema guards must not storm DDL on a migrated database.

const OVERLOAD = new Error(
  'D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.'
);

test('withD1Retry retries overload then succeeds; other errors throw at once', async () => {
  const mod = await bundle('src/lib/d1-resilience.ts', 'omninovel-d1res-');
  let calls = 0;
  const out = await mod.withD1Retry(
    async () => {
      calls += 1;
      if (calls < 3) throw OVERLOAD;
      return 'ok';
    },
    { sleepFn: async () => {} }
  );
  assert.equal(out, 'ok');
  assert.equal(calls, 3);

  let calls2 = 0;
  await assert.rejects(
    mod.withD1Retry(
      async () => {
        calls2 += 1;
        throw new Error('no such table: x');
      },
      { sleepFn: async () => {} }
    ),
    /no such table/
  );
  assert.equal(calls2, 1);

  // Exhausted retries propagate (fail-closed for access decisions).
  await assert.rejects(
    mod.withD1Retry(
      async () => {
        throw OVERLOAD;
      },
      { attempts: 2, sleepFn: async () => {} }
    ),
    /overloaded/
  );
});

test('optionalD1 degrades non-essential sections to fallback', async () => {
  const mod = await bundle('src/lib/d1-resilience.ts', 'omninovel-d1res-');
  assert.equal(await mod.optionalD1(async () => { throw OVERLOAD; }, 0), 0);
  assert.deepEqual(await mod.optionalD1(async () => { throw OVERLOAD; }, []), []);
  assert.equal(await mod.optionalD1(async () => 7, 0), 7);
});

test('ensureCoinSchema on migrated DB is one sentinel read, no DDL storm', async () => {
  const mod = await bundle('src/lib/coin-service.ts', 'omninovel-coin-');
  const sqls = [];
  const db = {
    prepare(sql) {
      sqls.push(sql);
      return {
        bind() { return this; },
        async first() { return { cnt: 3 }; },
        async all() { return { results: [] }; },
        async run() { return {}; },
      };
    },
    async batch() { return []; },
  };
  await Promise.all(Array.from({ length: 6 }, () => mod.ensureCoinSchema(db)));
  assert.ok(sqls.length <= 6, `expected <=6 sentinel reads, got ${sqls.length}`);
  assert.ok(sqls.every((s) => s.includes('sqlite_master')), sqls.join('\n'));
  const before = sqls.length;
  await mod.ensureCoinSchema(db);
  assert.equal(sqls.length, before);
});

test('chapter route: secondary queries optional, coin gate fail-closed, no prod ensure bundle', () => {
  const src = readFileSync(path.join(root, 'src/index.tsx'), 'utf8');
  assert.match(src, /optionalD1\(\(\) => listCommentsPage/);
  assert.match(src, /optionalD1\(\(\) => getParagraphCommentCounts/);
  assert.match(src, /withD1Retry\(\(\) => getStoryCoinConfig/);
  assert.match(src, /withD1Retry\(\(\) => getStoryBySlug/);
  assert.match(src, /APP_ENV \|\| ''\)\.toLowerCase\(\) !== 'production'/);
  const social = readFileSync(path.join(root, 'src/lib/social-service.ts'), 'utf8');
  assert.ok(!social.includes('CREATE TABLE IF NOT EXISTS vip_entitlements (user_id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, vip_until TEXT NOT NULL, updated_at TEXT NOT NULL)`).run()'));
});
