import { createNotification } from './social-service';

export const NOMINATION_CHAPTERS_PER_TICKET = 20;
export const NOMINATION_MAX_READ_TICKETS_PER_DAY = 2;
export const NOMINATION_MAX_READ_CHAPTERS_TARGET =
  NOMINATION_CHAPTERS_PER_TICKET * NOMINATION_MAX_READ_TICKETS_PER_DAY; // 40 chapters/day

export interface UserNominationStatus {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  dayVn: string;
  loginTicketGranted: boolean;
  validChaptersToday: number;
  readTicketsToday: number;
  maxReadTicketsPerDay: number;
  chaptersPerTicket: number;
  chaptersToNextTicket: number | null;
}

export interface NominationRewardProgress {
  countedChapterToday: boolean;
  ticketsAwarded: number;
  validChaptersToday: number;
  readTicketsToday: number;
  newBalance: number;
  chaptersToNextTicket: number | null;
}

export interface StoryNominationEventItem {
  id: string;
  story_id: string;
  user_id: string;
  user_name: string;
  user_username: string;
  user_avatar_url: string | null;
  ticket_count: number;
  note: string;
  day_vn: string;
  created_at: string;
}

export interface NominationLedgerItem {
  id: string;
  delta: number;
  reason: 'daily_login' | 'daily_read_20' | 'daily_read_40' | 'nominate_story' | 'admin_grant';
  story_id: string | null;
  story_title: string | null;
  story_slug: string | null;
  day_vn: string;
  details: string;
  created_at: string;
}

let _nominationSchemaReady = false;
let _nominationSchemaPromise: Promise<void> | null = null;
const _l1DailyLoginChecked = new Set<string>(); // `${userId}:${dayVn}`

/**
 * Returns current date string 'YYYY-MM-DD' in Vietnam timezone (GMT+7 / UTC+7).
 */
