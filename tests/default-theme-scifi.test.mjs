import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { root } from './helpers.mjs';

// 2026-12-30 owner request: new visitors default to Khoa Huyễn (scifi);
// users who already picked a theme keep their saved choice.

const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');
const index = readFileSync(path.join(root, 'src/index.tsx'), 'utf8');

function headThemeScript() {
  const m = layout.match(/__html: `(\(function\(\)\{try\{var t=localStorage\.getItem\('omni_theme'\)[^`]*)`/);
  assert.ok(m, 'head theme script found');
  return m[1];
}

function runHeadScript(saved) {
  let theme = 'scifi';
  let color = '#050814';
  const sandbox = {
    localStorage: { getItem: () => saved },
    document: {
      documentElement: { setAttribute: (_k, v) => { theme = v; } },
      querySelector: () => ({ setAttribute: (_k, v) => { color = v; } }),
    },
  };
  vm.runInNewContext(headThemeScript(), sandbox);
  return { theme, color };
}

test('default theme: server HTML ships scifi + scifi theme-color, no xianxia flash', () => {
  assert.match(layout, /<html lang="vi" data-theme="scifi">/);
  assert.match(layout, /<meta name="theme-color" content="#050814" \/>/);
  assert.doesNotMatch(layout, /<html lang="vi" data-theme="xianxia">/);
  // :root variables are the scifi set; explicit xianxia block comes after
  // (equal specificity) so a saved xianxia choice still wins.
  const rootScifi = layout.indexOf(':root, [data-theme="scifi"]');
  const xianxiaBlock = layout.indexOf('[data-theme="xianxia"] {\n  --bg: #071014;');
  assert.ok(rootScifi > -1 && xianxiaBlock > rootScifi);
  assert.match(index, /background_color: '#050814'/);
  assert.match(index, /theme_color: '#050814'/);
});

test('default theme: no saved choice -> scifi; saved choice is kept', () => {
  assert.deepEqual(runHeadScript(null), { theme: 'scifi', color: '#050814' });
  assert.deepEqual(runHeadScript('paper'), { theme: 'paper', color: '#f4ecdc' });
  assert.deepEqual(runHeadScript('xianxia'), { theme: 'xianxia', color: '#071014' });
  assert.deepEqual(runHeadScript('light'), { theme: 'light', color: '#f3f6fb' });
  // Legacy values keep their existing mapping.
  assert.equal(runHeadScript('dark').theme, 'xianxia');
  assert.equal(runHeadScript('sepia').theme, 'paper');
});

test('default theme: remaining fallbacks agree on scifi', () => {
  assert.doesNotMatch(layout, /\|\| 'xianxia'/);
  assert.match(layout, /getAttribute\('data-theme'\) \|\| 'scifi'/);
});
