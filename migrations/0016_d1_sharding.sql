-- Migration 0016: 10-Database D1 Content Sharding (1 Primary DB + 9 Chapter Content Shards = 5 GB Free Tier)

ALTER TABLE chapters ADD COLUMN content_shard INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_chapters_content_shard ON chapters(content_shard);

CREATE TABLE IF NOT EXISTS content_shards (
  shard_id INTEGER PRIMARY KEY,
  db_name TEXT NOT NULL,
  chapter_count INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  max_bytes INTEGER NOT NULL DEFAULT 471859200,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO content_shards (shard_id, db_name, max_bytes, is_active) VALUES
  (1, 'omninovel-shard-1', 471859200, 1),
  (2, 'omninovel-shard-2', 471859200, 1),
  (3, 'omninovel-shard-3', 471859200, 1),
  (4, 'omninovel-shard-4', 471859200, 1),
  (5, 'omninovel-shard-5', 471859200, 1),
  (6, 'omninovel-shard-6', 471859200, 1),
  (7, 'omninovel-shard-7', 471859200, 1),
  (8, 'omninovel-shard-8', 471859200, 1),
  (9, 'omninovel-shard-9', 471859200, 1);
