-- Migration 0017: Track 10-Chapter Gzip BLOB Pack metrics across Primary & 9 Content Shards

ALTER TABLE chapters ADD COLUMN pack_shard INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_chapters_pack_shard ON chapters(story_id, pack_shard);

ALTER TABLE content_shards ADD COLUMN pack_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_shards ADD COLUMN pack_compressed_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_shards ADD COLUMN pack_raw_bytes INTEGER NOT NULL DEFAULT 0;
