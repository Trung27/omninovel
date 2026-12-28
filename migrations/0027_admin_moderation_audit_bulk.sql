-- Đợt 4: hàng đợi kiểm duyệt, audit log giàu ngữ cảnh và quản trị hàng loạt.
-- Rollback thủ công (chỉ khi chưa có dữ liệu kiểm duyệt mới cần giữ):
--   DROP TABLE IF EXISTS moderation_notes;
--   DROP INDEX IF EXISTS idx_audit_logs_actor_created;
--   DROP INDEX IF EXISTS idx_audit_logs_target_created;
--   DROP INDEX IF EXISTS idx_reports_status_created;
--   DROP INDEX IF EXISTS idx_comments_moderation;
--   DROP INDEX IF EXISTS idx_stories_admin_filter;
--   DROP INDEX IF EXISTS idx_chapters_admin_filter;
--   DROP INDEX IF EXISTS idx_users_admin_filter;
-- SQLite/D1 không hỗ trợ DROP COLUMN an toàn trên mọi phiên bản; các cột bổ sung
-- dưới đây có thể giữ lại khi rollback code vì đều nullable/có default.

ALTER TABLE audit_logs ADD COLUMN actor_id TEXT;
ALTER TABLE audit_logs ADD COLUMN actor_role TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN target_type TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN target_id TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN before_json TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN after_json TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN reason TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN result TEXT NOT NULL DEFAULT 'success';
ALTER TABLE audit_logs ADD COLUMN request_id TEXT NOT NULL DEFAULT '';

ALTER TABLE reports ADD COLUMN priority INTEGER NOT NULL DEFAULT 50;
ALTER TABLE reports ADD COLUMN admin_note TEXT NOT NULL DEFAULT '';
ALTER TABLE reports ADD COLUMN resolved_by TEXT NOT NULL DEFAULT '';
ALTER TABLE reports ADD COLUMN updated_at TEXT NOT NULL DEFAULT (datetime('now'));

ALTER TABLE comments ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'visible';
UPDATE comments SET moderation_status = 'deleted' WHERE COALESCE(is_deleted, 0) = 1;

ALTER TABLE stories ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'visible';
ALTER TABLE stories ADD COLUMN deleted_at TEXT;
ALTER TABLE chapters ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'visible';
ALTER TABLE chapters ADD COLUMN deleted_at TEXT;

ALTER TABLE users ADD COLUMN banned_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN banned_at TEXT;
ALTER TABLE users ADD COLUMN banned_by TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS moderation_notes (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_created ON audit_logs(target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status_created ON reports(status, priority DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_comments_moderation ON comments(moderation_status, is_deleted, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_admin_filter ON stories(is_published, status, work_type, category_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chapters_admin_filter ON chapters(story_id, is_published, moderation_status, chapter_number);
CREATE INDEX IF NOT EXISTS idx_users_admin_filter ON users(role, is_banned, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_notes_item ON moderation_notes(item_type, item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_story_view_events_created ON story_view_events(created_at, story_id);
