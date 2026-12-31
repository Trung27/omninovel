import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('browse: Enter in keyword submits filter form, short placeholders', () => {
  const ui = read('src/ui/pages.tsx');
  assert.match(ui, /enterkeyhint="search"/);
  assert.match(ui, /requestSubmit/);
  assert.match(ui, /placeholder="Từ 50"/);
  assert.match(ui, /placeholder="Đến 500"/);
});

test('toc gate badge never wraps', () => {
  const ui = read('src/ui/pages.tsx');
  assert.match(ui, /toc-gate-badge[^>]*white-space:nowrap;flex-shrink:0;/);
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /\.toc-link \.pill \{ white-space: nowrap; flex-shrink: 0; \}/);
});

test('chat pill lifts above featured footer and Nap xu button, no side jump', () => {
  const ui = read('src/ui/support-pages.tsx');
  assert.match(ui, /featured-footer-bar, a\.btn\[href\^="\/xu"\]/);
  assert.match(ui, /dock\.style\.bottom = needed \+ 'px'/);
});
