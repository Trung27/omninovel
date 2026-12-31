import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('chat pill avoids covering featured carousel arrows', () => {
  const ui = read('src/ui/support-pages.tsx');
  assert.match(ui, /omni-chat-avoid-carousel/);
  assert.match(ui, /#featured-carousel \.carousel-controls/);
  assert.match(ui, /getBoundingClientRect/);
});

test('story page: no duplicate category tag pill, one read-from-chapter-1 CTA', () => {
  const ui = read('src/ui/pages.tsx');
  assert.match(ui, /catSlugs\.has\(t\.slug\)/);
  assert.doesNotMatch(ui, /Đọc chương \{firstChapterNum\}/);
  const dot6 = read('src/lib/dot6-service.ts');
  assert.match(dot6, /genre: \[\.\.\.new Set\(/);
  // slug: canonical kept, correctly-spelled alias 301s to it (links preserved)
  assert.match(dot6, /'cua-tran-vu-ngu-gat-be-ha-doi-tao-phan': 'cua-huyen-vu-ngu-gat-be-ha-doi-tao-phan'/);
});

test('browse: filter columns wrap wide, short placeholder/options, covers eager', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /\.browse-filter-grid \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 250px\), 1fr\)\); \}/);
  const ui = read('src/ui/pages.tsx');
  assert.match(ui, /placeholder="Tên truyện, tác giả… \(không dấu được\)"/);
  assert.match(ui, /Tất cả loại tác phẩm/);
  assert.match(ui, /priority=\{i < 4\} eagerCover/);
  const dot6 = read('src/lib/dot6-service.ts');
  assert.match(dot6, /loading: priority \|\| eager \? 'eager' : 'lazy'/);
});
