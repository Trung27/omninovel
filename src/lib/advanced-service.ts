import type { Env, StoryRow } from '../types';
import { hashPassword } from './auth';
import { buildEpub3Binary, buildStandaloneHtmlExport } from './epub';
import { slugify } from './markdown';
import { createStory, getStoryChapters, publishChapter } from './novel-service';
import {
  ensureDailyLoginNominationTicket,
  ensureNominationTablesOnce,
} from './nomination-service';
import { createNotification } from './social-service';
import { schemaSentinelExists } from './d1-resilience';
import { getR2Object, hasPrivateR2Storage, putR2Object } from './r2';
import {
  computePackIndex,
  hydrateChapterContent,
  hydrateChaptersContent,
  pickBestWriteShard,
  rebuildChapterPack,
  writeChapterContentToShard,
} from './shard-service';

export interface ChallengeEntryRow {
  challenge_id: string;
  story_id: string;
  story_title: string;
  story_slug: string;
  story_cover_url?: string | null;
  story_chapter_count?: number;
  story_word_count?: number;
  story_nominations_count?: number;
  story_category_name?: string | null;
  author_name: string;
  submitted_by: string;
  note: string;
  votes_count: number;
  submitted_at: string;
}

export interface ChallengeRow {
  id: string;
  slug: string;
  title: string;
  prompt: string;
  creator_id: string;
  creator_name?: string;
  deadline: string | null;
  is_open: number;
  entry_count?: number;
  total_votes?: number;
  created_at: string;
}

export interface ChallengeVoteEventItem {
  id: string;
  challenge_id: string;
  story_id: string;
  story_title: string;
  story_slug: string;
  user_id: string;
  user_name: string;
  ticket_count: number;
  note: string;
  day_vn: string;
  created_at: string;
}

export interface ActiveChallengeSpotlight {
  challenge: ChallengeRow;
  topEntries: ChallengeEntryRow[];
}

export interface NewsPostRow {
  id: string;
  slug: string;
  title: string;
  body_md: string;
  author_name?: string;
  created_at: string;
}

export interface ReportRow {
  id: string;
  reporter_email?: string;
  target_type: string;
  target_id: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
}

export interface WordFilterRow {
  id: string;
  word: string;
  replacement: string;
}

export interface AuditLogRow {
  id: string;
  actor_email: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
}

// --- EPUB & HTML EXPORT WITH CLOUDFLARE R2 CACHING ---
export async function getOrBuildStoryEpub(env: Env, story: StoryRow): Promise<Uint8Array> {
  const cacheKey = `epubs/${story.id}-c${story.chapter_count}-w${story.word_count}.epub`;
  if (hasPrivateR2Storage(env)) {
    const cached = await getR2Object(env, cacheKey);
    if (cached) {
      return new Uint8Array(await cached.arrayBuffer());
    }
  }

  const chapters = await getStoryChapters(env.DB, story.id);
  const publicChapters = chapters.filter((ch) => !ch.is_vip);
  await hydrateChaptersContent(env, publicChapters);
  const binary = buildEpub3Binary(story, publicChapters);

  if (hasPrivateR2Storage(env)) {
    await putR2Object(env, cacheKey, binary, {
      httpMetadata: {
        contentType: 'application/epub+zip',
        cacheControl: 'private, no-store',
      },
    });
    await env.DB.prepare('UPDATE stories SET epub_r2_key = ? WHERE id = ?').bind(cacheKey, story.id).run();
  }
  return binary;
}

export async function buildStoryHtml(env: Env, story: StoryRow): Promise<string> {
  const chapters = await getStoryChapters(env.DB, story.id);
  const publicChapters = chapters.filter((ch) => !ch.is_vip);
  await hydrateChaptersContent(env, publicChapters);
  return buildStandaloneHtmlExport(story, publicChapters);
}

