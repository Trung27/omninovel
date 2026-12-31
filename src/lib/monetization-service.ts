import type { Env, StoryRow } from '../types';
import { schemaSentinelExists } from './d1-resilience';

// ---------------------------------------------------------------------------
// Monetization foundation: original-stories area + VIP/support configuration.
//
// Rights-safe rules enforced here (not just in copy):
//  - "Truyện Gốc" = stories whose work_type is exactly 'original'.
//    Translated/convert stories can never appear there or carry the
//    "Độc quyền" badge.
//  - The exclusive flag defaults to 0 for every existing story and can only
//    be turned on by an admin for an original story (setStoryExclusiveOriginal
//    refuses non-original work). Nothing is relabelled automatically.
//  - VIP payment details come only from the owner: VIP_* env vars first,
//    then the vip_settings row edited in /admin. With no complete payment
//    method configured, `configured` is false and the UI must show a
//    "sắp mở / liên hệ admin" state instead of any account number.
// ---------------------------------------------------------------------------

export interface VipPlan {
  id: 'reader' | 'supporter' | 'patron';
  name: string;
  priceVnd: number;
  tagline: string;
  perks: string[];
  highlighted?: boolean;
}

export const VIP_PLANS: VipPlan[] = [
  {
    id: 'reader',
    name: 'Độc Giả VIP',
    priceVnd: 29000,
    tagline: 'Đọc sớm truyện gốc, ủng hộ tác giả nhà.',
    perks: [
      'Đọc sớm chương gốc mới từ chương 11 ngay khi đăng (10 chương đầu miễn phí; độc giả thường chờ 3 ngày)',
      'Giảm 20% giá mở khóa chương bằng xu',
      'Tặng 50 xu mỗi kỳ VIP',
      'Huy hiệu VIP cạnh tên trong bình luận',
      'Nghe TTS ưu tiên, hạn mức cao hơn',
    ],
  },
  {
    id: 'supporter',
    name: 'Người Đồng Hành',
    priceVnd: 49000,
    tagline: 'Gói cân bằng cho độc giả gắn bó với Thế Giới Mới.',
    highlighted: true,
    perks: [
      'Mọi quyền lợi của Độc Giả VIP',
      'Tặng 100 xu mỗi kỳ VIP',
      'Huy hiệu Người Đồng Hành nổi bật hơn',
      'Ưu tiên đề xuất truyện gốc mới trong Phòng Sáng Tác',
    ],
  },
  {
    id: 'patron',
    name: 'Nhà Bảo Trợ',
    priceVnd: 99000,
    tagline: 'Bảo trợ trực tiếp cho truyện gốc và đội ngũ vận hành.',
    perks: [
      'Mọi quyền lợi của Người Đồng Hành',
      'Tặng 250 xu mỗi kỳ VIP',
      'Tên trong bảng tri ân Nhà Bảo Trợ của truyện gốc',
      'Huy hiệu Nhà Bảo Trợ cao nhất',
      'Mời tham gia vòng đọc thử chương gốc trước khi đăng',
    ],
  },
];

export interface VipPaymentConfig {
  enabled: boolean;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  momoNumber: string;
  momoHolder: string;
  transferNote: string;
  contactNote: string;
  /** True only when at least one complete payment method is configured. */
  configured: boolean;
  hasBank: boolean;
  hasMomo: boolean;
  source: 'env' | 'db' | 'none';
}

export interface VipSettingsRow {
  enabled?: number | null;
  bank_name?: string | null;
  bank_account?: string | null;
  bank_holder?: string | null;
  momo_number?: string | null;
  momo_holder?: string | null;
  transfer_note?: string | null;
  contact_note?: string | null;
}

const clean = (v: unknown, max = 160): string => String(v ?? '').trim().slice(0, max);

/**
 * Merge owner-provided payment configuration. Env vars (VIP_*) win over the
 * admin-edited DB row field-by-field, so the owner can pin values in
 * Cloudflare without touching the database. A method only counts when it is
 * complete (bank: name + account + holder; MoMo: number + holder) — partial
 * data is treated as not configured so the page never shows a half-filled
 * account.
 */
