-- OmniNovel Phase 3 Migration: Challenges, Word Filters, Audit Logs

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deadline TEXT,
  is_open INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS challenge_entries (
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT DEFAULT '',
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (challenge_id, story_id)
);

CREATE TABLE IF NOT EXISTS word_filters (
  id TEXT PRIMARY KEY,
  word TEXT NOT NULL UNIQUE,
  replacement TEXT NOT NULL DEFAULT '***',
  created_by TEXT DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO news_posts (id, slug, title, body_md, is_published) VALUES (
  'news-launch-1',
  'chao-mung-omninovel-hop-nhat-5-nen-tang',
  'Chào mừng đến với OmniNovel — Hoàn thiện hợp nhất 5 nền tảng tiểu thuyết',
  'OmniNovel đã hoàn thiện trọn bộ 3 đợt phát triển trên hạ tầng Cloudflare Workers + D1 + R2: trình đọc tùy biến & TTS, bình luận đoạn văn, tủ sách hợp nhất, Tag Wrangling chuẩn AO3, xuất EPUB 3.0 lưu R2, khóa chương VIP/mật khẩu, thử thách viết và kiểm duyệt nội dung.',
  1
);

INSERT OR IGNORE INTO challenges (id, slug, title, prompt, creator_id, deadline, is_open) VALUES (
  'chl-welcome-1',
  'thu-thach-sang-tac-giao-diem-da-vu-tru',
  'Thử Thách Sáng Tác: Giao Điểm Đa Vũ Trụ',
  'Viết một truyện ngắn hoặc chương mở đầu (tối thiểu 300 từ) lấy bối cảnh một thư viện cổ kết nối nhiều thế giới song song.',
  'usr-system-admin',
  '2027-12-31',
  1
);
