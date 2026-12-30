import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');
const pages = read('src/ui/pages.tsx');

test('chapter nav bar slides away smoothly and ignores touches while hidden', () => {
  assert.match(layout, /\.reader-mobile-bar \{ transition: transform 0\.28s ease, opacity 0\.28s ease;/);
  assert.match(layout, /\.reader-mobile-bar\.nav-auto-hidden \{\s*transform: translateY\(calc\(100% \+ 88px\)\); opacity: 0; pointer-events: none;/);
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\) \{\s*\.reader-mobile-bar \{ transition: none; \}/);
});

test('scroll down hides, scroll up and tap on chapter text show the bar', () => {
  assert.match(pages, /initReaderMobileBarAutoHide/);
  assert.match(pages, /if \(downAcc > 28 && y > 180\) \{ hide\(\);/);
  assert.match(pages, /else if \(upAcc > 14\) \{ show\(\);/);
  assert.match(pages, /content\.addEventListener\('pointerup'/);
  // Tap must not steal interactive elements or text selection.
  assert.match(pages, /closest\('a, button, input, select, textarea, label/);
  assert.match(pages, /sel && !sel\.isCollapsed/);
});

test('bar stays visible near top/bottom, with TOC open, and during TTS follow-scroll', () => {
  assert.match(pages, /if \(y < 120 \|\| \(max > 0 && max - y < 240\)\) \{ show\(\);/);
  assert.match(pages, /tocOpen\(\) \|\| activeReaderPanel \|\| bar\.contains\(document\.activeElement\)/);
  assert.match(pages, /Date\.now\(\) < ttsProgrammaticScrollUntil\) return;/);
  assert.match(pages, /readerAutoscrollTimer\) return;/);
});
