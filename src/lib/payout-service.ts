import { ensureCoinSchema, getCoinSettings, type CoinSettings } from './coin-service';

// ---------------------------------------------------------------------------
// Author payout management (chi trả tác giả).
//
// Money is NEVER moved by the system: admin transfers manually from the
// house bank/MoMo, then marks the payout item paid with the transaction
// reference. The ledger (author_revenue_ledger) is the source of truth:
//   pending  -> waiting, counts toward the payout threshold
//   in_batch -> claimed by an open payout batch (cannot be claimed twice)
//   paid     -> settled, locked forever (no edit/delete path)
//   pool     -> VIP pool share waiting for manual allocation
// VIP pool allocation creates a fresh 'pending' row for the author and is
// capped by (pool total - already allocated) via a conditional INSERT, so
// concurrent allocations cannot over-allocate the pool.
// Payout profile bank/MoMo details are private: only the author (masked)
// and admins in the payout screens / CSV export (audited) may see them.
// ---------------------------------------------------------------------------

export const PAYOUT_AGREEMENT_VERSION = '2026-12-30-v1';
export const DEFAULT_PAYOUT_MIN_VND = 100000;
export const DEFAULT_PAYOUT_DAY = 5;

export interface PayoutSettings extends CoinSettings {
  payout_min_vnd: number;
  payout_day: number;
}

export interface PayoutProfile {
  user_id: string;
  bank_name: string;
  bank_account: string;
  bank_holder: string;
  momo_phone: string;
  momo_holder: string;
  agreement_version: string;
  agreement_accepted_at: string | null;
  updated_at: string;
}

export interface PayoutProfileInput {
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  momoPhone: string;
  momoHolder: string;
}

export type PayoutValidation =
  | { ok: true; profile: PayoutProfileInput }
  | { ok: false; error: string };

function digitsOnly(value: string): string {
  return String(value || '').replace(/[\s.\-]/g, '');
}

/** Basic format validation; at least one complete receiving channel. */
export function validatePayoutProfile(input: PayoutProfileInput): PayoutValidation {
  const bankName = String(input.bankName || '').trim().slice(0, 80);
  const bankAccount = digitsOnly(String(input.bankAccount || ''));
  const bankHolder = String(input.bankHolder || '').trim().slice(0, 80);
  const momoPhone = digitsOnly(String(input.momoPhone || ''));
  const momoHolder = String(input.momoHolder || '').trim().slice(0, 80);

  const hasBank = Boolean(bankName || bankAccount || bankHolder);
  const hasMomo = Boolean(momoPhone || momoHolder);
  if (!hasBank && !hasMomo) {
    return { ok: false, error: 'Hãy nhập ít nhất một kênh nhận tiền: tài khoản ngân hàng hoặc MoMo.' };
  }
  if (hasBank) {
    if (!bankName || !bankAccount || !bankHolder) {
      return { ok: false, error: 'Kênh ngân hàng cần đủ: tên ngân hàng, số tài khoản và tên chủ tài khoản.' };
    }
    if (!/^\d{6,20}$/.test(bankAccount)) {
      return { ok: false, error: 'Số tài khoản ngân hàng phải gồm 6–20 chữ số.' };
    }
    if (bankHolder.length < 2) return { ok: false, error: 'Tên chủ tài khoản quá ngắn.' };
  }
  if (hasMomo) {
    if (!/^0\d{9}$/.test(momoPhone)) {
      return { ok: false, error: 'Số MoMo phải là số di động Việt Nam 10 chữ số, bắt đầu bằng 0.' };
    }
  }
  return {
    ok: true,
    profile: {
      bankName: hasBank ? bankName : '',
      bankAccount: hasBank ? bankAccount : '',
      bankHolder: hasBank ? bankHolder : '',
      momoPhone: hasMomo ? momoPhone : '',
      momoHolder: hasMomo ? momoHolder : '',
    },
  };
}

export function hasReceivingChannel(profile: PayoutProfile | null | undefined): boolean {
  if (!profile) return false;
  const bank = Boolean(profile.bank_name && profile.bank_account && profile.bank_holder);
  const momo = Boolean(profile.momo_phone);
  return bank || momo;
}

export function hasAcceptedAgreement(profile: PayoutProfile | null | undefined): boolean {
  return Boolean(
    profile && profile.agreement_accepted_at && profile.agreement_version === PAYOUT_AGREEMENT_VERSION
  );
}

/** Mask all but the last 4 digits: "1234567890" -> "••••••7890". */
export function maskAccount(value: string | null | undefined): string {
  const v = String(value || '');
  if (!v) return '';
  if (v.length <= 4) return '••••';
  return '•'.repeat(Math.min(10, v.length - 4)) + v.slice(-4);
}

export interface EligibilityInput {
  pendingVnd: number;
  minVnd: number;
  profile: PayoutProfile | null;
}

export interface Eligibility {
  eligible: boolean;
  reasons: string[];
}

export function evaluatePayoutEligibility(input: EligibilityInput): Eligibility {
  const reasons: string[] = [];
  if (input.pendingVnd < input.minVnd) {
    reasons.push(
      `Chưa đủ ngưỡng chi ${input.minVnd.toLocaleString('vi-VN')}đ (đang chờ ${input.pendingVnd.toLocaleString('vi-VN')}đ, cộng dồn kỳ sau)`
    );
  }
  if (!hasReceivingChannel(input.profile)) reasons.push('Chưa có thông tin nhận tiền');
  if (!hasAcceptedAgreement(input.profile)) reasons.push('Chưa đồng ý thỏa thuận tác giả');
  return { eligible: reasons.length === 0, reasons };
}

/**
 * CSV cell escaping + spreadsheet formula-injection guard: a value whose
 * first non-whitespace character is =, +, - or @ (incl. leading tab/CR,
 * which Excel strips before evaluating) is prefixed with a single quote so
 * it renders as text, never as a formula.
 */
