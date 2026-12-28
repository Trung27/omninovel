-- Migration 0013: Upstash Serverless Redis (Edge Cache, Rate Limiting, View Cooldowns & Online Presence)
CREATE TABLE IF NOT EXISTS upstash_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rest_url TEXT NOT NULL DEFAULT '',
  rest_token TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  enable_cache INTEGER NOT NULL DEFAULT 1,
  enable_ratelimit INTEGER NOT NULL DEFAULT 1,
  enable_view_cooldown INTEGER NOT NULL DEFAULT 1,
  enable_presence INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO upstash_settings (
  id, rest_url, rest_token, enabled, enable_cache, enable_ratelimit, enable_view_cooldown, enable_presence
) VALUES (1, '', '', 1, 1, 1, 1, 1);
