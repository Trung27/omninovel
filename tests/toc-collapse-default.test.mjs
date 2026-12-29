import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const pages = read('src/ui/pages.tsx');
const layout = read('src/ui/layout.tsx');

// User report 2026-12-30: entering a long story's table of contents
// auto-expanded the whole chapter page (50 rows) making the page very long.
// Root cause: the scroll box got class `expanded` whenever
// tocTotalPages > 1, while the button still said "Mở rộng".
test('TOC scroll box defaults collapsed for >12 chapters, even multi-page', () => {
  assert.match(
    pages,
    /id="toc-scroll-box" class=\{`toc-scroll-box \$\{chapters\.length <= 12 \? 'expanded' : ''\}`\}/
  );
  // The old multi-page auto-expand condition must not come back.
  assert.doesNotMatch(pages, /chapters\.length <= 12 \|\| tocTotalPages > 1 \? 'expanded'/);
});

test('expand button only for >12 chapters, starts collapsed with aria state', () => {
  assert.match(
    pages,
    /\{chapters\.length > 12 && \(\s*<button type="button" id="toc-expand-btn"[^>]*aria-expanded="false" aria-controls="toc-scroll-box"[^>]*>\s*▾ Mở rộng/
  );
  // Toggle flips label and aria-expanded together.
  const toggle = pages.slice(pages.indexOf('window.toggleOmniTocExpand'));
  assert.match(toggle, /btn\.textContent = exp \? '▴ Thu gọn' : '▾ Mở rộng';/);
  assert.match(toggle, /btn\.setAttribute\('aria-expanded', exp \? 'true' : 'false'\);/);
});

test('collapsed box keeps its scroll height; expanded removes the cap', () => {
  assert.match(layout, /\.toc-scroll-box \{\s*max-height: 360px;\s*overflow-y: auto;/);
  assert.match(layout, /\.toc-scroll-box\.expanded \{\s*max-height: none;\s*overflow-y: visible;/);
  assert.match(layout, /\.toc-scroll-box \{ max-height: 330px; \}/);
});

test('focus / currently-reading chapter scrolls inside the collapsed box', () => {
  assert.match(pages, /function scrollOmniTocBoxToFocus\(\) \{/);
  assert.match(pages, /new URLSearchParams\(window\.location\.search\)\.get\('focus'\)/);
  assert.match(pages, /box\.querySelector\('\.toc-row\.is-current'\)/);
  assert.match(pages, /box\.scrollTop \+= \(rowRect\.top - boxRect\.top\)/);
  // Opening the TOC tab and initial load both position the box.
  assert.match(pages, /if \(key === 'toc'\) \{[^}]*scrollOmniTocBoxToFocus/);
  assert.match(pages, /\}\)\(\);\nscrollOmniTocBoxToFocus\(\);/);
});

test('reader TOC drawer stays its own fixed scrolling panel', () => {
  assert.match(layout, /\.toc-drawer \{\s*position: fixed; left: 0; top: 0; bottom: 0;/);
  assert.match(layout, /\.toc-drawer-list \{\s*flex: 1; min-height: 0; overflow-y: auto;/);
});
