-- Migration 0011: Clerk Authentication Settings & User Account Linking

ALTER TABLE users ADD COLUMN clerk_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_clerk_id
  ON users(clerk_id)
  WHERE clerk_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS clerk_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  publishable_key TEXT NOT NULL DEFAULT '',
  secret_key TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  keep_legacy_form INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO clerk_settings (
  id, publishable_key, secret_key, enabled, keep_legacy_form
) VALUES (
  1, '', '', 1, 1
);
