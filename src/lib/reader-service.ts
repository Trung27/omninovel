export const READER_FONTS = [
  '"Noto Serif", Georgia, serif',
  '"Merriweather", Georgia, serif',
  '"Lora", Georgia, serif',
  '"Be Vietnam Pro", system-ui, sans-serif',
  'ui-monospace, monospace',
] as const;
export const READER_BACKGROUNDS = ['theme', 'light', 'paper', 'sepia', 'dark-blue', 'dark'] as const;
export const READER_ALIGNS = ['left', 'justify'] as const;
export const READER_MODES = ['scroll', 'paged'] as const;

export interface ReaderPreferences {
  font: string;
  size: number;
  lineHeight: number;
  width: number;
  background: string;
  align: string;
  autoscrollSpeed: number;
  focusMode: boolean;
  mode: string;
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  font: READER_FONTS[0],
  size: 19,
  lineHeight: 1.85,
  width: 720,
  background: 'theme',
  align: 'left',
  autoscrollSpeed: 0,
  focusMode: false,
  mode: 'scroll',
};

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

/**
 * Boolean from JSON/form payloads: the string "false" (and "0"/"off"/"")
 * must mean false — Boolean("false") is true and silently flipped prefs.
 * Returns undefined for absent/unrecognized values so callers can keep
 * the previous/default value.
 */
export function parsePreferenceBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (['true', '1', 'on', 'yes'].includes(v)) return true;
    if (['false', '0', 'off', 'no', ''].includes(v)) return false;
  }
  return undefined;
}

export function normalizeReaderPreferences(input: Partial<ReaderPreferences> | null | undefined): ReaderPreferences {
  const raw = input || {};
  return {
    font: (READER_FONTS as readonly string[]).includes(String(raw.font || ''))
      ? String(raw.font)
      : DEFAULT_READER_PREFERENCES.font,
    size: Math.round(clamp(raw.size, 15, 28, DEFAULT_READER_PREFERENCES.size)),
    lineHeight: Math.round(clamp(raw.lineHeight, 1.4, 2.4, DEFAULT_READER_PREFERENCES.lineHeight) * 100) / 100,
    width: Math.round(clamp(raw.width, 600, 900, DEFAULT_READER_PREFERENCES.width)),
    background: (READER_BACKGROUNDS as readonly string[]).includes(String(raw.background || ''))
      ? String(raw.background)
      : 'theme',
    align: (READER_ALIGNS as readonly string[]).includes(String(raw.align || '')) ? String(raw.align) : 'left',
    autoscrollSpeed: Math.round(clamp(raw.autoscrollSpeed, 0, 120, 0)),
    focusMode: parsePreferenceBoolean(raw.focusMode) ?? false,
    mode: (READER_MODES as readonly string[]).includes(String(raw.mode || '')) ? String(raw.mode) : 'scroll',
  };
}

interface UserPrefsRow {
  font_family: string;
  font_size: number;
  line_height: number;
  max_width: number;
  reader_bg?: string;
  reader_align?: string;
  autoscroll_speed?: number;
  focus_mode?: number;
  reader_mode?: string;
}

export async function getReaderPreferences(db: D1Database, userId: string): Promise<ReaderPreferences> {
  const row = await db
    .prepare(
      `SELECT font_family, font_size, line_height, max_width,
              reader_bg, reader_align, autoscroll_speed, focus_mode, reader_mode
       FROM user_prefs WHERE user_id = ? LIMIT 1`
    )
    .bind(userId)
    .first<UserPrefsRow>()
    .catch(() => null);
  if (!row) return { ...DEFAULT_READER_PREFERENCES };
  const fontByKey: Record<string, string> = {
    serif: READER_FONTS[0],
    merriweather: READER_FONTS[1],
    lora: READER_FONTS[2],
    sans: READER_FONTS[3],
    mono: READER_FONTS[4],
  };
  return normalizeReaderPreferences({
    font: fontByKey[row.font_family] || row.font_family,
    size: row.font_size,
    lineHeight: row.line_height,
    width: row.max_width,
    background: row.reader_bg,
    align: row.reader_align,
    autoscrollSpeed: row.autoscroll_speed,
    focusMode: Boolean(row.focus_mode),
    mode: row.reader_mode,
  });
}

