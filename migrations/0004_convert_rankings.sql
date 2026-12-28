-- OmniNovel Migration 0004: Original vs Convert work type + Real-time Hourly/Daily/Monthly Rankings

ALTER TABLE stories ADD COLUMN work_type TEXT NOT NULL DEFAULT 'original';
ALTER TABLE stories ADD COLUMN original_author TEXT DEFAULT '';
ALTER TABLE stories ADD COLUMN source_url TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS story_view_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stories_work_type ON stories(work_type);
CREATE INDEX IF NOT EXISTS idx_view_events_time ON story_view_events(created_at DESC, story_id);
