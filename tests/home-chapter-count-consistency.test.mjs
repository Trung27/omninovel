import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// Tester 2026-12-31: homepage showed Cua Tran Vu with 133 chapters in
// one block and 134 in another right after chapter 134 was published,
// because homepage blocks are cached with different TTLs (shared 60s,
// guest latest 45s, newest/originals uncached). One fresh chapter_count
// snapshot must be overlaid onto every block before rendering.

const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('collectStoryIds dedupes across blocks and skips junk', async () => {
  const mod = await bundle('src/lib/home-health.ts', 'omninovel-homecount-');
  const ids = mod.collectStoryIds([
    [{ id: 'a' }, { id: 'b' }],
    [{ id: 'a' }, { id: '' }, {}, null],
    null,
    undefined,
    [{ id: ' c ' }],
  ]);
  assert.deepEqual(ids.sort(), ['a', 'b', 'c']);
});

test('withFreshChapterCounts unifies stale blocks without mutating cache', async () => {
  const mod = await bundle('src/lib/home-health.ts', 'omninovel-homecount-');
  const cachedBlock = [{ id: 's1', chapter_count: 133, title: 'X' }];
  const freshBlock = [{ id: 's1', chapter_count: 134, title: 'X' }];
  const counts = new Map([['s1', 134]]);
  const patched = mod.withFreshChapterCounts(cachedBlock, counts);
  assert.equal(patched[0].chapter_count, 134);
  assert.equal(mod.withFreshChapterCounts(freshBlock, counts)[0].chapter_count, 134);
  // Cached payload object must not be mutated in place.
  assert.equal(cachedBlock[0].chapter_count, 133);
  // Unknown ids and empty inputs pass through safely.
  assert.deepEqual(mod.withFreshChapterCounts([{ id: 'zz', chapter_count: 5 }], counts), [
    { id: 'zz', chapter_count: 5 },
  ]);
  assert.deepEqual(mod.withFreshChapterCounts(null, counts), []);
  assert.deepEqual(mod.withFreshChapterCounts(undefined, counts), []);
});

test('home route overlays fresh counts on every story block', () => {
  const src = read('src/index.tsx');
  assert.match(src, /collectStoryIds\(homeStoryGroups\)/);
  assert.match(src, /SELECT id, chapter_count FROM stories WHERE id IN/);
  for (const prop of [
    'featured={fresh(homeShared.featured)}',
    'latest={fresh(latest)}',
    'newestStories={fresh(newest)}',
    'completedStories={fresh(homeShared.completed || [])}',
    'originalStories={fresh(originalHome.stories || [])}',
    'topRanked={fresh(homeShared.topRanked)}',
    'story: fresh([r.story])[0]',
  ]) {
    assert.ok(src.includes(prop), `missing ${prop}`);
  }
});