export async function saveReaderPreferences(
  db: D1Database,
  userId: string,
  input: Partial<ReaderPreferences> | Record<string, unknown>
): Promise<ReaderPreferences> {
  // Partial update: fields the client did not send keep their stored
  // values instead of resetting to defaults.
  const existing = await getReaderPreferences(db, userId);
  const raw = (input || {}) as Record<string, unknown>;
  const pick = (...keys: string[]) => {
    for (const key of keys) if (raw[key] !== undefined) return raw[key];
    return undefined;
  };
  const merged: Record<string, unknown> = { ...existing };
  const fields: Array<[keyof ReaderPreferences, string[]]> = [
    ['font', ['font', 'font_family']],
    ['size', ['size', 'font_size']],
    ['lineHeight', ['lineHeight', 'line_height']],
    ['width', ['width', 'max_width']],
    ['background', ['background', 'reader_bg']],
    ['align', ['align', 'reader_align']],
    ['autoscrollSpeed', ['autoscrollSpeed', 'autoscroll_speed']],
    ['focusMode', ['focusMode', 'focus_mode']],
    ['mode', ['mode', 'reader_mode']],
  ];
  for (const [key, aliases] of fields) {
    const value = pick(...aliases);
    if (value !== undefined) merged[key] = value;
  }
  const prefs = normalizeReaderPreferences(merged as Partial<ReaderPreferences>);
  await db
    .prepare(
      `INSERT INTO user_prefs (
         user_id, theme, font_family, font_size, line_height, max_width,
         reader_bg, reader_align, autoscroll_speed, focus_mode, reader_mode, updated_at
       ) VALUES (?, 'dark', ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         font_family = excluded.font_family,
         font_size = excluded.font_size,
         line_height = excluded.line_height,
         max_width = excluded.max_width,
         reader_bg = excluded.reader_bg,
         reader_align = excluded.reader_align,
         autoscroll_speed = excluded.autoscroll_speed,
         focus_mode = excluded.focus_mode,
         reader_mode = excluded.reader_mode,
         updated_at = datetime('now')`
    )
    .bind(
      userId,
      prefs.font,
      prefs.size,
      prefs.lineHeight,
      prefs.width,
      prefs.background,
      prefs.align,
      prefs.autoscrollSpeed,
      prefs.focusMode ? 1 : 0,
      prefs.mode
    )
    .run();
  return prefs;
}

export interface ReadingProgressInput {
  storyId: string;
  chapterId: string;
  chapterNumber: number;
  paragraphIndex: number | null;
  paragraphHash: string | null;
  paragraphOffset: number;
  scrollPercent: number;
}

export function normalizeReadingProgress(input: Record<string, unknown>): ReadingProgressInput | null {
  const storyId = String(input.story_id || input.storyId || '').trim().slice(0, 80);
  const chapterId = String(input.chapter_id || input.chapterId || '').trim().slice(0, 80);
  const chapterNumber = Math.floor(Number(input.chapter_number ?? input.chapterNumber));
  if (!storyId || !chapterId || !Number.isFinite(chapterNumber) || chapterNumber < 1) return null;
  const rawIndex = input.paragraph_index ?? input.paragraphIndex;
  const paragraphIndex =
    rawIndex === null || rawIndex === undefined || rawIndex === ''
      ? null
      : Math.max(0, Math.min(100000, Math.floor(Number(rawIndex) || 0)));
  const rawHash = String(input.paragraph_hash || input.paragraphHash || '').trim();
  const paragraphHash = /^[a-z0-9-]{2,40}$/i.test(rawHash) ? rawHash : null;
  return {
    storyId,
    chapterId,
    chapterNumber,
    paragraphIndex,
    paragraphHash,
    paragraphOffset: clamp(input.paragraph_offset ?? input.paragraphOffset, 0, 1, 0),
    scrollPercent: clamp(input.scroll_percent ?? input.scrollPercent, 0, 100, 0),
  };
}

export interface TtsPreferences {
  voice: string;
  rate: number;
  pitch: number;
  volume: number;
  continueNext: boolean;
}

export const DEFAULT_TTS_PREFERENCES: TtsPreferences = {
  voice: 'online-vi',
  rate: 1,
  pitch: 1,
  volume: 1,
  continueNext: true,
};

