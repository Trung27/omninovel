import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// Incident 2027-01-01 06:49 VN (Hoang screenshot via CEO, Sentry event
// be5e08fe...): POST /api/telemetry/posthog 500'd with
// "D1_ERROR: Currently processing a long-running import" from
// getPostHogConfig while a bulk chapter import held D1. Telemetry is
// non-essential: it must fail open (stale cache -> env -> skipped),
// never 500, and transient D1 weather must not fire Sentry.

const IMPORT_ERR = new Error('D1_ERROR: Currently processing a long-running import.');

function busyDb() {
  return {
    prepare() {
      return {
        bind() { return this; },
        async first() { throw IMPORT_ERR; },
        async all() { throw IMPORT_ERR; },
        async run() { throw IMPORT_ERR; },
      };
    },
    async batch() { throw IMPORT_ERR; },
  };
}

test('getPostHogConfig fails open to env config when D1 is importing', async () => {
  const mod = await bundle('src/lib/posthog-service.ts', 'omninovel-ph-');
  const cfg = await mod.getPostHogConfig({
    DB: busyDb(),
    POSTHOG_API_KEY: 'phc_testkey123456',
    POSTHOG_HOST: 'https://eu.i.posthog.com',
  });
  assert.equal(cfg.keySource, 'env');
  assert.equal(cfg.isReady, true);
  assert.equal(cfg.apiHost, 'https://eu.i.posthog.com');
});

test('getPostHogConfig with no env key degrades to skipped, never throws', async () => {
  const mod = await bundle('src/lib/posthog-service.ts', 'omninovel-ph-');
  const cfg = await mod.getPostHogConfig({ DB: busyDb() });
  assert.equal(cfg.keySource, 'none');
  assert.equal(cfg.isReady, false);
  // capture path also resolves instead of rejecting into the background.
  const res = await mod.capturePostHogEvent(
    { DB: busyDb() },
    { source: 'browser', event: '$pageview', path: '/' }
  );
  assert.equal(res.status, 'skipped');
  // Admin analytics tail degrades to empty instead of 500-ing /admin.
  assert.deepEqual(await mod.getRecentAnalyticsLogs(busyDb(), 20), []);
});

test('ensurePostHogTables: sentinel read on migrated DB, no DDL when check fails', async () => {
  const mod = await bundle('src/lib/posthog-service.ts', 'omninovel-ph-');
  const sqls = [];
  let batches = 0;
  const migrated = {
    prepare(sql) {
      sqls.push(sql);
      return {
        bind() { return this; },
        async first() { return { cnt: 3 }; },
        async all() { return { results: [] }; },
        async run() { return {}; },
      };
    },
    async batch() { batches += 1; return []; },
  };
  await mod.ensurePostHogTables(migrated);
  assert.equal(batches, 0);
  assert.ok(sqls.every((s) => s.includes('sqlite_master')), sqls.join('\n'));

  const mod2 = await bundle('src/lib/posthog-service.ts', 'omninovel-ph-');
  await mod2.ensurePostHogTables(busyDb()); // must not throw or run DDL
});

test('global handler: transient D1 is 503 without Sentry, real bugs still report', () => {
  const index = readFileSync(path.join(root, 'src/index.tsx'), 'utf8');
  assert.match(index, /const isTransientD1 = !isD1QuotaExceeded && isD1OverloadError\(err\)/);
  assert.match(index, /if \(!isD1QuotaExceeded && !isTransientD1\)/);
  assert.match(index, /isD1QuotaExceeded \|\| isTransientD1 \? 503 : 500/);
});
