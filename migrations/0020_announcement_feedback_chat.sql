-- Migration 0020: Homepage Floating Announcement Bar, 2-Admin Feedback Routing (/feedback), and 2-Admin Homepage Avatar Chat

CREATE TABLE IF NOT EXISTS site_announcement (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 1,
  badge TEXT NOT NULL DEFAULT '📢 Thông báo',
  style TEXT NOT NULL DEFAULT 'gold',
  content TEXT NOT NULL DEFAULT 'Chào mừng đạo hữu đến với Thế Giới Mới! Nếu gặp lỗi trang web hoặc lỗi chương truyện, hãy gửi Góp ý hoặc nhắn trực tiếp cho 2 Quản trị viên ở góc phải trang chủ.',
  cta_label TEXT NOT NULL DEFAULT 'Góp ý / Báo lỗi →',
  cta_url TEXT NOT NULL DEFAULT '/feedback',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO site_announcement (id, enabled, badge, style, content, cta_label, cta_url)
VALUES (
  1,
  1,
  '📢 Thông báo',
  'gold',
  'Chào mừng đạo hữu đến với Thế Giới Mới! Nếu gặp lỗi trang web hoặc lỗi chương truyện, hãy gửi Góp ý hoặc nhắn trực tiếp cho 2 Quản trị viên ở góc phải trang chủ.',
  'Góp ý / Báo lỗi →',
  '/feedback'
);

CREATE TABLE IF NOT EXISTS feedback_tickets (
  id TEXT PRIMARY KEY,
  ticket_type TEXT NOT NULL DEFAULT 'web',
  assigned_admin_email TEXT NOT NULL,
  assigned_admin_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  page_url TEXT NOT NULL DEFAULT '',
  story_id TEXT,
  story_slug TEXT,
  story_title TEXT,
  chapter_id TEXT,
  chapter_number INTEGER,
  chapter_title TEXT,
  reporter_user_id TEXT,
  reporter_name TEXT NOT NULL DEFAULT 'Độc giả',
  reporter_contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  admin_note TEXT NOT NULL DEFAULT '',
  resolved_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_feedback_tickets_status ON feedback_tickets(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_tickets_admin ON feedback_tickets(assigned_admin_email, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_tickets_chapter ON feedback_tickets(chapter_id);

CREATE TABLE IF NOT EXISTS admin_chat_messages (
  id TEXT PRIMARY KEY,
  admin_key TEXT NOT NULL,
  thread_key TEXT NOT NULL,
  visitor_user_id TEXT,
  visitor_name TEXT NOT NULL DEFAULT 'Độc giả',
  sender_role TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read_by_admin INTEGER NOT NULL DEFAULT 0,
  is_read_by_visitor INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_chat_thread ON admin_chat_messages(admin_key, thread_key, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_admin_chat_unread ON admin_chat_messages(admin_key, is_read_by_admin, created_at DESC);