export function normalizeTtsPreferences(
  input: Partial<TtsPreferences> | Record<string, unknown> | null | undefined
): TtsPreferences {
  const raw = (input || {}) as Record<string, unknown>;
  const voice = String(raw.voice || raw.tts_voice || 'online-vi').trim().slice(0, 160);
  return {
    voice: /^[a-z0-9:_.|%+\- ]+$/i.test(voice) ? voice : 'online-vi',
    rate: Math.round(clamp(raw.rate ?? raw.tts_rate, 0.6, 2, 1) * 10) / 10,
    pitch: Math.round(clamp(raw.pitch ?? raw.tts_pitch, 0.5, 1.8, 1) * 10) / 10,
    volume: Math.round(clamp(raw.volume ?? raw.tts_volume, 0.1, 1, 1) * 100) / 100,
    // "false"/"0" from form payloads must stay false (Boolean("false")
    // is true); absent/unrecognized keeps the default true here, and
    // saveTtsPreferences merges with the stored value before normalizing.
    continueNext:
      parsePreferenceBoolean(raw.continueNext ?? raw.tts_continue_next) ?? true,
  };
}

export async function getTtsPreferences(db: D1Database, userId: string): Promise<TtsPreferences> {
  const row = await db
    .prepare(
      `SELECT tts_rate, COALESCE(tts_voice, 'online-vi') AS tts_voice,
              COALESCE(tts_pitch, 1) AS tts_pitch, COALESCE(tts_volume, 1) AS tts_volume,
              COALESCE(tts_continue_next, 1) AS tts_continue_next
       FROM user_prefs WHERE user_id = ? LIMIT 1`
    )
    .bind(userId)
    .first<Record<string, unknown>>()
    .catch(() => null);
  return normalizeTtsPreferences(row || {});
}

export async function saveTtsPreferences(
  db: D1Database,
  userId: string,
  input: Partial<TtsPreferences> | Record<string, unknown>
): Promise<TtsPreferences> {
  // Partial update: unsent fields keep their stored values.
  const existing = await getTtsPreferences(db, userId);
  const raw = (input || {}) as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...existing };
  const fields: Array<[keyof TtsPreferences, string[]]> = [
    ['voice', ['voice', 'tts_voice']],
    ['rate', ['rate', 'tts_rate']],
    ['pitch', ['pitch', 'tts_pitch']],
    ['volume', ['volume', 'tts_volume']],
    ['continueNext', ['continueNext', 'tts_continue_next']],
  ];
  for (const [key, aliases] of fields) {
    for (const alias of aliases) {
      if (raw[alias] !== undefined) {
        merged[key] = raw[alias];
        break;
      }
    }
  }
  const prefs = normalizeTtsPreferences(merged);
  await db
    .prepare(
      `INSERT INTO user_prefs (
         user_id, theme, font_family, font_size, line_height, max_width,
         tts_rate, tts_voice, tts_pitch, tts_volume, tts_continue_next, updated_at
       ) VALUES (?, 'dark', 'serif', 19, 1.85, 720, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         tts_rate = excluded.tts_rate, tts_voice = excluded.tts_voice,
         tts_pitch = excluded.tts_pitch, tts_volume = excluded.tts_volume,
         tts_continue_next = excluded.tts_continue_next, updated_at = datetime('now')`
    )
    .bind(userId, prefs.rate, prefs.voice, prefs.pitch, prefs.volume, prefs.continueNext ? 1 : 0)
    .run();
  return prefs;
}

export interface ListeningPosition {
  storyId: string;
  chapterId: string;
  chapterNumber: number;
  paragraphIndex: number | null;
  paragraphId: string | null;
}

export function normalizeListeningPosition(input: Record<string, unknown>): ListeningPosition | null {
  const progress = normalizeReadingProgress({
    story_id: input.story_id ?? input.storyId,
    chapter_id: input.chapter_id ?? input.chapterId,
    chapter_number: input.chapter_number ?? input.chapterNumber,
    paragraph_index: input.paragraph_index ?? input.paragraphIndex,
    paragraph_hash: input.paragraph_id ?? input.paragraphId ?? input.paragraph_hash,
    paragraph_offset: 0,
    scroll_percent: 0,
  });
  if (!progress) return null;
  return {
    storyId: progress.storyId,
    chapterId: progress.chapterId,
    chapterNumber: progress.chapterNumber,
    paragraphIndex: progress.paragraphIndex,
    paragraphId: progress.paragraphHash,
  };
}

