import type { Env } from '../types';
import {
  ensureSepaySchema,
  fulfilPaidOrder,
  isPaidOrderFulfilled,
  retryFulfilPaidOrder,
  type VipOrderRow,
} from './sepay-service';

// ---------------------------------------------------------------------------
// payOS automatic payment (KienlongBank receiving account) — replaces the
// SePay/TPBank route. VIP/coin order + entitlement logic is unchanged; only
// the payment provider differs.
//
// Flow: logged-in reader picks a VIP plan / coin package -> we create a
// pending order -> server calls payOS POST /v2/payment-requests (signed with
// the channel Checksum Key) -> reader is redirected to the payOS checkout
// page and scans VietQR into KienlongBank -> payOS POSTs a signed webhook ->
// we verify HMAC-SHA256 over the alphabet-sorted `data` object, match
// orderCode + amount, then fulfil exactly once.
//
// Safety rules (per official payOS docs, payos.vn/docs/api):
//  - Keys live server-side only: env PAYOS_* wins, else payos_settings row
//    entered by the supreme admin in /admin. Never sent to the client,
//    never committed to git, masked when shown back.
//  - Order state changes ONLY on a signature-verified webhook. returnUrl /
//    cancelUrl are display-only and never mark an order paid.
//  - Dedup by transaction reference (paymentLinkId + reference) primary key
//    plus the pending->paid claim: a retried webhook can never grant twice.
//  - Wrong amount / unknown orderCode / expired order are logged `unmatched`
//    for admin reconciliation and never activate anything.
//  - The confirm-webhook test ping (sample payload from the docs) is
//    acknowledged with 200 and never recorded or fulfilled.
// ---------------------------------------------------------------------------

export const PAYOS_API_BASE = 'https://api-merchant.payos.vn';

export interface PayosConfig {
  clientId: string;
  apiKey: string;
  checksumKey: string;
  configured: boolean;
  source: 'env' | 'db' | 'none';
  webhookConfirmedAt: string | null;
}

export interface PayosStatus {
  configured: boolean;
  source: 'env' | 'db' | 'none';
  clientIdMasked: string;
  webhookConfirmedAt: string | null;
}

let payosSchemaReady = false;

