-- OmniNovel Migration 0007: Advanced Valid View Counting, Cooldown Deduplication, Batch Buffering & Anti-Cheat

-- 1. Quality engagement metrics on stories & chapters (combat chapter-splitting abuse)
ALTER TABLE stories ADD COLUMN total_read_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stories ADD COLUMN total_words_read INTEGER NOT NULL DEFAULT 0;

ALTER TABLE chapters ADD COLUMN total_read_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chapters ADD COLUMN total_words_read INTEGER NOT NULL DEFAULT 0;

-- 2. Support batched view deltas in story_view_events for rankings
ALTER TABLE story_view_events ADD COLUMN view_count INTEGER NOT NULL DEFAULT 1;

-- 3. Configurable View & Anti-Cheat Settings
CREATE TABLE IF NOT EXISTS view_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  description TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO view_settings (key, value, description) VALUES
  ('min_read_seconds', '20', 'Thời gian đọc thực tối thiểu (giây) trước khi gửi sự kiện tính view (chuẩn 20-30s)'),
  ('min_scroll_percent', '35', 'Tỷ lệ cuộn trang tối thiểu (%) để xác nhận người dùng thực sự đọc (chuẩn 30-50%)'),
  ('cooldown_seconds', '3600', 'Thời gian chờ chống trùng lặp (giây) cho mỗi cặp Người đọc + Chương (mặc định 3600s = 1 giờ)'),
  ('min_chapter_words', '500', 'Số từ tối thiểu của chương để được tính lượt đọc (chống cắt nhỏ chương cày view)'),
  ('batch_mode', 'buffered', 'Chế độ cộng view: buffered (gom theo lô định kỳ) hoặc direct (cộng trực tiếp)'),
  ('batch_flush_interval_seconds', '300', 'Chu kỳ đồng bộ lô lượt đọc từ bộ đệm về DB chính (giây, mặc định 300s = 5 phút)'),
  ('story_views_sync_mode', 'independent', 'Chế độ tổng view bìa truyện khi ẩn/xóa chương: independent (giữ nguyên) hoặc recalculate_sum (tính lại bằng SUM chapters.views)'),
  ('velocity_limit_2m', '30', 'Ngưỡng số chương tối đa 1 IP/tài khoản được mở trong 2 phút trước khi bị coi là tool kéo view và hủy cả phiên'),
  ('last_flush_at', '0', 'Unix timestamp (giây) của lần đồng bộ lô lượt đọc gần nhất');

-- 4. Deduplication & Cooldown Cache (TTL-based, works natively on D1 alongside optional KV)
CREATE TABLE IF NOT EXISTS chapter_view_cooldowns (
  dedup_key TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL,
  actor_key TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_view_cooldowns_expires ON chapter_view_cooldowns(expires_at);

-- 5. Batch Aggregation Buffer (staged views before scheduled/worker flush + session anti-cheat audit)
CREATE TABLE IF NOT EXISTS pending_view_events (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  actor_key TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  session_key TEXT NOT NULL,
  read_seconds INTEGER NOT NULL DEFAULT 0,
  words_read INTEGER NOT NULL DEFAULT 0,
  scroll_percent REAL NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'web' CHECK(source IN ('web', 'offline_sync')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'flushed', 'rejected_cheat')),
  created_at_ts INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_pending_views_status_ts ON pending_view_events(status, created_at_ts);
CREATE INDEX IF NOT EXISTS idx_pending_views_ip_status ON pending_view_events(ip_hash, status);
CREATE INDEX IF NOT EXISTS idx_pending_views_session_status ON pending_view_events(session_key, status);

-- 6. Velocity Sliding-Window Log (burst/click-tool detection)
CREATE TABLE IF NOT EXISTS view_velocity_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_key TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  session_key TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'web',
  created_at_ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_velocity_ip_ts ON view_velocity_events(ip_hash, created_at_ts DESC);
CREATE INDEX IF NOT EXISTS idx_velocity_actor_ts ON view_velocity_events(actor_key, created_at_ts DESC);

-- 7. Anti-Cheat & View Rejection Audit Log
CREATE TABLE IF NOT EXISTS view_anticheat_logs (
  id TEXT PRIMARY KEY,
  story_id TEXT,
  chapter_id TEXT,
  actor_key TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_anticheat_created ON view_anticheat_logs(created_at DESC);
