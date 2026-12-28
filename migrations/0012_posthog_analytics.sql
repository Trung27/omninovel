-- Migration 0012: PostHog Product Analytics & Reader Behavior Telemetry
CREATE TABLE IF NOT EXISTS posthog_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  project_api_key TEXT NOT NULL DEFAULT '',
  api_host TEXT NOT NULL DEFAULT 'https://us.i.posthog.com',
  enabled INTEGER NOT NULL DEFAULT 1,
  capture_edge INTEGER NOT NULL DEFAULT 1,
  enable_web_sdk INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO posthog_settings (
  id, project_api_key, api_host, enabled, capture_edge, enable_web_sdk
) VALUES (1, '', 'https://us.i.posthog.com', 1, 1, 0);

CREATE TABLE IF NOT EXISTS analytics_logs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('browser', 'server', 'test')),
  event_name TEXT NOT NULL,
  distinct_id TEXT NOT NULL DEFAULT '',
  user_email TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  properties_summary TEXT NOT NULL DEFAULT '',
  posthog_status TEXT NOT NULL CHECK (posthog_status IN ('sent', 'skipped', 'failed')),
  posthog_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_analytics_logs_created_at ON analytics_logs(created_at DESC);
