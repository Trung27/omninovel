-- OmniNovel Migration 0024: Writing Challenge Voting Leaderboard (via Shared Nomination Tickets)
-- & Featured Curated Collections ("Đọc theo Gu") on Homepage

-- 1. Challenge Entry Voting Leaderboard
ALTER TABLE challenge_entries ADD COLUMN votes_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS challenge_entry_votes (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket_count INTEGER NOT NULL DEFAULT 1 CHECK (ticket_count >= 1),
  note TEXT NOT NULL DEFAULT '',
  day_vn TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_challenge_entries_rank ON challenge_entries(challenge_id, votes_count DESC, submitted_at ASC);
CREATE INDEX IF NOT EXISTS idx_challenge_votes_ch_story ON challenge_entry_votes(challenge_id, story_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_challenge_votes_user ON challenge_entry_votes(user_id, created_at DESC);

-- 2. Featured Curated Collections & Reader "Gu" (Taste Tags + Likes)
ALTER TABLE collections ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0;
ALTER TABLE collections ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE collections ADD COLUMN taste_tags TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS collection_likes (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (collection_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_collections_featured_rank ON collections(is_public, is_featured DESC, likes_count DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_collection_likes_user ON collection_likes(user_id);