// --- STORY / MULTI-CHAPTER IMPORTER (Kiption / AO3 inspired) ---
export async function importStoryFromText(
  env: Env,
  input: {
    authorId: string;
    pseudId?: string | null;
    title: string;
    summary: string;
    categoryId?: string | null;
    rating: StoryRow['rating'];
    workType?: 'original' | 'translated' | 'convert';
    audience?: 'male' | 'female';
    originalAuthor?: string;
    sourceUrl?: string;
    tagsRaw?: string;
    rawContent: string;
  }
): Promise<{ id: string; slug: string; chaptersImported: number }> {
  const created = await createStory(env.DB, {
    authorId: input.authorId,
    pseudId: input.pseudId || null,
    title: input.title,
    summary: input.summary || 'Tác phẩm được nhập tự động nhiều chương.',
    categoryId: input.categoryId,
    rating: input.rating,
    status: 'ongoing',
    workType: input.workType || 'original',
    audience: input.audience,
    originalAuthor: input.originalAuthor || '',
    sourceUrl: input.sourceUrl || '',
    tagsRaw: input.tagsRaw,
  });

  // Split by lines starting with "# " or "## Chương" or "===CHAPTER==="
  const normalized = input.rawContent.replace(/\r\n/g, '\n').trim();
  const sections = normalized
    .split(/\n(?=#{1,2}\s+|===CHAPTER===)/g)
    .map((s) => s.replace(/^===CHAPTER===\s*/, '').trim())
    .filter(Boolean);

  let count = 0;
  for (let i = 0; i < Math.min(sections.length, 50); i++) {
    const lines = sections[i].split('\n');
    let chTitle = `Chương ${i + 1}`;
    let body = sections[i];
    if (lines[0].startsWith('#')) {
      chTitle = lines[0].replace(/^#+\s*/, '').trim() || chTitle;
      body = lines.slice(1).join('\n').trim();
    }
    if (!body) body = chTitle;
    await publishChapter(env, {
      storyId: created.id,
      title: chTitle,
      contentMd: body,
    });
    count++;
  }

  return { id: created.id, slug: created.slug, chaptersImported: count };
}

// --- CHAPTER PASSWORD GATING ---
export async function setChapterPassword(env: Env, chapterId: string, plainPassword: string): Promise<void> {
  const db = env.DB;
  const clean = plainPassword.trim();
  const row = await db
    .prepare('SELECT * FROM chapters WHERE id = ? LIMIT 1')
    .bind(chapterId)
    .first<import('../types').ChapterRow>();
  if (!row) return;

  if (!clean) {
    await db.prepare('UPDATE chapters SET password_hash = NULL WHERE id = ?').bind(chapterId).run();
    await rebuildChapterPack(env, row.story_id, computePackIndex(row.chapter_number), {
      purgePlainAfterPack: true,
    }).catch(() => {});
    return;
  }

  // Ensure text is preserved in plain shard before removing from public Gzip BLOB pack!
  if (Number(row.pack_shard || 0) >= 1 && Number(row.content_shard || 0) < 1) {
    await hydrateChapterContent(env, row);
    if (row.content_md) {
      const sid = await pickBestWriteShard(env);
      if (sid >= 1) {
        const w = await writeChapterContentToShard(env, {
          shardId: sid,
          chapterId: row.id,
          storyId: row.story_id,
          contentMd: row.content_md,
          isNew: true,
        });
        if (w.ok) {
          await db.prepare('UPDATE chapters SET content_shard = ?, pack_shard = 0 WHERE id = ?')
            .bind(sid, row.id)
            .run();
        }
      } else {
        await db.prepare('UPDATE chapters SET content_md = ?, pack_shard = 0 WHERE id = ?')
          .bind(row.content_md, row.id)
          .run();
      }
    }
  }

  const hashed = await hashPassword(clean);
  await db.prepare('UPDATE chapters SET password_hash = ?, pack_shard = 0 WHERE id = ?')
    .bind(hashed, chapterId)
    .run();
  await rebuildChapterPack(env, row.story_id, computePackIndex(row.chapter_number), {
    purgePlainAfterPack: true,
  }).catch(() => {});
}

// --- WORD FILTER ENGINE ---
export async function applyWordFilters(db: D1Database, text: string): Promise<string> {
  const res = await db.prepare('SELECT word, replacement FROM word_filters').all<{ word: string; replacement: string }>();
  let out = text;
  for (const wf of res.results || []) {
    if (!wf.word) continue;
    const escaped = wf.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), wf.replacement || '***');
  }
  return out;
}

// --- AUDIT LOGS ---
export async function writeAuditLog(
  db: D1Database,
  actorEmail: string,
  action: string,
  target = '',
  details = ''
): Promise<void> {
  await db
    .prepare('INSERT INTO audit_logs (id, actor_email, action, target, details) VALUES (?, ?, ?, ?, ?)')
    .bind(`aud-${crypto.randomUUID().slice(0, 10)}`, actorEmail, action, target, details)
    .run();
}

// --- CHALLENGES & CHALLENGE VOTING LEADERBOARD (SHARED WITH PHIẾU ĐỀ CỬ) ---
// Boolean ready-flag only — never cache a Promise at module scope
// (cross-request Promise resolution error on Cloudflare Workers).
let _challengeVotesSchemaReady = false;

export async function ensureChallengeVotingSchemaOnce(db: D1Database): Promise<void> {
  if (_challengeVotesSchemaReady) return;
  const sentinel = await schemaSentinelExists(db, ['challenge_entry_votes']);
  if (sentinel === true) { _challengeVotesSchemaReady = true; return; }
  if (sentinel === null) return;
  await db
    .prepare('ALTER TABLE challenge_entries ADD COLUMN votes_count INTEGER NOT NULL DEFAULT 0')
    .run()
    .catch(() => {});

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS challenge_entry_votes (
        id TEXT PRIMARY KEY,
        challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
        story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ticket_count INTEGER NOT NULL DEFAULT 1 CHECK (ticket_count >= 1),
        note TEXT NOT NULL DEFAULT '',
        day_vn TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      'CREATE INDEX IF NOT EXISTS idx_challenge_entries_rank ON challenge_entries(challenge_id, votes_count DESC, submitted_at ASC)'
    ),
    db.prepare(
      'CREATE INDEX IF NOT EXISTS idx_challenge_votes_ch_story ON challenge_entry_votes(challenge_id, story_id, created_at DESC)'
    ),
    db.prepare(
      'CREATE INDEX IF NOT EXISTS idx_challenge_votes_user ON challenge_entry_votes(user_id, created_at DESC)'
    ),
  ]);
  _challengeVotesSchemaReady = true;
}

