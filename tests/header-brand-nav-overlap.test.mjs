import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';

// 2026-12-31 owner report (PC): the "Thế Giới Mới" logo overlapped the
// Truyện Gốc nav item. Measured on production: signed in, the header
// content exceeded the 1220px container at every PC width, the grid's
// auto brand track compressed (brand min-width: 0) while the nowrap
// brand title kept full width and overflowed over the nav (gap -38px at
// 1280/1366/1440, -70px at 1920). Brand/nav tracks must never shrink;
// only search flexes, and the header row is wider than the content column.

const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');

test('header grid keeps brand and nav at max-content, search flexes', () => {
  assert.ok(layout.includes('grid-template-columns: max-content max-content minmax(170px, 1fr) max-content'),
    'desktop header tracks: brand/nav max-content, search flexible');
  assert.ok(!layout.includes('grid-template-columns: auto auto'),
    'no shrinkable auto brand/nav tracks remain');
  assert.ok(layout.includes('.brand { font-size: 1.68rem; gap: 11px; min-width: max-content; flex-shrink: 0; }'),
    'brand never compresses below its title');
  assert.ok(layout.includes('.main-nav { display: flex; align-items: center; gap: 2px; flex-wrap: nowrap; min-width: max-content; }'),
    'nav never compresses under the brand title');
  assert.ok(layout.includes('max-width: 1440px'), 'header row wider than the 1220px content container');
});

test('small laptop keeps Truyện Gốc visible, rest moves to drawer', () => {
  const block = layout.slice(layout.indexOf('@media (max-width: 980px) and (min-width: 821px)'));
  assert.ok(block.includes('.main-nav > a:not([href="/truyen-goc"]):not([href="/vip"])'),
    'only Truyện Gốc + VIP stay in the bar at 821-980px');
  assert.ok(block.includes('.mobile-toggle { display: inline-flex; }'),
    'drawer/search toggle available at 821-980px');
  // Drawer still carries every moved destination.
  for (const href of ['/browse', '/truyen-goc', '/vip', '/ranking']) {
    assert.ok(layout.includes(`href="${href}" class="btn btn-sm"`), `drawer keeps ${href}`);
  }
});

test('mobile header rules still let the brand shrink', () => {
  assert.ok(layout.includes('.brand { flex: 1; min-width: 0; }'),
    'phone/landscape brand can still shrink with ellipsis');
});

// 2026-12-31 owner follow-up: PC header bar felt too small. Desktop
// header scaled up ~15% (64px -> 76px bar, 40px -> 46px logo, nav
// 0.87rem -> 0.98rem at laptop widths, 44px -> 50px search/buttons)
// while brand/nav tracks stay max-content so nothing overlaps again.
test('PC header is enlarged, mobile header unchanged', () => {
  assert.ok(layout.includes('min-height: 76px'), 'desktop header bar 76px tall');
  assert.ok(layout.includes('.brand-mark { width: 46px; height: 46px; border-radius: 13px; }'), 'desktop logo 46px');
  assert.ok(layout.includes('.nav-link { min-height: 50px;'), 'nav links 50px tall');
  assert.ok(layout.includes('font-size: 0.98rem'), 'laptop nav text enlarged');
  assert.ok(layout.includes('height: 50px; padding: 0 4px 0 19px'), 'search box 50px tall');
  assert.ok(layout.includes('width: 50px; height: 50px; border-radius: 12px'), 'header icon buttons 50px');
  const mobile = layout.slice(layout.indexOf('@media (max-width: 820px)'));
  assert.ok(mobile.includes('.omni-search-box { height: 44px; }'), 'mobile search keeps 44px');
  assert.ok(mobile.includes('min-height: 58px'), 'mobile header height unchanged');
});
