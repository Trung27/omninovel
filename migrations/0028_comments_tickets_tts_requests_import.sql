-- Đợt 5: bình luận đoạn, ticket báo lỗi, TTS, người đăng/yêu cầu truyện,
-- cài đặt tài khoản, studio/import.
--
-- Rollback thủ công (chỉ khi chưa có dữ liệu Đợt 5 cần giữ):
--   DROP TABLE IF EXISTS import_jobs;
--   DROP TABLE IF EXISTS convert_glossaries;
--   DROP TABLE IF EXISTS chapter_drafts;
--   DROP TABLE IF EXISTS story_request_ledger;
--   DROP TABLE IF EXISTS story_requests;
--   DROP TABLE IF EXISTS feedback_ticket_events;
--   DROP TABLE IF EXISTS comment_likes;
--   DROP TABLE IF EXISTS story_categories;
--   DROP TABLE IF EXISTS account_action_tokens;
--   DROP TABLE IF EXISTS user_settings;
-- SQLite/D1 không hỗ trợ DROP COLUMN an toàn trên mọi phiên bản. Các cột bổ
-- sung đều nullable/có default nên có thể giữ lại khi rollback code.

ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN deletion_requested_at TEXT;
ALTER TABLE users ADD COLUMN deletion_scheduled_at TEXT;
ALTER TABLE users ADD COLUMN deleted_at TEXT;

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  notify_comments INTEGER NOT NULL DEFAULT 1,
  notify_replies INTEGER NOT NULL DEFAULT 1,
  notify_likes INTEGER NOT NULL DEFAULT 1,
  notify_chapters INTEGER NOT NULL DEFAULT 1,
  notify_requests INTEGER NOT NULL DEFAULT 1,
  notify_tickets INTEGER NOT NULL DEFAULT 1,
  email_notifications INTEGER NOT NULL DEFAULT 1,
  profile_public INTEGER NOT NULL DEFAULT 1,
  show_library INTEGER NOT NULL DEFAULT 0,
  show_following INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_action_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('email_change')),
  token_hash TEXT NOT NULL UNIQUE,
  new_email TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_account_action_tokens_user
  ON account_action_tokens(user_id, action_type, created_at DESC);

ALTER TABLE comments ADD COLUMN paragraph_id TEXT;
ALTER TABLE comments ADD COLUMN paragraph_excerpt TEXT NOT NULL DEFAULT '';
ALTER TABLE comments ADD COLUMN is_spoiler INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comments ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comments ADD COLUMN edited_at TEXT;
ALTER TABLE comments ADD COLUMN updated_at TEXT;

CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_comments_anchor
  ON comments(chapter_id, paragraph_id, paragraph_index, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_story_sort
  ON comments(story_id, chapter_id, parent_id, likes_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comment_likes_user
  ON comment_likes(user_id, created_at DESC);

ALTER TABLE reviews ADD COLUMN is_spoiler INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reviews ADD COLUMN chapters_read_at_review INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reviews ADD COLUMN progress_percent REAL NOT NULL DEFAULT 0;
ALTER TABLE reviews ADD COLUMN updated_at TEXT;

ALTER TABLE feedback_tickets ADD COLUMN error_type TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback_tickets ADD COLUMN severity TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE feedback_tickets ADD COLUMN paragraph_index INTEGER;
ALTER TABLE feedback_tickets ADD COLUMN paragraph_id TEXT;
ALTER TABLE feedback_tickets ADD COLUMN paragraph_excerpt TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback_tickets ADD COLUMN suggested_fix TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback_tickets ADD COLUMN attachment_r2_key TEXT;
ALTER TABLE feedback_tickets ADD COLUMN attachment_name TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback_tickets ADD COLUMN attachment_type TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback_tickets ADD COLUMN attachment_size INTEGER NOT NULL DEFAULT 0;
ALTER TABLE feedback_tickets ADD COLUMN dedupe_key TEXT;
ALTER TABLE feedback_tickets ADD COLUMN assigned_user_id TEXT;
ALTER TABLE feedback_tickets ADD COLUMN duplicate_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE feedback_tickets ADD COLUMN first_response_at TEXT;
ALTER TABLE feedback_tickets ADD COLUMN closed_at TEXT;

CREATE TABLE IF NOT EXISTS feedback_ticket_events (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES feedback_tickets(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_feedback_tickets_dedupe
  ON feedback_tickets(dedupe_key, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_tickets_reporter
  ON feedback_tickets(reporter_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_tickets_assigned
  ON feedback_tickets(assigned_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_ticket_events_ticket
  ON feedback_ticket_events(ticket_id, created_at ASC);

ALTER TABLE user_prefs ADD COLUMN tts_voice TEXT NOT NULL DEFAULT 'online-vi';
ALTER TABLE user_prefs ADD COLUMN tts_pitch REAL NOT NULL DEFAULT 1;
ALTER TABLE user_prefs ADD COLUMN tts_volume REAL NOT NULL DEFAULT 1;
ALTER TABLE user_prefs ADD COLUMN tts_continue_next INTEGER NOT NULL DEFAULT 1;

ALTER TABLE reading_history ADD COLUMN listening_chapter_id TEXT;
ALTER TABLE reading_history ADD COLUMN listening_chapter_number INTEGER;
ALTER TABLE reading_history ADD COLUMN listening_paragraph_index INTEGER;
ALTER TABLE reading_history ADD COLUMN listening_paragraph_id TEXT;
ALTER TABLE reading_history ADD COLUMN listening_updated_at TEXT;

ALTER TABLE stories ADD COLUMN main_characters TEXT NOT NULL DEFAULT '';
ALTER TABLE stories ADD COLUMN seo_title TEXT NOT NULL DEFAULT '';
ALTER TABLE stories ADD COLUMN seo_description TEXT NOT NULL DEFAULT '';
ALTER TABLE stories ADD COLUMN scheduled_publish_at TEXT;
ALTER TABLE stories ADD COLUMN cover_crop_json TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS story_categories (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (story_id, category_id)
);
INSERT OR IGNORE INTO story_categories (story_id, category_id, is_primary)
SELECT id, category_id, 1 FROM stories WHERE category_id IS NOT NULL AND category_id != '';
CREATE INDEX IF NOT EXISTS idx_story_categories_category
  ON story_categories(category_id, story_id);
CREATE INDEX IF NOT EXISTS idx_stories_scheduled_publish
  ON stories(is_published, scheduled_publish_at);

ALTER TABLE chapters ADD COLUMN scheduled_publish_at TEXT;
ALTER TABLE chapters ADD COLUMN content_hash TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_chapters_scheduled_publish
  ON chapters(is_published, scheduled_publish_at);
CREATE INDEX IF NOT EXISTS idx_chapters_story_content_hash
  ON chapters(story_id, content_hash);

CREATE TABLE IF NOT EXISTS chapter_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id TEXT REFERENCES stories(id) ON DELETE CASCADE,
  chapter_id TEXT REFERENCES chapters(id) ON DELETE CASCADE,
  draft_key TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL DEFAULT '',
  author_note_top TEXT NOT NULL DEFAULT '',
  author_note_bottom TEXT NOT NULL DEFAULT '',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, draft_key)
);
CREATE INDEX IF NOT EXISTS idx_chapter_drafts_user_updated
  ON chapter_drafts(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS convert_glossaries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id TEXT REFERENCES stories(id) ON DELETE CASCADE,
  source_term TEXT NOT NULL,
  target_term TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, story_id, source_term)
);
CREATE INDEX IF NOT EXISTS idx_convert_glossaries_user_story
  ON convert_glossaries(user_id, story_id, source_term);

CREATE TABLE IF NOT EXISTS story_requests (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_title TEXT NOT NULL,
  vietnamese_title TEXT NOT NULL DEFAULT '',
  original_author TEXT NOT NULL DEFAULT '',
  work_type TEXT NOT NULL DEFAULT 'convert'
    CHECK (work_type IN ('convert', 'translated', 'original')),
  description TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled', 'expired')),
  assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  completed_story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
  duplicate_key TEXT NOT NULL,
  escrow_total INTEGER NOT NULL DEFAULT 0 CHECK (escrow_total >= 0),
  deadline_at TEXT NOT NULL,
  claimed_at TEXT,
  completed_at TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_story_requests_open_duplicate
  ON story_requests(duplicate_key)
  WHERE status IN ('pending', 'in_progress');
CREATE INDEX IF NOT EXISTS idx_story_requests_status_deadline
  ON story_requests(status, deadline_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_story_requests_requester
  ON story_requests(requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_story_requests_assignee
  ON story_requests(assignee_id, status, deadline_at);

CREATE TABLE IF NOT EXISTS story_request_ledger (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES story_requests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('escrow_hold', 'escrow_refund', 'escrow_release')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_story_request_ledger_request
  ON story_request_ledger(request_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_story_request_ledger_user
  ON story_request_ledger(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS import_jobs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
  target_story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'preview'
    CHECK (status IN ('preview', 'committing', 'completed', 'failed', 'rolled_back', 'expired')),
  source_name TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT '',
  source_size INTEGER NOT NULL DEFAULT 0,
  source_hash TEXT NOT NULL DEFAULT '',
  options_json TEXT NOT NULL DEFAULT '{}',
  payload_json TEXT NOT NULL DEFAULT '',
  report_json TEXT NOT NULL DEFAULT '{}',
  chapter_count INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_import_jobs_owner_created
  ON import_jobs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_import_jobs_status_expires
  ON import_jobs(status, expires_at);
