import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');

test('TTS highlight no longer force-centers every paragraph', () => {
  assert.doesNotMatch(pages, /el\.scrollIntoView\(\{ behavior: 'smooth', block: 'center' \}\)/);
  assert.match(pages, /function scrollWindowToTtsParagraph\(el, placeAtReadingLine\)/);
  // Minimal scroll: only nudge when paragraph leaves the comfortable zone.
  assert.match(pages, /rect\.bottom - \(window\.innerHeight - 105\)/);
});

test('user scrolling away pauses TTS follow and shows return button', () => {
  assert.match(pages, /id="tts-follow-btn"[^>]*onclick="returnToTtsReading\(\)"/);
  assert.match(pages, /Về dòng đang đọc/);
  assert.match(pages, /if \(ttsFollowReading && dist > threshold\) \{\s*setTtsFollowReading\(false\)/);
  assert.match(pages, /else if \(!ttsFollowReading && dist === 0\) \{\s*setTtsFollowReading\(true\)/);
});

test('highlight keeps page still while follow is paused, resumes on catch-up', () => {
  assert.match(pages, /if \(!ttsFollowReading\) \{[\s\S]*?if \(ttsParagraphOutsideDistance\(el\) === 0\) setTtsFollowReading\(true\)/);
});

test('programmatic scroll is distinguished from manual scroll', () => {
  assert.match(pages, /ttsProgrammaticScrollUntil = Date\.now\(\) \+ \(reduced \? 150 : 900\)/);
  assert.match(pages, /\['wheel', 'touchmove'\][\s\S]*?ttsProgrammaticScrollUntil = 0/);
  assert.match(pages, /readerAutoscrollTimer\) return/);
});

test('reduced motion uses instant scroll', () => {
  assert.match(pages, /prefers-reduced-motion: reduce/);
  assert.match(pages, /behavior: reduced \? 'auto' : 'smooth'/);
});
