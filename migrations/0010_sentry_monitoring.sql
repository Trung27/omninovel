-- Migration 0010: Sentry Error Monitoring Settings & Local Error Logs

CREATE TABLE IF NOT EXISTS sentry_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  dsn TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'production',
  enabled INTEGER NOT NULL DEFAULT 1,
  capture_server INTEGER NOT NULL DEFAULT 1,
  capture_client INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO sentry_settings (
  id, dsn, environment, enabled, capture_server, capture_client
) VALUES (
  1, '', 'production', 1, 1, 1
);

CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('server', 'browser', 'cron', 'test')),
  error_type TEXT NOT NULL DEFAULT 'Error',
  message TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  user_email TEXT NOT NULL DEFAULT '',
  sentry_event_id TEXT NOT NULL DEFAULT '',
  sentry_status TEXT NOT NULL CHECK (sentry_status IN ('sent', 'skipped', 'failed')),
  sentry_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at DESC);
