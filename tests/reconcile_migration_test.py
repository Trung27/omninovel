import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sql = (root / "migrations/0025_reconcile_story_stats.sql").read_text()
db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE stories (
  id TEXT PRIMARY KEY, chapter_count INTEGER, word_count INTEGER,
  kudos_count INTEGER, bookmarks_count INTEGER, follows_count INTEGER,
  comments_count INTEGER, rating_avg REAL, nominations_count INTEGER
);
CREATE TABLE chapters (id TEXT, story_id TEXT, is_published INTEGER, word_count INTEGER);
CREATE TABLE story_kudos (story_id TEXT);
CREATE TABLE bookmarks (story_id TEXT);
CREATE TABLE follows (target_type TEXT, target_id TEXT);
CREATE TABLE comments (story_id TEXT, is_deleted INTEGER);
CREATE TABLE reviews (story_id TEXT, rating_score INTEGER);
CREATE TABLE story_nomination_events (story_id TEXT, ticket_count INTEGER);

-- Drifted story: stored 134 chapters / stale counters, real published = 2.
INSERT INTO stories VALUES ('s1', 134, 999999, 99, 99, 99, 99, 1.0, 99);
INSERT INTO chapters VALUES ('c1','s1',1,1000), ('c2','s1',1,1500), ('c3','s1',0,500);
INSERT INTO story_kudos VALUES ('s1'), ('s1');
INSERT INTO bookmarks VALUES ('s1');
INSERT INTO follows VALUES ('story','s1'), ('author','s1');
INSERT INTO comments VALUES ('s1',0), ('s1',1);
INSERT INTO reviews VALUES ('s1',5), ('s1',4);
INSERT INTO story_nomination_events VALUES ('s1',2), ('s1',3);

-- R2-only story: no chapter rows, stored counts must be preserved.
INSERT INTO stories VALUES ('s2', 3909, 8000000, 0, 0, 0, 0, 4.9, 7);
""")
db.executescript(sql)
row = db.execute("SELECT chapter_count, word_count, kudos_count, bookmarks_count, follows_count, comments_count, rating_avg, nominations_count FROM stories WHERE id='s1'").fetchone()
assert row == (2, 2500, 2, 1, 1, 1, 4.5, 5), row
row2 = db.execute("SELECT chapter_count, word_count, rating_avg, nominations_count FROM stories WHERE id='s2'").fetchone()
# chapter/word + nominations preserved by guards; rating reset (no reviews)
assert row2 == (3909, 8000000, 0, 7), row2
print("reconcile migration ok", row, row2)