export function csvEscape(value: unknown): string {
  let s = String(value ?? '');
  if (/^[\s\uFEFF]*[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Account / MoMo cell forced to text (="0123...") so Excel keeps leading
 * zeros instead of coercing the number. Empty stays empty.
 */
export function csvTextCell(value: unknown): string {
  const s = String(value ?? '');
  if (!s) return '';
  return `"=""${s.replace(/"/g, '""')}"""`;
}

export interface PayoutCsvRow {
  authorName: string;
  username: string;
  channel: string;
  bankName: string;
  account: string;
  holder: string;
  amountVnd: number;
  transferNote: string;
  status: string;
}

export function buildPayoutCsv(rows: PayoutCsvRow[]): string {
  const header = [
    'Tác giả', 'Tài khoản', 'Kênh nhận', 'Ngân hàng', 'Số tài khoản / MoMo',
    'Tên chủ tài khoản', 'Số tiền (VND)', 'Nội dung chuyển khoản', 'Trạng thái',
  ];
  const lines = [header.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(
      [
        csvEscape(r.authorName),
        csvEscape(r.username),
        csvEscape(r.channel),
        csvEscape(r.bankName),
        csvTextCell(r.account),
        csvEscape(r.holder),
        csvEscape(r.amountVnd),
        csvEscape(r.transferNote),
        csvEscape(r.status),
      ].join(',')
    );
  }
  // BOM so Excel opens Vietnamese text correctly.
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function transferNoteForPeriod(periodLabel: string): string {
  const m = String(periodLabel || '').match(/(\d{1,2})\s*[/\-]\s*(\d{4})/);
  if (m) return `OmniNovel doanh thu thang ${m[1].padStart(2, '0')}/${m[2]}`;
  return `OmniNovel doanh thu ${String(periodLabel || '').trim()}`.trim();
}

// Boolean flag only — never cache a Promise at module scope.
let payoutSchemaReady = false;

export async function ensurePayoutSchema(db: D1Database): Promise<void> {
  if (payoutSchemaReady) return;
  await ensureCoinSchema(db);
  const statements = [
    `CREATE TABLE IF NOT EXISTS author_payout_profiles (
       user_id TEXT PRIMARY KEY,
       bank_name TEXT NOT NULL DEFAULT '',
       bank_account TEXT NOT NULL DEFAULT '',
       bank_holder TEXT NOT NULL DEFAULT '',
       momo_phone TEXT NOT NULL DEFAULT '',
       momo_holder TEXT NOT NULL DEFAULT '',
       agreement_version TEXT NOT NULL DEFAULT '',
       agreement_accepted_at TEXT,
       updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS payout_batches (
       id TEXT PRIMARY KEY,
       period_label TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT 'open',
       note TEXT NOT NULL DEFAULT '',
       created_by TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL DEFAULT (datetime('now')),
       completed_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS payout_items (
       id TEXT PRIMARY KEY,
       batch_id TEXT NOT NULL,
       author_id TEXT NOT NULL,
       amount_vnd INTEGER NOT NULL DEFAULT 0,
       status TEXT NOT NULL DEFAULT 'pending',
       method TEXT NOT NULL DEFAULT '',
       txn_ref TEXT NOT NULL DEFAULT '',
       paid_date TEXT,
       paid_at TEXT,
       note TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL DEFAULT (datetime('now')),
       UNIQUE (batch_id, author_id))`,
    'CREATE INDEX IF NOT EXISTS idx_payout_items_author ON payout_items (author_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_payout_items_batch ON payout_items (batch_id, status)',
    `CREATE TABLE IF NOT EXISTS payout_item_ledger (
       item_id TEXT NOT NULL,
       ledger_id TEXT NOT NULL,
       amount_vnd INTEGER NOT NULL DEFAULT 0,
       active INTEGER NOT NULL DEFAULT 1,
       PRIMARY KEY (item_id, ledger_id))`,
    // One ledger row can be actively claimed by at most one payout item.
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_item_ledger_active ON payout_item_ledger (ledger_id) WHERE active = 1',
    `CREATE TABLE IF NOT EXISTS vip_pool_allocations (
       id TEXT PRIMARY KEY,
       author_id TEXT NOT NULL,
       story_id TEXT,
       amount_vnd INTEGER NOT NULL,
       period_label TEXT NOT NULL DEFAULT '',
       note TEXT NOT NULL DEFAULT '',
       ledger_id TEXT NOT NULL UNIQUE,
       created_by TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    'CREATE INDEX IF NOT EXISTS idx_vip_pool_alloc_author ON vip_pool_allocations (author_id, created_at DESC)',
  ];
  for (const sql of statements) await db.prepare(sql).run().catch(() => undefined);
  // Payout config columns on coin_settings (migration 0034); tolerate
  // pre-migration DBs. Defaults only — never overwrites existing values,
  // and never touches default_price_coins.
  for (const col of [
    `ALTER TABLE coin_settings ADD COLUMN payout_min_vnd INTEGER NOT NULL DEFAULT ${DEFAULT_PAYOUT_MIN_VND}`,
    `ALTER TABLE coin_settings ADD COLUMN payout_day INTEGER NOT NULL DEFAULT ${DEFAULT_PAYOUT_DAY}`,
  ]) {
    await db.prepare(col).run().catch(() => undefined);
  }
  payoutSchemaReady = true;
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function getPayoutSettings(db: D1Database): Promise<PayoutSettings> {
  await ensurePayoutSchema(db);
  const base = await getCoinSettings(db);
  const row = await db
    .prepare('SELECT payout_min_vnd, payout_day FROM coin_settings WHERE id = 1')
    .first<{ payout_min_vnd: number; payout_day: number }>()
    .catch(() => null);
  return {
    ...base,
    payout_min_vnd: Number(row?.payout_min_vnd || DEFAULT_PAYOUT_MIN_VND),
    payout_day: Number(row?.payout_day || DEFAULT_PAYOUT_DAY),
  };
}

export async function updatePayoutSettings(
  db: D1Database,
  input: { payoutMinVnd: number; payoutDay: number }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const min = Math.round(Number(input.payoutMinVnd) || 0);
  const day = Math.round(Number(input.payoutDay) || 0);
  if (min < 1000 || min > 100000000) return { ok: false, error: 'Ngưỡng chi tối thiểu phải từ 1.000đ đến 100.000.000đ.' };
  if (day < 1 || day > 28) return { ok: false, error: 'Ngày chi hằng tháng phải từ 1 đến 28.' };
  await ensurePayoutSchema(db);
  await db
    .prepare("UPDATE coin_settings SET payout_min_vnd = ?, payout_day = ?, updated_at = datetime('now') WHERE id = 1")
    .bind(min, day)
    .run();
  return { ok: true };
}

export async function getPayoutProfile(db: D1Database, userId: string): Promise<PayoutProfile | null> {
  await ensurePayoutSchema(db);
  return db
    .prepare('SELECT * FROM author_payout_profiles WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<PayoutProfile>()
    .catch(() => null);
}

/**
 * Save the author's own receiving details. Blank bank_account / momo_phone
 * in the form means "keep the stored value" so the full number never has
 * to be rendered back into HTML.
 */
export async function savePayoutProfile(
  db: D1Database,
  userId: string,
  input: PayoutProfileInput & { clearBank?: boolean; clearMomo?: boolean }
): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensurePayoutSchema(db);
  const existing = await getPayoutProfile(db, userId);
  const merged: PayoutProfileInput = {
    bankName: input.clearBank ? '' : input.bankName || existing?.bank_name || '',
    bankAccount: input.clearBank ? '' : input.bankAccount || existing?.bank_account || '',
    bankHolder: input.clearBank ? '' : input.bankHolder || existing?.bank_holder || '',
    momoPhone: input.clearMomo ? '' : input.momoPhone || existing?.momo_phone || '',
    momoHolder: input.clearMomo ? '' : input.momoHolder || existing?.momo_holder || '',
  };
  const validated = validatePayoutProfile(merged);
  if (!validated.ok) return validated;
  const p = validated.profile;
  await db
    .prepare(
      `INSERT INTO author_payout_profiles
         (user_id, bank_name, bank_account, bank_holder, momo_phone, momo_holder, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         bank_name = excluded.bank_name, bank_account = excluded.bank_account,
         bank_holder = excluded.bank_holder, momo_phone = excluded.momo_phone,
         momo_holder = excluded.momo_holder, updated_at = datetime('now')`
    )
    .bind(userId, p.bankName, p.bankAccount, p.bankHolder, p.momoPhone, p.momoHolder)
    .run();
  return { ok: true };
}

export async function acceptPayoutAgreement(db: D1Database, userId: string): Promise<void> {
  await ensurePayoutSchema(db);
  await db
    .prepare(
      `INSERT INTO author_payout_profiles (user_id, agreement_version, agreement_accepted_at, updated_at)
       VALUES (?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         agreement_version = excluded.agreement_version,
         agreement_accepted_at = datetime('now'), updated_at = datetime('now')`
    )
    .bind(userId, PAYOUT_AGREEMENT_VERSION)
    .run();
}

export interface AuthorPendingRow {
  author_id: string;
  username: string;
  display_name: string;
  email: string;
  pending_vnd: number;
  pending_count: number;
}

/** Authors with unclaimed pending revenue, for the eligibility preview. */
export async function listAuthorsWithPending(db: D1Database): Promise<AuthorPendingRow[]> {
  await ensurePayoutSchema(db);
  const res = await db
    .prepare(
      `SELECT r.author_id, COALESCE(u.username, '') AS username,
              COALESCE(u.display_name, '') AS display_name, COALESCE(u.email, '') AS email,
              COALESCE(SUM(r.author_amount_vnd), 0) AS pending_vnd, COUNT(*) AS pending_count
       FROM author_revenue_ledger r
       LEFT JOIN users u ON u.id = r.author_id
       WHERE r.status = 'pending' AND r.author_id IS NOT NULL AND r.author_id <> ''
       GROUP BY r.author_id
       ORDER BY pending_vnd DESC`
    )
    .all<AuthorPendingRow>()
    .catch(() => ({ results: [] as AuthorPendingRow[] }));
  return res.results || [];
}

export interface EligibilityPreviewRow extends AuthorPendingRow {
  eligible: boolean;
  reasons: string[];
  hasChannel: boolean;
  hasAgreement: boolean;
}

export async function listPayoutEligibility(db: D1Database): Promise<{
  settings: PayoutSettings;
  rows: EligibilityPreviewRow[];
}> {
  const settings = await getPayoutSettings(db);
  const authors = await listAuthorsWithPending(db);
  const rows: EligibilityPreviewRow[] = [];
  for (const a of authors) {
    const profile = await getPayoutProfile(db, a.author_id);
    const ev = evaluatePayoutEligibility({
      pendingVnd: Number(a.pending_vnd || 0),
      minVnd: settings.payout_min_vnd,
      profile,
    });
    rows.push({
      ...a,
      eligible: ev.eligible,
      reasons: ev.reasons,
      hasChannel: hasReceivingChannel(profile),
      hasAgreement: hasAcceptedAgreement(profile),
    });
  }
  return { settings, rows };
}

export interface CreateBatchResult {
  ok: boolean;
  error?: string;
  batchId?: string;
  itemCount: number;
  totalVnd: number;
  skipped: Array<{ authorId: string; pendingVnd: number; reasons: string[] }>;
}

/**
 * Create a payout batch for a period: claim every eligible author's
 * pending ledger rows. Claiming is a conditional status flip
 * (pending -> in_batch) plus the partial unique index on
 * payout_item_ledger, so re-running batch creation never double-counts.
 */
export async function createPayoutBatch(
  db: D1Database,
  input: { periodLabel: string; createdBy: string; note?: string }
): Promise<CreateBatchResult> {
  await ensurePayoutSchema(db);
  const periodLabel = String(input.periodLabel || '').trim().slice(0, 40);
  if (!periodLabel) return { ok: false, error: 'Hãy nhập kỳ chi trả (ví dụ 12/2026).', itemCount: 0, totalVnd: 0, skipped: [] };

  const { rows } = await listPayoutEligibility(db);
  const eligible = rows.filter((r) => r.eligible);
  const skipped = rows
    .filter((r) => !r.eligible)
    .map((r) => ({ authorId: r.author_id, pendingVnd: Number(r.pending_vnd || 0), reasons: r.reasons }));
  if (eligible.length === 0) {
    return {
      ok: false,
      error: 'Chưa có tác giả nào đủ điều kiện chi trong kỳ này (đủ ngưỡng + thông tin nhận tiền + đã đồng ý thỏa thuận).',
      itemCount: 0,
      totalVnd: 0,
      skipped,
    };
  }

  const batchId = `payout_${randomHex(8)}`;
  await db
    .prepare('INSERT INTO payout_batches (id, period_label, status, note, created_by) VALUES (?, ?, ?, ?, ?)')
    .bind(batchId, periodLabel, 'open', String(input.note || '').slice(0, 500), input.createdBy)
    .run();

  let itemCount = 0;
  let totalVnd = 0;
  for (const author of eligible) {
    const itemId = `pitem_${randomHex(8)}`;
    await db
      .prepare('INSERT INTO payout_items (id, batch_id, author_id, amount_vnd, status) VALUES (?, ?, ?, 0, ?)')
      .bind(itemId, batchId, author.author_id, 'pending')
      .run();
    const ledgerRows = await db
      .prepare(
        "SELECT id, author_amount_vnd FROM author_revenue_ledger WHERE author_id = ? AND status = 'pending' ORDER BY created_at ASC, id ASC"
      )
      .bind(author.author_id)
      .all<{ id: string; author_amount_vnd: number }>()
      .catch(() => ({ results: [] as Array<{ id: string; author_amount_vnd: number }> }));
    let claimedVnd = 0;
    for (const row of ledgerRows.results || []) {
      const claim = await db
        .prepare("UPDATE author_revenue_ledger SET status = 'in_batch' WHERE id = ? AND status = 'pending'")
        .bind(row.id)
        .run()
        .catch(() => null);
      if (!claim?.meta || Number(claim.meta.changes || 0) === 0) continue; // claimed elsewhere
      const link = await db
        .prepare('INSERT OR IGNORE INTO payout_item_ledger (item_id, ledger_id, amount_vnd, active) VALUES (?, ?, ?, 1)')
        .bind(itemId, row.id, Number(row.author_amount_vnd || 0))
        .run()
        .catch(() => null);
      if (!link?.meta || Number(link.meta.changes || 0) === 0) {
        // Already actively claimed by another item: release our claim.
        await db
          .prepare("UPDATE author_revenue_ledger SET status = 'pending' WHERE id = ? AND status = 'in_batch'")
          .bind(row.id)
          .run()
          .catch(() => undefined);
        continue;
      }
      claimedVnd += Number(row.author_amount_vnd || 0);
    }
    if (claimedVnd <= 0) {
      await db.prepare('DELETE FROM payout_items WHERE id = ?').bind(itemId).run().catch(() => undefined);
      continue;
    }
    await db.prepare('UPDATE payout_items SET amount_vnd = ? WHERE id = ?').bind(claimedVnd, itemId).run();
    itemCount += 1;
    totalVnd += claimedVnd;
  }

  if (itemCount === 0) {
    await db.prepare('DELETE FROM payout_batches WHERE id = ?').bind(batchId).run().catch(() => undefined);
    return { ok: false, error: 'Không gom được khoản nào (có thể đã được gom vào đợt khác).', itemCount: 0, totalVnd: 0, skipped };
  }
  return { ok: true, batchId, itemCount, totalVnd, skipped };
}

export async function getVipPoolAvailable(db: D1Database): Promise<{ poolTotalVnd: number; allocatedVnd: number; availableVnd: number }> {
  await ensurePayoutSchema(db);
  const row = await db
    .prepare(
      `SELECT
         (SELECT COALESCE(SUM(author_amount_vnd), 0) FROM author_revenue_ledger WHERE source = 'vip_pool' AND status = 'pool') AS pool_total,
         (SELECT COALESCE(SUM(amount_vnd), 0) FROM vip_pool_allocations) AS allocated`
    )
    .first<{ pool_total: number; allocated: number }>()
    .catch(() => null);
  const poolTotalVnd = Number(row?.pool_total || 0);
  const allocatedVnd = Number(row?.allocated || 0);
  return { poolTotalVnd, allocatedVnd, availableVnd: Math.max(0, poolTotalVnd - allocatedVnd) };
}

/**
 * Manually allocate part of the VIP pool to an author.
 *
 * Atomicity: the allocation row and the author's pending revenue row land
 * in ONE db.batch() transaction (revenue insert conditional on this call's
 * allocation), so a crash can never consume pool without crediting the
 * author, or credit without consuming pool. The conditional INSERT
 * re-checks the remaining pool inside the transaction, so concurrent
 * allocations can never over-allocate.
 *
 * Double-submit guard: an identical allocation (same author/story/amount/
 * period/note/admin) within 2 minutes is refused as a probable double
 * click; a genuinely identical repeat must wait or change the note. When
 * the caller supplies an idempotencyKey, the allocation id is derived from
 * it and replaying the same key returns the original allocation instead.
 */
export async function allocateVipPool(
  db: D1Database,
  input: {
    authorId: string;
    storyId?: string | null;
    amountVnd: number;
    periodLabel: string;
    note?: string;
    createdBy: string;
    idempotencyKey?: string;
  }
): Promise<{ ok: true; allocationId: string; availableAfterVnd: number } | { ok: false; error: string }> {
  await ensurePayoutSchema(db);
  const amount = Math.round(Number(input.amountVnd) || 0);
  if (amount <= 0) return { ok: false, error: 'Số tiền phân bổ phải lớn hơn 0.' };
  if (!input.authorId) return { ok: false, error: 'Hãy chọn tác giả nhận phân bổ.' };
  const periodLabel = String(input.periodLabel || '').trim().slice(0, 40);
  const note = String(input.note || '').slice(0, 500);
  const idempotencyKey = String(input.idempotencyKey || '').trim();
  if (idempotencyKey && !/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey)) {
    return { ok: false, error: 'Khóa chống trùng phân bổ không hợp lệ.' };
  }
  const allocationId = idempotencyKey ? `vipalloc_${idempotencyKey}` : `vipalloc_${randomHex(8)}`;

  if (idempotencyKey) {
    const existing = await db
      .prepare('SELECT id, author_id, amount_vnd FROM vip_pool_allocations WHERE id = ? LIMIT 1')
      .bind(allocationId)
      .first<{ id: string; author_id: string; amount_vnd: number }>()
      .catch(() => null);
    if (existing) {
      if (existing.author_id !== input.authorId || Number(existing.amount_vnd) !== amount) {
        return { ok: false, error: 'Khóa chống trùng đã dùng cho một phân bổ khác.' };
      }
      const pool = await getVipPoolAvailable(db);
      return { ok: true, allocationId, availableAfterVnd: pool.availableVnd };
    }
  }

  const author = await db
    .prepare('SELECT id FROM users WHERE id = ? LIMIT 1')
    .bind(input.authorId)
    .first<{ id: string }>()
    .catch(() => null);
  if (!author) return { ok: false, error: 'Không tìm thấy tác giả.' };

  let storyId: string | null = null;
  if (input.storyId) {
    const story = await db
      .prepare('SELECT id, work_type, is_exclusive_original FROM stories WHERE id = ? LIMIT 1')
      .bind(input.storyId)
      .first<{ id: string; work_type: string; is_exclusive_original: number }>()
      .catch(() => null);
    if (!story) return { ok: false, error: 'Không tìm thấy truyện.' };
    if (!(story.work_type === 'original' && Number(story.is_exclusive_original) === 1)) {
      return { ok: false, error: 'Chỉ phân bổ quỹ VIP cho truyện sáng tác gốc độc quyền.' };
    }
    storyId = story.id;
  }

  const settings = await getPayoutSettings(db);
  const ledgerId = `rev_${randomHex(10)}`;
  let results: D1Result[];
  try {
    results = await db.batch([
      db
        .prepare(
          `INSERT INTO vip_pool_allocations (id, author_id, story_id, amount_vnd, period_label, note, ledger_id, created_by)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?
           WHERE (SELECT COALESCE(SUM(author_amount_vnd), 0) FROM author_revenue_ledger WHERE source = 'vip_pool' AND status = 'pool')
               - (SELECT COALESCE(SUM(amount_vnd), 0) FROM vip_pool_allocations) >= ?
             AND (? = 1 OR NOT EXISTS (
               SELECT 1 FROM vip_pool_allocations
               WHERE author_id = ? AND COALESCE(story_id, '') = COALESCE(?, '')
                 AND amount_vnd = ? AND period_label = ? AND note = ? AND created_by = ?
                 AND created_at >= datetime('now', '-2 minutes')))`
        )
        .bind(
          allocationId, input.authorId, storyId, amount, periodLabel, note, ledgerId, input.createdBy,
          amount, idempotencyKey ? 1 : 0,
          input.authorId, storyId, amount, periodLabel, note, input.createdBy
        ),
      db
        .prepare(
          `INSERT INTO author_revenue_ledger
             (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
           SELECT ?, ?, ?, 'vip_allocation', ?, ?, ?, ?, 'pending'
           WHERE EXISTS (SELECT 1 FROM vip_pool_allocations WHERE id = ?)`
        )
        .bind(ledgerId, input.authorId, storyId, amount, settings.vip_pool_share_percent, amount, `vip_alloc:${allocationId}`, allocationId),
    ]);
  } catch (err) {
    // Concurrent replay with the same idempotency key: the winner's row is
    // the result (our batch rolled back, nothing double-allocated).
    if (idempotencyKey) {
      const existing = await db
        .prepare('SELECT id, author_id, amount_vnd FROM vip_pool_allocations WHERE id = ? LIMIT 1')
        .bind(allocationId)
        .first<{ id: string; author_id: string; amount_vnd: number }>()
        .catch(() => null);
      if (existing && existing.author_id === input.authorId && Number(existing.amount_vnd) === amount) {
        const pool = await getVipPoolAvailable(db);
        return { ok: true, allocationId, availableAfterVnd: pool.availableVnd };
      }
    }
    throw err;
  }
  if (!results[0]?.meta || Number(results[0].meta.changes || 0) === 0) {
    if (!idempotencyKey) {
      const duplicate = await db
        .prepare(
          `SELECT 1 AS ok FROM vip_pool_allocations
           WHERE author_id = ? AND COALESCE(story_id, '') = COALESCE(?, '')
             AND amount_vnd = ? AND period_label = ? AND note = ? AND created_by = ?
             AND created_at >= datetime('now', '-2 minutes') LIMIT 1`
        )
        .bind(input.authorId, storyId, amount, periodLabel, note, input.createdBy)
        .first<{ ok: number }>()
        .catch(() => null);
      if (duplicate) {
        return {
          ok: false,
          error: 'Phân bổ giống hệt vừa được thực hiện trong 2 phút qua (có thể do bấm hai lần). Nếu muốn phân bổ thêm khoản giống hệt, hãy đợi 2 phút hoặc đổi ghi chú.',
        };
      }
    }
    const pool = await getVipPoolAvailable(db);
    return {
      ok: false,
      error: `Quỹ VIP chờ phân bổ chỉ còn ${pool.availableVnd.toLocaleString('vi-VN')}đ, không đủ để phân bổ ${amount.toLocaleString('vi-VN')}đ.`,
    };
  }
  const pool = await getVipPoolAvailable(db);
  return { ok: true, allocationId, availableAfterVnd: pool.availableVnd };
}

export interface PayoutBatchRow {
  id: string;
  period_label: string;
  status: string;
  note: string;
  created_by: string;
  created_at: string;
  completed_at: string | null;
  item_count: number;
  paid_count: number;
  total_vnd: number;
  paid_vnd: number;
}

export interface PayoutItemRow {
  id: string;
  batch_id: string;
  author_id: string;
  amount_vnd: number;
  status: string;
  method: string;
  txn_ref: string;
  paid_date: string | null;
  paid_at: string | null;
  note: string;
  created_at: string;
  username: string;
  display_name: string;
  email: string;
  period_label: string;
}

export async function listPayoutBatches(db: D1Database, limit = 20): Promise<PayoutBatchRow[]> {
  await ensurePayoutSchema(db);
  const res = await db
    .prepare(
      `SELECT b.*,
              COUNT(i.id) AS item_count,
              COALESCE(SUM(CASE WHEN i.status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_count,
              COALESCE(SUM(CASE WHEN i.status <> 'cancelled' THEN i.amount_vnd ELSE 0 END), 0) AS total_vnd,
              COALESCE(SUM(CASE WHEN i.status = 'paid' THEN i.amount_vnd ELSE 0 END), 0) AS paid_vnd
       FROM payout_batches b
       LEFT JOIN payout_items i ON i.batch_id = b.id
       GROUP BY b.id
       ORDER BY b.created_at DESC
       LIMIT ?`
    )
    .bind(Math.max(1, Math.min(100, limit)))
    .all<PayoutBatchRow>()
    .catch(() => ({ results: [] as PayoutBatchRow[] }));
  return res.results || [];
}

export async function listPayoutItems(db: D1Database, batchId: string): Promise<PayoutItemRow[]> {
  await ensurePayoutSchema(db);
  const res = await db
    .prepare(
      `SELECT i.*, COALESCE(u.username, '') AS username, COALESCE(u.display_name, '') AS display_name,
              COALESCE(u.email, '') AS email, b.period_label
       FROM payout_items i
       JOIN payout_batches b ON b.id = i.batch_id
       LEFT JOIN users u ON u.id = i.author_id
       WHERE i.batch_id = ?
       ORDER BY i.amount_vnd DESC`
    )
    .bind(batchId)
    .all<PayoutItemRow>()
    .catch(() => ({ results: [] as PayoutItemRow[] }));
  return res.results || [];
}

/**
 * Mark one payout item paid after the admin transferred money manually.
 * The item flip and the linked-ledger settlement land in ONE db.batch()
 * transaction; the flip requires the batch to still be 'open', so it can
 * never race a batch cancellation into a paid item inside a cancelled
 * batch (or vice versa). Double-marking is a no-op error; paid ledger rows
 * are locked from then on.
 */
export async function markPayoutItemPaid(
  db: D1Database,
  input: { itemId: string; method: string; txnRef: string; paidDate: string; note?: string }
): Promise<{ ok: true; amountVnd: number; batchCompleted: boolean } | { ok: false; error: string }> {
  await ensurePayoutSchema(db);
  const method = input.method === 'momo' ? 'momo' : input.method === 'bank' ? 'bank' : '';
  if (!method) return { ok: false, error: 'Hãy chọn phương thức chi: chuyển khoản ngân hàng hoặc MoMo.' };
  const txnRef = String(input.txnRef || '').trim().slice(0, 120);
  if (!txnRef) return { ok: false, error: 'Hãy nhập mã giao dịch / mã tham chiếu của lần chuyển tiền.' };
  // paid_date is the real transfer date on the payout record: it must be
  // a real calendar date and never in the future. Empty means today
  // (Vietnam time); a malformed/impossible/future value is rejected
  // instead of silently becoming today or a rolled-over date (31/02).
  const paidDateRaw = String(input.paidDate || '').trim();
  const todayVn = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let paidDate = todayVn;
  if (paidDateRaw) {
    const match = paidDateRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const check = match
      ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
      : null;
    if (
      !match || !check ||
      check.getUTCFullYear() !== Number(match[1]) ||
      check.getUTCMonth() !== Number(match[2]) - 1 ||
      check.getUTCDate() !== Number(match[3])
    ) {
      return { ok: false, error: 'Ngày chi không hợp lệ. Hãy chọn một ngày có thật (ví dụ 31/01/2026).' };
    }
    if (paidDateRaw > todayVn) {
      return { ok: false, error: 'Ngày chi không được ở tương lai. Hãy nhập ngày đã chuyển tiền thật.' };
    }
    paidDate = paidDateRaw;
  }

  const item = await db
    .prepare('SELECT id, batch_id, amount_vnd, status FROM payout_items WHERE id = ? LIMIT 1')
    .bind(input.itemId)
    .first<{ id: string; batch_id: string; amount_vnd: number; status: string }>()
    .catch(() => null);
  if (!item) return { ok: false, error: 'Không tìm thấy khoản chi.' };
  if (item.status === 'paid') return { ok: false, error: 'Khoản này đã được đánh dấu đã chi, không chi hai lần.' };
  if (item.status !== 'pending') return { ok: false, error: 'Khoản chi không còn ở trạng thái chờ chi.' };

  const results = await db.batch([
    db
      .prepare(
        `UPDATE payout_items SET status = 'paid', method = ?, txn_ref = ?, paid_date = ?,
           paid_at = datetime('now'), note = ?
         WHERE id = ? AND status = 'pending'
           AND EXISTS (SELECT 1 FROM payout_batches WHERE id = payout_items.batch_id AND status = 'open')`
      )
      .bind(method, txnRef, paidDate, String(input.note || '').slice(0, 500), input.itemId),
    db
      .prepare(
        `UPDATE author_revenue_ledger SET status = 'paid'
         WHERE status = 'in_batch'
           AND id IN (SELECT ledger_id FROM payout_item_ledger WHERE item_id = ? AND active = 1)
           AND EXISTS (SELECT 1 FROM payout_items WHERE id = ? AND status = 'paid' AND txn_ref = ?)`
      )
      .bind(input.itemId, input.itemId, txnRef),
  ]);
  if (!results[0]?.meta || Number(results[0].meta.changes || 0) === 0) {
    const fresh = await db
      .prepare(
        `SELECT i.status AS item_status, b.status AS batch_status
         FROM payout_items i JOIN payout_batches b ON b.id = i.batch_id WHERE i.id = ? LIMIT 1`
      )
      .bind(input.itemId)
      .first<{ item_status: string; batch_status: string }>()
      .catch(() => null);
    if (fresh && fresh.batch_status !== 'open') {
      return { ok: false, error: 'Đợt chi này đã hủy hoặc đã hoàn thành nên không đánh dấu đã chi được nữa.' };
    }
    return { ok: false, error: 'Khoản này vừa được xử lý ở nơi khác, hãy tải lại trang.' };
  }

  const remaining = await db
    .prepare("SELECT COUNT(*) AS cnt FROM payout_items WHERE batch_id = ? AND status = 'pending'")
    .bind(item.batch_id)
    .first<{ cnt: number }>()
    .catch(() => null);
  let batchCompleted = false;
  if (Number(remaining?.cnt || 0) === 0) {
    const done = await db
      .prepare("UPDATE payout_batches SET status = 'completed', completed_at = datetime('now') WHERE id = ? AND status = 'open'")
      .bind(item.batch_id)
      .run()
      .catch(() => null);
    batchCompleted = Number(done?.meta?.changes || 0) > 0;
    if (!batchCompleted) {
      const batch = await db
        .prepare('SELECT status FROM payout_batches WHERE id = ? LIMIT 1')
        .bind(item.batch_id)
        .first<{ status: string }>()
        .catch(() => null);
      batchCompleted = batch?.status === 'completed';
    }
  }
  return { ok: true, amountVnd: Number(item.amount_vnd || 0), batchCompleted };
}

/**
 * Cancel an unpaid batch: claimed ledger rows return to pending.
 *
 * The batch status is claimed atomically FIRST (open -> cancelled, only
 * when no item is paid). From that moment markPayoutItemPaid can no longer
 * flip any item (it requires an open batch), so cancel and mark-paid can
 * never both win. Releasing items is one db.batch(); if it fails, calling
 * cancel again on the cancelled batch resumes releasing the rest.
 */
export async function cancelPayoutBatch(
  db: D1Database,
  batchId: string
): Promise<{ ok: true; releasedVnd: number } | { ok: false; error: string }> {
  await ensurePayoutSchema(db);
  const claim = await db
    .prepare(
      `UPDATE payout_batches SET status = 'cancelled'
       WHERE id = ? AND status = 'open'
         AND NOT EXISTS (SELECT 1 FROM payout_items WHERE batch_id = ? AND status = 'paid')`
    )
    .bind(batchId, batchId)
    .run();
  if (!claim.meta || Number(claim.meta.changes || 0) === 0) {
    const batch = await db
      .prepare('SELECT id, status FROM payout_batches WHERE id = ? LIMIT 1')
      .bind(batchId)
      .first<{ id: string; status: string }>()
      .catch(() => null);
    if (!batch) return { ok: false, error: 'Không tìm thấy đợt chi.' };
    if (batch.status !== 'cancelled') {
      return { ok: false, error: 'Đợt chi đã có khoản đã chi nên không hủy được. Khoản đã chi được khóa cứng.' };
    }
    // Already cancelled: fall through to resume releasing any items a
    // crashed cancel left behind; error only when nothing is left.
    const left = await db
      .prepare("SELECT COUNT(*) AS cnt FROM payout_items WHERE batch_id = ? AND status = 'pending'")
      .bind(batchId)
      .first<{ cnt: number }>()
      .catch(() => null);
    if (Number(left?.cnt || 0) === 0) {
      return { ok: false, error: 'Đợt chi này đã hủy trước đó.' };
    }
  }
  const items = await listPayoutItems(db, batchId);
  const pendingItems = items.filter((item) => item.status === 'pending');
  const statements: D1PreparedStatement[] = [];
  let releasedVnd = 0;
  for (const item of pendingItems) {
    statements.push(
      db
        .prepare(
          `UPDATE author_revenue_ledger SET status = 'pending'
           WHERE status = 'in_batch' AND id IN (SELECT ledger_id FROM payout_item_ledger WHERE item_id = ? AND active = 1)`
        )
        .bind(item.id),
      db.prepare('UPDATE payout_item_ledger SET active = 0 WHERE item_id = ?').bind(item.id),
      db
        .prepare("UPDATE payout_items SET status = 'cancelled' WHERE id = ? AND status = 'pending'")
        .bind(item.id)
    );
    releasedVnd += Number(item.amount_vnd || 0);
  }
  if (statements.length > 0) await db.batch(statements);
  return { ok: true, releasedVnd };
}

export interface AuthorPayoutSummary {
  pendingVnd: number;
  inBatchVnd: number;
  paidVnd: number;
  meetsThreshold: boolean;
}

export async function getAuthorPayoutSummary(
  db: D1Database,
  authorId: string,
  minVnd: number
): Promise<AuthorPayoutSummary> {
  await ensurePayoutSchema(db);
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'pending' THEN author_amount_vnd ELSE 0 END), 0) AS pending_vnd,
         COALESCE(SUM(CASE WHEN status = 'in_batch' THEN author_amount_vnd ELSE 0 END), 0) AS in_batch_vnd,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN author_amount_vnd ELSE 0 END), 0) AS paid_vnd
       FROM author_revenue_ledger WHERE author_id = ?`
    )
    .bind(authorId)
    .first<{ pending_vnd: number; in_batch_vnd: number; paid_vnd: number }>()
    .catch(() => null);
  const pendingVnd = Number(row?.pending_vnd || 0);
  return {
    pendingVnd,
    inBatchVnd: Number(row?.in_batch_vnd || 0),
    paidVnd: Number(row?.paid_vnd || 0),
    meetsThreshold: pendingVnd >= minVnd,
  };
}

export async function listAuthorPayoutItems(db: D1Database, authorId: string, limit = 30): Promise<PayoutItemRow[]> {
  await ensurePayoutSchema(db);
  const res = await db
    .prepare(
      `SELECT i.*, '' AS username, '' AS display_name, '' AS email, b.period_label
       FROM payout_items i
       JOIN payout_batches b ON b.id = i.batch_id
       WHERE i.author_id = ?
       ORDER BY i.created_at DESC
       LIMIT ?`
    )
    .bind(authorId, Math.max(1, Math.min(100, limit)))
    .all<PayoutItemRow>()
    .catch(() => ({ results: [] as PayoutItemRow[] }));
  return res.results || [];
}

export async function listAuthorRevenueRows(db: D1Database, authorId: string, limit = 30): Promise<Array<Record<string, unknown>>> {
  await ensurePayoutSchema(db);
  const res = await db
    .prepare(
      `SELECT r.id, r.source, r.gross_vnd, r.share_percent, r.author_amount_vnd, r.status, r.created_at,
              s.title AS story_title
       FROM author_revenue_ledger r
       LEFT JOIN stories s ON s.id = r.story_id
       WHERE r.author_id = ?
       ORDER BY r.created_at DESC
       LIMIT ?`
    )
    .bind(authorId, Math.max(1, Math.min(100, limit)))
    .all<Record<string, unknown>>()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));
  return res.results || [];
}

/** Authors who own exclusive-original stories (VIP allocation targets). */
export async function listExclusiveOriginalAuthors(db: D1Database): Promise<Array<{ id: string; username: string; display_name: string }>> {
  await ensurePayoutSchema(db);
  const res = await db
    .prepare(
      `SELECT DISTINCT u.id, u.username, COALESCE(u.display_name, '') AS display_name
       FROM stories s JOIN users u ON u.id = s.author_id
       WHERE s.work_type = 'original' AND COALESCE(s.is_exclusive_original, 0) = 1
       ORDER BY u.username ASC LIMIT 100`
    )
    .all<{ id: string; username: string; display_name: string }>()
    .catch(() => ({ results: [] as Array<{ id: string; username: string; display_name: string }> }));
  return res.results || [];
}

export interface PayoutAdminData {
  settings: PayoutSettings;
  eligibility: EligibilityPreviewRow[];
  batches: PayoutBatchRow[];
  itemsByBatch: Record<string, PayoutItemRow[]>;
  profilesByAuthor: Record<string, PayoutProfile | null>;
  pool: { poolTotalVnd: number; allocatedVnd: number; availableVnd: number };
  exclusiveAuthors: Array<{ id: string; username: string; display_name: string }>;
  exclusiveStories: Array<{ id: string; title: string; author_id: string }>;
  recentAllocations: Array<Record<string, unknown>>;
}

export async function listPayoutAdminData(db: D1Database): Promise<PayoutAdminData> {
  await ensurePayoutSchema(db);
  const [{ settings, rows }, batches, pool, exclusiveAuthors] = await Promise.all([
    listPayoutEligibility(db),
    listPayoutBatches(db, 10),
    getVipPoolAvailable(db),
    listExclusiveOriginalAuthors(db),
  ]);
  const itemsByBatch: Record<string, PayoutItemRow[]> = {};
  const authorIds = new Set<string>(rows.map((r) => r.author_id));
  for (const batch of batches) {
    const items = await listPayoutItems(db, batch.id);
    itemsByBatch[batch.id] = items;
    for (const item of items) authorIds.add(item.author_id);
  }
  const profilesByAuthor: Record<string, PayoutProfile | null> = {};
  for (const authorId of authorIds) {
    profilesByAuthor[authorId] = await getPayoutProfile(db, authorId);
  }
  const storiesRes = await db
    .prepare(
      `SELECT id, title, author_id FROM stories
       WHERE work_type = 'original' AND COALESCE(is_exclusive_original, 0) = 1
       ORDER BY updated_at DESC LIMIT 50`
    )
    .all<{ id: string; title: string; author_id: string }>()
    .catch(() => ({ results: [] as Array<{ id: string; title: string; author_id: string }> }));
  const allocRes = await db
    .prepare(
      `SELECT a.*, COALESCE(u.username, '') AS author_username, s.title AS story_title
       FROM vip_pool_allocations a
       LEFT JOIN users u ON u.id = a.author_id
       LEFT JOIN stories s ON s.id = a.story_id
       ORDER BY a.created_at DESC LIMIT 20`
    )
    .all<Record<string, unknown>>()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));
  return {
    settings,
    eligibility: rows,
    batches,
    itemsByBatch,
    profilesByAuthor,
    pool,
    exclusiveAuthors,
    exclusiveStories: storiesRes.results || [],
    recentAllocations: allocRes.results || [],
  };
}

/** Full receiving details for one payout item (admin CSV / reveal only). */
export async function getPayoutItemWithProfile(
  db: D1Database,
  itemId: string
): Promise<{ item: PayoutItemRow; profile: PayoutProfile | null } | null> {
  await ensurePayoutSchema(db);
  const item = await db
    .prepare(
      `SELECT i.*, COALESCE(u.username, '') AS username, COALESCE(u.display_name, '') AS display_name,
              COALESCE(u.email, '') AS email, b.period_label
       FROM payout_items i
       JOIN payout_batches b ON b.id = i.batch_id
       LEFT JOIN users u ON u.id = i.author_id
       WHERE i.id = ? LIMIT 1`
    )
    .bind(itemId)
    .first<PayoutItemRow>()
    .catch(() => null);
  if (!item) return null;
  const profile = await getPayoutProfile(db, item.author_id);
  return { item, profile };
}
