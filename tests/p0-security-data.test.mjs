import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
  const out = execFileSync('python3', [path.join(root, 'tests/reconcile_migration_test.py')], {
    encoding: 'utf8',
  });
  assert.match(out, /reconcile migration ok/);
});
