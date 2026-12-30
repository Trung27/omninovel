-- payOS automatic payment (KienlongBank) — replaces the SePay/TPBank route.
-- VIP/coin orders and entitlements are unchanged; orders gain a payOS
-- orderCode (unique integer) + payment link. Webhooks deduplicate by
-- paymentLinkId + reference so a retried webhook can never grant twice.
-- No keys are seeded here: channel keys live in payos_settings (entered by
-- the supreme admin in /admin) or PAYOS_* env secrets.
-- Rollback: DROP payos_settings + payos_transactions; the 3 added vip_orders
-- columns are harmless to leave. SePay tables from 0031 stay untouched.
CREATE TABLE IF NOT EXISTS payos_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  client_id TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL DEFAULT '',
  checksum_key TEXT NOT NULL DEFAULT '',
  webhook_confirmed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO payos_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS payos_transactions (
  tx_key TEXT PRIMARY KEY, -- paymentLinkId:reference
  order_code INTEGER NOT NULL DEFAULT 0,
  payment_link_id TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  amount_vnd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unmatched', -- matched | unmatched | manual_matched
  reason TEXT NOT NULL DEFAULT '',
  order_id TEXT,
  transaction_datetime TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payos_tx_status ON payos_transactions (status, created_at DESC);

ALTER TABLE vip_orders ADD COLUMN payos_order_code INTEGER;
ALTER TABLE vip_orders ADD COLUMN payos_payment_link_id TEXT;
ALTER TABLE vip_orders ADD COLUMN payos_checkout_url TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_vip_orders_payos_code ON vip_orders (payos_order_code);