export function resolveVipPaymentConfig(
  env: Partial<Env> | null | undefined,
  row: VipSettingsRow | null | undefined
): VipPaymentConfig {
  const pick = (envVal: string | undefined, dbVal: string | null | undefined): string =>
    clean(envVal) || clean(dbVal);

  const bankName = pick(env?.VIP_BANK_NAME, row?.bank_name);
  const bankAccount = pick(env?.VIP_BANK_ACCOUNT, row?.bank_account);
  const bankHolder = pick(env?.VIP_BANK_HOLDER, row?.bank_holder);
  const momoNumber = pick(env?.VIP_MOMO_NUMBER, row?.momo_number);
  const momoHolder = pick(env?.VIP_MOMO_HOLDER, row?.momo_holder);
  const transferNote = pick(env?.VIP_TRANSFER_NOTE, row?.transfer_note);
  const contactNote = pick(env?.VIP_CONTACT_NOTE, row?.contact_note);

  const envEnabled = clean(env?.VIP_ENABLED).toLowerCase();
  const enabled =
    envEnabled === '1' || envEnabled === 'true'
      ? true
      : envEnabled === '0' || envEnabled === 'false'
        ? false
        : Boolean(row?.enabled);

  const hasBank = Boolean(bankName && bankAccount && bankHolder);
  const hasMomo = Boolean(momoNumber && momoHolder);
  const anyEnv = Boolean(
    clean(env?.VIP_BANK_NAME) ||
      clean(env?.VIP_BANK_ACCOUNT) ||
      clean(env?.VIP_MOMO_NUMBER) ||
      envEnabled
  );

  return {
    enabled,
    // Only expose complete methods; never leak a partial account number.
    bankName: hasBank ? bankName : '',
    bankAccount: hasBank ? bankAccount : '',
    bankHolder: hasBank ? bankHolder : '',
    momoNumber: hasMomo ? momoNumber : '',
    momoHolder: hasMomo ? momoHolder : '',
    transferNote,
    contactNote,
    configured: enabled && (hasBank || hasMomo),
    hasBank,
    hasMomo,
    source: anyEnv ? 'env' : row ? 'db' : 'none',
  };
}

/** The "Độc quyền" badge may only ever appear on admin-marked originals. */
export function isExclusiveOriginal(
  story: Pick<StoryRow, 'work_type' | 'is_exclusive_original'> | null | undefined
): boolean {
  return Boolean(story && story.work_type === 'original' && Number(story.is_exclusive_original) === 1);
}

// Boolean flag only — never cache a Promise at module scope (cross-request
// Promise resolution bug fixed in 68e8c52).
let monetizationSchemaReady = false;

