import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');

test('iOS viewport, PWA meta and touch icon are configured without locking zoom', () => {
  assert.match(layout, /viewport-fit=cover/);
  assert.doesNotMatch(layout, /user-scalable\s*=\s*no|maximum-scale/);
  assert.match(layout, /apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(layout, /rel="apple-touch-icon" sizes="180x180" href="\/icons\/icon-192\.png"/);
  assert.match(read('src/index.tsx'), /viewport-fit=cover/);
});

test('safe areas, dynamic viewport units and text sizing are handled', () => {
  for (const token of [
    'env(safe-area-inset-top',
    'env(safe-area-inset-bottom',
    'env(safe-area-inset-left',
    'env(safe-area-inset-right',
    '100dvh',
    '-webkit-text-size-adjust: 100%',
    '-webkit-tap-highlight-color: transparent',
    'overscroll-behavior: contain',
    '-webkit-backdrop-filter',
  ]) {
    assert.ok(layout.includes(token), `missing ${token}`);
  }
});

test('mobile form controls stay at 16px so iOS Safari does not auto-zoom', () => {
  assert.match(
    layout,
    /input, select, textarea, \[contenteditable="true"\],\s*\.omni-search-input[\s\S]{0,220}font-size: 16px !important/
  );
});

test('mobile tap targets reach 44px including carousel dots', () => {
  assert.match(layout, /\.carousel-arrow \{ width: 44px; height: 44px; \}/);
  assert.match(layout, /\.carousel-dot \{[\s\S]{0,160}height: 44px/);
  assert.match(layout, /\.btn, \.btn-sm, \.theme-btn[\s\S]{0,260}min-height: 44px/);
  assert.match(layout, /@media \(hover: none\)/);
});

test('overlay drawers lock background scroll the iOS way and theme-color follows theme', () => {
  assert.match(layout, /omni-scroll-locked/);
  assert.match(layout, /MutationObserver/);
  assert.match(layout, /themeColors = \{ xianxia: '#071014', scifi: '#050814', paper: '#f4ecdc', light: '#f3f6fb' \}/);
});
