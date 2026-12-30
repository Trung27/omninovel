import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';

// 2026-12-31 owner report: the TTS/BGM settings panel closed itself when
// the reader jumped paragraphs (follow-scroll) or the user scrolled down.
// Root cause was a scroll listener closing the panel once the page moved
// more than 110px from where it was opened.

const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');
const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');

test('scrolling never closes an open settings panel', () => {
  assert.doesNotMatch(pages, /panelOpenedAtScrollY/);
  assert.doesNotMatch(pages, /Math\.abs\(window\.scrollY[^)]*\) > 110/);
  // The progress scroll listener keeps updating progress only.
  assert.match(pages, /Deliberately no panel handling here/);
});

test('panel closes only on tab/close button, clear outside tap, or Esc', () => {
  assert.match(pages, /bindReaderPanelOutsideTap/);
  // A tap is short with almost no movement: swiping/scrolling past the
  // panel cannot close it.
  assert.match(pages, /if \(Date\.now\(\) - downAt > 500\) return;/);
  assert.match(pages, /Math\.abs\(x - downX\) > 10 \|\| Math\.abs\(y - downY\) > 10/);
  // Toolbar, TTS dock, chapter nav and drawers are not "outside", so
  // slider/select interaction inside the panel never closes it.
  assert.match(pages, /#reader-toolbar-wrap, #tts-floating-bar, \.reader-mobile-bar/);
  // Follow-scroll can cancel the pointer stream mid-tap; touchend/click
  // fallbacks still honour the same tap threshold.
  assert.match(pages, /document\.addEventListener\('touchend'/);
  assert.match(pages, /document\.addEventListener\('click'/);
  // Esc works even with a slider focused; native dropdowns/text keep Esc.
  assert.match(pages, /if \(e\.key !== 'Escape' \|\| !activeReaderPanel\) return;/);
  assert.match(pages, /t\.tagName === 'SELECT' \|\| t\.tagName === 'TEXTAREA'/);
});

test('open panel pauses chapter-nav auto-hide and restores it on close', () => {
  assert.match(pages, /document\.body\.classList\.toggle\('reader-tool-panel-open', Boolean\(next\)\)/);
  // Opening brings the nav (and TTS dock) back immediately.
  assert.match(pages, /navBar\.classList\.remove\('nav-auto-hidden'\);\s*document\.body\.classList\.remove\('reader-nav-auto-hidden'\);/);
  // Auto-hide handler pauses while a panel is open.
  assert.match(pages, /if \(tocOpen\(\) \|\| activeReaderPanel \|\| bar\.contains\(document\.activeElement\)\) \{ show\(\);/);
});

test('long panels scroll internally and stay clear of bottom chrome', () => {
  assert.match(layout, /\.reader-tool-panel\.open \{\s*display: flex;/);
  assert.match(layout, /max-height: max\(120px, calc\(100dvh - var\(--topbar-h, 68px\) - 190px/);
  assert.match(layout, /max-height: max\(120px, calc\(100dvh - var\(--topbar-h, 68px\) - 436px/);
  assert.match(layout, /overscroll-behavior: contain;/);
  assert.match(layout, /body\.reader-tool-panel-open \.reader-toolbar-wrap \{ z-index: 69; \}/);
});
