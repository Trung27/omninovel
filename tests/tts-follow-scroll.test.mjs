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

test('follow-scroll is opt-in, off by default, and the choice is saved', () => {
  // Owner: auto-scrolling back to the spoken paragraph while manually
  // scrolling is annoying — highlight tracks, page stays put unless the
  // reader turned "Cuộn theo đoạn đang nghe" on.
  assert.match(pages, /let ttsFollowPref = false;\s*let ttsFollowReading = false;/);
  assert.match(pages, /id="tts-follow-scroll" type="checkbox" onchange="onTtsFollowToggle\(this\)"/);
  assert.match(pages, /Cuộn theo đoạn đang nghe/);
  assert.match(pages, /saveTtsPrefs\(\{ followScroll: ttsFollowPref \}\)/);
  assert.match(pages, /ttsFollowPref = getTtsPrefs\(\)\.followScroll === true/);
  // Starting/stepping playback never forces follow back on.
  assert.doesNotMatch(pages, /setTtsFollowReading\(true\);\s*\n\s*(ttsRunId\+\+|updateTtsButtons\(\);)/);
});

test('return button jumps once without enabling follow; manual scroll pauses opted-in follow', () => {
  assert.match(pages, /id="tts-follow-btn"[^>]*onclick="returnToTtsReading\(\)"/);
  assert.match(pages, /Về đoạn đang nghe/);
  const ret = pages.slice(pages.indexOf('function returnToTtsReading()'), pages.indexOf('function evaluateTtsFollowOnUserScroll()'));
  assert.doesNotMatch(ret, /setTtsFollowReading\(true\)/);
  assert.match(ret, /scrollWindowToTtsParagraph\(el, true\)/);
  assert.match(pages, /if \(ttsFollowReading && dist > threshold\) \{[\s\S]{0,200}?setTtsFollowReading\(false\)/);
  // Catch-up resumes following only for readers who opted in.
  assert.match(pages, /else if \(!ttsFollowReading && ttsFollowPref && dist === 0\) \{\s*setTtsFollowReading\(true\)/);
});

test('highlight keeps page still while follow is off, resumes on catch-up only if opted in', () => {
  assert.match(pages, /if \(!ttsFollowReading\) \{[\s\S]*?if \(ttsFollowPref && ttsParagraphOutsideDistance\(el\) === 0\) setTtsFollowReading\(true\)/);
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
