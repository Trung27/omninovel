-- Migration 0018: High-efficiency Partial & Composite Indexes to eliminate Full Table Scans on 70k+ chapters

-- Drop low-selectivity index where 99.9% of rows have content_shard = 0
DROP INDEX IF EXISTS idx_chapters_content_shard;

-- Partial index ONLY on unpacked/draft chapters (pack_shard = 0): near-zero size when chapters are Gzip-packed
CREATE INDEX IF NOT EXISTS idx_chapters_unpacked_queue
  ON chapters(pack_shard, is_published, is_vip, story_id, chapter_number)
  WHERE pack_shard = 0;

CREATE INDEX IF NOT EXISTS idx_chapters_unpacked_story
  ON chapters(pack_shard, story_id, is_published, content_shard)
  WHERE pack_shard = 0;

-- Partial index ONLY on plain-sharded VIP/draft chapters (content_shard > 0)
CREATE INDEX IF NOT EXISTS idx_chapters_content_shard_active
  ON chapters(content_shard, story_id)
  WHERE content_shard > 0;

-- Composite index for O(log N) paginated TOC & prev/next chapter seek on published chapters
CREATE INDEX IF NOT EXISTS idx_chapters_story_pub_num
  ON chapters(story_id, is_published, chapter_number);

-- Covering index for user read-chapter lookups per story
CREATE INDEX IF NOT EXISTS idx_chapter_reads_user_story
  ON chapter_reads(user_id, story_id, chapter_id);
