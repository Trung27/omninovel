-- Monetization foundation (30/12/2026): original-stories area + VIP/support.
-- Rights-safe by default: a story is only "exclusive original" when an admin
-- explicitly marks it, and the flag is meaningless unless work_type='original'.
-- Existing rows default to 0, so nothing is relabelled by this migration.
ALTER TABLE stories ADD COLUMN is_exclusive_original INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_stories_original_exclusive
  ON stories (work_type, is_exclusive_original, is_published, last_chapter_at DESC);

-- Singleton VIP/support payment configuration, filled by the site owner in
-- /admin (or via VIP_* env vars, which take precedence). Empty by default:
-- the /vip page must show a "coming soon / contact admin" state until a
-- complete payment method is configured. Never seed account numbers here.
CREATE TABLE IF NOT EXISTS vip_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  bank_holder TEXT NOT NULL DEFAULT '',
  momo_number TEXT NOT NULL DEFAULT '',
  momo_holder TEXT NOT NULL DEFAULT '',
  transfer_note TEXT NOT NULL DEFAULT '',
  contact_note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO vip_settings (id, enabled) VALUES (1, 0);
