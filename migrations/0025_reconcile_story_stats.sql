-- OmniNovel Migration 0025: Reconcile denormalized story stats (P0 data trust)
--
-- Purpose:
--   chapter_count / word_count / social counters / rating_avg on `stories` are
--   denormalized for fast listing pages. Incremental updates and bulk imports
--   can drift, so home/browse/ranking/detail/studio/analytics/admin disagree.
--   This migration recomputes them from their source tables.
--
-- Safety guards:
--   * Chapter/word counts are only recomputed for stories that have at least
--     one chapter metadata row. A story with content only in R2 packs and no
--     chapter rows keeps its stored counts instead of being zeroed.
--   * nominations_count is only recomputed when nomination events exist, so
--     a manually seeded counter without events is not wiped.
--   * views is intentionally NOT recomputed here: story-level views and
--     SUM(chapters.views) have different attribution rules in view-service,
--     and the admin "recalculate views" action already owns that decision.
--
-- Rollback:
--   No schema is dropped or altered destructively. Counters are derived data;
--   rollback is restoring the pre-migration D1 backup, or re-running the
--   application-level recalculateStoryStats() after fixing source data.
--   The added indexes can be dropped manually if ever required:
--     DROP INDEX IF EXISTS idx_reviews_story;
--     DROP INDEX IF EXISTS idx_bookmarks_story;
--     DROP INDEX IF EXISTS idx_follows_target;

CREATE INDEX IF NOT EXISTS idx_reviews_story ON reviews(story_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_story ON bookmarks(story_id);
CREATE INDEX IF NOT EXISTS idx_follows_target ON follows(target_type, target_id);

-- Chapter / word counts from published chapter rows (guarded, see header).
UPDATE stories
SET chapter_count = (
      SELECT COUNT(*) FROM chapters
      WHERE chapters.story_id = stories.id AND chapters.is_published = 1
    ),
    word_count = (
      SELECT COALESCE(SUM(word_count), 0) FROM chapters
      WHERE chapters.story_id = stories.id AND chapters.is_published = 1
    )
WHERE EXISTS (SELECT 1 FROM chapters WHERE chapters.story_id = stories.id);

-- Social counters from source tables.
UPDATE stories
SET kudos_count = (SELECT COUNT(*) FROM story_kudos WHERE story_kudos.story_id = stories.id),
    bookmarks_count = (SELECT COUNT(*) FROM bookmarks WHERE bookmarks.story_id = stories.id),
    follows_count = (
      SELECT COUNT(*) FROM follows
      WHERE follows.target_type = 'story' AND follows.target_id = stories.id
    ),
    comments_count = (
      SELECT COUNT(*) FROM comments
      WHERE comments.story_id = stories.id AND COALESCE(comments.is_deleted, 0) = 0
    );

-- Rating average from reviews; stories without reviews return to 0 so the
-- UI can hide the metric instead of showing a stale seeded average.
UPDATE stories
SET rating_avg = COALESCE(
  (SELECT ROUND(AVG(rating_score), 2) FROM reviews WHERE reviews.story_id = stories.id),
  0
);

-- Nomination counter from events (guarded, see header).
UPDATE stories
SET nominations_count = (
      SELECT COALESCE(SUM(ticket_count), 0) FROM story_nomination_events
      WHERE story_nomination_events.story_id = stories.id
    )
WHERE EXISTS (
  SELECT 1 FROM story_nomination_events
  WHERE story_nomination_events.story_id = stories.id
);
