-- D1 fallback rate-limit buckets for sensitive endpoints (login, forgot
-- password, chapter-password unlock) when Upstash is not configured or
-- unreachable. Fixed-window counters keyed by scope + hashed actor +
-- window bucket; expired rows are cleaned up opportunistically.
-- Additive only. Apply to BOTH staging and production before/with the
-- deploy that ships the fallback: production request handlers do not run
-- ensure-DDL, and the sensitive endpoints fail closed if this table is
-- missing.
-- Rollback: DROP TABLE rate_limit_buckets;

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires
  ON rate_limit_buckets(expires_at);