export function getVietnamDayString(nowMs = Date.now()): string {
  return new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Self-healing idempotent schema initializer so Phiếu Đề Cử works seamlessly on local/remote D1
 * even before manual migration apply.
 */
export async function ensureNominationTablesOnce(db: D1Database): Promise<void> {
  if (_nominationSchemaReady) return;
  if (_nominationSchemaPromise) {
    await _nominationSchemaPromise;
    return;
  }

  _nominationSchemaPromise = (async () => {
    try {
      await db
        .prepare('ALTER TABLE stories ADD COLUMN nominations_count INTEGER NOT NULL DEFAULT 0')
        .run()
        .catch(() => {});

      await db.batch([
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_stories_nominations ON stories(nominations_count DESC, views DESC)'
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS user_nomination_wallets (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
            total_earned INTEGER NOT NULL DEFAULT 0,
            total_spent INTEGER NOT NULL DEFAULT 0,
            last_login_reward_day TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS user_daily_nomination_progress (
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            day_vn TEXT NOT NULL,
            login_ticket_granted INTEGER NOT NULL DEFAULT 0 CHECK (login_ticket_granted IN (0, 1)),
            valid_chapters_count INTEGER NOT NULL DEFAULT 0,
            read_tickets_granted INTEGER NOT NULL DEFAULT 0 CHECK (read_tickets_granted BETWEEN 0 AND 2),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            PRIMARY KEY (user_id, day_vn)
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS user_daily_valid_chapter_reads (
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            day_vn TEXT NOT NULL,
            chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
            story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            PRIMARY KEY (user_id, day_vn, chapter_id)
          )`
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_daily_valid_reads_day ON user_daily_valid_chapter_reads(day_vn)'
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS story_nomination_events (
            id TEXT PRIMARY KEY,
            story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            ticket_count INTEGER NOT NULL DEFAULT 1 CHECK (ticket_count >= 1),
            note TEXT NOT NULL DEFAULT '',
            day_vn TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_story_nominations_time ON story_nomination_events(created_at DESC, story_id)'
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_story_nominations_story ON story_nomination_events(story_id, created_at DESC)'
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_story_nominations_user ON story_nomination_events(user_id, created_at DESC)'
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_story_nominations_day ON story_nomination_events(day_vn, story_id)'
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS nomination_ticket_ledger (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            delta INTEGER NOT NULL,
            reason TEXT NOT NULL CHECK (reason IN ('daily_login', 'daily_read_20', 'daily_read_40', 'nominate_story', 'admin_grant')),
            story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
            day_vn TEXT NOT NULL,
            details TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        ),
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_nomination_ledger_user ON nomination_ticket_ledger(user_id, created_at DESC)'
        ),
      ]);

      _nominationSchemaReady = true;
    } finally {
      _nominationSchemaPromise = null;
    }
  })();

  await _nominationSchemaPromise;
}

/**
 * Grants +1 free Nomination Ticket per day (GMT+7) to a logged-in account.
 * Concurrency-safe (atomic conditional UPDATE) and L1-cached per isolate so subsequent requests cost 0 D1 reads.
 */
export async function ensureDailyLoginNominationTicket(
  db: D1Database,
  userId: string,
  opts?: { bypassL1Cache?: boolean }
): Promise<{ grantedNow: boolean; dayVn: string }> {
  if (!userId) return { grantedNow: false, dayVn: getVietnamDayString() };

  const dayVn = getVietnamDayString();
  const cacheKey = `${userId}:${dayVn}`;
  if (!opts?.bypassL1Cache && _l1DailyLoginChecked.has(cacheKey)) {
    return { grantedNow: false, dayVn };
  }

  await ensureNominationTablesOnce(db);

  await db
    .prepare(
      `INSERT INTO user_daily_nomination_progress (user_id, day_vn, login_ticket_granted)
       VALUES (?, ?, 0)
       ON CONFLICT(user_id, day_vn) DO NOTHING`
    )
    .bind(userId, dayVn)
    .run();

  const claim = await db
    .prepare(
      `UPDATE user_daily_nomination_progress
       SET login_ticket_granted = 1, updated_at = datetime('now')
       WHERE user_id = ? AND day_vn = ? AND login_ticket_granted = 0`
    )
    .bind(userId, dayVn)
    .run();

  if (_l1DailyLoginChecked.size > 5000) {
    _l1DailyLoginChecked.clear();
  }
  _l1DailyLoginChecked.add(cacheKey);

  if ((claim.meta?.changes ?? 0) === 1) {
    const ledgerId = `ntl-${crypto.randomUUID().slice(0, 12)}`;
    await db.batch([
      db
        .prepare(
          `INSERT INTO user_nomination_wallets (user_id, balance, total_earned, total_spent, last_login_reward_day, updated_at)
           VALUES (?, 1, 1, 0, ?, datetime('now'))
           ON CONFLICT(user_id) DO UPDATE SET
             balance = user_nomination_wallets.balance + 1,
             total_earned = user_nomination_wallets.total_earned + 1,
             last_login_reward_day = excluded.last_login_reward_day,
             updated_at = datetime('now')`
        )
        .bind(userId, dayVn),
      db
        .prepare(
          `INSERT INTO nomination_ticket_ledger (id, user_id, delta, reason, day_vn, details)
           VALUES (?, ?, 1, 'daily_login', ?, ?)`
        )
        .bind(ledgerId, userId, dayVn, `Đăng nhập hàng ngày (${dayVn})`),
    ]);
    return { grantedNow: true, dayVn };
  }

  return { grantedNow: false, dayVn };
}

function computeChaptersToNextTicket(validChaptersToday: number, readTicketsToday: number): number | null {
  if (readTicketsToday >= NOMINATION_MAX_READ_TICKETS_PER_DAY) return null;
  const nextTarget = (readTicketsToday + 1) * NOMINATION_CHAPTERS_PER_TICKET;
  return Math.max(0, nextTarget - validChaptersToday);
}

/**
 * Records a valid chapter read for a logged-in reader and awards +1 Phiếu Đề Cử
 * every 20 distinct valid chapters read on the same day (GMT+7), capped at 2 tickets/day (at 20 and 40 chapters).
 */
export async function recordValidChapterReadForNomination(
  db: D1Database,
  userId: string,
  chapterId: string,
  storyId: string
): Promise<NominationRewardProgress> {
  await ensureNominationTablesOnce(db);
  const { dayVn } = await ensureDailyLoginNominationTicket(db, userId);

  const insRead = await db
    .prepare(
      `INSERT OR IGNORE INTO user_daily_valid_chapter_reads (user_id, day_vn, chapter_id, story_id)
       VALUES (?, ?, ?, ?)`
    )
    .bind(userId, dayVn, chapterId, storyId)
    .run();

  const isNewChapterToday = (insRead.meta?.changes ?? 0) === 1;

  if (isNewChapterToday) {
    await db
      .prepare(
        `INSERT INTO user_daily_nomination_progress (user_id, day_vn, valid_chapters_count, updated_at)
         VALUES (?, ?, 1, datetime('now'))
         ON CONFLICT(user_id, day_vn) DO UPDATE SET
           valid_chapters_count = user_daily_nomination_progress.valid_chapters_count + 1,
           updated_at = datetime('now')`
      )
      .bind(userId, dayVn)
      .run();
  }

  const prog = await db
    .prepare(
      `SELECT valid_chapters_count, read_tickets_granted
       FROM user_daily_nomination_progress
       WHERE user_id = ? AND day_vn = ? LIMIT 1`
    )
    .bind(userId, dayVn)
    .first<{ valid_chapters_count: number; read_tickets_granted: number }>();

  const validChaptersToday = prog?.valid_chapters_count || 0;
  let readTicketsToday = prog?.read_tickets_granted || 0;
  let ticketsAwarded = 0;

  const eligibleTickets = Math.min(
    NOMINATION_MAX_READ_TICKETS_PER_DAY,
    Math.floor(validChaptersToday / NOMINATION_CHAPTERS_PER_TICKET)
  );

  while (readTicketsToday < eligibleTickets) {
    const nextGrant = readTicketsToday + 1;
    const requiredChapters = nextGrant * NOMINATION_CHAPTERS_PER_TICKET;
    const claim = await db
      .prepare(
        `UPDATE user_daily_nomination_progress
         SET read_tickets_granted = ?, updated_at = datetime('now')
         WHERE user_id = ? AND day_vn = ? AND read_tickets_granted = ? AND valid_chapters_count >= ?`
      )
      .bind(nextGrant, userId, dayVn, nextGrant - 1, requiredChapters)
      .run();

    if ((claim.meta?.changes ?? 0) !== 1) {
      break;
    }

    readTicketsToday = nextGrant;
    ticketsAwarded += 1;

    const reason = nextGrant === 1 ? 'daily_read_20' : 'daily_read_40';
    const ledgerId = `ntl-${crypto.randomUUID().slice(0, 12)}`;
    await db.batch([
      db
        .prepare(
          `INSERT INTO user_nomination_wallets (user_id, balance, total_earned, total_spent, updated_at)
           VALUES (?, 1, 1, 0, datetime('now'))
           ON CONFLICT(user_id) DO UPDATE SET
             balance = user_nomination_wallets.balance + 1,
             total_earned = user_nomination_wallets.total_earned + 1,
             updated_at = datetime('now')`
        )
        .bind(userId),
      db
        .prepare(
          `INSERT INTO nomination_ticket_ledger (id, user_id, delta, reason, story_id, day_vn, details)
           VALUES (?, ?, 1, ?, ?, ?, ?)`
        )
        .bind(
          ledgerId,
          userId,
          reason,
          storyId,
          dayVn,
          `Đọc hợp lệ ${requiredChapters} chương trong ngày (${nextGrant}/${NOMINATION_MAX_READ_TICKETS_PER_DAY} phiếu đọc)`
        ),
    ]);

    await createNotification(db, {
      userId,
      type: 'nomination_ticket_earned',
      title: `🎫 Bạn nhận được +1 Phiếu Đề Cử miễn phí!`,
      body: `Chúc mừng đạo hữu đã đọc hợp lệ ${requiredChapters} chương hôm nay (${nextGrant}/${NOMINATION_MAX_READ_TICKETS_PER_DAY} phiếu đọc ngày). Hãy dùng phiếu để đề cử bộ truyện yêu thích nhé!`,
      linkUrl: '/ranking?board=nominations',
    }).catch(() => {});
  }

  const wallet = await db
    .prepare('SELECT balance FROM user_nomination_wallets WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ balance: number }>();

  return {
    countedChapterToday: isNewChapterToday,
    ticketsAwarded,
    validChaptersToday,
    readTicketsToday,
    newBalance: wallet?.balance || 0,
    chaptersToNextTicket: computeChaptersToNextTicket(validChaptersToday, readTicketsToday),
  };
}

/**
 * Returns full wallet & today's free ticket mission progress for a logged-in user.
 */
export async function getUserNominationStatus(
  db: D1Database,
  userId: string
): Promise<UserNominationStatus> {
  await ensureNominationTablesOnce(db);
  const { dayVn } = await ensureDailyLoginNominationTicket(db, userId);

  const [wallet, prog] = await Promise.all([
    db
      .prepare(
        'SELECT balance, total_earned, total_spent FROM user_nomination_wallets WHERE user_id = ? LIMIT 1'
      )
      .bind(userId)
      .first<{ balance: number; total_earned: number; total_spent: number }>(),
    db
      .prepare(
        `SELECT login_ticket_granted, valid_chapters_count, read_tickets_granted
         FROM user_daily_nomination_progress
         WHERE user_id = ? AND day_vn = ? LIMIT 1`
      )
      .bind(userId, dayVn)
      .first<{
        login_ticket_granted: number;
        valid_chapters_count: number;
        read_tickets_granted: number;
      }>(),
  ]);

  const validChaptersToday = prog?.valid_chapters_count || 0;
  const readTicketsToday = prog?.read_tickets_granted || 0;

  return {
    balance: wallet?.balance || 0,
    totalEarned: wallet?.total_earned || 0,
    totalSpent: wallet?.total_spent || 0,
    dayVn,
    loginTicketGranted: Boolean(prog?.login_ticket_granted),
    validChaptersToday,
    readTicketsToday,
    maxReadTicketsPerDay: NOMINATION_MAX_READ_TICKETS_PER_DAY,
    chaptersPerTicket: NOMINATION_CHAPTERS_PER_TICKET,
    chaptersToNextTicket: computeChaptersToNextTicket(validChaptersToday, readTicketsToday),
  };
}

/**
 * Casts `ticketCount` Nomination Tickets from a user's wallet onto any published story.
 */
export async function nominateStoryWithTickets(
  db: D1Database,
  input: {
    userId: string;
    userDisplayName: string;
    storyId: string;
    ticketCount: number;
    note?: string;
  }
): Promise<{
  balance: number;
  storyNominationsCount: number;
  ticketCount: number;
  eventId: string;
}> {
  await ensureNominationTablesOnce(db);
  const { dayVn } = await ensureDailyLoginNominationTicket(db, input.userId);

  const count = Math.floor(Number(input.ticketCount) || 0);
  if (!Number.isFinite(count) || count < 1 || count > 500) {
    throw new Error('Số lượng Phiếu Đề Cử muốn gửi phải từ 1 phiếu trở lên.');
  }

  const story = await db
    .prepare('SELECT id, slug, title, author_id, is_published FROM stories WHERE id = ? LIMIT 1')
    .bind(input.storyId)
    .first<{ id: string; slug: string; title: string; author_id: string; is_published: number }>();

  if (!story || !story.is_published) {
    throw new Error('Tác phẩm không tồn tại hoặc chưa xuất bản công khai.');
  }

  const cleanNote = String(input.note || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

  // Atomic balance deduction prevents double-spending under concurrent clicks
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
        ? 'Bạn đã hết Phiếu Đề Cử. Hãy đăng nhập mỗi ngày (+1 phiếu) hoặc đọc hợp lệ 20 chương (+1 phiếu, tối đa 2 phiếu/ngày) để nhận thêm!'
        : `Bạn chỉ còn ${curBal} Phiếu Đề Cử, không đủ để gửi ${count} phiếu.`
    );
  }

  const eventId = `sne-${crypto.randomUUID().slice(0, 12)}`;
  const ledgerId = `ntl-${crypto.randomUUID().slice(0, 12)}`;

  await db.batch([
    db
      .prepare(
        `UPDATE stories
         SET nominations_count = COALESCE(nominations_count, 0) + ?
         WHERE id = ?`
      )
      .bind(count, story.id),
    db
      .prepare(
        `INSERT INTO story_nomination_events (id, story_id, user_id, ticket_count, note, day_vn)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(eventId, story.id, input.userId, count, cleanNote, dayVn),
    db
      .prepare(
        `INSERT INTO nomination_ticket_ledger (id, user_id, delta, reason, story_id, day_vn, details)
         VALUES (?, ?, ?, 'nominate_story', ?, ?, ?)`
      )
      .bind(
        ledgerId,
        input.userId,
        -count,
        story.id,
        dayVn,
        cleanNote
          ? `Đề cử ${count} phiếu cho "${story.title}": ${cleanNote}`
          : `Đề cử ${count} phiếu cho "${story.title}"`
      ),
  ]);

  if (story.author_id && story.author_id !== input.userId) {
    await createNotification(db, {
      userId: story.author_id,
      type: 'story_nominated',
      title: `🎫 ${input.userDisplayName} đã đề cử ${count} phiếu cho "${story.title}"!`,
      body: cleanNote || `Tác phẩm của bạn vừa nhận thêm +${count} Phiếu Đề Cử từ độc giả.`,
      linkUrl: `/story/${story.slug}#nominations`,
    }).catch(() => {});
  }

  const [walletRow, storyRow] = await Promise.all([
    db
      .prepare('SELECT balance FROM user_nomination_wallets WHERE user_id = ? LIMIT 1')
      .bind(input.userId)
      .first<{ balance: number }>(),
    db
      .prepare('SELECT COALESCE(nominations_count, 0) AS cnt FROM stories WHERE id = ? LIMIT 1')
      .bind(story.id)
      .first<{ cnt: number }>(),
  ]);

  return {
    balance: walletRow?.balance || 0,
    storyNominationsCount: storyRow?.cnt || count,
    ticketCount: count,
    eventId,
  };
}

export async function listRecentStoryNominations(
  db: D1Database,
  storyId: string,
  limit = 10
): Promise<StoryNominationEventItem[]> {
  await ensureNominationTablesOnce(db);
  const cap = Math.min(Math.max(limit, 1), 30);
  const res = await db
    .prepare(
      `SELECT e.id, e.story_id, e.user_id, e.ticket_count, e.note, e.day_vn, e.created_at,
              u.display_name AS user_name,
              u.username AS user_username,
              u.avatar_url AS user_avatar_url
       FROM story_nomination_events e
       JOIN users u ON u.id = e.user_id
       WHERE e.story_id = ?
       ORDER BY e.created_at DESC
       LIMIT ?`
    )
    .bind(storyId, cap)
    .all<StoryNominationEventItem>();
  return res.results || [];
}

export async function listUserNominationLedger(
  db: D1Database,
  userId: string,
  limit = 15
): Promise<NominationLedgerItem[]> {
  await ensureNominationTablesOnce(db);
  const cap = Math.min(Math.max(limit, 1), 50);
  const res = await db
    .prepare(
      `SELECT l.id, l.delta, l.reason, l.story_id, l.day_vn, l.details, l.created_at,
              s.title AS story_title,
              s.slug AS story_slug
       FROM nomination_ticket_ledger l
       LEFT JOIN stories s ON s.id = l.story_id
       WHERE l.user_id = ?
       ORDER BY l.created_at DESC
       LIMIT ?`
    )
    .bind(userId, cap)
    .all<NominationLedgerItem>();
  return res.results || [];
}

/**
 * Purges old per-day chapter dedup records older than 7 days during scheduled cron cleanup.
 */
export async function cleanupOldDailyValidChapterReads(db: D1Database): Promise<void> {
  try {
    const cutoffDay = getVietnamDayString(Date.now() - 8 * 86400 * 1000);
    await db
      .prepare('DELETE FROM user_daily_valid_chapter_reads WHERE day_vn < ?')
      .bind(cutoffDay)
      .run();
  } catch {
    // Non-fatal
  }
}
