import type { Env } from '../types';
import { VIP_PLANS, type VipPlan } from './monetization-service';
import {
  creditCoins,
  ensureCoinSchema,
  recordVipPoolRevenue,
  vipBonusCoins,
  type CoinPackage,
} from './coin-service';
import { schemaSentinelExists } from './d1-resilience';

// ---------------------------------------------------------------------------
// SePay automatic VIP activation (TPBank receiving account).
//
// Flow: logged-in reader picks a plan on /vip -> we create a pending order
// with a unique payment code (OMNI + 8 unguessable chars) -> reader scans a
// dynamic VietQR (amount + memo = payment code) -> SePay POSTs a signed
// webhook when money lands -> we verify HMAC-SHA256, match code + amount +
// receiving account, grant 30 days of VIP entitlement.
//
// Safety rules:
//  - Webhook auth is HMAC-SHA256 over "{timestamp}.{rawBody}" with a
//    server-side secret (env SEPAY_WEBHOOK_SECRET wins, else a generated
//    secret in sepay_settings that only a super_admin can view/rotate in
//    /admin). Bad signature / stale timestamp -> 401, nothing recorded.
//  - SePay transaction id is the primary key: a retried webhook is a no-op,
//    VIP can never be granted twice for one transfer.
//  - Wrong amount / wrong account / expired order / unknown code are logged
//    as `unmatched` for admin reconciliation and never activate VIP.
//  - Entitlement only records plan + expiry for original-story perks; it
//    never locks translated/convert stories.
// ---------------------------------------------------------------------------

export const VIP_ORDER_TTL_HOURS = 24;
export const VIP_GRANT_DAYS = 30;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I/L/O/0/1 lookalikes

