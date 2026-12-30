import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// 2026-12-30 owner request: TTS must keep playing with the phone screen
// off, on iPhone AND Android. Per-chunk JS playback freezes on lock, so
// the server merges one MP3 per chapter and a single native <audio> +
// Media Session carries lock-screen (iOS) / media-notification (Android).

const svc = await bundle('src/lib/tts-chapter-service.ts');
const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');
const api = readFileSync(path.join(root, 'src/routes/api.ts'), 'utf8');
const r2 = readFileSync(path.join(root, 'src/lib/r2.ts'), 'utf8');

// Minimal valid MPEG2 Layer III frame: 24 kbps? header FF F3 64 00 ->
// version MPEG2, layer III, bitrate idx 6 (48kbps V2), sample idx 1 (24000)
function mp3Frame() {
  const header = [0xff, 0xf3, 0x64, 0x00];
  const frameLen = Math.floor((72 * 48 * 1000) / 24000); // 144
  const frame = new Uint8Array(frameLen);
  frame.set(header, 0);
  return frame;
}
function mp3WithId3(frames) {
  const tag = new Uint8Array(10 + 20);
  tag.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 20], 0);
  const body = new Uint8Array(frames * mp3Frame().length);
  for (let i = 0; i < frames; i++) body.set(mp3Frame(), i * mp3Frame().length);
  const out = new Uint8Array(tag.length + body.length);
  out.set(tag, 0);
  out.set(body, tag.length);
  return out;
}

test('segments: title first, paragraphs in order with display numbers', () => {
  const segs = svc.buildChapterTtsSegments('Ba Giờ Sáng', 'Đoạn một ngắn.\n\nĐoạn hai cũng ngắn.\n\n---\n\n## Tiêu đề phụ\n\nĐoạn ba.');
  assert.equal(segs[0].paragraphIndex, -1);
  assert.equal(segs[0].text, 'Ba Giờ Sáng');
  const paras = segs.slice(1);
  // First two short blocks merge into one rendered paragraph (same as the
  // reader), so both chunks share displaySeg 1; heading/scene-break skipped.
  assert.deepEqual(paras.map((s) => s.displaySeg), [1, 1, 2]);
  assert.ok(paras.every((s) => s.paragraphIndex >= 0));
  assert.ok(segs.every((s) => s.text.length <= 175));
});

test('mp3 duration walks frames; concat strips ID3 and keeps order', () => {
  const a = mp3WithId3(10); // 10 frames * 576/24000 = 0.24s
  const b = mp3WithId3(5);
  assert.ok(Math.abs(svc.mp3DurationSeconds(a) - 0.24) < 0.001);
  const merged = svc.concatMp3Segments([a, b]);
  assert.equal(merged.length, 15 * mp3Frame().length);
  assert.ok(Math.abs(svc.mp3DurationSeconds(merged) - 0.36) < 0.001);
  assert.notEqual(String.fromCharCode(merged[0], merged[1], merged[2]), 'ID3');
});

test('cache key: private prefix + hash changes when content changes', async () => {
  const s1 = svc.buildChapterTtsSegments('T', 'Nội dung một.');
  const s2 = svc.buildChapterTtsSegments('T', 'Nội dung hai khác hẳn.');
  const h1 = await svc.ttsContentHash(s1);
  const h2 = await svc.ttsContentHash(s2);
  assert.notEqual(h1, h2);
  assert.equal(h1, await svc.ttsContentHash(s1));
  const key = svc.ttsChapterObjectKey('sty-1', 'ch-1', h1);
  assert.match(key, /^private-tts\/chapter\/sty-1\/ch-1\/[0-9a-f]{64}\.mp3$/);
  assert.match(r2, /private-tts\//); // blocked from public media route
});

test('range parsing for seek', () => {
  assert.deepEqual(svc.parseByteRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(svc.parseByteRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(svc.parseByteRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.equal(svc.parseByteRange(null, 1000), null);
  assert.equal(svc.parseByteRange('bytes=1000-', 1000), 'invalid');
  assert.equal(svc.parseByteRange('bytes=abc', 1000), 'invalid');
});

test('chapter audio endpoint authorizes like the chapter page, fail-closed', () => {
  const auth = api.slice(api.indexOf('async function authorizeChapterTts'), api.indexOf("apiRoutes.get('/tts/chapter/:slug/:num/meta'"));
  assert.match(auth, /omninovel_age_ok/);
  assert.match(auth, /chapter\.is_vip && !user/);
  assert.match(auth, /verifyChapterUnlockValue/);
  assert.match(auth, /evaluateChapterAccess/);
  assert.match(auth, /early_access/);
  assert.match(auth, /!chapter\.is_published && !canManage/);
  assert.match(auth, /!story\.is_published && !canManage/);
  assert.match(api, /tts_chapter/); // rate limit scope
  assert.match(api, /'Cache-Control': 'private, no-store'/);
  assert.match(api, /status: 206/);
  assert.match(api, /Accept-Ranges/);
});

test('client: continuous single audio, no GainNode for TTS, fallback kept', () => {
  assert.match(pages, /playsinline/);
  assert.match(pages, /if \(elId === 'tts-audio'\) return null;/);
  assert.match(pages, /startContinuousTts/);
  assert.match(pages, /\/api\/tts\/chapter\//);
  assert.match(pages, /Đang chuẩn bị audio nghe nền/);
  assert.match(pages, /playTtsStepChunk/); // per-chunk fallback
  assert.match(pages, /audio\.ontimeupdate = syncTtsFromContinuousTime/);
  assert.match(pages, /ttsNextChapterPreparedFor/); // next chapter warmed
});

test('client: Media Session for iOS lock screen + Android notification', () => {
  assert.match(pages, /meta\.artwork/);
  assert.match(pages, /setPositionState/);
  assert.match(pages, /seekbackward/);
  assert.match(pages, /seekforward/);
  assert.match(pages, /seekto/);
  assert.match(pages, /playbackState/);
  assert.match(pages, /màn hình khóa \/ thông báo phát nhạc/);
  assert.match(pages, /Giọng hệ thống không nghe nền được khi tắt màn hình \(iPhone & Android/);
  assert.match(pages, /nghe nền tắt màn hình/);
});
