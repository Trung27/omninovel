import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function bundle(entry) {
  const dir = mkdtempSync(join(tmpdir(), 'omninovel-audit-'));
  const out = join(dir, 'bundle.mjs');
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [
    join(root, entry), '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`,
  ], { encoding: 'utf8' });
  return import(out);
}

test('chapter unlock cookie is HMAC-signed and forged values fail', async () => {
  const auth = await bundle('src/lib/auth.ts');
  const env = { SESSION_SECRET: 'test-secret', APP_ENV: 'staging' };
  const value = await auth.createChapterUnlockValue(env, 'ch-1');
  assert.equal(await auth.verifyChapterUnlockValue(env, 'ch-1', value), true);
  // The old unsigned value and cross-chapter reuse must fail.
  assert.equal(await auth.verifyChapterUnlockValue(env, 'ch-1', '1'), false);
  assert.equal(await auth.verifyChapterUnlockValue(env, 'ch-2', value), false);
  assert.equal(await auth.verifyChapterUnlockValue(env, 'ch-1', value + 'x'), false);
  assert.equal(await auth.verifyChapterUnlockValue(env, 'ch-1', undefined), false);
});

test('production without SESSION_SECRET fails closed', async () => {
  const auth = await bundle('src/lib/auth.ts');
  await assert.rejects(
    () => auth.createChapterUnlockValue({ APP_ENV: 'production' }, 'ch-1'),
    /SESSION_SECRET/
  );
});

test('password registration never inherits whitelist role and stays unverified', () => {
  const api = read('src/routes/api.ts');
  assert.match(api, /const role: UserRole = 'author';/);
  assert.match(api, /INSERT INTO users \(id, email, username, display_name, password_hash, role, is_verified\)\s*\n\s*VALUES \(\?, \?, \?, \?, \?, \?, 0\)/);
  const auth = read('src/lib/auth.ts');
  assert.match(auth, /user\.is_verified \? await resolveWhitelistedRole/);
  assert.match(auth, /dropUnverifiedPassword/);
});

test('google oauth uses state and requires verified email', () => {
  const api = read('src/routes/api.ts');
  assert.match(api, /omninovel_oauth_state/);
  assert.match(api, /profile\.email_verified !== true/);
});

test('only super_admin can grant super_admin via whitelist', () => {
  const api = read('src/routes/api.ts');
  assert.match(api, /role === 'super_admin' \|\| getEnvAdminEmails\(c\.env\)\.has\(email\)/);
  assert.match(api, /COALESCE\(is_verified, 0\) = 1/);
});

test('global middleware: security headers, open-redirect guard, CSRF default', () => {
  const index = read('src/index.tsx');
  for (const header of ['X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options',
    'Content-Security-Policy', 'Permissions-Policy', 'Strict-Transport-Security']) {
    assert.match(index, new RegExp(header), header);
  }
  assert.match(index, /accounts\.google\.com/);
  assert.match(index, /app\.use\('\/api\/\*'/);
  assert.match(index, /isSameOriginRequest\(c\.req\)/);
});

test('legacy password change requires current password and revokes sessions', () => {
  const phase3 = read('src/routes/phase3-api.ts');
  assert.match(phase3, /current_password/);
  assert.match(phase3, /session_version = COALESCE\(session_version, 1\) \+ 1/);
  const profile = read('src/ui/profile-pages.tsx');
  assert.match(profile, /name="current_password"/);
});

test('chapter editor handlers are defined and autosave JSON is script-safe', () => {
  const manage = read('src/ui/manage-pages.tsx');
  for (const fn of ['scheduleChapterAutosave', 'restoreChapterAutosave', 'discardChapterAutosave',
    'renderChapterPreview', 'uploadChapterImage', 'checkChapterDuplicate']) {
    assert.match(manage, new RegExp(`window\\.${fn} = function`), fn);
  }
  assert.match(manage, /JSON\.stringify\(autosaveDraft\)\.replace/);
});

test('reader dynamic comment actions call defined handlers', () => {
  const pages = read('src/ui/pages.tsx');
  assert.doesNotMatch(pages, /onclick="toggleCommentLike\(/);
  assert.doesNotMatch(pages, /onclick="reportCommentClient\(/);
  assert.match(pages, /toggleOmniCommentLike/);
});

test('pseud ownership and coauthor invite are owner-scoped', () => {
  const api = read('src/routes/api.ts');
  assert.equal((api.match(/FROM pseuds WHERE id = \? AND user_id = \?/g) || []).length, 2);
  const social = read('src/routes/social-api.ts');
  assert.match(social, /Chỉ chủ truyện mới mời được đồng tác giả/);
});

test('rate limits on unlock, reports, tts, suggestions', () => {
  const phase3 = read('src/routes/phase3-api.ts');
  for (const scope of ['chapter_unlock', 'submit_report', 'search_suggestions']) {
    assert.match(phase3, new RegExp(scope), scope);
  }
  assert.match(read('src/routes/api.ts'), /tts_proxy/);
});

test('login/register aliases, html 404, safe next after login', () => {
  const index = read('src/index.tsx');
  assert.match(index, /app\.get\('\/login'/);
  assert.match(index, /app\.get\('\/register'/);
  assert.match(index, /app\.notFound/);
  const api = read('src/routes/api.ts');
  assert.match(api, /nextPath\.startsWith\('\/'\) && !nextPath\.startsWith\('\/\/'\)/);
});

test('empty R2_CDN_URL means no CDN, not production CDN', async () => {
  const r2 = await bundle('src/lib/r2.ts');
  assert.equal(r2.getR2CdnBaseUrl({ R2_CDN_URL: '' }), '');
  assert.equal(r2.buildR2CdnUrl({ R2_CDN_URL: '' }, 'packs/x.json.gz'), '/media/packs/x.json.gz');
  assert.match(r2.getR2CdnBaseUrl({}), /cdn\./);
});

test('clerk jwt requires exp', () => {
  assert.match(read('src/lib/clerk-service.ts'), /typeof payload\.exp !== 'number'/);
});

test('safeLocalPath blocks open redirects', async () => {
  const schema = await bundle('src/lib/dot5-schema.ts');
  assert.equal(schema.safeLocalPath('/studio/story/1?msg=x', '/'), '/studio/story/1?msg=x');
  assert.equal(schema.safeLocalPath('https://example.com/phishing', '/'), '/');
  assert.equal(schema.safeLocalPath('//example.com/phishing', '/'), '/');
  assert.equal(schema.safeLocalPath('/\\example.com', '/'), '/');
  assert.equal(schema.safeLocalPath('', '/challenges'), '/challenges');
  assert.equal(schema.safeLocalPath(undefined, '/admin'), '/admin');
});