export function generatePaymentCode(randomBytes?: Uint8Array): string {
  const bytes = randomBytes ?? crypto.getRandomValues(new Uint8Array(8));
  let code = 'OMNI';
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

/** Extract an OMNI payment code from SePay `code`/`content`, case-insensitive. */
export function extractPaymentCode(...texts: Array<string | null | undefined>): string | null {
  for (const text of texts) {
    if (!text) continue;
    const match = String(text).toUpperCase().match(/OMNI[A-Z2-9]{8}/);
    if (match) return match[0];
  }
  return null;
}

/** New VIP expiry: extend from current expiry if still active, else from payment time. */
export function computeVipUntil(currentUntilIso: string | null | undefined, paidAt: Date, days = VIP_GRANT_DAYS): string {
  const current = currentUntilIso ? new Date(currentUntilIso) : null;
  const base = current && !Number.isNaN(current.getTime()) && current.getTime() > paidAt.getTime() ? current : paidAt;
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

const digitsOnly = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

export interface SepayPayload {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  subAccount?: string;
  code?: string | null;
  content?: string;
  transferType?: string;
  transferAmount?: number | string;
  referenceCode?: string;
}

export interface VipOrderRow {
  id: string;
  user_id: string;
  plan_id: string;
  amount_vnd: number;
  payment_code: string;
  status: string;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  order_type?: string; // 'vip' | 'coin'
  coin_package_id?: string | null;
  coins_amount?: number;
  payos_order_code?: number | null;
  payos_payment_link_id?: string | null;
  payos_checkout_url?: string | null;
}

export type SepayMatchOutcome =
  | { kind: 'matched'; order: VipOrderRow }
  | { kind: 'unmatched'; reason: string; order?: VipOrderRow | null };

/** Pure matching decision so it can be unit-tested without a database. */
export function evaluateSepayMatch(
  payload: SepayPayload,
  order: VipOrderRow | null,
  expectedAccount: string,
  now: Date
): SepayMatchOutcome {
  if (String(payload.transferType || '').toLowerCase() !== 'in') {
    return { kind: 'unmatched', reason: 'not_money_in', order };
  }
  const gateway = String(payload.gateway || '').replace(/[\s_-]/g, '').toLowerCase();
  if (gateway && !gateway.includes('tpbank') && !gateway.includes('tienphong')) {
    return { kind: 'unmatched', reason: 'wrong_gateway', order };
  }
  const payloadAccount = digitsOnly(payload.accountNumber);
  const expected = digitsOnly(expectedAccount);
  if (payloadAccount && expected && payloadAccount !== expected) {
    return { kind: 'unmatched', reason: 'wrong_account', order };
  }
  if (!order) return { kind: 'unmatched', reason: 'unknown_code', order: null };
  if (order.status === 'paid') return { kind: 'unmatched', reason: 'order_already_paid', order };
  if (order.status === 'expired' || new Date(order.expires_at).getTime() <= now.getTime()) {
    return { kind: 'unmatched', reason: 'order_expired', order };
  }
  if (Number(payload.transferAmount) !== Number(order.amount_vnd)) {
    return { kind: 'unmatched', reason: 'wrong_amount', order };
  }
  return { kind: 'matched', order };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Verify SePay HMAC-SHA256 webhook signature:
 * header X-SePay-Signature: sha256={hex hmac of "{timestamp}.{rawBody}"},
 * header X-SePay-Timestamp: unix seconds (reject >5 min drift, anti-replay).
 */
export async function verifySepaySignature(
  secret: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  rawBody: string,
  nowSeconds: number
): Promise<boolean> {
  if (!secret || !timestampHeader || !signatureHeader) return false;
  const timestamp = Number(timestampHeader);
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestampHeader}.${rawBody}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEqual(`sha256=${hex}`, signatureHeader.trim().toLowerCase());
}

// Boolean flag only — never cache a Promise at module scope.
let sepaySchemaReady = false;

export async function ensureSepaySchema(db: D1Database): Promise<void> {
  if (sepaySchemaReady) return;
  const sentinel = await schemaSentinelExists(db, ['vip_orders', 'vip_entitlements', 'sepay_settings']);
  if (sentinel === true) { sepaySchemaReady = true; return; }
  if (sentinel === null) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS vip_orders (
       id TEXT PRIMARY KEY, user_id TEXT NOT NULL, plan_id TEXT NOT NULL,
       amount_vnd INTEGER NOT NULL, payment_code TEXT NOT NULL UNIQUE,
       status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL,
       expires_at TEXT NOT NULL, paid_at TEXT, sepay_transaction_id INTEGER UNIQUE)`,
    'CREATE INDEX IF NOT EXISTS idx_vip_orders_user ON vip_orders (user_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_vip_orders_status ON vip_orders (status, created_at DESC)',
    `CREATE TABLE IF NOT EXISTS vip_entitlements (
       user_id TEXT PRIMARY KEY, plan_id TEXT NOT NULL,
       vip_until TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS sepay_transactions (
       sepay_id INTEGER PRIMARY KEY, gateway TEXT NOT NULL DEFAULT '',
       account_last4 TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '',
       payment_code TEXT, amount_vnd INTEGER NOT NULL DEFAULT 0,
       transfer_type TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'unmatched',
       reason TEXT NOT NULL DEFAULT '', order_id TEXT,
       transaction_date TEXT NOT NULL DEFAULT '', reference_code TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    'CREATE INDEX IF NOT EXISTS idx_sepay_tx_status ON sepay_transactions (status, created_at DESC)',
    `CREATE TABLE IF NOT EXISTS sepay_settings (
       id INTEGER PRIMARY KEY CHECK (id = 1), webhook_secret TEXT NOT NULL DEFAULT '',
       updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    "INSERT OR IGNORE INTO sepay_settings (id, webhook_secret) VALUES (1, '')",
  ];
  for (const sql of statements) await db.prepare(sql).run().catch(() => undefined);
  await ensureCoinSchema(db).catch(() => undefined);
  sepaySchemaReady = true;
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Webhook secret: env SEPAY_WEBHOOK_SECRET wins; otherwise a generated
 * secret persisted in sepay_settings so a super_admin can view it in /admin
 * and paste it into SePay (never sent through chat, never committed).
 */
export async function getSepayWebhookSecret(env: Env): Promise<string> {
  if (env.SEPAY_WEBHOOK_SECRET) return env.SEPAY_WEBHOOK_SECRET;
  await ensureSepaySchema(env.DB);
  const row = await env.DB.prepare('SELECT webhook_secret FROM sepay_settings WHERE id = 1')
    .first<{ webhook_secret: string }>()
    .catch(() => null);
  if (row?.webhook_secret) return row.webhook_secret;
  const secret = `omni_sepay_${randomHex(24)}`;
  await env.DB.prepare(
    `INSERT INTO sepay_settings (id, webhook_secret, updated_at) VALUES (1, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET webhook_secret = excluded.webhook_secret, updated_at = datetime('now')
     WHERE sepay_settings.webhook_secret = ''`
  )
    .bind(secret)
    .run()
    .catch(() => undefined);
  const after = await env.DB.prepare('SELECT webhook_secret FROM sepay_settings WHERE id = 1')
    .first<{ webhook_secret: string }>()
    .catch(() => null);
  return after?.webhook_secret || secret;
}

export async function rotateSepayWebhookSecret(env: Env): Promise<string> {
  await ensureSepaySchema(env.DB);
  const secret = `omni_sepay_${randomHex(24)}`;
  await env.DB.prepare(
    `INSERT INTO sepay_settings (id, webhook_secret, updated_at) VALUES (1, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET webhook_secret = excluded.webhook_secret, updated_at = datetime('now')`
  )
    .bind(secret)
    .run();
  return secret;
}

export interface VipEntitlement {
  planId: string;
  vipUntil: string;
  active: boolean;
}

export async function getVipEntitlement(db: D1Database, userId: string | null | undefined): Promise<VipEntitlement | null> {
  if (!userId) return null;
  await ensureSepaySchema(db);
  const row = await db
    .prepare('SELECT plan_id, vip_until FROM vip_entitlements WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ plan_id: string; vip_until: string }>()
    .catch(() => null);
  if (!row) return null;
  return { planId: row.plan_id, vipUntil: row.vip_until, active: new Date(row.vip_until).getTime() > Date.now() };
}

export async function createVipOrder(
  db: D1Database,
  userId: string,
  plan: VipPlan,
  now = new Date()
): Promise<VipOrderRow> {
  await ensureSepaySchema(db);
  // Reuse a still-valid pending order for the same plan so refreshes and
  // double-clicks do not mint endless codes.
  const existing = await db
    .prepare(
      `SELECT * FROM vip_orders WHERE user_id = ? AND plan_id = ? AND status = 'pending'
       AND expires_at > ? ORDER BY created_at DESC LIMIT 1`
    )
    .bind(userId, plan.id, now.toISOString())
    .first<VipOrderRow>()
    .catch(() => null);
  if (existing) return existing;

  for (let attempt = 0; attempt < 5; attempt++) {
    const order: VipOrderRow = {
      id: `vip_${randomHex(10)}`,
      user_id: userId,
      plan_id: plan.id,
      amount_vnd: plan.priceVnd,
      payment_code: generatePaymentCode(),
      status: 'pending',
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + VIP_ORDER_TTL_HOURS * 3600 * 1000).toISOString(),
      paid_at: null,
    };
    try {
      await db
        .prepare(
          `INSERT INTO vip_orders (id, user_id, plan_id, amount_vnd, payment_code, status, created_at, expires_at, order_type)
           VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 'vip')`
        )
        .bind(order.id, order.user_id, order.plan_id, order.amount_vnd, order.payment_code, order.created_at, order.expires_at)
        .run();
      return order;
    } catch {
      // payment_code collision — retry with a fresh code.
    }
  }
  throw new Error('Không tạo được mã đơn VIP, vui lòng thử lại.');
}

export async function createCoinOrder(
  db: D1Database,
  userId: string,
  pkg: CoinPackage,
  now = new Date()
): Promise<VipOrderRow> {
  await ensureSepaySchema(db);
  const existing = await db
    .prepare(
      `SELECT * FROM vip_orders WHERE user_id = ? AND order_type = 'coin' AND coin_package_id = ?
       AND status = 'pending' AND expires_at > ? ORDER BY created_at DESC LIMIT 1`
    )
    .bind(userId, pkg.id, now.toISOString())
    .first<VipOrderRow>()
    .catch(() => null);
  if (existing) return existing;

  for (let attempt = 0; attempt < 5; attempt++) {
    const order: VipOrderRow = {
      id: `coin_${randomHex(10)}`,
      user_id: userId,
      plan_id: pkg.id,
      amount_vnd: pkg.priceVnd,
      payment_code: generatePaymentCode(),
      status: 'pending',
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + VIP_ORDER_TTL_HOURS * 3600 * 1000).toISOString(),
      paid_at: null,
      order_type: 'coin',
      coin_package_id: pkg.id,
      coins_amount: pkg.coins + pkg.bonusCoins,
    };
    try {
      await db
        .prepare(
          `INSERT INTO vip_orders (id, user_id, plan_id, amount_vnd, payment_code, status, created_at, expires_at, order_type, coin_package_id, coins_amount)
           VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 'coin', ?, ?)`
        )
        .bind(order.id, order.user_id, order.plan_id, order.amount_vnd, order.payment_code, order.created_at, order.expires_at, pkg.id, order.coins_amount)
        .run();
      return order;
    } catch {
      // payment_code collision — retry with a fresh code.
    }
  }
  throw new Error('Không tạo được mã đơn nạp xu, vui lòng thử lại.');
}

export async function getVipOrderForUser(db: D1Database, orderId: string, userId: string): Promise<VipOrderRow | null> {
  await ensureSepaySchema(db);
  const order = await db
    .prepare('SELECT * FROM vip_orders WHERE id = ? AND user_id = ? LIMIT 1')
    .bind(orderId, userId)
    .first<VipOrderRow>()
    .catch(() => null);
  if (order && order.status === 'pending' && new Date(order.expires_at).getTime() <= Date.now()) {
    await db.prepare("UPDATE vip_orders SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(order.id).run().catch(() => undefined);
    order.status = 'expired';
  }
  return order;
}

const PLAN_RANK_SQL = (expr: string): string =>
  `(CASE ${expr} WHEN 'patron' THEN 3 WHEN 'supporter' THEN 2 WHEN 'reader' THEN 1 ELSE 0 END)`;

/**
 * Grant/extend VIP for one paid order, exactly once per order.
 *
 * Idempotency + atomicity: a zero-delta coin_ledger claim row
 * (ref vip_grant:{orderId}) and the entitlement upsert land in ONE
 * db.batch() transaction; the upsert only runs when this call inserted the
 * claim, so retrying fulfilment for the same order never extends twice.
 * The extension itself is computed in SQL from the stored vip_until
 * (MAX(vip_until, paidAt) + grant days), so two different orders fulfilled
 * concurrently stack their days instead of overwriting each other, and a
 * lower plan never downgrades plan_id while a higher plan is still active.
 */
async function grantVip(db: D1Database, order: VipOrderRow, paidAt: Date): Promise<string> {
  await ensureCoinSchema(db);
  const paidAtIso = paidAt.toISOString();
  const claimRef = `vip_grant:${order.id}`;
  const [current, markers] = await Promise.all([
    db
      .prepare('SELECT plan_id, vip_until, updated_at FROM vip_entitlements WHERE user_id = ? LIMIT 1')
      .bind(order.user_id)
      .first<{ plan_id: string; vip_until: string; updated_at: string }>()
      .catch(() => null),
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM coin_ledger WHERE ref = ?) AS claim_count,
           (SELECT COUNT(*) FROM coin_ledger WHERE ref = ?) AS bonus_count,
           (SELECT COUNT(*) FROM author_revenue_ledger WHERE ref = ?) AS pool_count,
           (SELECT COUNT(*) FROM coin_ledger WHERE user_id = ? AND reason = 'vip_grant') AS user_claims`
      )
      .bind(claimRef, `vip_bonus:${order.id}`, `vip_pool:${order.id}`, order.user_id)
      .first<{ claim_count: number; bonus_count: number; pool_count: number; user_claims: number }>()
      .catch(() => null),
  ]);
  const candidate = computeVipUntil(current?.vip_until, paidAt);
  if (Number(markers?.claim_count || 0) > 0) {
    // Already granted for this order (fulfilment retry): no second extension.
    return current?.vip_until || candidate;
  }
  // Legacy orders fulfilled before the vip_grant claim existed: bonus/pool
  // rows are written after the grant, so their presence proves the grant
  // already happened. The updated_at equality covers a crash between grant
  // and bonus on a user with no claims yet. Backfill the claim only.
  const legacyGranted = Boolean(
    current &&
      (Number(markers?.bonus_count || 0) > 0 ||
        Number(markers?.pool_count || 0) > 0 ||
        (current.updated_at === paidAtIso && Number(markers?.user_claims || 0) === 0))
  );
  const claimId = `coin_${randomHex(10)}`;
  const claimStmt = db
    .prepare(
      `INSERT OR IGNORE INTO coin_ledger (id, user_id, delta, balance_after, reason, ref, story_id, chapter_id)
       VALUES (?, ?, 0, 0, 'vip_grant', ?, NULL, NULL)`
    )
    .bind(claimId, order.user_id, claimRef);
  if (legacyGranted) {
    await claimStmt.run();
    return current?.vip_until || candidate;
  }
  await db.batch([
    claimStmt,
    db
      .prepare(
        `INSERT INTO vip_entitlements (user_id, plan_id, vip_until, updated_at)
         SELECT ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)
         ON CONFLICT(user_id) DO UPDATE SET
           plan_id = CASE
             WHEN vip_entitlements.vip_until > excluded.updated_at
              AND ${PLAN_RANK_SQL('vip_entitlements.plan_id')} > ${PLAN_RANK_SQL('excluded.plan_id')}
             THEN vip_entitlements.plan_id ELSE excluded.plan_id END,
           vip_until = strftime('%Y-%m-%dT%H:%M:%fZ',
             MAX(vip_entitlements.vip_until, excluded.updated_at), '+${VIP_GRANT_DAYS} days'),
           updated_at = excluded.updated_at`
      )
      .bind(order.user_id, order.plan_id, candidate, paidAtIso, claimId),
  ]);
  const after = await db
    .prepare('SELECT vip_until FROM vip_entitlements WHERE user_id = ? LIMIT 1')
    .bind(order.user_id)
    .first<{ vip_until: string }>()
    .catch(() => null);
  return after?.vip_until || candidate;
}

/**
 * Whether every side effect of a paid order is already recorded. Used to
 * make fulfilment safely retryable: a paid-but-unfulfilled order (crash or
 * DB error after the paid claim) can be fulfilled again because every step
 * is idempotent by ref.
 */
export async function isPaidOrderFulfilled(db: D1Database, order: VipOrderRow): Promise<boolean> {
  await ensureCoinSchema(db);
  const refs =
    order.order_type === 'coin'
      ? [`topup:${order.id}`]
      : [
          `vip_grant:${order.id}`,
          ...(vipBonusCoins(order.plan_id) > 0 ? [`vip_bonus:${order.id}`] : []),
        ];
  for (const ref of refs) {
    const row = await db
      .prepare('SELECT 1 AS ok FROM coin_ledger WHERE ref = ? LIMIT 1')
      .bind(ref)
      .first<{ ok: number }>()
      .catch(() => null);
    if (!row) {
      // Legacy VIP grant without a claim row: bonus/pool markers prove it.
      if (ref.startsWith('vip_grant:')) {
        const pool = await db
          .prepare('SELECT 1 AS ok FROM author_revenue_ledger WHERE ref = ? LIMIT 1')
          .bind(`vip_pool:${order.id}`)
          .first<{ ok: number }>()
          .catch(() => null);
        const bonus = await db
          .prepare('SELECT 1 AS ok FROM coin_ledger WHERE ref = ? LIMIT 1')
          .bind(`vip_bonus:${order.id}`)
          .first<{ ok: number }>()
          .catch(() => null);
        if (pool || bonus) continue;
      }
      return false;
    }
  }
  if (order.order_type !== 'coin') {
    const pool = await db
      .prepare('SELECT 1 AS ok FROM author_revenue_ledger WHERE ref = ? LIMIT 1')
      .bind(`vip_pool:${order.id}`)
      .first<{ ok: number }>()
      .catch(() => null);
    if (!pool) return false;
  }
  return true;
}

/** Fulfil a paid order exactly once (refs make every side effect idempotent). */
export async function fulfilPaidOrder(
  db: D1Database,
  order: VipOrderRow,
  paidAt: Date
): Promise<{ vipUntil?: string; coinsCredited?: number }> {
  if (order.order_type === 'coin') {
    const coins = Number(order.coins_amount || 0);
    await creditCoins(db, {
      userId: order.user_id,
      amount: coins,
      reason: 'topup',
      ref: `topup:${order.id}`,
    });
    return { coinsCredited: coins };
  }
  const vipUntil = await grantVip(db, order, paidAt);
  const bonus = vipBonusCoins(order.plan_id);
  if (bonus > 0) {
    await creditCoins(db, {
      userId: order.user_id,
      amount: bonus,
      reason: 'vip_bonus',
      ref: `vip_bonus:${order.id}`,
    });
  }
  await recordVipPoolRevenue(db, { orderId: order.id, amountVnd: order.amount_vnd });
  return { vipUntil, coinsCredited: bonus };
}

export interface SepayProcessResult {
  status: 'matched' | 'unmatched' | 'duplicate';
  reason?: string;
  orderId?: string;
  vipUntil?: string;
  coinsCredited?: number;
}

interface SepayTxRow {
  sepay_id: number;
  amount_vnd: number;
  status: string;
  reason: string;
  order_id: string | null;
  transfer_type: string;
  payment_code: string | null;
}

async function getSepayTx(db: D1Database, sepayId: number): Promise<SepayTxRow | null> {
  return db
    .prepare('SELECT * FROM sepay_transactions WHERE sepay_id = ? LIMIT 1')
    .bind(sepayId)
    .first<SepayTxRow>()
    .catch(() => null);
}

async function getOrderById(db: D1Database, orderId: string): Promise<VipOrderRow | null> {
  return db
    .prepare('SELECT * FROM vip_orders WHERE id = ? LIMIT 1')
    .bind(orderId)
    .first<VipOrderRow>()
    .catch(() => null);
}

/**
 * Fulfil an order that is already marked paid but whose entitlement/ledger
 * side effects are missing (crash or DB error after the paid claim).
 * fulfilPaidOrder is idempotent by ref, so this is safe to run any number
 * of times; it uses the original paid_at so VIP days are not re-based.
 */
export async function retryFulfilPaidOrder(
  db: D1Database,
  order: VipOrderRow
): Promise<{ vipUntil?: string; coinsCredited?: number }> {
  const paidAt = order.paid_at ? new Date(order.paid_at) : new Date();
  return fulfilPaidOrder(db, order, Number.isNaN(paidAt.getTime()) ? new Date() : paidAt);
}

export async function processSepayWebhook(
  db: D1Database,
  payload: SepayPayload,
  expectedAccount: string,
  now = new Date()
): Promise<SepayProcessResult> {
  await ensureSepaySchema(db);
  const sepayId = Number(payload.id);
  const paymentCode = extractPaymentCode(payload.code, payload.content, payload.subAccount);
  const amount = Math.round(Number(payload.transferAmount) || 0);

  // Dedup first: inserting the transaction row claims this SePay id.
  const insert = await db
    .prepare(
      `INSERT OR IGNORE INTO sepay_transactions
         (sepay_id, gateway, account_last4, content, payment_code, amount_vnd,
          transfer_type, status, reason, transaction_date, reference_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', '', ?, ?)`
    )
    .bind(
      sepayId,
      String(payload.gateway || '').slice(0, 40),
      digitsOnly(payload.accountNumber).slice(-4),
      String(payload.content || '').slice(0, 300),
      paymentCode,
      amount,
      String(payload.transferType || '').slice(0, 10),
      String(payload.transactionDate || '').slice(0, 40),
      String(payload.referenceCode || '').slice(0, 80)
    )
    .run();
  if (!insert.meta || Number(insert.meta.changes || 0) === 0) {
    // Webhook retry. If the first attempt crashed after claiming the order
    // paid but before fulfilling, finish fulfilment now instead of dropping
    // the retry as a duplicate forever.
    const tx = await getSepayTx(db, sepayId);
    if (!tx || tx.status === 'matched' || tx.status === 'manual_matched') {
      return { status: 'duplicate' };
    }
    const linkedOrder = tx.order_id
      ? await getOrderById(db, tx.order_id)
      : paymentCode
        ? await db
            .prepare('SELECT * FROM vip_orders WHERE payment_code = ? LIMIT 1')
            .bind(paymentCode)
            .first<VipOrderRow>()
            .catch(() => null)
        : null;
    if (linkedOrder && linkedOrder.status === 'paid' && Number(tx.amount_vnd) === Number(linkedOrder.amount_vnd)) {
      if (await isPaidOrderFulfilled(db, linkedOrder)) return { status: 'duplicate' };
      const fulfilled = await retryFulfilPaidOrder(db, linkedOrder);
      await db
        .prepare("UPDATE sepay_transactions SET status = 'matched', reason = '', order_id = ? WHERE sepay_id = ? AND status NOT IN ('matched', 'manual_matched')")
        .bind(linkedOrder.id, sepayId)
        .run();
      return { status: 'matched', orderId: linkedOrder.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
    }
    // First attempt crashed before claiming the order: resume matching,
    // claimed atomically so two retries cannot both resume.
    const resume = await db
      .prepare(
        `UPDATE sepay_transactions SET status = 'processing', reason = ''
         WHERE sepay_id = ? AND status = 'unmatched' AND reason IN ('processing', 'fulfil_failed')`
      )
      .bind(sepayId)
      .run();
    if (!resume.meta || Number(resume.meta.changes || 0) === 0) {
      return { status: 'duplicate' };
    }
  }

  const order = paymentCode
    ? await db
        .prepare('SELECT * FROM vip_orders WHERE payment_code = ? LIMIT 1')
        .bind(paymentCode)
        .first<VipOrderRow>()
        .catch(() => null)
    : null;

  const outcome = evaluateSepayMatch(payload, order, expectedAccount, now);
  if (outcome.kind === 'unmatched') {
    // A new transfer for an already-paid but unfulfilled order finishes the
    // fulfilment (amount must still match exactly).
    if (
      outcome.reason === 'order_already_paid' &&
      outcome.order &&
      Number(payload.transferAmount) === Number(outcome.order.amount_vnd) &&
      !(await isPaidOrderFulfilled(db, outcome.order))
    ) {
      const fulfilled = await retryFulfilPaidOrder(db, outcome.order);
      await db
        .prepare("UPDATE sepay_transactions SET status = 'matched', reason = '', order_id = ? WHERE sepay_id = ?")
        .bind(outcome.order.id, sepayId)
        .run();
      return { status: 'matched', orderId: outcome.order.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
    }
    if (outcome.order && outcome.reason === 'order_expired' && outcome.order.status === 'pending') {
      await db.prepare("UPDATE vip_orders SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(outcome.order.id).run().catch(() => undefined);
    }
    await db
      .prepare("UPDATE sepay_transactions SET status = 'unmatched', reason = ?, order_id = ? WHERE sepay_id = ? AND status = 'processing'")
      .bind(outcome.reason, outcome.order?.id ?? null, sepayId)
      .run();
    return { status: 'unmatched', reason: outcome.reason, orderId: outcome.order?.id };
  }

  const matched = outcome.order;
  const paidAtIso = now.toISOString();
  const claim = await db
    .prepare(
      `UPDATE vip_orders SET status = 'paid', paid_at = ?, sepay_transaction_id = ?
       WHERE id = ? AND status = 'pending'`
    )
    .bind(paidAtIso, sepayId, matched.id)
    .run();
  if (!claim.meta || Number(claim.meta.changes || 0) === 0) {
    await db
      .prepare("UPDATE sepay_transactions SET status = 'unmatched', reason = 'order_already_paid', order_id = ? WHERE sepay_id = ? AND status = 'processing'")
      .bind(matched.id, sepayId)
      .run();
    return { status: 'unmatched', reason: 'order_already_paid', orderId: matched.id };
  }
  try {
    const fulfilled = await fulfilPaidOrder(db, matched, now);
    await db
      .prepare("UPDATE sepay_transactions SET status = 'matched', reason = '', order_id = ? WHERE sepay_id = ?")
      .bind(matched.id, sepayId)
      .run();
    return { status: 'matched', orderId: matched.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
  } catch (err) {
    // Order stays paid; mark the transfer retryable and rethrow so the
    // provider retries the webhook (or admin re-activates manually).
    await db
      .prepare("UPDATE sepay_transactions SET status = 'unmatched', reason = 'fulfil_failed', order_id = ? WHERE sepay_id = ?")
      .bind(matched.id, sepayId)
      .run()
      .catch(() => undefined);
    throw err;
  }
}

/**
 * Admin fallback: attach an unmatched (correct-amount) transfer to an order.
 * The transaction is claimed atomically BEFORE the order, so one transfer
 * can never activate two orders under concurrent admin clicks. Also the
 * recovery path for a paid-but-unfulfilled order: re-running with its
 * transfer finishes fulfilment idempotently.
 */
export async function manualActivateFromTransaction(
  db: D1Database,
  sepayId: number,
  orderId: string,
  now = new Date()
): Promise<{ ok: true; vipUntil?: string; coinsCredited?: number } | { ok: false; error: string }> {
  await ensureSepaySchema(db);
  const tx = await getSepayTx(db, sepayId);
  if (!tx) return { ok: false, error: 'Không tìm thấy giao dịch SePay.' };
  if (String(tx.transfer_type).toLowerCase() !== 'in') {
    return { ok: false, error: 'Chỉ giao dịch tiền vào mới kích hoạt được VIP.' };
  }
  const order = await getOrderById(db, orderId);
  if (!order) return { ok: false, error: 'Không tìm thấy đơn.' };
  if (Number(tx.amount_vnd) !== Number(order.amount_vnd)) {
    return { ok: false, error: 'Số tiền giao dịch không khớp giá gói của đơn.' };
  }

  const alreadyLinked = tx.order_id === order.id;
  if (tx.status === 'matched' || (tx.status === 'manual_matched' && !alreadyLinked)) {
    return { ok: false, error: 'Giao dịch này đã được dùng để kích hoạt VIP.' };
  }

  if (order.status === 'paid') {
    if (await isPaidOrderFulfilled(db, order)) {
      return { ok: false, error: 'Đơn này đã thanh toán và đã kích hoạt đầy đủ.' };
    }
    // Paid but unfulfilled: claim the transfer if it is still free, then
    // finish fulfilment. A transfer already linked to this order (previous
    // manual attempt that crashed mid-fulfil) may simply retry.
    if (tx.status === 'unmatched') {
      const claimTx = await db
        .prepare(
          `UPDATE sepay_transactions SET status = 'manual_matched', reason = 'admin_manual', order_id = ?
           WHERE sepay_id = ? AND status = 'unmatched' AND LOWER(transfer_type) = 'in'`
        )
        .bind(order.id, sepayId)
        .run();
      if (!claimTx.meta || Number(claimTx.meta.changes || 0) === 0) {
        return { ok: false, error: 'Giao dịch vừa được dùng bởi lượt khác.' };
      }
    } else if (!(tx.status === 'manual_matched' && alreadyLinked)) {
      return { ok: false, error: 'Giao dịch đang được xử lý, hãy thử lại sau ít phút.' };
    }
    const fulfilled = await retryFulfilPaidOrder(db, order);
    return { ok: true, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
  }

  if (tx.status === 'processing') {
    return { ok: false, error: 'Giao dịch đang được xử lý tự động, hãy thử lại sau ít phút.' };
  }
  if (tx.status === 'manual_matched' && alreadyLinked) {
    // Previous manual attempt claimed the transfer but crashed before
    // claiming the order: resume below without re-claiming the transfer.
  } else {
    const claimTx = await db
      .prepare(
        `UPDATE sepay_transactions SET status = 'manual_matched', reason = 'admin_manual', order_id = ?
         WHERE sepay_id = ? AND status = 'unmatched' AND LOWER(transfer_type) = 'in'`
      )
      .bind(order.id, sepayId)
      .run();
    if (!claimTx.meta || Number(claimTx.meta.changes || 0) === 0) {
      return { ok: false, error: 'Giao dịch vừa được dùng bởi lượt khác.' };
    }
  }

  const claim = await db
    .prepare(
      `UPDATE vip_orders SET status = 'paid', paid_at = ?, sepay_transaction_id = ?
       WHERE id = ? AND status IN ('pending', 'expired')`
    )
    .bind(now.toISOString(), sepayId, order.id)
    .run();
  if (!claim.meta || Number(claim.meta.changes || 0) === 0) {
    const fresh = await getOrderById(db, order.id);
    if (fresh && fresh.status === 'paid' && !(await isPaidOrderFulfilled(db, fresh))) {
      const fulfilled = await retryFulfilPaidOrder(db, fresh);
      return { ok: true, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
    }
    // Release the transfer claim so it can be attached elsewhere.
    await db
      .prepare(
        `UPDATE sepay_transactions SET status = 'unmatched', reason = 'order_already_paid', order_id = NULL
         WHERE sepay_id = ? AND status = 'manual_matched' AND order_id = ?`
      )
      .bind(sepayId, order.id)
      .run()
      .catch(() => undefined);
    return { ok: false, error: 'Đơn vừa được xử lý bởi lượt khác.' };
  }
  const fulfilled = await fulfilPaidOrder(db, order, now);
  return { ok: true, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
}

export interface SepayAdminData {
  orders: Array<VipOrderRow & { username?: string; email?: string }>;
  transactions: Array<Record<string, unknown>>;
  openOrders: Array<VipOrderRow & { username?: string }>;
}

export async function listSepayAdminData(db: D1Database): Promise<SepayAdminData> {
  await ensureSepaySchema(db);
  const [orders, transactions, openOrders] = await Promise.all([
    db
      .prepare(
        `SELECT o.*, u.username, u.email FROM vip_orders o
         LEFT JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 30`
      )
      .all<VipOrderRow & { username?: string; email?: string }>()
      .catch(() => ({ results: [] })),
    db
      .prepare('SELECT * FROM sepay_transactions ORDER BY created_at DESC, sepay_id DESC LIMIT 30')
      .all<Record<string, unknown>>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT o.*, u.username FROM vip_orders o LEFT JOIN users u ON u.id = o.user_id
         WHERE o.status IN ('pending', 'expired') ORDER BY o.created_at DESC LIMIT 50`
      )
      .all<VipOrderRow & { username?: string }>()
      .catch(() => ({ results: [] })),
  ]);
  return {
    orders: orders.results || [],
    transactions: transactions.results || [],
    openOrders: openOrders.results || [],
  };
}

export function planById(planId: string): VipPlan | null {
  return VIP_PLANS.find((p) => p.id === planId) || null;
}

/** Dynamic VietQR image URL (SePay vietqr.app) for one order. */
export function buildOrderQrUrl(bankAccount: string, amountVnd: number, paymentCode: string): string {
  const params = new URLSearchParams({
    acc: digitsOnly(bankAccount),
    bank: 'TPBank',
    amount: String(amountVnd),
    des: paymentCode,
    template: 'compact',
  });
  return `https://vietqr.app/img?${params.toString()}`;
}
