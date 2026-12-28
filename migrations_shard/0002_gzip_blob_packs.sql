-- Shard Migration 0002: 10-Chapter Gzip Binary BLOB Packs (Zero Base64 overhead, direct Content-Encoding: gzip passthrough)

CREATE TABLE IF NOT EXISTS chapter_packs (
  pack_key TEXT PRIMARY KEY, -- "{story_id}:{pack_index}" (pack_index = FLOOR((chapter_number - 1) / 10))
  story_id TEXT NOT NULL,
  pack_index INTEGER NOT NULL,
  start_chapter INTEGER NOT NULL,
  end_chapter INTEGER NOT NULL,
  chapter_count INTEGER NOT NULL DEFAULT 0,
  raw_bytes INTEGER NOT NULL DEFAULT 0,
  compressed_bytes INTEGER NOT NULL DEFAULT 0,
  gzip_blob BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cp_story ON chapter_packs(story_id, pack_index);
