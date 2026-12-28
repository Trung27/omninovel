-- Shard DB Schema (omninovel-shard-1 .. omninovel-shard-9)
-- Stores chapter body text offloaded from primary omninovel-db

CREATE TABLE IF NOT EXISTS chapter_contents (
  chapter_id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  content_md TEXT NOT NULL,
  byte_size INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cc_story ON chapter_contents(story_id);
