import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// Incident 2026-12-30 (iPhone Safari, guest): homepage showed an old
// 2-story copy (placeholder covers, 195/4 chapters, "ongoing") until a
// manual reload. Degraded/stale homepage HTML must never be replayed from
// L1/Redis/edge/service-worker caches, and the client must self-refresh.

const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('home completeness: empty core blocks are degraded and uncacheable', async () => {
  const mod = await bundle('src/lib/home-health.ts', 'omninovel-homehealth-');
  const full = {
    featured: [{}], topRanked: [{}], completed: [{}],
    categories: [{}], tags: [{}],
  };
  assert.equal(mod.isCompleteHomeShared(full), true);
  assert.equal(mod.isCompleteHomeShared({ ...full, categories: [] }), false);
  assert.equal(
    mod.isCompleteHomeShared({ featured: [], topRanked: [], completed: [], categories: [{}] }),
    false
  );
  assert.equal(mod.isCompleteHomeShared(null), false);
  assert.equal(mod.isCompleteHomeLatest([{}, {}]), true);
  assert.equal(mod.isCompleteHomeLatest([]), false);

  assert.equal(
    mod.isHomeDegraded({ queryFailed: false, shared: full, latest: [{}], newest: [{}] }),
    false
  );
  assert.equal(
    mod.isHomeDegraded({ queryFailed: true, shared: full, latest: [{}], newest: [{}] }),
    true
  );
  assert.equal(
    mod.isHomeDegraded({ queryFailed: false, shared: full, latest: [], newest: [{}] }),
    true
  );
  assert.equal(
    mod.isHomeDegraded({ queryFailed: false, shared: full, latest: [{}], newest: [] }),
    true
  );
});

test('getOrSetOmniCache never stores or serves a degraded payload', async () => {
  const mod = await bundle('src/lib/upstash-service.ts', 'omninovel-upstash-');
  // Minimal D1 stub: Upstash config row empty => L1-only path.
  const env = {
    DB: {
      async batch() { return []; },
      prepare() {
        return {
          bind() { return this; },
          async first() { return null; },
          async all() { return { results: [] }; },
          async run() { return {}; },
        };
      },
    },
  };
  const shouldCache = (v) => Array.isArray(v) && v.length > 0;
  let calls = 0;
  const loader = async () => {
    calls += 1;
    return calls === 1 ? [] : [{ id: 's1' }];
  };
  // First (degraded) result is returned but not cached...
  assert.deepEqual(
    await mod.getOrSetOmniCache(env, 'test:home:latest', 45, loader, 45_000, { shouldCache }),
    []
  );
  // ...so the next request re-runs the loader and gets the full payload.
  assert.deepEqual(
    await mod.getOrSetOmniCache(env, 'test:home:latest', 45, loader, 45_000, { shouldCache }),
    [{ id: 's1' }]
  );
  assert.equal(calls, 2);
  // Full payload is cached now: loader not called again.
  assert.deepEqual(
    await mod.getOrSetOmniCache(env, 'test:home:latest', 45, loader, 45_000, { shouldCache }),
    [{ id: 's1' }]
  );
  assert.equal(calls, 2);
});

test('guest edge cache: v10 key, degraded/no-store never stored or replayed', () => {
  const src = read('src/index.tsx');
  assert.match(src, /__guest_edge_v10/);
  assert.ok(!src.includes('__guest_edge_v8'));
  assert.match(src, /x-omni-home-degraded/);
  assert.match(src, /!resCacheControl\.includes\('no-store'\)/);
  assert.match(src, /__home_refresh/);
  assert.match(src, /no-cache, must-revalidate/);
  assert.match(src, /CDN-Cache-Control/);
});

test('home route: tracked blocks, shouldCache guards, degraded no-store', () => {
  const src = read('src/index.tsx');
  assert.match(src, /shouldCache: isCompleteHomeShared/);
  assert.match(src, /shouldCache: isCompleteHomeLatest/);
  assert.match(src, /throwOnError: true/);
  assert.match(src, /isHomeDegraded\(\{/);
  assert.match(src, /c\.header\('Cache-Control', 'no-store'\)/);
  assert.match(src, /c\.header\('X-Omni-Home-Degraded', '1'\)/);
  assert.match(src, /degraded=\{homeDegraded\}/);
});

test('service worker v5: network-first, retry, expiring fallback, purge old', () => {
  const src = read('src/index.tsx');
  assert.match(src, /omninovel-shell-v5/);
  assert.match(src, /omninovel-runtime-v5/);
  assert.match(src, /omninovel-personal-v5/);
  assert.ok(!src.includes('omninovel-runtime-v4'));
  assert.match(src, /fetch\(req, \{ cache: 'no-store' \}\)/);
  assert.match(src, /attempt < 2/);
  assert.match(src, /NAV_FALLBACK_MAX_AGE_MS/);
  assert.match(src, /x-omni-sw-cached-at/);
  assert.match(src, /x-omni-home-degraded/);
  assert.match(src, /self\.skipWaiting\(\)/);
  assert.match(src, /self\.clients\.claim\(\)/);
});

test('client: SW update takeover + bfcache stale-home refresh, loop-guarded', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /controllerchange/);
  assert.match(layout, /reg\.update\(\)/);
  assert.match(layout, /pageshow/);
  assert.match(layout, /event\.persisted/);
  assert.match(layout, /omni-rendered-at/);
  assert.match(layout, /omni_freshness_reload/);
  assert.match(layout, /visibilitychange/);
  assert.match(layout, /api\/build-version/);
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /data-home-degraded="1"/);
  assert.match(pages, /omni_home_degraded_refresh_at/);
});

test('story cards: real cover, published chapter count, Vietnamese status', async () => {
  const labels = await bundle('src/lib/vi-labels.ts', 'omninovel-labels-');
  assert.equal(labels.formatStoryStatusVi('ongoing'), 'Đang ra');
  assert.equal(labels.formatStoryStatusVi('completed'), 'Hoàn thành');
  const pages = read('src/ui/pages.tsx');
  // Server StoryCard renders cover_url image + chapter_count + VN status.
  assert.match(pages, /story\.cover_url \? \(/);
  assert.match(pages, /\{story\.chapter_count\.toLocaleString\(\)\} chương/);
  assert.match(pages, /formatStoryStatusVi\(story\.status\)/);
  assert.ok(!pages.includes('<span class="pill">{story.status}</span>'));
  // Home queries select s.* (cover_url + chapter_count) for every block.
  const novel = read('src/lib/novel-service.ts');
  assert.match(novel, /SELECT s\.\*,/);
  const monetization = read('src/lib/monetization-service.ts');
  assert.match(monetization, /SELECT s\.\*,/);
});