export async function ensurePayosSchema(db: D1Database): Promise<void> {
  if (payosSchemaReady) return;
  await ensureSepaySchema(db);
  const statements = [
    `CREATE TABLE IF NOT EXISTS payos_settings (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       client_id TEXT NOT NULL DEFAULT '',
       api_key TEXT NOT NULL DEFAULT '',
       checksum_key TEXT NOT NULL DEFAULT '',
       webhook_confirmed_at TEXT,
       updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    "INSERT OR IGNORE INTO payos_settings (id) VALUES (1)",
    `CREATE TABLE IF NOT EXISTS payos_transactions (
       tx_key TEXT PRIMARY KEY,
       order_code INTEGER NOT NULL DEFAULT 0,
       payment_link_id TEXT NOT NULL DEFAULT '',
       reference TEXT NOT NULL DEFAULT '',
       description TEXT NOT NULL DEFAULT '',
       amount_vnd INTEGER NOT NULL DEFAULT 0,
       status TEXT NOT NULL DEFAULT 'unmatched',
       reason TEXT NOT NULL DEFAULT '',
       order_id TEXT,
       transaction_datetime TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    'CREATE INDEX IF NOT EXISTS idx_payos_tx_status ON payos_transactions (status, created_at DESC)',
    'ALTER TABLE vip_orders ADD COLUMN payos_order_code INTEGER',
    'ALTER TABLE vip_orders ADD COLUMN payos_payment_link_id TEXT',
    'ALTER TABLE vip_orders ADD COLUMN payos_checkout_url TEXT',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_vip_orders_payos_code ON vip_orders (payos_order_code)',
  ];
  for (const sql of statements) await db.prepare(sql).run().catch(() => undefined);
  payosSchemaReady = true;
}

const maskTail = (v: string): string => (v ? `••••${v.slice(-4)}` : '');

export async function getPayosConfig(env: Env): Promise<PayosConfig> {
  const envClient = String(env.PAYOS_CLIENT_ID || '').trim();
  const envApi = String(env.PAYOS_API_KEY || '').trim();
  const envChecksum = String(env.PAYOS_CHECKSUM_KEY || '').trim();
  await ensurePayosSchema(env.DB);
  const row = await env.DB.prepare(
    'SELECT client_id, api_key, checksum_key, webhook_confirmed_at FROM payos_settings WHERE id = 1'
  )
    .first<{ client_id: string; api_key: string; checksum_key: string; webhook_confirmed_at: string | null }>()
    .catch(() => null);
  if (envClient && envApi && envChecksum) {
    return {
      clientId: envClient,
      apiKey: envApi,
      checksumKey: envChecksum,
      configured: true,
      source: 'env',
      webhookConfirmedAt: row?.webhook_confirmed_at ?? null,
    };
  }
  const clientId = String(row?.client_id || '').trim();
  const apiKey = String(row?.api_key || '').trim();
  const checksumKey = String(row?.checksum_key || '').trim();
  const configured = Boolean(clientId && apiKey && checksumKey);
  return {
    clientId,
    apiKey,
    checksumKey,
    configured,
    source: configured ? 'db' : 'none',
    webhookConfirmedAt: row?.webhook_confirmed_at ?? null,
  };
}

export async function getPayosStatus(env: Env): Promise<PayosStatus> {
  const cfg = await getPayosConfig(env);
  return {
    configured: cfg.configured,
    source: cfg.source,
    clientIdMasked: maskTail(cfg.clientId),
    webhookConfirmedAt: cfg.webhookConfirmedAt,
  };
}

/** Save channel keys from /admin. Blank fields keep the stored value. */
export async function savePayosConfig(
  db: D1Database,
  input: { clientId?: string; apiKey?: string; checksumKey?: string }
): Promise<{ ok: true; configured: boolean } | { ok: false; error: string }> {
  await ensurePayosSchema(db);
  const row = await db
    .prepare('SELECT client_id, api_key, checksum_key FROM payos_settings WHERE id = 1')
    .first<{ client_id: string; api_key: string; checksum_key: string }>()
    .catch(() => null);
  const next = {
    clientId: String(input.clientId || '').trim() || String(row?.client_id || ''),
    apiKey: String(input.apiKey || '').trim() || String(row?.api_key || ''),
    checksumKey: String(input.checksumKey || '').trim() || String(row?.checksum_key || ''),
  };
  for (const [label, value] of [
    ['Client ID', next.clientId],
    ['API Key', next.apiKey],
    ['Checksum Key', next.checksumKey],
  ] as const) {
    if (value && (value.length < 8 || value.length > 512 || /\s/.test(value))) {
      return { ok: false, error: `${label} không hợp lệ (kiểm tra lại khi dán, không chứa khoảng trắng).` };
    }
  }
  await db
    .prepare(
      `INSERT INTO payos_settings (id, client_id, api_key, checksum_key, updated_at)
       VALUES (1, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET client_id = excluded.client_id,
         api_key = excluded.api_key, checksum_key = excluded.checksum_key,
         updated_at = datetime('now')`
    )
    .bind(next.clientId, next.apiKey, next.checksumKey)
    .run();
  return { ok: true, configured: Boolean(next.clientId && next.apiKey && next.checksumKey) };
}

// --- Signature helpers (HMAC-SHA256, alphabet-sorted key=value) -----------

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function signatureValue(value: unknown): string {
  if (value === null || value === undefined || value === 'null' || value === 'undefined') return '';
  if (Array.isArray(value)) {
    return JSON.stringify(
      value.map((item) =>
        item && typeof item === 'object'
          ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
          : item
      )
    );
  }
  if (typeof value === 'object') {
    return JSON.stringify(
      Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
    );
  }
  return String(value);
}

/** Canonical string payOS signs: alphabet-sorted `key=value` joined by `&`. */
export function payosSignatureData(data: Record<string, unknown>): string {
  return Object.keys(data)
    .sort()
    .map((key) => `${key}=${signatureValue(data[key])}`)
    .join('&');
}

export async function signPayosObject(data: Record<string, unknown>, checksumKey: string): Promise<string> {
  return hmacSha256Hex(checksumKey, payosSignatureData(data));
}

export interface PayosWebhookData {
  orderCode?: number | string;
  amount?: number | string;
  description?: string;
  accountNumber?: string;
  reference?: string;
  transactionDateTime?: string;
  currency?: string;
  paymentLinkId?: string;
  code?: string;
  desc?: string;
  [key: string]: unknown;
}

/** Verify webhook envelope signature over its `data` object. */
export async function verifyPayosWebhook(
  payload: { data?: unknown; signature?: unknown } | null | undefined,
  checksumKey: string
): Promise<PayosWebhookData | null> {
  if (!checksumKey || !payload || typeof payload !== 'object') return null;
  const data = payload.data;
  const signature = String(payload.signature || '').trim().toLowerCase();
  if (!data || typeof data !== 'object' || Array.isArray(data) || !signature) return null;
  const expected = await signPayosObject(data as Record<string, unknown>, checksumKey);
  if (!timingSafeEqual(expected, signature)) return null;
  return data as PayosWebhookData;
}

/** Sample payload payOS sends when confirming a webhook URL (docs example). */
export function isPayosConfirmTestPing(data: PayosWebhookData | null | undefined): boolean {
  if (!data) return false;
  return (
    Number(data.orderCode) === 123 &&
    Number(data.amount) === 3000 &&
    String(data.reference || '') === 'TF230204212323' &&
    String(data.paymentLinkId || '') === '124c33293c43417ab7879e14c8d9eb18'
  );
}

// --- Create payment link ---------------------------------------------------

export type PayosFetch = (url: string, init: RequestInit) => Promise<Response>;

export function generatePayosOrderCode(now = Date.now(), random = Math.random()): number {
  // Seconds since epoch * 1000 + 3 random digits: unique enough per order,
  // stays a safe integer, and the DB unique index is the hard guarantee.
  return Math.floor(now / 1000) * 1000 + Math.floor(random * 1000);
}

export interface PayosLinkResult {
  checkoutUrl: string;
  paymentLinkId: string;
  orderCode: number;
}

export class PayosError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function payosApi(
  cfg: PayosConfig,
  path: string,
  body: Record<string, unknown>,
  fetchFn: PayosFetch
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchFn(`${PAYOS_API_BASE}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': cfg.clientId,
        'x-api-key': cfg.apiKey,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PayosError('network', 'Không kết nối được tới payOS, vui lòng thử lại sau ít phút.');
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json || String(json.code) !== '00') {
    const desc = String(json?.desc || '').slice(0, 200);
    throw new PayosError(
      `payos_${res.status}_${String(json?.code || 'error')}`,
      `payOS từ chối yêu cầu${desc ? `: ${desc}` : ''}. Vui lòng thử lại hoặc liên hệ admin.`
    );
  }
  return json;
}

const LINK_CLAIM_PREFIX = 'claim:';
const LINK_CLAIM_STALE_MS = 120_000;

function linkClaimMarker(): string {
  const rand = [...crypto.getRandomValues(new Uint8Array(6))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${LINK_CLAIM_PREFIX}${new Date().toISOString()}:${rand}`;
}

function isFreshLinkClaim(marker: string | null | undefined): boolean {
  if (!marker || !marker.startsWith(LINK_CLAIM_PREFIX)) return false;
  const claimedAt = Date.parse(marker.slice(LINK_CLAIM_PREFIX.length, LINK_CLAIM_PREFIX.length + 24));
  return Number.isFinite(claimedAt) && Date.now() - claimedAt < LINK_CLAIM_STALE_MS;
}

function reusableLink(order: VipOrderRow): PayosLinkResult | null {
  if (order.payos_checkout_url && order.payos_order_code && new Date(order.expires_at).getTime() > Date.now()) {
    return {
      checkoutUrl: order.payos_checkout_url,
      paymentLinkId: String(order.payos_payment_link_id || ''),
      orderCode: Number(order.payos_order_code),
    };
  }
  return null;
}

/**
 * Create (or reuse) the payOS checkout link for a pending order.
 * returnUrl/cancelUrl only drive the display page; fulfilment is webhook-only.
 *
 * Concurrency: the orderCode is claimed atomically on the order row BEFORE
 * calling payOS (payos_payment_link_id holds a timestamped claim marker
 * until the real link id lands). A parallel creator sees the fresh claim,
 * waits, and returns the winner's link instead of minting a second
 * orderCode whose checkout link would be orphaned (webhook lookup is by
 * the stored orderCode). A claim older than 2 minutes is stale (creator
 * crashed) and may be taken over.
 */
export async function createPayosPaymentLink(
  env: Env,
  order: VipOrderRow,
  origin: string,
  fetchFn: PayosFetch = fetch
): Promise<PayosLinkResult> {
  const cfg = await getPayosConfig(env);
  if (!cfg.configured) {
    throw new PayosError('not_configured', 'Thanh toán tự động qua payOS chưa được cấu hình, vui lòng dùng kênh thủ công hoặc liên hệ admin.');
  }
  await ensurePayosSchema(env.DB);
  const isCoin = order.order_type === 'coin';
  const returnUrl = `${origin}${isCoin ? '/xu' : '/vip'}?payos=return&orderId=${encodeURIComponent(order.id)}`;
  const cancelUrl = `${origin}${isCoin ? '/xu' : '/vip'}?payos=cancel&orderId=${encodeURIComponent(order.id)}`;
  const description = order.payment_code; // OMNI + 8 chars, unaccented

  const readFresh = async (): Promise<VipOrderRow | null> =>
    env.DB.prepare('SELECT * FROM vip_orders WHERE id = ? LIMIT 1')
      .bind(order.id)
      .first<VipOrderRow>()
      .catch(() => null);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const fresh = (await readFresh()) || order;
    const reuse = reusableLink(fresh);
    if (reuse) return reuse;
    if (fresh.status !== 'pending' || new Date(fresh.expires_at).getTime() <= Date.now()) {
      throw new PayosError('order_not_pending', 'Đơn không còn ở trạng thái chờ thanh toán.');
    }
    // Another creator holds a fresh claim: wait for its link to land.
    if (fresh.payos_order_code && !fresh.payos_checkout_url && isFreshLinkClaim(fresh.payos_payment_link_id)) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }

    const orderCode = generatePayosOrderCode();
    const marker = linkClaimMarker();
    const staleBefore = `${LINK_CLAIM_PREFIX}${new Date(Date.now() - LINK_CLAIM_STALE_MS).toISOString()}`;
    let claim: D1Result;
    try {
      claim = await env.DB.prepare(
        `UPDATE vip_orders SET payos_order_code = ?, payos_payment_link_id = ?, payos_checkout_url = NULL
         WHERE id = ? AND status = 'pending'
           AND (payos_order_code IS NULL
             OR (payos_checkout_url IS NULL
               AND (payos_payment_link_id IS NULL
                 OR payos_payment_link_id NOT LIKE 'claim:%'
                 OR payos_payment_link_id < ?)))`
      )
        .bind(orderCode, marker, order.id, staleBefore)
        .run();
    } catch (err) {
      // orderCode already taken by another order (unique index): mint fresh.
      const msg = err instanceof Error ? err.message : '';
      if (/unique|duplicate|constraint/i.test(msg)) {
        lastError = err;
        continue;
      }
      throw err;
    }
    if (!claim.meta || Number(claim.meta.changes || 0) === 0) {
      // Lost the claim race: loop to wait for / reuse the winner's link.
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }

    const releaseClaim = async (): Promise<void> => {
      await env.DB.prepare(
        `UPDATE vip_orders SET payos_order_code = NULL, payos_payment_link_id = NULL, payos_checkout_url = NULL
         WHERE id = ? AND payos_order_code = ? AND payos_payment_link_id = ?`
      )
        .bind(order.id, orderCode, marker)
        .run()
        .catch(() => undefined);
    };

    try {
      const signature = await signPayosObject(
        { amount: order.amount_vnd, cancelUrl, description, orderCode, returnUrl },
        cfg.checksumKey
      );
      const json = await payosApi(
        cfg,
        '/v2/payment-requests',
        {
          orderCode,
          amount: order.amount_vnd,
          description,
          items: [
            {
              name: isCoin ? 'Nap xu The Gioi Moi' : 'VIP The Gioi Moi',
              quantity: 1,
              price: order.amount_vnd,
            },
          ],
          cancelUrl,
          returnUrl,
          expiredAt: Math.floor(new Date(order.expires_at).getTime() / 1000),
          signature,
        },
        fetchFn
      );
      const data = (json.data || {}) as Record<string, unknown>;
      const checkoutUrl = String(data.checkoutUrl || '');
      const paymentLinkId = String(data.paymentLinkId || '');
      if (!checkoutUrl || Number(data.orderCode) !== orderCode || Number(data.amount) !== Number(order.amount_vnd)) {
        throw new PayosError('bad_response', 'payOS trả về dữ liệu không khớp đơn, vui lòng thử lại hoặc liên hệ admin.');
      }
      const saved = await env.DB.prepare(
        `UPDATE vip_orders SET payos_payment_link_id = ?, payos_checkout_url = ?
         WHERE id = ? AND status = 'pending' AND payos_order_code = ? AND payos_payment_link_id = ?`
      )
        .bind(paymentLinkId, checkoutUrl, order.id, orderCode, marker)
        .run();
      if (!saved.meta || Number(saved.meta.changes || 0) === 0) {
        // Claim was taken over as stale while payOS was answering; never
        // hand out this link (its orderCode is no longer stored). Return
        // the stored link if one landed, else ask the caller to retry.
        const current = await readFresh();
        const stored = current ? reusableLink(current) : null;
        if (stored) return stored;
        throw new PayosError('link_in_progress', 'Link thanh toán đang được tạo, vui lòng thử lại sau ít giây.');
      }
      return { checkoutUrl, paymentLinkId, orderCode };
    } catch (err) {
      lastError = err;
      await releaseClaim();
      // orderCode collision at payOS: mint a fresh code.
      const msg = err instanceof Error ? err.message : '';
      if (!/exist|trùng|duplicate|unique/i.test(msg)) throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new PayosError('link_in_progress', 'Link thanh toán đang được tạo, vui lòng thử lại sau ít giây.');
}

/** Register/refresh the webhook URL with payOS (admin-triggered). */
export async function confirmPayosWebhook(
  env: Env,
  webhookUrl: string,
  fetchFn: PayosFetch = fetch
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = await getPayosConfig(env);
  if (!cfg.configured) return { ok: false, error: 'Chưa cấu hình đủ Client ID / API Key / Checksum Key của payOS.' };
  try {
    await payosApi(cfg, '/confirm-webhook', { webhookUrl }, fetchFn);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'payOS không xác nhận được webhook URL.' };
  }
  await env.DB.prepare("UPDATE payos_settings SET webhook_confirmed_at = datetime('now'), updated_at = datetime('now') WHERE id = 1")
    .run()
    .catch(() => undefined);
  return { ok: true };
}

// --- Webhook processing ----------------------------------------------------

export type PayosMatchOutcome =
  | { kind: 'matched'; order: VipOrderRow }
  | { kind: 'unmatched'; reason: string; order?: VipOrderRow | null };

export function evaluatePayosMatch(
  data: PayosWebhookData,
  order: VipOrderRow | null,
  now: Date
): PayosMatchOutcome {
  if (String(data.code || '') !== '00') return { kind: 'unmatched', reason: 'not_success', order };
  if (!order) return { kind: 'unmatched', reason: 'unknown_order_code', order: null };
  if (order.status === 'paid') return { kind: 'unmatched', reason: 'order_already_paid', order };
  if (order.status === 'cancelled') return { kind: 'unmatched', reason: 'order_cancelled', order };
  if (order.status === 'expired' || new Date(order.expires_at).getTime() <= now.getTime()) {
    return { kind: 'unmatched', reason: 'order_expired', order };
  }
  if (Number(data.amount) !== Number(order.amount_vnd)) {
    return { kind: 'unmatched', reason: 'wrong_amount', order };
  }
  return { kind: 'matched', order };
}

export interface PayosProcessResult {
  status: 'matched' | 'unmatched' | 'duplicate';
  reason?: string;
  orderId?: string;
  vipUntil?: string;
  coinsCredited?: number;
}

interface PayosTxRow {
  tx_key: string;
  order_code: number;
  amount_vnd: number;
  status: string;
  reason: string;
  order_id: string | null;
}

async function getPayosTx(db: D1Database, txKey: string): Promise<PayosTxRow | null> {
  return db
    .prepare('SELECT * FROM payos_transactions WHERE tx_key = ? LIMIT 1')
    .bind(txKey)
    .first<PayosTxRow>()
    .catch(() => null);
}

async function getOrderById(db: D1Database, orderId: string): Promise<VipOrderRow | null> {
  return db
    .prepare('SELECT * FROM vip_orders WHERE id = ? LIMIT 1')
    .bind(orderId)
    .first<VipOrderRow>()
    .catch(() => null);
}

export async function processPayosWebhook(
  db: D1Database,
  data: PayosWebhookData,
  now = new Date()
): Promise<PayosProcessResult> {
  await ensurePayosSchema(db);
  const orderCode = Number(data.orderCode);
  const amount = Math.round(Number(data.amount) || 0);
  const reference = String(data.reference || '').slice(0, 120);
  const paymentLinkId = String(data.paymentLinkId || '').slice(0, 120);
  const txKey = `${paymentLinkId || 'nolink'}:${reference || `order-${orderCode}`}`;

  const insert = await db
    .prepare(
      `INSERT OR IGNORE INTO payos_transactions
         (tx_key, order_code, payment_link_id, reference, description, amount_vnd,
          status, reason, transaction_datetime)
       VALUES (?, ?, ?, ?, ?, ?, 'processing', '', ?)`
    )
    .bind(
      txKey,
      Number.isFinite(orderCode) ? orderCode : 0,
      paymentLinkId,
      reference,
      String(data.description || '').slice(0, 200),
      amount,
      String(data.transactionDateTime || '').slice(0, 40)
    )
    .run();
  if (!insert.meta || Number(insert.meta.changes || 0) === 0) {
    // Webhook retry. If the first attempt crashed after claiming the order
    // paid but before fulfilling, finish fulfilment now instead of dropping
    // the retry as a duplicate forever. A not_success transfer never does.
    const tx = await getPayosTx(db, txKey);
    if (!tx || tx.status === 'matched' || tx.status === 'manual_matched' || tx.reason === 'not_success') {
      return { status: 'duplicate' };
    }
    const linkedOrder = tx.order_id
      ? await getOrderById(db, tx.order_id)
      : Number.isFinite(orderCode)
        ? await db
            .prepare('SELECT * FROM vip_orders WHERE payos_order_code = ? LIMIT 1')
            .bind(orderCode)
            .first<VipOrderRow>()
            .catch(() => null)
        : null;
    if (
      linkedOrder &&
      linkedOrder.status === 'paid' &&
      String(data.code || '') === '00' &&
      Number(tx.amount_vnd) === Number(linkedOrder.amount_vnd)
    ) {
      if (await isPaidOrderFulfilled(db, linkedOrder)) return { status: 'duplicate' };
      const fulfilled = await retryFulfilPaidOrder(db, linkedOrder);
      await db
        .prepare("UPDATE payos_transactions SET status = 'matched', reason = '', order_id = ? WHERE tx_key = ? AND status NOT IN ('matched', 'manual_matched')")
        .bind(linkedOrder.id, txKey)
        .run();
      return { status: 'matched', orderId: linkedOrder.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
    }
    // First attempt crashed before claiming the order: resume matching,
    // claimed atomically so two retries cannot both resume.
    const resume = await db
      .prepare(
        `UPDATE payos_transactions SET status = 'processing', reason = ''
         WHERE tx_key = ? AND status = 'unmatched' AND reason IN ('processing', 'fulfil_failed')`
      )
      .bind(txKey)
      .run();
    if (!resume.meta || Number(resume.meta.changes || 0) === 0) {
      return { status: 'duplicate' };
    }
  }

  const order = Number.isFinite(orderCode)
    ? await db
        .prepare('SELECT * FROM vip_orders WHERE payos_order_code = ? LIMIT 1')
        .bind(orderCode)
        .first<VipOrderRow>()
        .catch(() => null)
    : null;

  const outcome = evaluatePayosMatch(data, order, now);
  if (outcome.kind === 'unmatched') {
    // A new transfer for an already-paid but unfulfilled order finishes the
    // fulfilment (success code and exact amount still required).
    if (
      outcome.reason === 'order_already_paid' &&
      outcome.order &&
      Number(data.amount) === Number(outcome.order.amount_vnd) &&
      !(await isPaidOrderFulfilled(db, outcome.order))
    ) {
      const fulfilled = await retryFulfilPaidOrder(db, outcome.order);
      await db
        .prepare("UPDATE payos_transactions SET status = 'matched', reason = '', order_id = ? WHERE tx_key = ?")
        .bind(outcome.order.id, txKey)
        .run();
      return { status: 'matched', orderId: outcome.order.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
    }
    if (outcome.order && outcome.reason === 'order_expired' && outcome.order.status === 'pending') {
      await db.prepare("UPDATE vip_orders SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(outcome.order.id).run().catch(() => undefined);
    }
    await db
      .prepare("UPDATE payos_transactions SET status = 'unmatched', reason = ?, order_id = ? WHERE tx_key = ? AND status = 'processing'")
      .bind(outcome.reason, outcome.order?.id ?? null, txKey)
      .run();
    return { status: 'unmatched', reason: outcome.reason, orderId: outcome.order?.id };
  }

  const matched = outcome.order;
  const claim = await db
    .prepare("UPDATE vip_orders SET status = 'paid', paid_at = ? WHERE id = ? AND status = 'pending'")
    .bind(now.toISOString(), matched.id)
    .run();
  if (!claim.meta || Number(claim.meta.changes || 0) === 0) {
    await db
      .prepare("UPDATE payos_transactions SET status = 'unmatched', reason = 'order_already_paid', order_id = ? WHERE tx_key = ? AND status = 'processing'")
      .bind(matched.id, txKey)
      .run();
    return { status: 'unmatched', reason: 'order_already_paid', orderId: matched.id };
  }
  try {
    const fulfilled = await fulfilPaidOrder(db, matched, now);
    await db
      .prepare("UPDATE payos_transactions SET status = 'matched', reason = '', order_id = ? WHERE tx_key = ?")
      .bind(matched.id, txKey)
      .run();
    return { status: 'matched', orderId: matched.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
  } catch (err) {
    // Order stays paid; mark the transfer retryable and rethrow so payOS
    // retries the webhook (or admin re-activates manually).
    await db
      .prepare("UPDATE payos_transactions SET status = 'unmatched', reason = 'fulfil_failed', order_id = ? WHERE tx_key = ?")
      .bind(matched.id, txKey)
      .run()
      .catch(() => undefined);
    throw err;
  }
}

/**
 * Admin fallback: attach an unmatched correct-amount payOS transfer to an
 * order. The transaction is claimed atomically BEFORE the order, so one
 * transfer can never activate two orders under concurrent admin clicks.
 * not_success / in-flight processing transfers are refused. Also the
 * recovery path for a paid-but-unfulfilled order: re-running with its
 * transfer finishes fulfilment idempotently.
 */
export async function manualActivateFromPayosTransaction(
  db: D1Database,
  txKey: string,
  orderId: string,
  now = new Date()
): Promise<{ ok: true; vipUntil?: string; coinsCredited?: number } | { ok: false; error: string }> {
  await ensurePayosSchema(db);
  const tx = await getPayosTx(db, txKey);
  if (!tx) return { ok: false, error: 'Không tìm thấy giao dịch payOS.' };
  if (tx.reason === 'not_success') {
    return { ok: false, error: 'Giao dịch payOS này không thành công nên không kích hoạt được.' };
  }
  const order = await getOrderById(db, orderId);
  if (!order) return { ok: false, error: 'Không tìm thấy đơn.' };
  if (Number(tx.amount_vnd) !== Number(order.amount_vnd)) {
    return { ok: false, error: 'Số tiền giao dịch không khớp giá của đơn.' };
  }

  const alreadyLinked = tx.order_id === order.id;
  if (tx.status === 'matched' || (tx.status === 'manual_matched' && !alreadyLinked)) {
    return { ok: false, error: 'Giao dịch này đã được dùng để kích hoạt.' };
  }

  const claimTx = async (): Promise<boolean> => {
    const claim = await db
      .prepare(
        `UPDATE payos_transactions SET status = 'manual_matched', reason = 'admin_manual', order_id = ?
         WHERE tx_key = ? AND status = 'unmatched' AND reason NOT IN ('not_success', 'processing')`
      )
      .bind(order.id, txKey)
      .run();
    return Number(claim.meta?.changes || 0) > 0;
  };

  if (order.status === 'paid') {
    if (await isPaidOrderFulfilled(db, order)) {
      return { ok: false, error: 'Đơn này đã thanh toán và đã kích hoạt đầy đủ.' };
    }
    // Paid but unfulfilled: claim the transfer if it is still free, then
    // finish fulfilment. A transfer already linked to this order (previous
    // attempt crashed mid-fulfil, incl. legacy reason='processing') may
    // simply retry; fulfilment is idempotent.
    if (tx.status === 'unmatched' && tx.reason !== 'processing') {
      if (!(await claimTx())) return { ok: false, error: 'Giao dịch vừa được dùng bởi lượt khác.' };
    } else if (!alreadyLinked) {
      return { ok: false, error: 'Giao dịch đang được xử lý, hãy thử lại sau ít phút.' };
    }
    const fulfilled = await retryFulfilPaidOrder(db, order);
    if (tx.status !== 'manual_matched') {
      await db
        .prepare("UPDATE payos_transactions SET status = 'manual_matched', reason = 'admin_manual', order_id = ? WHERE tx_key = ? AND status NOT IN ('matched', 'manual_matched')")
        .bind(order.id, txKey)
        .run()
        .catch(() => undefined);
    }
    return { ok: true, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
  }

  if (tx.status === 'processing' || tx.reason === 'processing') {
    return { ok: false, error: 'Giao dịch đang được xử lý tự động, hãy thử lại sau ít phút.' };
  }
  if (tx.status === 'manual_matched' && alreadyLinked) {
    // Previous manual attempt claimed the transfer but crashed before
    // claiming the order: resume below without re-claiming the transfer.
  } else if (!(await claimTx())) {
    return { ok: false, error: 'Giao dịch vừa được dùng bởi lượt khác.' };
  }

  const claim = await db
    .prepare("UPDATE vip_orders SET status = 'paid', paid_at = ? WHERE id = ? AND status IN ('pending', 'expired', 'cancelled')")
    .bind(now.toISOString(), order.id)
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
        `UPDATE payos_transactions SET status = 'unmatched', reason = 'order_already_paid', order_id = NULL
         WHERE tx_key = ? AND status = 'manual_matched' AND order_id = ?`
      )
      .bind(txKey, order.id)
      .run()
      .catch(() => undefined);
    return { ok: false, error: 'Đơn vừa được xử lý bởi lượt khác.' };
  }
  const fulfilled = await fulfilPaidOrder(db, order, now);
  return { ok: true, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
}

export interface PayosAdminData {
  orders: Array<VipOrderRow & { username?: string; email?: string }>;
  transactions: Array<Record<string, unknown>>;
  openOrders: Array<VipOrderRow & { username?: string }>;
}

export async function listPayosAdminData(db: D1Database): Promise<PayosAdminData> {
  await ensurePayosSchema(db);
  const [orders, transactions, openOrders] = await Promise.all([
    db
      .prepare(
        `SELECT o.*, u.username, u.email FROM vip_orders o
         LEFT JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 30`
      )
      .all<VipOrderRow & { username?: string; email?: string }>()
      .catch(() => ({ results: [] })),
    db
      .prepare('SELECT * FROM payos_transactions ORDER BY created_at DESC LIMIT 30')
      .all<Record<string, unknown>>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT o.*, u.username FROM vip_orders o LEFT JOIN users u ON u.id = o.user_id
         WHERE o.status IN ('pending', 'expired', 'cancelled') ORDER BY o.created_at DESC LIMIT 50`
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
