import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');

// Real iPhone report 2026-12-29: the mobile menu's last button
// (Đăng xuất / Đăng nhập) sat behind the fixed bottom nav and, when the
// menu content exactly fit the drawer, there was nothing to scroll.
test('mobile drawer height reserves room for the fixed bottom nav', () => {
  // Portrait phones: header 58px + bottom nav reserve 76px + safe areas,
  // with vh -> svh -> dvh fallback chain.
  for (const unit of ['100vh', '100svh', '100dvh']) {
    assert.ok(
      layout.includes(
        `max-height: calc(${unit} - 58px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));`
      ),
      `missing portrait drawer max-height for ${unit}`
    );
  }
  // The drawer itself is the scroll container, touch-pannable, and does
  // not chain scroll to the page behind.
  assert.match(
    layout,
    /\.mobile-drawer \{[\s\S]{0,700}overflow-y: auto;[\s\S]{0,200}overscroll-behavior: contain;[\s\S]{0,200}-webkit-overflow-scrolling: touch;[\s\S]{0,120}touch-action: pan-y;/
  );
  assert.match(layout, /scroll-padding-bottom: 18px;/);
});

test('short landscape phones get the hamburger and a scrollable drawer', () => {
  const landscape = layout.match(
    /@media \(max-height: 500px\) and \(orientation: landscape\) and \(max-width: 932px\) \{[\s\S]*?\n\}/
  );
  assert.ok(landscape, 'missing short-landscape mobile header block');
  assert.match(landscape[0], /\.mobile-toggle \{ display: inline-flex; \}/);
  assert.match(landscape[0], /\.mobile-bottom-nav \{ display: flex; \}/);
  assert.ok(
    landscape[0].includes(
      'max-height: calc(100dvh - 52px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));'
    ),
    'landscape drawer must also reserve bottom-nav room'
  );
});

test('opening the drawer hides floating pills and locks background scroll', () => {
  assert.match(layout, /body\.omni-mobile-drawer-open \{ overflow: hidden; \}/);
  assert.match(
    layout,
    /body\.omni-mobile-drawer-open \.admin-chat-dock,\s*body\.omni-mobile-drawer-open \.omni-install-pill \{ display: none !important; \}/
  );
  // Toggle goes through one function that syncs body class + aria-expanded.
  assert.match(layout, /onclick="toggleOmniMobileDrawer\(\)"/);
  assert.match(layout, /aria-controls="mobile-drawer"/);
  assert.match(layout, /function setOmniMobileDrawer\(open\)/);
  assert.match(layout, /document\.body\.classList\.toggle\('omni-mobile-drawer-open', open\)/);
  assert.match(layout, /btn\.setAttribute\('aria-expanded', open \? 'true' : 'false'\)/);
  // Esc closes; iOS touchmove outside a non-scrollable drawer is swallowed.
  assert.match(layout, /if \(event\.key === 'Escape'\) setOmniMobileDrawer\(false\);/);
  assert.match(layout, /drawer\.scrollHeight <= drawer\.clientHeight\) event\.preventDefault\(\);/);
  assert.match(layout, /\}, \{ passive: false \}\);/);
});
