-- Coin (xu) chapter locking + full VIP perks — staging first, production later.
-- Coins lock chapters ONLY for exclusive-original stories
-- (work_type='original' AND is_exclusive_original=1); the server refuses to
-- enable locking for translated/convert stories. 1 xu = 100 VND.
-- Rollback: DROP the tables below and the 3 added vip_orders columns are
-- harmless to leave (default order_type='vip'); no existing data is touched.
ALTER TABLE vip_orders ADD COLUMN order_type TEXT NOT NULL DEFAULT 'vip'; -- vip | coin
ALTER TABLE vip_orders ADD COLUMN coin_package_id TEXT;
ALTER TABLE vip_orders ADD COLUMN coins_amount INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS coin_wallets (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every coin movement. ref is the idempotency key: crediting the same order /
-- VIP bonus / unlock twice is a no-op because the second insert is ignored.
CREATE TABLE IF NOT EXISTS coin_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL, -- topup | topup_bonus | vip_bonus | unlock | refund | admin_adjust
  ref TEXT NOT NULL UNIQUE,
  story_id TEXT,
  chapter_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_coin_ledger_user ON coin_ledger (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chapter_unlocks (
  user_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  story_id TEXT NOT NULL,
  price_paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS idx_chapter_unlocks_story ON chapter_unlocks (story_id, created_at DESC);

-- Per-story coin-lock config, only ever created for exclusive originals.
CREATE TABLE IF NOT EXISTS story_coin_config (
  story_id TEXT PRIMARY KEY,
  lock_from_chapter INTEGER NOT NULL DEFAULT 0, -- 0 = no coin lock
  price_coins INTEGER NOT NULL DEFAULT 5,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Author revenue ledger (recorded, never auto-paid out).
-- source: coin_unlock (author_id set) | vip_pool (author_id NULL, chờ phân bổ)
CREATE TABLE IF NOT EXISTS author_revenue_ledger (
  id TEXT PRIMARY KEY,
  author_id TEXT,
  story_id TEXT,
  source TEXT NOT NULL,
  gross_vnd INTEGER NOT NULL DEFAULT 0,
  share_percent INTEGER NOT NULL DEFAULT 60,
  author_amount_vnd INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | paid | pool
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_author_revenue_author ON author_revenue_ledger (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_author_revenue_story ON author_revenue_ledger (story_id, created_at DESC);

CREATE TABLE IF NOT EXISTS coin_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  author_share_percent INTEGER NOT NULL DEFAULT 60,
  vip_pool_share_percent INTEGER NOT NULL DEFAULT 50,
  default_price_coins INTEGER NOT NULL DEFAULT 5,
  early_access_days INTEGER NOT NULL DEFAULT 3,
  early_access_from TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- early_access_from = migration apply time, so chapters published before the
-- coin system existed are never retroactively early-access locked.
INSERT OR IGNORE INTO coin_settings (id, early_access_from) VALUES (1, datetime('now'));