export interface ChallengeViewer {
  viewerId?: string | null;
  isAdmin?: boolean;
}

/**
 * SQL clause (alias `s` = stories) hiding draft/hidden/deleted stories from
 * everyone except the story owner and admins. Binds: viewerId once, unless
 * admin (no bind). Keep in sync with the bind arrays at each call site.
 */
function challengeStoryVisibilityClause(viewer?: ChallengeViewer): { sql: string; binds: string[] } {
  if (viewer?.isAdmin) return { sql: '1 = 1', binds: [] };
  return {
    sql: `((s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL) OR s.author_id = ?)`,
    binds: [viewer?.viewerId || ''],
  };
}

export async function listChallenges(db: D1Database, limit = 50): Promise<ChallengeRow[]> {
  await ensureChallengeVotingSchemaOnce(db);
  const res = await db
    .prepare(
      `SELECT ch.*,
              COALESCE(u.display_name, 'Ban Tổ Chức') AS creator_name,
              (SELECT COUNT(*) FROM challenge_entries ce JOIN stories s ON s.id = ce.story_id
                WHERE ce.challenge_id = ch.id AND s.is_published = 1
                  AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL) AS entry_count,
              COALESCE((SELECT SUM(COALESCE(ce.votes_count, 0)) FROM challenge_entries ce JOIN stories s ON s.id = ce.story_id
                WHERE ce.challenge_id = ch.id AND s.is_published = 1
                  AND COALESCE(s.moderation_status, 'visible') = 'visible' AND s.deleted_at IS NULL), 0) AS total_votes
       FROM challenges ch
       LEFT JOIN users u ON u.id = ch.creator_id
       ORDER BY ch.is_open DESC, total_votes DESC, entry_count DESC, ch.created_at DESC LIMIT ?`
    )
    .bind(limit)
    .all<ChallengeRow>();
  return res.results || [];
}

