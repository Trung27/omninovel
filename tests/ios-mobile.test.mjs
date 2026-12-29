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
  assert.match(layout, /rel="apple-touch-icon" sizes="180x180" href="\/icons\/icon-180\.png"/);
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

test('iOS audit: drawer grid, carousel footer and chat widget cannot overflow', () => {
  // Drawer columns must shrink below min-content (SF font + emoji are wider).
  assert.match(layout, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(layout, /\.mobile-drawer \.theme-dock \{[\s\S]{0,160}grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(layout, /\.mobile-drawer \.btn \{[\s\S]{0,160}white-space: normal/);
  // Carousel: label hidden on mobile, dots shrink, arrows always visible.
  assert.match(layout, /\.featured-footer-label \{ display: none; \}/);
  assert.match(layout, /\.carousel-dot \{ flex: 1 1 0; min-width: 0;/);
  assert.match(layout, /\.carousel-controls \{ flex-shrink: 0; \}/);
  assert.match(read('src/ui/pages.tsx'), /class="featured-footer-label"/);
  // Genre dropdown pinned inside viewport on touch widths.
  assert.match(layout, /\.genre-menu \.dropdown-panel \{[\s\S]{0,160}position: fixed; left: 12px; right: 12px;/);
  // Chat widget collapses to avatars above the bottom nav on mobile.
  const support = read('src/ui/support-pages.tsx');
  assert.match(support, /\.admin-avt-bar \.admin-avt-trigger:last-child \{ display: none; \}/);
  assert.match(support, /bottom: calc\(150px \+ env\(safe-area-inset-bottom, 0px\)\)/);
});
