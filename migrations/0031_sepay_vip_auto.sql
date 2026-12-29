-- SePay automatic VIP activation (TPBank) — staging first, production later.
-- Orders carry a unique payment code (OMNI...) that the reader puts in the
-- transfer memo; SePay webhooks are deduplicated by their transaction id so
-- a retried webhook can never grant VIP twice. No account numbers or secrets
-- are seeded here: the receiving account stays in vip_settings / VIP_* env,
-- and the webhook secret is generated server-side into sepay_settings.
CREATE TABLE IF NOT EXISTS vip_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL,
  payment_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | paid | expired
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  paid_at TEXT,
  sepay_transaction_id INTEGER UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_vip_orders_user ON vip_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vip_orders_status ON vip_orders (status, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_entitlements (
  user_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  vip_until TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sepay_transactions (
  sepay_id INTEGER PRIMARY KEY,
  gateway TEXT NOT NULL DEFAULT '',
  account_last4 TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  payment_code TEXT,
  amount_vnd INTEGER NOT NULL DEFAULT 0,
  transfer_type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unmatched', -- matched | unmatched | manual_matched
  reason TEXT NOT NULL DEFAULT '',
  order_id TEXT,
  transaction_date TEXT NOT NULL DEFAULT '',
  reference_code TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sepay_tx_status ON sepay_transactions (status, created_at DESC);

CREATE TABLE IF NOT EXISTS sepay_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  webhook_secret TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO sepay_settings (id, webhook_secret) VALUES (1, '');