export async function listAllChallengeEntries(
  db: D1Database,
  viewer?: ChallengeViewer
): Promise<ChallengeEntryRow[]> {
  await Promise.all([ensureChallengeVotingSchemaOnce(db), ensureNominationTablesOnce(db)]);
  const visibility = challengeStoryVisibilityClause(viewer);
  const res = await db
    .prepare(
      `SELECT ce.challenge_id,
              ce.story_id,
              ce.submitted_by,
              ce.note,
              COALESCE(ce.votes_count, 0) AS votes_count,
              ce.submitted_at,
              s.title AS story_title,
              s.slug AS story_slug,
              s.cover_url AS story_cover_url,
              s.chapter_count AS story_chapter_count,
              s.word_count AS story_word_count,
              COALESCE(s.nominations_count, 0) AS story_nominations_count,
              c.name AS story_category_name,
              COALESCE(p.name, u.display_name) AS author_name
       FROM challenge_entries ce
       JOIN stories s ON s.id = ce.story_id
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE ${visibility.sql}
       ORDER BY COALESCE(ce.votes_count, 0) DESC,
                COALESCE(s.nominations_count, 0) DESC,
                s.views DESC,
                ce.submitted_at ASC`
    )
    .bind(...visibility.binds)
    .all<ChallengeEntryRow>();
  return res.results || [];
}

export async function listChallengeLeaderboard(
  db: D1Database,
  challengeId: string,
  viewer?: ChallengeViewer
): Promise<ChallengeEntryRow[]> {
  await Promise.all([ensureChallengeVotingSchemaOnce(db), ensureNominationTablesOnce(db)]);
  const visibility = challengeStoryVisibilityClause(viewer);
  const res = await db
    .prepare(
      `SELECT ce.challenge_id,
              ce.story_id,
              ce.submitted_by,
              ce.note,
              COALESCE(ce.votes_count, 0) AS votes_count,
              ce.submitted_at,
              s.title AS story_title,
              s.slug AS story_slug,
              s.cover_url AS story_cover_url,
              s.chapter_count AS story_chapter_count,
              s.word_count AS story_word_count,
              COALESCE(s.nominations_count, 0) AS story_nominations_count,
              c.name AS story_category_name,
              COALESCE(p.name, u.display_name) AS author_name
       FROM challenge_entries ce
       JOIN stories s ON s.id = ce.story_id
       JOIN users u ON u.id = s.author_id
       LEFT JOIN pseuds p ON p.id = s.pseud_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE ce.challenge_id = ? AND ${visibility.sql}
       ORDER BY COALESCE(ce.votes_count, 0) DESC,
                COALESCE(s.nominations_count, 0) DESC,
                s.views DESC,
                ce.submitted_at ASC`
    )
    .bind(challengeId, ...visibility.binds)
    .all<ChallengeEntryRow>();
  return res.results || [];
}

export async function listRecentChallengeVotes(
  db: D1Database,
  challengeId?: string | null,
  limit = 15,
  viewer?: ChallengeViewer
): Promise<ChallengeVoteEventItem[]> {
  await ensureChallengeVotingSchemaOnce(db);
  const visibility = challengeStoryVisibilityClause(viewer);
  const cap = Math.min(Math.max(limit, 1), 40);
  if (challengeId) {
    const res = await db
      .prepare(
        `SELECT v.id, v.challenge_id, v.story_id, v.user_id, v.ticket_count, v.note, v.day_vn, v.created_at,
                u.display_name AS user_name,
                s.title AS story_title,
                s.slug AS story_slug
         FROM challenge_entry_votes v
         JOIN users u ON u.id = v.user_id
         JOIN stories s ON s.id = v.story_id
         WHERE v.challenge_id = ? AND ${visibility.sql}
         ORDER BY v.created_at DESC
         LIMIT ?`
      )
      .bind(challengeId, ...visibility.binds, cap)
      .all<ChallengeVoteEventItem>();
    return res.results || [];
  }
  const res = await db
    .prepare(
      `SELECT v.id, v.challenge_id, v.story_id, v.user_id, v.ticket_count, v.note, v.day_vn, v.created_at,
              u.display_name AS user_name,
              s.title AS story_title,
              s.slug AS story_slug
       FROM challenge_entry_votes v
       JOIN users u ON u.id = v.user_id
       JOIN stories s ON s.id = v.story_id
       ORDER BY v.created_at DESC
       LIMIT ?`
    )
    .bind(cap)
    .all<ChallengeVoteEventItem>();
  return res.results || [];
}

