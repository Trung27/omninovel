-- Dot 6: SEO slug history, personalization, push subscription foundation,
-- EPUB download audit, internal A/B events, FTS resync state and perf indexes.
-- Rollback (manual, staging first): drop the tables/indexes created below.
-- Keeping these additive tables is safe when rolling back code only.

CREATE TABLE IF NOT EXISTS story_slug_history (
  old_slug TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_story_slug_history_story
  ON story_slug_history(story_id, created_at DESC);

CREATE TABLE IF NOT EXISTS personalization_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  signals_cleared_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS personalization_hidden (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, story_id)
);
CREATE INDEX IF NOT EXISTS idx_personalization_hidden_user
  ON personalization_hidden(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON push_subscriptions(user_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS epub_download_audit (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_key TEXT NOT NULL DEFAULT '',
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  from_chapter INTEGER NOT NULL,
  to_chapter INTEGER NOT NULL,
  chapter_count INTEGER NOT NULL,
  byte_size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_epub_audit_actor_time
  ON epub_download_audit(actor_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_epub_audit_story_time
  ON epub_download_audit(story_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ab_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  anon_id TEXT NOT NULL DEFAULT '',
  experiment TEXT NOT NULL,
  variant TEXT NOT NULL,
  event TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ab_events_experiment_time
  ON ab_events(experiment, variant, event, created_at DESC);

CREATE TABLE IF NOT EXISTS fts_resync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cursor_story_id TEXT NOT NULL DEFAULT '',
  processed_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TEXT,
  last_error TEXT NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO fts_resync_state (id) VALUES (1);

CREATE INDEX IF NOT EXISTS idx_stories_public_updated
  ON stories(is_published, moderation_status, last_chapter_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_public_category_status
  ON stories(is_published, category_id, status, last_chapter_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_public_rating_updated
  ON stories(is_published, rating, last_chapter_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_public_author_updated
  ON stories(is_published, author_id, last_chapter_at DESC);
CREATE INDEX IF NOT EXISTS idx_chapters_public_access_number
  ON chapters(story_id, is_published, moderation_status, is_vip, chapter_number);
CREATE INDEX IF NOT EXISTS idx_reading_history_user_updated
  ON reading_history(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookmarks_user_updated
  ON bookmarks(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_user_type
  ON follows(user_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_story_tags_tag_story
  ON story_tags(tag_id, story_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON notifications(user_id, is_read, created_at DESC);
