-- OmniNovel Migration 0023: Free Daily Nomination Tickets (Phiếu Đề Cử) & Nomination Rankings (BXH Đề Cử)
-- Rules:
--   1. Daily login reward: +1 ticket/day per logged-in account (GMT+7 day boundary).
--   2. Daily valid chapter reading reward: +1 ticket per 20 distinct valid chapters read in a day, max 2 tickets/day (at 20 & 40 chapters).
--   3. Unused tickets accumulate in the user's wallet across days.
--   4. Tickets can be spent to nominate any published story and power the Nomination Leaderboard (day/week/month/all).

ALTER TABLE stories ADD COLUMN nominations_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_stories_nominations ON stories(nominations_count DESC, views DESC);

CREATE TABLE IF NOT EXISTS user_nomination_wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  total_earned INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  last_login_reward_day TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_daily_nomination_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_vn TEXT NOT NULL,
  login_ticket_granted INTEGER NOT NULL DEFAULT 0 CHECK (login_ticket_granted IN (0, 1)),
  valid_chapters_count INTEGER NOT NULL DEFAULT 0,
  read_tickets_granted INTEGER NOT NULL DEFAULT 0 CHECK (read_tickets_granted BETWEEN 0 AND 2),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, day_vn)
);

CREATE TABLE IF NOT EXISTS user_daily_valid_chapter_reads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_vn TEXT NOT NULL,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, day_vn, chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_daily_valid_reads_day ON user_daily_valid_chapter_reads(day_vn);

CREATE TABLE IF NOT EXISTS story_nomination_events (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket_count INTEGER NOT NULL DEFAULT 1 CHECK (ticket_count >= 1),
  note TEXT NOT NULL DEFAULT '',
  day_vn TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_story_nominations_time ON story_nomination_events(created_at DESC, story_id);
CREATE INDEX IF NOT EXISTS idx_story_nominations_story ON story_nomination_events(story_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_story_nominations_user ON story_nomination_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_story_nominations_day ON story_nomination_events(day_vn, story_id);

CREATE TABLE IF NOT EXISTS nomination_ticket_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('daily_login', 'daily_read_20', 'daily_read_40', 'nominate_story', 'admin_grant')),
  story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
  day_vn TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_nomination_ledger_user ON nomination_ticket_ledger(user_id, created_at DESC);
