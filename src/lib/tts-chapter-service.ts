import type { Env } from '../types';
import { extractParagraphAnchors } from './markdown';

/**
 * Continuous chapter TTS for lock-screen / background listening.
 *
 * Per-paragraph playback depends on JS `onended` + fetching the next chunk,
 * which mobile browsers freeze when the screen locks. Instead the server
 * synthesizes every chunk of a chapter once, concatenates the MP3 frames
 * into ONE file, caches it in R2 under a private prefix keyed by a SHA-256
 * of the exact spoken text, and the reader plays that single <audio>
 * element — the OS keeps it running with the screen off.
 *
 * The cached object is only ever served through the permission-checked
 * /api/tts/chapter/.../audio route; the key embeds a content hash and the
 * prefix is blocked in serveMediaFromR2, so locked prose never reaches a
 * public URL or cache.
 */

export const TTS_CHAPTER_MAX_CHARS = 24000;
export const TTS_CHAPTER_MAX_SEGMENTS = 220;
const CHUNK_MAX_LEN = 175;
const UPSTREAM_CONCURRENCY = 6;

export interface TtsSegment {
  /** data-p-index of the paragraph, -1 for the chapter title. */
  paragraphIndex: number;
  /** 1-based display number shown in the reader badge. */
  displaySeg: number;
  text: string;
}

export interface TtsSegmentTiming {
  paragraphIndex: number;
  displaySeg: number;
  start: number;
  end: number;
}

export interface ChapterTtsAudio {
  key: string;
  hash: string;
  bytes: number;
  durationSeconds: number;
  timings: TtsSegmentTiming[];
  cached: boolean;
  prepareMs: number;
}

/** Port of the reader's splitVietnameseChunks so server/client agree. */
export function splitVietnameseChunks(text: string, maxLen = CHUNK_MAX_LEN): string[] {
  const clean = String(text || '').split(/[ \t\r\n]+/).join(' ').trim();
  if (!clean) return [];
  const sentences: string[] = [];
  let cur = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    cur += ch;
    if (
      (ch === '.' || ch === '!' || ch === '?' || ch === ';' || ch === ':' || ch === '…') &&
      (i + 1 === clean.length || clean[i + 1] === ' ')
    ) {
      if (cur.trim()) sentences.push(cur.trim());
      cur = '';
    }
  }
  if (cur.trim()) sentences.push(cur.trim());

  const out: string[] = [];
  for (const s of sentences) {
    if (s.length <= maxLen) {
      out.push(s);
      continue;
    }
    const parts = s.split(', ');
    let buf = '';
    for (let pi = 0; pi < parts.length; pi++) {
      const p = pi < parts.length - 1 ? parts[pi] + ',' : parts[pi];
      if ((buf + ' ' + p).trim().length <= maxLen) {
        buf = (buf + ' ' + p).trim();
      } else {
        if (buf) out.push(buf);
        if (p.length <= maxLen) {
          buf = p;
        } else {
          let wbuf = '';
          for (const w of p.split(' ')) {
            if ((wbuf + ' ' + w).trim().length <= maxLen) {
              wbuf = (wbuf + ' ' + w).trim();
            } else {
              if (wbuf) out.push(wbuf);
              wbuf = w;
            }
          }
          buf = wbuf;
        }
      }
    }
    if (buf) out.push(buf);
  }
  return out.filter(Boolean);
}

/**
 * Spoken segments for a chapter: title first, then every rendered
 * paragraph (kind 'paragraph' matches the reader's .reader-paragraph set;
 * headings/quotes/scene breaks were never read by the old queue either).
 */
export function buildChapterTtsSegments(chapterTitle: string, contentMd: string): TtsSegment[] {
  const segments: TtsSegment[] = [];
  const title = String(chapterTitle || '').trim();
  if (title) {
    for (const chunk of splitVietnameseChunks(title)) {
      segments.push({ paragraphIndex: -1, displaySeg: 1, text: chunk });
    }
  }
  let display = 0;
  for (const anchor of extractParagraphAnchors(contentMd || '')) {
    if (anchor.kind !== 'paragraph') continue;
    const chunks = splitVietnameseChunks(anchor.text);
    if (!chunks.length) continue;
    display++;
    for (const chunk of chunks) {
      segments.push({ paragraphIndex: anchor.index, displaySeg: display, text: chunk });
    }
  }
  return segments;
}

export async function ttsContentHash(segments: TtsSegment[]): Promise<string> {
  const payload = segments.map((s) => `${s.paragraphIndex}:${s.text}`).join('\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vi-online-v1\n${payload}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function ttsChapterObjectKey(storyId: string, chapterId: string, hash: string): string {
  const safe = (v: string) => String(v).replace(/[^a-z0-9_-]/gi, '').slice(0, 80);
  return `private-tts/chapter/${safe(storyId)}/${safe(chapterId)}/${hash}.mp3`;
}

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG1
  2: [22050, 24000, 16000], // MPEG2
  0: [11025, 12000, 8000], // MPEG2.5
};

/** Strip a leading ID3v2 tag so concatenated segments stay clean frames. */
export function stripId3v2(bytes: Uint8Array): Uint8Array {
  if (bytes.length > 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size =
      ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    const total = 10 + size + (bytes[5] & 0x10 ? 10 : 0);
    if (total < bytes.length) return bytes.subarray(total);
  }
  return bytes;
}

/**
 * Exact MP3 duration by walking frame headers (samples per frame / sample
 * rate). Falls back to a byte estimate if no valid frame is found.
 */