/**
 * Votes for a story entry inside an open Writing Challenge using the user's shared Nomination Ticket Wallet (`user_nomination_wallets`).
 * Atomically boosts BOTH the Challenge Leaderboard (`challenge_entries.votes_count`) AND the Story's global Nomination count (`stories.nominations_count`)!
 */
export async function voteChallengeEntryWithTickets(
  db: D1Database,
  input: {
    challengeId: string;
    storyId: string;
    userId: string;
    userDisplayName: string;
    ticketCount: number;
    note?: string;
  }
): Promise<{
  balance: number;
  ticketCount: number;
  entryVotesCount: number;
  storyNominationsCount: number;
  challengeTotalVotes: number;
  leaderboard: ChallengeEntryRow[];
  recentVotes: ChallengeVoteEventItem[];
}> {
  await Promise.all([ensureChallengeVotingSchemaOnce(db), ensureNominationTablesOnce(db)]);
  const { dayVn } = await ensureDailyLoginNominationTicket(db, input.userId);

  const count = Math.floor(Number(input.ticketCount) || 0);
  if (!Number.isFinite(count) || count < 1 || count > 500) {
    throw new Error('Số lượng Phiếu Đề Cử muốn bầu phải từ 1 phiếu trở lên.');
  }

  const [challenge, entry] = await Promise.all([
    db
      .prepare('SELECT id, slug, title, is_open, deadline FROM challenges WHERE id = ? LIMIT 1')
      .bind(input.challengeId)
      .first<{ id: string; slug: string; title: string; is_open: number; deadline: string | null }>(),
    db
      .prepare(
        `SELECT ce.challenge_id, ce.story_id,
                s.slug AS story_slug, s.title AS story_title, s.author_id, s.is_published,
                COALESCE(s.moderation_status, 'visible') AS moderation_status, s.deleted_at
         FROM challenge_entries ce
         JOIN stories s ON s.id = ce.story_id
         WHERE ce.challenge_id = ? AND ce.story_id = ? LIMIT 1`
      )
      .bind(input.challengeId, input.storyId)
      .first<{
        challenge_id: string;
        story_id: string;
        story_slug: string;
        story_title: string;
        author_id: string;
        is_published: number;
        moderation_status: string;
        deleted_at: string | null;
      }>(),
  ]);

  if (!challenge) {
    throw new Error('Không tìm thấy thử thách sáng tác.');
  }
  if (!challenge.is_open) {
    throw new Error('Thử thách này đã đóng bình chọn và chốt kết quả Bảng xếp hạng.');
  }
  if (
    !entry ||
    !entry.is_published ||
    entry.moderation_status !== 'visible' ||
    entry.deleted_at
  ) {
    throw new Error('Tác phẩm dự thi không tồn tại trong thử thách này hoặc đang tạm ẩn.');
  }

  const cleanNote = String(input.note || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

  // Atomic wallet deduction
  const deduct = await db
    .prepare(
      `UPDATE user_nomination_wallets
       SET balance = balance - ?,
           total_spent = total_spent + ?,
           updated_at = datetime('now')
       WHERE user_id = ? AND balance >= ?`
    )
    .bind(count, count, input.userId, count)
    .run();

  if ((deduct.meta?.changes ?? 0) !== 1) {
    const cur = await db
      .prepare('SELECT balance FROM user_nomination_wallets WHERE user_id = ? LIMIT 1')
      .bind(input.userId)
      .first<{ balance: number }>();
    const curBal = cur?.balance || 0;
    throw new Error(
      curBal <= 0
        ? 'Bạn đã hết Phiếu Đề Cử để bình chọn. Hãy đăng nhập mỗi ngày (+1 phiếu) hoặc đọc hợp lệ 20 chương (+1 phiếu, tối đa 2 phiếu/ngày) để nhận thêm!'
        : `Ví của bạn hiện còn ${curBal} Phiếu Đề Cử, không đủ để bầu ${count} phiếu.`
    );
  }

  const chVoteId = `cev-${crypto.randomUUID().slice(0, 12)}`;
  const nomEventId = `sne-${crypto.randomUUID().slice(0, 12)}`;
  const ledgerId = `ntl-${crypto.randomUUID().slice(0, 12)}`;

  await db.batch([
    db
      .prepare(
        `UPDATE challenge_entries
         SET votes_count = COALESCE(votes_count, 0) + ?
         WHERE challenge_id = ? AND story_id = ?`
      )
      .bind(count, challenge.id, entry.story_id),
    db
      .prepare(
        `INSERT INTO challenge_entry_votes (id, challenge_id, story_id, user_id, ticket_count, note, day_vn)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(chVoteId, challenge.id, entry.story_id, input.userId, count, cleanNote, dayVn),
    db
      .prepare(
        `UPDATE stories
         SET nominations_count = COALESCE(nominations_count, 0) + ?
         WHERE id = ?`
      )
      .bind(count, entry.story_id),
    db
      .prepare(
        `INSERT INTO story_nomination_events (id, story_id, user_id, ticket_count, note, day_vn)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        nomEventId,
        entry.story_id,
        input.userId,
        count,
        cleanNote ? `[Thử thách: ${challenge.title}] ${cleanNote}`.slice(0, 200) : `[Thử thách: ${challenge.title}]`,
        dayVn
      ),
    db
      .prepare(
        `INSERT INTO nomination_ticket_ledger (id, user_id, delta, reason, story_id, day_vn, details)
         VALUES (?, ?, ?, 'nominate_story', ?, ?, ?)`
      )
      .bind(
        ledgerId,
        input.userId,
        -count,
        entry.story_id,
        dayVn,
        `🏆 Bầu ${count} phiếu cho "${entry.story_title}" tại thử thách "${challenge.title}"`
      ),
  ]);

  if (entry.author_id && entry.author_id !== input.userId) {
    await createNotification(db, {
      userId: entry.author_id,
      type: 'challenge_vote',
      title: `🏆 ${input.userDisplayName} đã bầu ${count} Phiếu Đề Cử cho bài dự thi "${entry.story_title}"!`,
      body: cleanNote
        ? `Thử thách "${challenge.title}": “${cleanNote}” (đồng thời +${count} đề cử cho truyện)`
        : `Tác phẩm của bạn vừa tăng hạng tại thử thách "${challenge.title}" và cộng +${count} đề cử toàn trang!`,
      linkUrl: `/challenges#challenge-${challenge.id}`,
    }).catch(() => {});
  }

  const [walletRow, leaderboard, recentVotes] = await Promise.all([
    db
      .prepare('SELECT balance FROM user_nomination_wallets WHERE user_id = ? LIMIT 1')
      .bind(input.userId)
      .first<{ balance: number }>(),
    listChallengeLeaderboard(db, challenge.id, { viewerId: input.userId }),
    listRecentChallengeVotes(db, challenge.id, 10, { viewerId: input.userId }),
  ]);

  const updatedEntry = leaderboard.find((it) => it.story_id === entry.story_id);
  const challengeTotalVotes = leaderboard.reduce((acc, it) => acc + (it.votes_count || 0), 0);

  return {
    balance: walletRow?.balance || 0,
    ticketCount: count,
    entryVotesCount: updatedEntry?.votes_count || count,
    storyNominationsCount: updatedEntry?.story_nominations_count || count,
    challengeTotalVotes,
    leaderboard,
    recentVotes,
  };
}

export async function getActiveChallengeSpotlight(
  db: D1Database
): Promise<ActiveChallengeSpotlight | null> {
  const list = await listChallenges(db, 5);
  if (list.length === 0) return null;
  // Prefer an open challenge that already has entries, otherwise first open challenge, otherwise top challenge
  const chosen =
    list.find((c) => c.is_open && (c.entry_count || 0) > 0) ||
    list.find((c) => c.is_open) ||
    list[0];
  if (!chosen) return null;
  const topEntries = (await listChallengeLeaderboard(db, chosen.id)).slice(0, 5);
  return { challenge: chosen, topEntries };
}

export async function createChallenge(
  db: D1Database,
  input: { creatorId: string; title: string; prompt: string; deadline?: string }
): Promise<{ id: string; slug: string }> {
  const id = `chl-${crypto.randomUUID().slice(0, 10)}`;
  const slug = `${slugify(input.title)}-${id.slice(-4)}`;
  await db
    .prepare('INSERT INTO challenges (id, slug, title, prompt, creator_id, deadline, is_open) VALUES (?, ?, ?, ?, ?, ?, 1)')
    .bind(id, slug, input.title.trim(), input.prompt.trim(), input.creatorId, input.deadline || null)
    .run();
  return { id, slug };
}

// --- NEWS CMS ---
export async function listNewsPosts(db: D1Database): Promise<NewsPostRow[]> {
  const res = await db
    .prepare(
      `SELECT n.id, n.slug, n.title, n.body_md, n.created_at, COALESCE(u.display_name, 'Ban Quản Trị') AS author_name
       FROM news_posts n
       LEFT JOIN users u ON u.id = n.author_id
       WHERE n.is_published = 1
       ORDER BY n.created_at DESC LIMIT 30`
    )
    .all<NewsPostRow>();
  return res.results || [];
}

// --- AUTHOR ANALYTICS ---
export async function getAuthorAnalytics(db: D1Database, authorId: string) {
  const [summary, stories] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS story_count,
                COALESCE(SUM(chapter_count), 0) AS chapter_count,
                COALESCE(SUM(word_count), 0) AS word_count,
                COALESCE(SUM(views), 0) AS total_views,
                COALESCE(SUM(total_read_seconds), 0) AS total_read_seconds,
                COALESCE(SUM(total_words_read), 0) AS total_words_read,
                COALESCE(SUM(kudos_count), 0) AS total_kudos,
                COALESCE(SUM(bookmarks_count), 0) AS total_bookmarks,
                COALESCE(SUM(follows_count), 0) AS total_follows,
                COALESCE(SUM(comments_count), 0) AS total_comments
         FROM stories WHERE author_id = ?`
      )
      .bind(authorId)
      .first<{
        story_count: number;
        chapter_count: number;
        word_count: number;
        total_views: number;
        total_read_seconds: number;
        total_words_read: number;
        total_kudos: number;
        total_bookmarks: number;
        total_follows: number;
        total_comments: number;
      }>(),
    db
      .prepare(
        `SELECT s.id, s.slug, s.title, s.work_type, s.original_author,
                COALESCE(p.name, u.display_name) AS author_name,
                s.chapter_count, s.word_count, s.views, s.total_read_seconds, s.total_words_read,
                s.kudos_count, s.bookmarks_count, s.follows_count, s.comments_count, s.rating_avg
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         WHERE s.author_id = ? ORDER BY s.views DESC`
      )
      .bind(authorId)
      .all<StoryRow>(),
  ]);

  return {
    summary: summary || {
      story_count: 0,
      chapter_count: 0,
      word_count: 0,
      total_views: 0,
      total_read_seconds: 0,
      total_words_read: 0,
      total_kudos: 0,
      total_bookmarks: 0,
      total_follows: 0,
      total_comments: 0,
    },
    stories: stories.results || [],
  };
}
