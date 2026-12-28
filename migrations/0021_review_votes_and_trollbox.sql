-- Migration 0021: Review Upvote/Downvote & Community Troll Box (Lightweight Polling + Cloudflare Durable Objects)

ALTER TABLE reviews ADD COLUMN upvotes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reviews ADD COLUMN downvotes_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS review_votes (
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (review_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_review_votes_review ON review_votes(review_id);

CREATE TABLE IF NOT EXISTS trollbox_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'reader',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_trollbox_seq ON trollbox_messages(seq DESC);

CREATE TABLE IF NOT EXISTS trollbox_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 1,
  transport_mode TEXT NOT NULL DEFAULT 'auto',
  do_online_threshold INTEGER NOT NULL DEFAULT 15,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO trollbox_settings (id, enabled, transport_mode, do_online_threshold)
VALUES (1, 1, 'auto', 15);

INSERT OR IGNORE INTO trollbox_messages (id, user_id, author_name, author_role, body)
SELECT 'tb-welcome-1', u.id, u.display_name, u.role, 'Chào mừng các đạo hữu đến với Khu Tán Gẫu Cộng Đồng (Troll Box) của Thế Giới Mới! Cùng bàn luận truyện hay mỗi ngày nhé 🔥'
FROM users u
ORDER BY CASE WHEN u.role IN ('super_admin', 'admin') THEN 0 ELSE 1 END ASC, u.created_at ASC
LIMIT 1;
