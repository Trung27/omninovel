import type { Env } from '../types';
import { ensureSepaySchema, fulfilPaidOrder, type VipOrderRow } from './sepay-service';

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

/**
 * Create (or reuse) the payOS checkout link for a pending order.
 * returnUrl/cancelUrl only drive the display page; fulfilment is webhook-only.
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
  if (order.payos_checkout_url && order.payos_order_code && new Date(order.expires_at).getTime() > Date.now()) {
    return {
      checkoutUrl: order.payos_checkout_url,
      paymentLinkId: String(order.payos_payment_link_id || ''),
      orderCode: Number(order.payos_order_code),
    };
  }
  const isCoin = order.order_type === 'coin';
  const returnUrl = `${origin}${isCoin ? '/xu' : '/vip'}?payos=return&orderId=${encodeURIComponent(order.id)}`;
  const cancelUrl = `${origin}${isCoin ? '/xu' : '/vip'}?payos=cancel&orderId=${encodeURIComponent(order.id)}`;
  const description = order.payment_code; // OMNI + 8 chars, unaccented

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const orderCode = generatePayosOrderCode();
    const signature = await signPayosObject(
      { amount: order.amount_vnd, cancelUrl, description, orderCode, returnUrl },
      cfg.checksumKey
    );
    try {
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
        `UPDATE vip_orders SET payos_order_code = ?, payos_payment_link_id = ?, payos_checkout_url = ?
         WHERE id = ? AND status = 'pending'`
      )
        .bind(orderCode, paymentLinkId, checkoutUrl, order.id)
        .run();
      if (!saved.meta || Number(saved.meta.changes || 0) === 0) {
        throw new PayosError('order_not_pending', 'Đơn không còn ở trạng thái chờ thanh toán.');
      }
      return { checkoutUrl, paymentLinkId, orderCode };
    } catch (err) {
      lastError = err;
      // orderCode collision at payOS or in our DB: mint a fresh code.
      const msg = err instanceof Error ? err.message : '';
      if (!/exist|trùng|duplicate|unique/i.test(msg)) throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new PayosError('create_failed', 'Không tạo được link thanh toán payOS.');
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
       VALUES (?, ?, ?, ?, ?, ?, 'unmatched', 'processing', ?)`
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
    return { status: 'duplicate' };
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
    if (outcome.order && outcome.reason === 'order_expired' && outcome.order.status === 'pending') {
      await db.prepare("UPDATE vip_orders SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(outcome.order.id).run().catch(() => undefined);
    }
    await db
      .prepare("UPDATE payos_transactions SET status = 'unmatched', reason = ?, order_id = ? WHERE tx_key = ?")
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
      .prepare("UPDATE payos_transactions SET status = 'unmatched', reason = 'order_already_paid', order_id = ? WHERE tx_key = ?")
      .bind(matched.id, txKey)
      .run();
    return { status: 'unmatched', reason: 'order_already_paid', orderId: matched.id };
  }
  const fulfilled = await fulfilPaidOrder(db, matched, now);
  await db
    .prepare("UPDATE payos_transactions SET status = 'matched', reason = '', order_id = ? WHERE tx_key = ?")
    .bind(matched.id, txKey)
    .run();
  return { status: 'matched', orderId: matched.id, vipUntil: fulfilled.vipUntil, coinsCredited: fulfilled.coinsCredited };
}

/** Admin fallback: attach an unmatched correct-amount payOS transfer to an order. */
export async function manualActivateFromPayosTransaction(
  db: D1Database,
  txKey: string,
  orderId: string,
  now = new Date()
): Promise<{ ok: true; vipUntil?: string; coinsCredited?: number } | { ok: false; error: string }> {
  await ensurePayosSchema(db);
  const tx = await db
    .prepare('SELECT * FROM payos_transactions WHERE tx_key = ? LIMIT 1')
    .bind(txKey)
    .first<{ tx_key: string; amount_vnd: number; status: string }>()
    .catch(() => null);
  if (!tx) return { ok: false, error: 'Không tìm thấy giao dịch payOS.' };
  if (tx.status === 'matched' || tx.status === 'manual_matched') {
    return { ok: false, error: 'Giao dịch này đã được dùng để kích hoạt.' };
  }
  const order = await db
    .prepare('SELECT * FROM vip_orders WHERE id = ? LIMIT 1')
    .bind(orderId)
    .first<VipOrderRow>()
    .catch(() => null);
  if (!order) return { ok: false, error: 'Không tìm thấy đơn.' };
  if (order.status === 'paid') return { ok: false, error: 'Đơn này đã thanh toán.' };
  if (Number(tx.amount_vnd) !== Number(order.amount_vnd)) {
    return { ok: false, error: 'Số tiền giao dịch không khớp giá của đơn.' };
  }
  const claim = await db
    .prepare("UPDATE vip_orders SET status = 'paid', paid_at = ? WHERE id = ? AND status IN ('pending', 'expired', 'cancelled')")
    .bind(now.toISOString(), order.id)
    .run();
  if (!claim.meta || Number(claim.meta.changes || 0) === 0) {
    return { ok: false, error: 'Đơn vừa được xử lý bởi lượt khác.' };
  }
  const fulfilled = await fulfilPaidOrder(db, order, now);
  await db
    .prepare("UPDATE payos_transactions SET status = 'manual_matched', reason = 'admin_manual', order_id = ? WHERE tx_key = ?")
    .bind(order.id, txKey)
    .run();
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
