import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');
const pages = read('src/ui/pages.tsx');
const support = read('src/ui/support-pages.tsx');

test('story card badges wrap fully and author line is not sliced on mobile', () => {
  assert.match(layout, /\.story-card-badges \{ height: auto; overflow: visible; \}/);
  assert.match(layout, /\.story-card \.meta-row > span:first-child \{\s*white-space: normal;/);
});

test('datetime-local inputs fit iOS form cards', () => {
  assert.match(layout, /input\[type="datetime-local"\][\s\S]{0,220}-webkit-appearance: none/);
  assert.match(layout, /input\[type="datetime-local"\]::-webkit-date-and-time-value/);
  assert.match(layout, /\.mgr-ch-toolbar \{\s*display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
});

test('reader toolbar is an even grid and comment button has its own gutter', () => {
  assert.match(layout, /\.reader-tool-tabs \{\s*display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(layout, /\.reader-content p \{ padding-right: 52px; \}/);
  assert.match(layout, /\.read-progress-label \{\s*top: auto; bottom:/);
});

test('chat pill sits above bottom nav and reader bar on mobile', () => {
  assert.match(support, /bottom: calc\(150px \+ env\(safe-area-inset-bottom/);
});

test('BGM volume routes through WebAudio GainNode; TTS stays native for lock-screen playback', () => {
  assert.match(pages, /createMediaElementSource\(el\)/);
  // TTS must NOT be routed through GainNode: iOS suspends AudioContext on
  // lock and Android Chrome freezes it in background, muting TTS.
  assert.match(pages, /if \(elId === 'tts-audio'\) return null;/);
  assert.match(pages, /omniSetElementVolume\('bgm-audio', vol\)/);
  assert.match(pages, /omniSetElementVolume\('bgm-audio', val \/ 100\)/);
  assert.match(pages, /id="tts-vol-label"/);
  assert.match(pages, /id="bgm-vol-label"/);
  assert.match(pages, /âm lượng theo nút cứng của iPhone/);
});
