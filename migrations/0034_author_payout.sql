-- Author payout management (quản lý chi trả tác giả) — staging first.
-- The system never moves money: admin transfers manually, then marks items
-- paid with the transaction reference. Ledger status flow:
-- pending -> in_batch -> paid (locked); pool -> manual VIP allocation.
-- Additive only; does not touch the coin price or any existing data.
-- Rollback: DROP the tables below; the 2 coin_settings columns are
-- harmless to leave (defaults 100000 / 5).

ALTER TABLE coin_settings ADD COLUMN payout_min_vnd INTEGER NOT NULL DEFAULT 100000;
ALTER TABLE coin_settings ADD COLUMN payout_day INTEGER NOT NULL DEFAULT 5;

-- Private receiving details + agreement acceptance, one row per author.
-- Bank/MoMo numbers are only shown masked to the author and in full to
-- admins inside payout screens / CSV export (audited).
CREATE TABLE IF NOT EXISTS author_payout_profiles (
  user_id TEXT PRIMARY KEY,
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  bank_holder TEXT NOT NULL DEFAULT '',
  momo_phone TEXT NOT NULL DEFAULT '',
  momo_holder TEXT NOT NULL DEFAULT '',
  agreement_version TEXT NOT NULL DEFAULT '',
  agreement_accepted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payout_batches (
  id TEXT PRIMARY KEY,
  period_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | completed | cancelled
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS payout_items (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | paid | cancelled
  method TEXT NOT NULL DEFAULT '', -- bank | momo
  txn_ref TEXT NOT NULL DEFAULT '',
  paid_date TEXT,
  paid_at TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (batch_id, author_id)
);
CREATE INDEX IF NOT EXISTS idx_payout_items_author ON payout_items (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_items_batch ON payout_items (batch_id, status);

-- Which ledger rows a payout item claims. The partial unique index makes
-- double-claiming one ledger row impossible while a claim is active;
-- cancelling a batch deactivates links and returns rows to pending.
CREATE TABLE IF NOT EXISTS payout_item_ledger (
  item_id TEXT NOT NULL,
  ledger_id TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (item_id, ledger_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_item_ledger_active
  ON payout_item_ledger (ledger_id) WHERE active = 1;

-- Manual VIP pool allocations; total allocated can never exceed the pool
-- (enforced by a conditional INSERT in payout-service).
CREATE TABLE IF NOT EXISTS vip_pool_allocations (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  story_id TEXT,
  amount_vnd INTEGER NOT NULL,
  period_label TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  ledger_id TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_vip_pool_alloc_author
  ON vip_pool_allocations (author_id, created_at DESC);
