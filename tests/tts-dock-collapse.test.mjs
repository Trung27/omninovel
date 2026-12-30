import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { root } from './helpers.mjs';

// 2026-12-30 owner request: collapse button for the floating TTS dock
// (segment seek bar). Collapsing must not stop audio/highlight/background
// playback, and the choice must persist across chapters/reloads.

const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');
const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');

test('dock has a collapse button with aria state and 44px touch target', () => {
  assert.match(pages, /id="tts-collapse-btn"/);
  assert.match(pages, /onclick="toggleTtsDockCollapsed\(\)"/);
  assert.match(pages, /aria-label="Thu gọn trình nghe"/);
  assert.match(pages, /aria-expanded="true"/);
  assert.match(pages, /aria-controls="tts-floating-bar"/);
  assert.match(layout, /\.tts-floating-bar \.tts-collapse-btn \{ min-width: 44px; min-height: 44px; \}/);
});

test('collapsed pill keeps only play/pause, segment badge and expand button', () => {
  assert.match(
    layout,
    /\.tts-floating-bar\.collapsed > \*:not\(#tts-dock-play-btn\):not\(#tts-dock-seg\):not\(#tts-collapse-btn\) \{\s*display: none !important;\s*\}/,
  );
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\) \{\s*\.tts-floating-bar \{ transition: none; \}/);
  // Keyboard-open and focus-mode rules still cover the dock.
  assert.match(layout, /body\.omni-keyboard-open \.tts-floating-bar/);
  assert.match(layout, /body\.reader-focus-mode \.tts-floating-bar/);
});

function loadDockScript() {
  const start = pages.indexOf("var TTS_DOCK_COLLAPSED_KEY");
  const end = pages.indexOf('function updateTtsButtons()');
  assert.ok(start > 0 && end > start, 'dock collapse script present');
  const code = pages.slice(start, end);

  const store = new Map();
  const classes = new Set();
  const mkEl = () => ({
    textContent: '',
    title: '',
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    classList: {
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
  });
  const els = {
    'tts-floating-bar': mkEl(),
    'tts-collapse-btn': mkEl(),
    'tts-dock-play-btn': mkEl(),
  };
  let audioTouched = false;
  const sandbox = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    document: { getElementById: (id) => els[id] || null },
    ttsState: 'playing',
    // If collapse code ever reached for the audio element, flag it.
    Audio: function () { audioTouched = true; },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { sandbox, els, classes, store, audioTouched: () => audioTouched };
}

test('toggle collapses/expands, persists choice, never touches audio', () => {
  const { sandbox, els, classes, store, audioTouched } = loadDockScript();

  // Default for a new visitor: expanded.
  sandbox.syncTtsDockCollapsed();
  assert.equal(classes.has('collapsed'), false);
  assert.equal(els['tts-collapse-btn'].attrs['aria-expanded'], 'true');
  assert.equal(els['tts-collapse-btn'].innerHTML, '⌄<span class="tts-dock-label">Thu gọn</span>');
  assert.equal(els['tts-dock-play-btn'].innerHTML, '⏸<span class="tts-dock-label">Tạm dừng</span>');

  // Collapse: pill keeps icon play/pause, choice stored.
  sandbox.toggleTtsDockCollapsed();
  assert.equal(classes.has('collapsed'), true);
  assert.equal(store.get('omni_tts_dock_collapsed'), '1');
  assert.equal(els['tts-collapse-btn'].attrs['aria-expanded'], 'false');
  assert.equal(els['tts-collapse-btn'].attrs['aria-label'], 'Mở trình nghe');
  assert.equal(els['tts-collapse-btn'].innerHTML, '⌃ Mở');
  assert.equal(els['tts-dock-play-btn'].innerHTML, '⏸');
  assert.equal(audioTouched(), false);

  // Paused state is visible on the collapsed pill.
  sandbox.ttsState = 'paused';
  sandbox.syncTtsDockCollapsed();
  assert.equal(els['tts-dock-play-btn'].innerHTML, '▶');
  assert.equal(els['tts-dock-play-btn'].attrs['aria-label'], 'Tiếp tục nghe');

  // Expand again and persist.
  sandbox.toggleTtsDockCollapsed();
  assert.equal(classes.has('collapsed'), false);
  assert.equal(store.get('omni_tts_dock_collapsed'), '0');
  assert.equal(els['tts-dock-play-btn'].innerHTML, '▶<span class="tts-dock-label">Tiếp tục</span>');
});

test('collapse state is re-applied whenever dock buttons refresh', () => {
  assert.match(pages, /syncTtsDockCollapsed\(\);[\s\S]{0,160}updateTtsSegmentBadges\(\)/);
});
