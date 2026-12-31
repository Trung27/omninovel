import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('pinecone bulk sync pages the whole catalog, no fixed 300 cap', () => {
  const src = read('src/lib/pinecone-service.ts');
  assert.doesNotMatch(src, /LIMIT 300/);
  // Stable (updated_at, id) cursor page loader.
  assert.match(src, /loadPublishedStoriesForEmbeddingPage/);
  assert.match(src, /s\.updated_at < \? OR \(s\.updated_at = \? AND s\.id < \?\)/);
  assert.match(src, /ORDER BY s\.updated_at DESC, s\.id DESC\s+LIMIT \?/);
  // Bulk sync loops pages of 100, embedding in batches of 20, advancing cursor.
  assert.match(src, /const pageSize = 100;/);
  assert.match(src, /const batchSize = 20;/);
  assert.match(src, /cursor = \{ updatedAt: last\.updated_at, id: last\.id \};/);
  assert.match(src, /if \(stories\.length < pageSize\) break;/);
});

test('cron self-heal resyncs when published count exceeds last synced count', () => {
  const src = read('src/lib/pinecone-service.ts');
  assert.match(src, /maybeSyncAllStoriesToPinecone/);
  assert.match(src, /published_count <= row\.last_synced_count/);
  assert.match(src, /6 \* 60 \* 60 \* 1000/);
  const index = read('src/index.tsx');
  assert.match(index, /runJob\('maybeSyncAllStoriesToPinecone'/);
});
