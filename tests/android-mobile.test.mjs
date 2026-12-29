import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');
const index = read('src/index.tsx');

test('Android viewport resizes for the virtual keyboard without locking zoom', () => {
  assert.match(layout, /interactive-widget=resizes-content/);
  assert.match(index, /interactive-widget=resizes-content/);
  assert.doesNotMatch(layout, /user-scalable\s*=\s*no|maximum-scale/);
  assert.match(layout, /<meta name="color-scheme" content="dark light" \/>/);
});

test('color-scheme follows the chosen theme, not the OS dark mode', () => {
  assert.match(layout, /\[data-theme="xianxia"\], \[data-theme="scifi"\] \{ color-scheme: dark; \}/);
  assert.match(layout, /\[data-theme="paper"\], \[data-theme="sepia"\], \[data-theme="light"\] \{ color-scheme: light; \}/);
  assert.match(layout, /input:-webkit-autofill/);
  assert.match(layout, /scrollbar-width: thin/);
});

test('Android font stack and text autosizing are handled', () => {
  assert.match(layout, /--font-body: "Be Vietnam Pro", Roboto, "Noto Sans", system-ui/);
  assert.match(layout, /text-size-adjust: 100%/);
});

test('dynamic viewport fallback chain for Chrome/Samsung URL bar', () => {
  assert.match(layout, /body \{ min-height: 100vh; min-height: 100svh; min-height: 100dvh; \}/);
  assert.match(layout, /\.p-drawer, \.toc-drawer \{ height: 100vh; height: 100svh; height: 100dvh; \}/);
  // Edge-swipe back must not be swallowed; only the carousel contains overscroll.
  assert.match(layout, /overscroll-behavior-x: auto;/);
  assert.match(layout, /\.featured-track \{ overscroll-behavior-x: contain; \}/);
});

test('Material 48dp touch targets on coarse pointers', () => {
  assert.match(layout, /@media \(pointer: coarse\) \{[\s\S]{0,900}min-height: 48px/);
  assert.match(layout, /\.header-icon-btn, \.carousel-arrow \{ width: 48px; height: 48px;/);
  assert.match(layout, /\.mobile-bottom-nav a \{ min-height: 56px; \}/);
  assert.match(layout, /\.carousel-dot \{ height: 48px; \}/);
  assert.match(layout, /input:not\(\[type="checkbox"\]\)[\s\S]{0,200}min-height: 48px/);
});

test('virtual keyboard steps fixed chrome aside via visualViewport', () => {
  assert.match(layout, /window\.visualViewport/);
  assert.match(layout, /omni-keyboard-open/);
  assert.match(layout, /body\.omni-keyboard-open \.mobile-bottom-nav/);
  assert.match(layout, /--omni-vvh/);
  assert.match(layout, /scrollIntoView\(\{ block: 'center'/);
});

test('Android form hints: enterkeyhint, inputmode, autocomplete, async decode', () => {
  assert.match(layout, /enterkeyhint', 'search'/);
  assert.match(layout, /enterkeyhint', 'send'/);
  assert.match(layout, /inputmode', 'numeric'/);
  assert.match(layout, /inputmode', 'email'/);
  assert.match(layout, /autocomplete', 'email'/);
  assert.match(layout, /decoding', 'async'/);
  // Vietnamese schedule field keeps numeric keypad.
  assert.match(read('src/ui/datetime-vn.tsx'), /inputmode="numeric"/);
});

test('PWA manifest: maskable icon, shortcuts, no orientation lock', () => {
  assert.match(index, /icon-maskable-512\.png', sizes: '512x512', type: 'image\/png', purpose: 'maskable'/);
  assert.ok(existsSync(path.join(root, 'public/icons/icon-maskable-512.png')));
  assert.match(index, /display_override: \['standalone', 'minimal-ui'\]/);
  assert.match(index, /prefer_related_applications: false/);
  assert.doesNotMatch(index, /orientation: 'portrait'/);
  assert.match(index, /short_name: 'Tủ sách'/);
});

test('install prompt is captured and never spammed', () => {
  assert.match(layout, /beforeinstallprompt/);
  assert.match(layout, /omni_install_dismissed/);
  assert.match(layout, /visits < 2/);
  assert.match(layout, /30 \* 24 \* 3600 \* 1000/);
  assert.match(layout, /appinstalled/);
});

test('weak-GPU and small-width Android rules', () => {
  assert.match(layout, /content-visibility: auto; contain-intrinsic-size: auto 240px;/);
  assert.match(layout, /\.ambient-orb \{ display: none; \}/);
  assert.match(layout, /@media \(max-width: 384px\)/);
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\)/);
});
