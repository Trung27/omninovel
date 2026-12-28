-- OmniNovel Migration 0008: Atomic Batch Claiming, IP Subnet (/24) Anti-Cheat, End-of-Day Cooldown & Quality Recommendation Metrics

-- 1. Concurrency-safe batch claiming & IPv4/24 (IPv6/48) subnet tracking on pending_view_events
ALTER TABLE pending_view_events ADD COLUMN claim_token TEXT DEFAULT NULL;
ALTER TABLE pending_view_events ADD COLUMN claimed_at_ts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pending_view_events ADD COLUMN subnet_hash TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_pending_views_claim ON pending_view_events(status, claim_token, created_at_ts);
CREATE INDEX IF NOT EXISTS idx_pending_views_subnet_status ON pending_view_events(subnet_hash, status);

-- 2. Subnet & session velocity indexes for multi-IP click-tool / proxy-pool burst detection
ALTER TABLE view_velocity_events ADD COLUMN subnet_hash TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_velocity_subnet_ts ON view_velocity_events(subnet_hash, created_at_ts DESC);
CREATE INDEX IF NOT EXISTS idx_velocity_session_ts ON view_velocity_events(session_key, created_at_ts DESC);

-- 3. Quality engagement metrics per period event (combat chapter-splitting in Daily/Weekly/Monthly rankings & recommendations)
ALTER TABLE story_view_events ADD COLUMN read_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE story_view_events ADD COLUMN words_read INTEGER NOT NULL DEFAULT 0;

-- 4. Extended cooldown mode ('fixed' vs 'end_of_day') & IP subnet velocity threshold
INSERT OR IGNORE INTO view_settings (key, value, description) VALUES
  ('cooldown_mode', 'fixed', 'Chế độ thời gian chờ chống trùng: fixed (theo số phút cấu hình, vd 30p/60p) hoặc end_of_day (đến hết ngày 24:00 GMT+7)'),
  ('subnet_velocity_limit_2m', '60', 'Ngưỡng số chương tối đa 1 dải IP (/24) mở liên tục trong 2 phút trước khi kích hoạt lọc tool kéo view');
