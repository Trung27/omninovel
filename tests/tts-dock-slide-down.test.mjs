import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';

// 2026-12-30 owner report: the chapter nav bar auto-hides on scroll down but
// the TTS dock stayed floating in its old spot, leaving a gap. The dock must
// slide down into the nav bar's place and back up when the nav returns.

const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');
const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');

test('auto-hide logic mirrors state onto a shared body class', () => {
  assert.match(pages, /function show\(\) \{\s*bar\.classList\.remove\('nav-auto-hidden'\);\s*document\.body\.classList\.remove\('reader-nav-auto-hidden'\);/);
  assert.match(pages, /function hide\(\) \{\s*bar\.classList\.add\('nav-auto-hidden'\);\s*document\.body\.classList\.add\('reader-nav-auto-hidden'\);/);
  // TOC drawer open / focus inside bar still forces the nav (and dock) up.
  assert.match(pages, /tocOpen\(\) \|\| activeReaderPanel \|\| bar\.contains\(document\.activeElement\)\) \{ show\(\);/);
});

test('TTS dock slides down to the nav spot, above the site bottom nav', () => {
  // Dock transition includes bottom with the nav bar's own 0.28s timing.
  assert.match(layout, /\.tts-floating-bar \{ transition: width 0\.25s ease, padding 0\.25s ease, border-radius 0\.25s ease, bottom 0\.28s ease; \}/);
  assert.match(layout, /\.reader-mobile-bar \{ transition: transform 0\.28s ease, opacity 0\.28s ease;/);
  // Normal mobile spot: above the chapter nav (138px). Nav hidden: dock
  // takes the nav's place just above the site bottom nav (78px + safe area).
  assert.match(layout, /\.tts-floating-bar \{\s*bottom: calc\(138px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(layout, /body\.reader-nav-auto-hidden \.tts-floating-bar \{\s*bottom: calc\(78px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  // Focus mode: no site bottom nav, nav sits at 12px, dock follows it down.
  assert.match(layout, /body\.reader-focus-mode\.reader-nav-auto-hidden \.tts-floating-bar \{\s*bottom: calc\(12px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  // Collapsed pill uses the same dock element, so it slides too; keyboard
  // still hides the dock entirely.
  assert.match(layout, /\.tts-floating-bar\.collapsed \{/);
  assert.match(layout, /body\.omni-keyboard-open \.tts-floating-bar/);
});

test('reduced motion disables the slide', () => {
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\) \{\s*\.tts-floating-bar \{ transition: none; \}/);
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\) \{\s*\.reader-mobile-bar \{ transition: none; \}/);
});
