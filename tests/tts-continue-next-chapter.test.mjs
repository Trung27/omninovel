import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');

test('next chapter TTS meta is prepared before the chapter ends and kept', () => {
  assert.match(pages, /let ttsNextPrepared = null;/);
  assert.match(pages, /remain < 150 && getTtsContinueNext\(\)/);
  assert.match(pages, /ttsNextPrepared = \{ chapterNumber: nextNum, data: data \};/);
});

test('on chapter end the same audio element swaps to next chapter and plays synchronously', () => {
  const finished = pages.slice(pages.indexOf('function handleTtsChapterFinished()'));
  const adoptAt = finished.indexOf('ttsNextPrepared.chapterNumber === nextNum');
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
  assert.match(pages, /showAutoplayPromptBanner\(\);\s*\n\s*setTtsStatus\('Chương mới đã sẵn sàng\. Bấm nút phát để nghe tiếp\.'\);/);
  assert.match(pages, /playTtsStep\(ttsRunId, true\);/);
  // NotAllowedError always surfaces the prompt in continuous and chunk paths.
  assert.equal((pages.match(/err\.name === 'NotAllowedError'/g) || []).length >= 2, true);
  assert.doesNotMatch(pages, /fromAutoplayQuery && err && \(err\.name === 'NotAllowedError'/);
});

test('sleep-at-chapter-end and last chapter still stop cleanly', () => {
  const finished = pages.slice(pages.indexOf('function handleTtsChapterFinished()'), pages.indexOf('// --- CONTINUOUS BACKGROUND TTS'));
  assert.match(finished, /ttsSleepMode === 'end'/);
  assert.match(finished, /CHAPTER_META\.chapterNumber < TOTAL_CHAPTERS/);
  assert.match(finished, /stopTTS\(\);\s*\n\}/);
});