export function mp3DurationSeconds(input: Uint8Array): number {
  const bytes = stripId3v2(input);
  let offset = 0;
  let seconds = 0;
  let frames = 0;
  while (offset + 4 <= bytes.length) {
    const b0 = bytes[offset];
    const b1 = bytes[offset + 1];
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) {
      offset++;
      continue;
    }
    const version = (b1 >> 3) & 0x03;
    const layer = (b1 >> 1) & 0x03;
    if (version === 1 || layer !== 1) {
      offset++;
      continue;
    }
    const b2 = bytes[offset + 2];
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleIdx = (b2 >> 2) & 0x03;
    const padding = (b2 >> 1) & 0x01;
    if (bitrateIdx === 0 || bitrateIdx === 15 || sampleIdx === 3) {
      offset++;
      continue;
    }
    const bitrateKbps = (version === 3 ? BITRATES_V1_L3 : BITRATES_V2_L3)[bitrateIdx];
    const sampleRate = SAMPLE_RATES[version][sampleIdx];
    if (!bitrateKbps || !sampleRate) {
      offset++;
      continue;
    }
    const samplesPerFrame = version === 3 ? 1152 : 576;
    const frameLen =
      Math.floor(((version === 3 ? 144 : 72) * bitrateKbps * 1000) / sampleRate) + padding;
    if (frameLen < 4) {
      offset++;
      continue;
    }
    seconds += samplesPerFrame / sampleRate;
    frames++;
    offset += frameLen;
  }
  if (frames > 0) return seconds;
  // Google vi TTS is ~64 kbps; estimate so timing still roughly tracks.
  return bytes.length / 8000;
}

export function concatMp3Segments(parts: Uint8Array[]): Uint8Array {
  const stripped = parts.map(stripId3v2);
  const total = stripped.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of stripped) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function fetchUpstreamChunk(text: string): Promise<Uint8Array> {
  const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(text)}`;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      });
      if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
      const buf = new Uint8Array(await upstream.arrayBuffer());
      if (buf.length < 100) throw new Error('upstream audio too small');
      return buf;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('tts upstream failed');
}

interface CachedMeta {
  bytes: number;
  durationSeconds: number;
  timings: TtsSegmentTiming[];
}

/**
 * Return the continuous chapter audio, building + caching it in R2 on first
 * request. Callers MUST have already authorized reading this chapter.
 */
export async function ensureChapterTtsAudio(
  env: Env,
  storyId: string,
  chapterId: string,
  chapterTitle: string,
  contentMd: string
): Promise<ChapterTtsAudio> {
  const started = Date.now();
  const segments = buildChapterTtsSegments(chapterTitle, contentMd);
  if (!segments.length) throw new Error('Chương chưa có nội dung để đọc.');
  const totalChars = segments.reduce((n, s) => n + s.text.length, 0);
  if (totalChars > TTS_CHAPTER_MAX_CHARS || segments.length > TTS_CHAPTER_MAX_SEGMENTS) {
    throw new Error('Chương quá dài cho chế độ nghe nền liên tục.');
  }
  const hash = await ttsContentHash(segments);
  const key = ttsChapterObjectKey(storyId, chapterId, hash);
  const metaKey = `${key}.json`;
  const bucket = env.MEDIA_BUCKET;

  if (bucket) {
    const [head, metaObj] = await Promise.all([
      bucket.head(key).catch(() => null),
      bucket.get(metaKey).catch(() => null),
    ]);
    if (head && metaObj) {
      try {
        const meta = JSON.parse(await metaObj.text()) as CachedMeta;
        if (meta.timings?.length === segments.length && meta.bytes > 0) {
          return {
            key,
            hash,
            bytes: meta.bytes,
            durationSeconds: meta.durationSeconds,
            timings: meta.timings,
            cached: true,
            prepareMs: Date.now() - started,
          };
        }
      } catch {}
    }
  }

  const parts: Uint8Array[] = new Array(segments.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(UPSTREAM_CONCURRENCY, segments.length) }, async () => {
    while (cursor < segments.length) {
      const idx = cursor++;
      parts[idx] = await fetchUpstreamChunk(segments[idx].text);
    }
  });
  await Promise.all(workers);

  const timings: TtsSegmentTiming[] = [];
  let at = 0;
  segments.forEach((seg, i) => {
    const dur = mp3DurationSeconds(parts[i]);
    timings.push({ paragraphIndex: seg.paragraphIndex, displaySeg: seg.displaySeg, start: at, end: at + dur });
    at += dur;
  });
  const merged = concatMp3Segments(parts);
  const meta: CachedMeta = { bytes: merged.length, durationSeconds: at, timings };

  if (bucket) {
    await Promise.all([
      bucket.put(key, merged, {
        httpMetadata: { contentType: 'audio/mpeg', cacheControl: 'private, no-store' },
      }),
      bucket.put(metaKey, JSON.stringify(meta), {
        httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' },
      }),
    ]);
  }
  return {
    key,
    hash,
    bytes: merged.length,
    durationSeconds: at,
    timings,
    cached: false,
    prepareMs: Date.now() - started,
  };
}

/** Parse a single-range `Range: bytes=a-b` header; null = serve whole file. */
export function parseByteRange(
  header: string | null | undefined,
  total: number
): { start: number; end: number } | 'invalid' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  let start: number;
  let end: number;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
  }
  if (!Number.isFinite(start) || start < 0 || start >= total || end < start) return 'invalid';
  return { start, end };
}
