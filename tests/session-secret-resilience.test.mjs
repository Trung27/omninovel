import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// 2026-12-30 Sentry: staging chapter page 500'd with
// "SESSION_SECRET chưa được cấu hình" from createChapterViewToken, and the
// event was mislabelled environment=production although the URL was staging.
// View counting is auxiliary and must never take the chapter page down;
// session auth stays fail-closed; Sentry label follows APP_ENV.

const view = await bundle('src/lib/view-service.ts', 'omninovel-view-secret-');
const sentry = await bundle('src/lib/sentry-service.ts', 'omninovel-sentry-env-');
const auth = await bundle('src/lib/auth.ts', 'omninovel-auth-secret-');

test('missing SESSION_SECRET on staging/production: view token degrades to empty, never throws', async () => {
  for (const appEnv of ['staging', 'production', undefined]) {
    const env = appEnv ? { APP_ENV: appEnv } : {};
    assert.equal(await view.createChapterViewToken(env, 'ch1', 'story1'), '');
    assert.equal(await view.createOfflinePackToken(env, 'story1'), '');
    assert.equal(await view.createChapterPackViewToken(env, 'story1', 1, 10), '');
    // Verification fails closed (nothing verifies) without throwing.
    assert.equal(await view.verifyChapterViewToken(env, 'AAAA.BBBB', 'ch1', 'story1', 1), null);
  }
});

test('with SESSION_SECRET: view token creates and verifies', async () => {
  const env = { APP_ENV: 'staging', SESSION_SECRET: 'test-secret-for-unit-test-only' };
  const token = await view.createChapterViewToken(env, 'ch1', 'story1');
  assert.ok(token.includes('.'));
  const payload = await view.verifyChapterViewToken(env, token, 'ch1', 'story1', 1);
  assert.equal(payload.sid, 'story1');
  // A different secret must not verify.
  const other = { APP_ENV: 'staging', SESSION_SECRET: 'another-secret' };
  assert.equal(await view.verifyChapterViewToken(other, token, 'ch1', 'story1', 1), null);
});

test('session auth stays fail-closed outside local dev', async () => {
  await assert.rejects(
    () => auth.createChapterUnlockValue({ APP_ENV: 'staging' }, 'ch1'),
    /SESSION_SECRET/
  );
  await assert.rejects(
    () => auth.createChapterUnlockValue({ APP_ENV: 'production' }, 'ch1'),
    /SESSION_SECRET/
  );
  const value = await auth.createChapterUnlockValue(
    { APP_ENV: 'staging', SESSION_SECRET: 'test-secret-for-unit-test-only' },
    'ch1'
  );
  assert.ok(value.includes('.'));
});

test('Sentry environment follows APP_ENV, not the DB row', () => {
  assert.equal(sentry.resolveSentryEnvironment({ APP_ENV: 'staging' }), 'staging');
  assert.equal(sentry.resolveSentryEnvironment({ APP_ENV: 'production' }), 'production');
  assert.equal(sentry.resolveSentryEnvironment({}), 'production');
  assert.equal(sentry.resolveSentryEnvironment({ APP_ENV: 'development' }), 'development');
  const src = readFileSync(path.join(root, 'src/lib/sentry-service.ts'), 'utf8');
  assert.match(src, /const environment = resolveSentryEnvironment\(env\);/);
  assert.doesNotMatch(src, /row\?\.environment/);
});
