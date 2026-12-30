import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';

// 2026-12-31 owner report (real iPhone, chapter 298/517): the settings
// panel and the floating TTS dock duplicated every transport control, and
// the expanded dock ran edge-to-edge in two tall rows. The dock is now the
// single transport control in one compact row; the panel keeps settings.

const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');
const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');

function sliceBetween(start, end) {
  const a = pages.indexOf(start);
  const b = pages.indexOf(end, a);
  assert.ok(a > 0 && b > a, `slice ${start}..${end} present`);
  return pages.slice(a, b);
}

test('settings panel has no duplicate transport or segment badge', () => {
  const panel = sliceBetween('id="rt-panel-tts"', 'id="rt-panel-bgm"');
  for (const gone of ['tts-prev-btn', 'tts-next-btn', 'tts-stop-btn', 'tts-seg-badge', 'stepTtsParagraph', 'stopTTS()']) {
    assert.ok(!panel.includes(gone), `panel must not contain ${gone}`);
  }
  assert.ok(!pages.includes('tts-prev-btn') && !pages.includes('tts-stop-btn') && !pages.includes('tts-seg-badge'),
    'no stale references to removed panel controls anywhere');
  // Settings stay: voice, rate, volume, pitch, sleep timer, continue-next,
  // background-listening status, plus one start button while idle.
  for (const kept of ['id="tts-btn"', 'onclick="toggleTTS()"', 'id="tts-voice"', 'id="tts-rate"',
    'id="tts-vol"', 'id="tts-pitch"', 'id="tts-sleep"', 'id="tts-continue-next"', 'id="tts-status"',
    'id="tts-panel-transport-hint"']) {
    assert.ok(panel.includes(kept), `panel keeps ${kept}`);
  }
  // Start button hides once listening so it never duplicates the dock.
  assert.match(pages, /btn\.style\.display = active \? 'none' : 'inline-flex';/);
  assert.match(pages, /hint\.style\.display = active \? 'inline' : 'none';/);
});

test('floating dock is the single full transport control', () => {
  const dock = sliceBetween('id="tts-floating-bar"', 'id="reader-toc-backdrop"');
  for (const kept of ['stepTtsParagraph(-1)', 'id="tts-dock-play-btn"', 'stepTtsParagraph(1)',
    'id="tts-dock-seg"', 'toggleReaderToolPanel(\'tts\')', 'stopTTS()', 'id="tts-collapse-btn"',
    'id="tts-follow-btn"', 'aria-label="Đoạn trước"', 'aria-label="Đoạn tiếp"',
    'aria-label="Cài đặt trình nghe"', 'aria-label="Dừng trình nghe"']) {
    assert.ok(dock.includes(kept), `dock keeps ${kept}`);
  }
  // Segment position renders stacked word/number for the narrow row.
  assert.match(pages, /tts-seg-word">Đoạn<\/span><span class="tts-seg-num">/);
});

test('dock is one compact row with >=12px side margins, never edge-to-edge', () => {
  assert.match(layout, /\.tts-floating-bar \{\s*position: fixed;[\s\S]*?flex-wrap: nowrap;[\s\S]*?width: max-content;\s*max-width: min\(680px, calc\(100vw - 24px\)\);/);
  // The old full-width mobile dock is gone.
  assert.ok(!layout.includes('width: calc(100vw - 20px)'), 'no edge-to-edge mobile dock width');
  // Every dock button keeps a 44px touch target; word labels only on wide screens.
  assert.match(layout, /\.tts-floating-bar \.tts-dock-btn \{[\s\S]*?min-width: 44px; min-height: 44px !important; height: 44px;/);
  assert.match(layout, /\.tts-dock-label \{ display: none; \}/);
  assert.match(layout, /@media \(min-width: 700px\) \{\s*\.tts-dock-label \{ display: inline; \}/);
  // Collapsed pill: same 12px margin guarantee, compact padding.
  assert.match(layout, /\.tts-floating-bar\.collapsed \{\s*width: auto;\s*max-width: calc\(100vw - 24px\);/);
  // Follow/sleep chips float above the dock instead of widening it.
  assert.match(layout, /#tts-follow-btn \{\s*position: absolute; right: 0; bottom: calc\(100% \+ 6px\);/);
  assert.match(layout, /#tts-dock-sleep \{\s*position: absolute; left: 0; bottom: calc\(100% \+ 6px\);/);
  // Slide-down / focus / keyboard behaviour preserved.
  assert.match(layout, /body\.reader-nav-auto-hidden \.tts-floating-bar \{\s*bottom: calc\(78px/);
  assert.match(layout, /body\.omni-keyboard-open \.tts-floating-bar/);
});

test('open panel is capped above the real dock position', () => {
  assert.match(pages, /function fitReaderToolPanelAboveDock\(\)/);
  assert.match(pages, /limitTop = Math\.min\(limitTop, chip\.getBoundingClientRect\(\)\.top\)/);
  assert.match(pages, /panel\.style\.maxHeight = Math\.max\(56, available\) \+ 'px';/);
  // Refit on panel toggle, playback state change, follow chip and resize/scroll.
  assert.ok((pages.match(/fitReaderToolPanelAboveDock\(\);/g) || []).length >= 4);
  assert.match(pages, /window\.addEventListener\('resize', scheduleReaderPanelFit/);
});
