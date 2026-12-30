import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');

test('next chapter TTS meta is prepared early and kept', () => {
  assert.match(pages, /let ttsNextPrepared = null;/);
  // Prepared in parallel when listening starts, not only in the last 150s:
  // seeking straight to the end used to lose the preparation race.
  assert.match(pages, /prepareNextChapterTts\(CHAPTER_META\.chapterNumber \+ 1\);\n  setTtsStatus\('⏳ Đang chuẩn bị audio nghe nền/);
  assert.match(pages, /remain > 0 && remain < 150\) prepareNextChapterTts/);
  assert.match(pages, /ttsNextPrepared = \{ chapterNumber: nextNum, data: data \};/);
  assert.match(pages, /ttsPreloadAudio\.load\(\);/);
});

test('ended while next chapter still preparing waits, then adopts', () => {
  const finished = pages.slice(pages.indexOf('async function handleTtsChapterFinished()'), pages.indexOf('// --- CONTINUOUS BACKGROUND TTS'));
  assert.match(finished, /const pending = prepareNextChapterTts\(nextNum\);\n      if \(pending\) await pending;/);
  assert.equal((finished.match(/adoptNextChapterAudio\(nextNum, nextHref\)/g) || []).length, 2);
  // User stopping/pausing during the wait must not resurrect playback.
  assert.match(finished, /if \(runId !== ttsRunId \|\| ttsState !== 'playing'\) return;/);
});

test('gated next chapter stops at the gate with a clear notice', () => {
  assert.match(pages, /res\.status === 401 \|\| res\.status === 402 \|\| res\.status === 403/);
  assert.match(pages, /ttsNextLocked = \{ chapterNumber: nextNum, status: res\.status \};/);
  assert.match(pages, /showAutoplayPromptBanner\(nextNum, nextHref\);/);
  assert.match(pages, /đang trong thời gian đọc sớm VIP \/ khóa xu/);
});

test('on chapter end the same audio element swaps to next chapter and plays synchronously', () => {
  const finished = pages.slice(pages.indexOf('function adoptNextChapterAudio(nextNum, nextHref)'));
  const adoptAt = finished.indexOf('ttsNextPrepared.chapterNumber !== nextNum');
  const playAt = finished.indexOf('const playPromise = audio.play();');
  const navAt = finished.indexOf('ttsAudioAdopted: true');
  assert.ok(adoptAt > -1 && playAt > adoptAt && navAt > playAt, 'adopt -> play -> navigate order');
  assert.match(finished, /audio\.src = data\.audioUrl;/);
  assert.match(finished, /bindContinuousHandlers\(audio, runId\);/);
});

test('adopted audio is not stopped during instant chapter navigation', () => {
  assert.match(pages, /keepTtsPlaying && !opts\.ttsAudioAdopted/);
  assert.match(pages, /opts\.ttsAudioAdopted && typeof ttsContinuous !== 'undefined'/);
  // Highlight/position must not be saved against the outgoing chapter.
  assert.match(pages, /ttsContinuous\.chapterNumber !== CHAPTER_META\.chapterNumber/);
});

test('blocked autoplay after chapter change shows a play prompt, never silence', () => {
  assert.match(pages, /showAutoplayPromptBanner\(nextNum\);/);
  assert.match(pages, /Bấm để nghe tiếp chương ' \+ nextNum/);
  assert.match(pages, /ttsNextPlayBlocked = true;/);
  // One tap anywhere on the dock resumes a blocked transition.
  assert.match(pages, /bindDockTapResume/);
  assert.match(pages, /playTtsStep\(ttsRunId, true\);/);
  // NotAllowedError always surfaces the prompt in continuous and chunk paths.
  assert.equal((pages.match(/err\.name === 'NotAllowedError'/g) || []).length >= 2, true);
  assert.doesNotMatch(pages, /fromAutoplayQuery && err && \(err\.name === 'NotAllowedError'/);
});

test('sleep-at-chapter-end and last chapter still stop cleanly', () => {
  const finished = pages.slice(pages.indexOf('async function handleTtsChapterFinished()'), pages.indexOf('// --- CONTINUOUS BACKGROUND TTS'));
  assert.match(finished, /ttsSleepMode === 'end'/);
  assert.match(finished, /CHAPTER_META\.chapterNumber < TOTAL_CHAPTERS/);
  assert.match(finished, /stopTTS\(\);\s*\n\}/);
});

test('no chapter pack: SSR swap in place instead of killing adopted audio', () => {
  assert.match(pages, /if \(!chItem && keepTtsPlaying\) \{\s*\n\s*chItem = await fetchChapterItemFromSsr\(targetHref, num\);/);
  assert.match(pages, /new DOMParser\(\)\.parseFromString\(htmlText, 'text\/html'\)/);
  assert.match(pages, /if \(!res\.ok\) return null;/);
});
