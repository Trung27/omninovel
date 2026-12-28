-- Đợt 3: tiến độ đọc theo đoạn, đồng bộ cài đặt reader, gom thông báo chương mới.
-- Rollback thủ công (chỉ khi chắc chắn không còn code Đợt 3):
--   DROP INDEX IF EXISTS idx_notifications_user_group_unread;
--   ALTER TABLE notifications DROP COLUMN group_count;
--   ALTER TABLE notifications DROP COLUMN group_key;
--   ALTER TABLE notifications DROP COLUMN story_id;
--   ALTER TABLE user_prefs DROP COLUMN reader_mode;
--   ALTER TABLE user_prefs DROP COLUMN focus_mode;
--   ALTER TABLE user_prefs DROP COLUMN autoscroll_speed;
--   ALTER TABLE user_prefs DROP COLUMN reader_align;
--   ALTER TABLE user_prefs DROP COLUMN reader_bg;
--   ALTER TABLE reading_history DROP COLUMN paragraph_offset;
--   ALTER TABLE reading_history DROP COLUMN paragraph_hash;
--   ALTER TABLE reading_history DROP COLUMN paragraph_index;

ALTER TABLE reading_history ADD COLUMN paragraph_index INTEGER;
ALTER TABLE reading_history ADD COLUMN paragraph_hash TEXT;
ALTER TABLE reading_history ADD COLUMN paragraph_offset REAL NOT NULL DEFAULT 0;

ALTER TABLE user_prefs ADD COLUMN reader_bg TEXT NOT NULL DEFAULT 'theme';
ALTER TABLE user_prefs ADD COLUMN reader_align TEXT NOT NULL DEFAULT 'left';
ALTER TABLE user_prefs ADD COLUMN autoscroll_speed REAL NOT NULL DEFAULT 0;
ALTER TABLE user_prefs ADD COLUMN focus_mode INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_prefs ADD COLUMN reader_mode TEXT NOT NULL DEFAULT 'scroll';

ALTER TABLE notifications ADD COLUMN story_id TEXT;
ALTER TABLE notifications ADD COLUMN group_key TEXT;
ALTER TABLE notifications ADD COLUMN group_count INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_group_unread
  ON notifications(user_id, group_key)
  WHERE is_read = 0 AND group_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_history_user_updated
  ON reading_history(user_id, updated_at DESC);
