-- Durable daily UTM measurement. analytics_logs remains a short admin tail
-- (~200 rows); utm_events is never retention-trimmed by application code and
-- stores attribution fields in columns instead of a truncated summary.
CREATE TABLE IF NOT EXISTS utm_events (
  id TEXT PRIMARY KEY,
  event_date_vn TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  source TEXT NOT NULL CHECK (source IN ('browser', 'server', 'test')),
  event_name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  utm_term TEXT NOT NULL DEFAULT '',
  story_slug TEXT NOT NULL DEFAULT '',
  chapter_number INTEGER,
  is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1)),
  measurement_status TEXT NOT NULL DEFAULT 'measured'
    CHECK (measurement_status IN ('measured', 'excluded_test')),
  posthog_status TEXT NOT NULL CHECK (posthog_status IN ('sent', 'skipped', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_utm_events_date_test_created
  ON utm_events(event_date_vn, is_test, created_at, id);
CREATE INDEX IF NOT EXISTS idx_utm_events_date_content
  ON utm_events(event_date_vn, utm_content, created_at);
CREATE INDEX IF NOT EXISTS idx_utm_events_date_story_chapter
  ON utm_events(event_date_vn, story_slug, chapter_number, created_at);