export async function saveListeningPosition(
  db: D1Database,
  userId: string,
  input: ListeningPosition
): Promise<void> {
  const chapter = await db
    .prepare('SELECT id FROM chapters WHERE id = ? AND story_id = ? AND chapter_number = ? LIMIT 1')
    .bind(input.chapterId, input.storyId, input.chapterNumber)
    .first();
  if (!chapter) throw new Error('Chương nghe không thuộc truyện này.');
  // Listening position only: never touch last_chapter_*/scroll_percent/
  // paragraph_* reading progress. On first insert last_chapter_id stays
  // NULL (no fabricated reading progress at 0%); last_chapter_number is
  // NOT NULL in the schema, so it carries the listening chapter number
  // until real reading progress overwrites the row.
  await db
    .prepare(
      `INSERT INTO reading_history (
         user_id, story_id, last_chapter_id, last_chapter_number, scroll_percent,
         listening_chapter_id, listening_chapter_number, listening_paragraph_index,
         listening_paragraph_id, listening_updated_at, updated_at
       ) VALUES (?, ?, NULL, ?, 0, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(user_id, story_id) DO UPDATE SET
         listening_chapter_id = excluded.listening_chapter_id,
         listening_chapter_number = excluded.listening_chapter_number,
         listening_paragraph_index = excluded.listening_paragraph_index,
         listening_paragraph_id = excluded.listening_paragraph_id,
         listening_updated_at = datetime('now')`
    )
    .bind(
      userId,
      input.storyId,
      input.chapterNumber,
      input.chapterId,
      input.chapterNumber,
      input.paragraphIndex,
      input.paragraphId
    )
    .run();
}

export function splitTtsText(text: string, maxLength = 175): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…;:]+[.!?…;:]?/g) || [clean];
  const out: string[] = [];
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length <= maxLength) {
      out.push(sentence);
      continue;
    }
    let current = '';
    for (const word of sentence.split(' ')) {
      // A single token longer than the chunk limit (URL, unspaced run)
      // is hard-split so no chunk ever exceeds maxLength upstream.
      const pieces =
        word.length > maxLength
          ? Array.from({ length: Math.ceil(word.length / maxLength) }, (_, i) =>
              word.slice(i * maxLength, (i + 1) * maxLength)
            )
          : [word];
      for (const piece of pieces) {
        if (current && `${current} ${piece}`.length > maxLength) {
          out.push(current);
          current = piece;
        } else {
          current = current ? `${current} ${piece}` : piece;
        }
      }
    }
    if (current) out.push(current);
  }
  return out;
}

export function classifyVietnameseVoice(name: string, lang = ''): {
  isVietnamese: boolean;
  region: 'north' | 'central' | 'south' | 'unknown';
  gender: 'female' | 'male' | 'unknown';
  label: string;
} {
  const raw = `${name} ${lang}`;
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const isVietnamese =
    lang.toLowerCase().startsWith('vi') ||
    /vietnam|tieng viet|hoaimy|namminh/.test(normalized);
  const region = /north|northern|ha noi|hanoi|namminh|nam minh/.test(normalized)
    ? 'north'
    : /central|hue|da nang/.test(normalized)
      ? 'central'
      : /south|southern|ho chi minh|saigon|sai gon|hoaimy|hoai my/.test(normalized)
        ? 'south'
        : 'unknown';
  const gender = /female|woman|hoaimy|hoai my/.test(normalized)
    ? 'female'
    : /male|man|namminh|nam minh/.test(normalized)
      ? 'male'
      : 'unknown';
  const regionLabel =
    region === 'north' ? 'miền Bắc' : region === 'central' ? 'miền Trung' : region === 'south' ? 'miền Nam' : '';
  const genderLabel = gender === 'female' ? 'nữ' : gender === 'male' ? 'nam' : '';
  const suffix = [regionLabel, genderLabel].filter(Boolean).join(' · ');
  return { isVietnamese, region, gender, label: suffix ? `${name} (${suffix})` : name };
}

export function resolveListeningParagraphIndex(
  paragraphs: Array<{ index: number; id: string }>,
  saved: { paragraphIndex?: number | null; paragraphId?: string | null }
): number {
  if (!paragraphs.length) return 0;
  if (saved.paragraphId) {
    const exact = paragraphs.findIndex((p) => p.id === saved.paragraphId);
    if (exact >= 0) return exact;
  }
  if (typeof saved.paragraphIndex === 'number') {
    const exact = paragraphs.findIndex((p) => p.index === saved.paragraphIndex);
    if (exact >= 0) return exact;
    return Math.max(0, Math.min(paragraphs.length - 1, Math.floor(saved.paragraphIndex)));
  }
  return 0;
}