export async function ensureMonetizationSchema(db: D1Database): Promise<void> {
  if (monetizationSchemaReady) return;
  const sentinel = await schemaSentinelExists(db, ['vip_settings', 'idx_stories_original_exclusive']);
  if (sentinel === true) { monetizationSchemaReady = true; return; }
  if (sentinel === null) return;
  const cols = await db
    .prepare("PRAGMA table_info(stories)")
    .all<{ name: string }>()
    .catch(() => ({ results: [] as { name: string }[] }));
  const hasExclusive = (cols.results || []).some((c) => c.name === 'is_exclusive_original');
  if (!hasExclusive) {
    await db
      .prepare('ALTER TABLE stories ADD COLUMN is_exclusive_original INTEGER NOT NULL DEFAULT 0')
      .run()
      .catch(() => undefined);
  }
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS vip_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        enabled INTEGER NOT NULL DEFAULT 0,
        bank_name TEXT NOT NULL DEFAULT '',
        bank_account TEXT NOT NULL DEFAULT '',
        bank_holder TEXT NOT NULL DEFAULT '',
        momo_number TEXT NOT NULL DEFAULT '',
        momo_holder TEXT NOT NULL DEFAULT '',
        transfer_note TEXT NOT NULL DEFAULT '',
        contact_note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run()
    .catch(() => undefined);
  await db
    .prepare('INSERT OR IGNORE INTO vip_settings (id, enabled) VALUES (1, 0)')
    .run()
    .catch(() => undefined);
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_stories_original_exclusive
       ON stories (work_type, is_exclusive_original, is_published, last_chapter_at DESC)`
    )
    .run()
    .catch(() => undefined);
  monetizationSchemaReady = true;
}

export async function listOriginalStories(
  db: D1Database,
  opts: { limit?: number; page?: number; exclusiveOnly?: boolean; throwOnError?: boolean } = {}
): Promise<{ stories: StoryRow[]; total: number; page: number; totalPages: number }> {
  await ensureMonetizationSchema(db);
  const limit = Math.min(Math.max(opts.limit || 24, 1), 60);
  const page = Math.max(1, Math.floor(Number(opts.page) || 1));
  const offset = (page - 1) * limit;
  const exclusiveClause = opts.exclusiveOnly ? 'AND COALESCE(s.is_exclusive_original, 0) = 1' : '';
  // Same public-visibility rule as PUBLIC_STORY_WHERE_SQL in novel-service
  // (inlined to avoid a monetization -> novel import cycle): published,
  // moderation-visible, not soft-deleted, not scheduled into the future.
  const where =
    `s.is_published = 1 AND COALESCE(s.moderation_status, 'visible') = 'visible' ` +
    `AND s.deleted_at IS NULL ` +
    `AND (s.scheduled_publish_at IS NULL OR s.scheduled_publish_at <= datetime('now')) ` +
    `AND s.work_type = 'original' ${exclusiveClause}`;

  const [countRes, res] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM stories s WHERE ${where}`)
      .first<{ cnt: number }>()
      .catch((err) => {
        if (opts.throwOnError) throw err;
        return null;
      }),
    db
      .prepare(
        `SELECT s.*,
                COALESCE(p.name, u.display_name) AS author_name,
                u.username AS author_username,
                c.name AS category_name,
                c.slug AS category_slug,
                (SELECT COUNT(*) FROM reviews r WHERE r.story_id = s.id) AS review_count
         FROM stories s
         JOIN users u ON u.id = s.author_id
         LEFT JOIN pseuds p ON p.id = s.pseud_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE ${where}
         ORDER BY COALESCE(s.is_exclusive_original, 0) DESC, s.last_chapter_at DESC, s.views DESC
         LIMIT ? OFFSET ?`
      )
      .bind(limit, offset)
      .all<StoryRow>()
      .catch((err) => {
        if (opts.throwOnError) throw err;
        return { results: [] as StoryRow[] };
      }),
  ]);

  const total = Number(countRes?.cnt || 0);
  return {
    stories: res.results || [],
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getVipPaymentConfig(env: Env): Promise<VipPaymentConfig> {
  await ensureMonetizationSchema(env.DB);
  const row = await env.DB.prepare('SELECT * FROM vip_settings WHERE id = 1 LIMIT 1')
    .first<VipSettingsRow>()
    .catch(() => null);
  return resolveVipPaymentConfig(env, row);
}

export async function updateVipSettings(
  db: D1Database,
  input: {
    enabled: boolean;
    bankName: string;
    bankAccount: string;
    bankHolder: string;
    momoNumber: string;
    momoHolder: string;
    transferNote: string;
    contactNote: string;
  }
): Promise<void> {
  await ensureMonetizationSchema(db);
  await db
    .prepare(
      `INSERT INTO vip_settings (
         id, enabled, bank_name, bank_account, bank_holder,
         momo_number, momo_holder, transfer_note, contact_note, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         enabled = excluded.enabled,
         bank_name = excluded.bank_name,
         bank_account = excluded.bank_account,
         bank_holder = excluded.bank_holder,
         momo_number = excluded.momo_number,
         momo_holder = excluded.momo_holder,
         transfer_note = excluded.transfer_note,
         contact_note = excluded.contact_note,
         updated_at = datetime('now')`
    )
    .bind(
      input.enabled ? 1 : 0,
      clean(input.bankName, 80),
      clean(input.bankAccount, 40),
      clean(input.bankHolder, 80),
      clean(input.momoNumber, 20),
      clean(input.momoHolder, 80),
      clean(input.transferNote, 200),
      clean(input.contactNote, 300)
    )
    .run();
}

/**
 * Admin-only marking (enforced by the route). Turning the flag ON is refused
 * for translated/convert stories so an original-exclusive label can never be
 * attached to work the site does not hold rights to.
 */
export async function setStoryExclusiveOriginal(
  db: D1Database,
  storyId: string,
  exclusive: boolean
): Promise<{ ok: true; title: string } | { ok: false; error: string }> {
  await ensureMonetizationSchema(db);
  const story = await db
    .prepare('SELECT id, title, work_type FROM stories WHERE id = ? LIMIT 1')
    .bind(storyId)
    .first<{ id: string; title: string; work_type: string }>()
    .catch(() => null);
  if (!story) return { ok: false, error: 'Không tìm thấy truyện.' };
  if (exclusive && story.work_type !== 'original') {
    return {
      ok: false,
      error: 'Chỉ truyện sáng tác gốc (work_type = original) mới được gắn nhãn Độc quyền. Truyện dịch/convert không được gắn nhãn này.',
    };
  }
  await db
    .prepare("UPDATE stories SET is_exclusive_original = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(exclusive ? 1 : 0, storyId)
    .run();
  return { ok: true, title: story.title };
}
