import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { bundle } from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const svc = await bundle('src/lib/payos-service.ts', 'omninovel-payos-');

const CHECKSUM = 'test-checksum-key';
const now = new Date('2026-12-30T00:00:00.000Z');
const order = {
  id: 'vip_test',
  user_id: 'u1',
  plan_id: 'reader',
  amount_vnd: 29000,
  payment_code: 'OMNIABCD2345',
  status: 'pending',
  created_at: now.toISOString(),
  expires_at: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
  paid_at: null,
  order_type: 'vip',
  payos_order_code: 1767225600123,
};
const webhookData = {
  orderCode: 1767225600123,
  amount: 29000,
  description: 'OMNIABCD2345',
  accountNumber: '12345678',
  reference: 'FT123456',
  transactionDateTime: '2026-12-30 07:00:00',
  currency: 'VND',
  paymentLinkId: 'link123',
  code: '00',
  desc: 'Thành công',
  counterAccountBankId: '',
  counterAccountBankName: '',
  counterAccountName: '',
  counterAccountNumber: '',
  virtualAccountName: '',
  virtualAccountNumber: '',
};

test('signature data is alphabet-sorted key=value, nulls become empty', () => {
  assert.equal(
    svc.payosSignatureData({ b: 2, a: 'x', c: null, d: undefined }),
    'a=x&b=2&c=&d='
  );
  assert.equal(
    svc.payosSignatureData({
      amount: 29000,
      cancelUrl: 'https://x/vip?payos=cancel',
      description: 'OMNIABCD2345',
      orderCode: 123,
      returnUrl: 'https://x/vip?payos=return',
    }),
    'amount=29000&cancelUrl=https://x/vip?payos=cancel&description=OMNIABCD2345&orderCode=123&returnUrl=https://x/vip?payos=return'
  );
});

test('webhook signature verifies, tampering and wrong key rejected', async () => {
  const signature = await svc.signPayosObject(webhookData, CHECKSUM);
  // Cross-check against an independent HMAC computation.
  const manual = createHmac('sha256', CHECKSUM)
    .update(svc.payosSignatureData(webhookData))
    .digest('hex');
  assert.equal(signature, manual);
  const payload = { code: '00', desc: 'success', success: true, data: webhookData, signature };
  assert.deepEqual(await svc.verifyPayosWebhook(payload, CHECKSUM), webhookData);
  assert.equal(await svc.verifyPayosWebhook({ ...payload, data: { ...webhookData, amount: 1000 } }, CHECKSUM), null);
  assert.equal(await svc.verifyPayosWebhook(payload, 'wrong-key'), null);
  assert.equal(await svc.verifyPayosWebhook({ data: webhookData }, CHECKSUM), null);
  assert.equal(await svc.verifyPayosWebhook(null, CHECKSUM), null);
});

test('confirm-webhook sample ping is recognised and never fulfilled', () => {
  assert.equal(
    svc.isPayosConfirmTestPing({
      orderCode: 123,
      amount: 3000,
      reference: 'TF230204212323',
      paymentLinkId: '124c33293c43417ab7879e14c8d9eb18',
    }),
    true
  );
  assert.equal(svc.isPayosConfirmTestPing(webhookData), false);
});

test('match evaluation: success+amount+pending only', () => {
  assert.equal(svc.evaluatePayosMatch(webhookData, order, now).kind, 'matched');
  assert.equal(svc.evaluatePayosMatch({ ...webhookData, amount: 1000 }, order, now).reason, 'wrong_amount');
  assert.equal(svc.evaluatePayosMatch({ ...webhookData, code: '01' }, order, now).reason, 'not_success');
  assert.equal(svc.evaluatePayosMatch(webhookData, null, now).reason, 'unknown_order_code');
  assert.equal(svc.evaluatePayosMatch(webhookData, { ...order, status: 'paid' }, now).reason, 'order_already_paid');
  assert.equal(svc.evaluatePayosMatch(webhookData, { ...order, status: 'cancelled' }, now).reason, 'order_cancelled');
  const later = new Date(now.getTime() + 25 * 3600 * 1000);
  assert.equal(svc.evaluatePayosMatch(webhookData, order, later).reason, 'order_expired');
});

// Minimal in-memory D1 double covering the statements the payOS flow runs.
function fakeDb() {
  const state = {
    order: { ...order },
    txKeys: new Set(),
    entitlement: null,
    ledgerRefs: new Set(),
    balance: 0,
    settings: { client_id: 'client-test-1234', api_key: 'api-test-1234', checksum_key: CHECKSUM, webhook_confirmed_at: null },
  };
  const prepare = (sql) => {
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async run() {
        if (sql.includes('INSERT OR IGNORE INTO payos_transactions')) {
          if (state.txKeys.has(args[0])) return { meta: { changes: 0 } };
          state.txKeys.add(args[0]);
          return { meta: { changes: 1 } };
        }
        if (sql.includes("UPDATE vip_orders SET status = 'paid'")) {
          if (state.order.status !== 'pending') return { meta: { changes: 0 } };
          state.order.status = 'paid';
          state.order.paid_at = args[0];
          return { meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE vip_orders SET payos_order_code = ?, payos_payment_link_id = ?, payos_checkout_url = NULL')) {
          // Atomic orderCode claim: lose if a fresh claim/link already exists.
          if (state.order.payos_order_code && !state.order.payos_checkout_url) return { meta: { changes: 0 } };
          state.order.payos_order_code = args[0];
          state.order.payos_payment_link_id = args[1];
          state.order.payos_checkout_url = null;
          return { meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE vip_orders SET payos_payment_link_id = ?, payos_checkout_url = ?')) {
          state.order.payos_payment_link_id = args[0];
          state.order.payos_checkout_url = args[1];
          return { meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE vip_orders SET payos_order_code = NULL')) {
          state.order.payos_order_code = null;
          state.order.payos_payment_link_id = null;
          state.order.payos_checkout_url = null;
          return { meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO vip_entitlements')) {
          state.entitlement = { plan_id: args[1], vip_until: args[2] };
          return { meta: { changes: 1 } };
        }
        if (sql.includes('INSERT OR IGNORE INTO coin_ledger')) {
          if (state.ledgerRefs.has(args[4])) return { meta: { changes: 0 } };
          state.ledgerRefs.add(args[4]);
          return { meta: { changes: 1 } };
        }
        if (sql.includes('INSERT INTO coin_wallets')) {
          state.balance += Number(args[1]);
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 1 } };
      },
      async first() {
        if (sql.includes('claim_count')) return { claim_count: 0, bonus_count: 0, pool_count: 0, user_claims: 0 };
        if (sql.includes('FROM payos_transactions')) return null;
        if (sql.includes('FROM vip_orders WHERE id')) return { ...state.order };
        if (sql.includes('FROM payos_settings')) return state.settings;
        if (sql.includes('FROM vip_orders WHERE payos_order_code')) {
          return Number(args[0]) === Number(state.order.payos_order_code) ? { ...state.order } : null;
        }
        if (sql.includes('FROM vip_entitlements')) return state.entitlement;
        if (sql.includes('FROM coin_wallets')) return { balance: state.balance };
        if (sql.includes('FROM coin_settings')) {
          return { author_share_percent: 60, vip_pool_share_percent: 50, default_price_coins: 3, early_access_days: 3, early_access_from: now.toISOString() };
        }
        return null;
      },
      async all() { return { results: [] }; },
    };
    return stmt;
  };
  const db = {
    prepare,
    async batch(stmts) {
      const results = [];
      for (const stmt of stmts) results.push(await stmt.run());
      return results;
    },
  };
  return { db, state };
}

test('webhook fulfilment happens exactly once; replay is a duplicate', async () => {
  const { db, state } = fakeDb();
  const first = await svc.processPayosWebhook(db, webhookData, now);
  assert.equal(first.status, 'matched');
  assert.equal(first.vipUntil, '2027-01-29T00:00:00.000Z');
  assert.equal(state.order.status, 'paid');
  const balanceAfterFirst = state.balance;
  assert.ok(balanceAfterFirst > 0); // VIP bonus coins credited once

  const replay = await svc.processPayosWebhook(db, webhookData, now);
  assert.equal(replay.status, 'duplicate');
  assert.equal(state.balance, balanceAfterFirst);
  assert.equal(state.entitlement.vip_until, '2027-01-29T00:00:00.000Z');
});

test('wrong-amount webhook is unmatched and grants nothing', async () => {
  const { db, state } = fakeDb();
  const res = await svc.processPayosWebhook(db, { ...webhookData, amount: 1000, reference: 'FT999' }, now);
  assert.equal(res.status, 'unmatched');
  assert.equal(res.reason, 'wrong_amount');
  assert.equal(state.order.status, 'pending');
  assert.equal(state.entitlement, null);
  assert.equal(state.balance, 0);
});

test('create payment link: signed request, checkout URL persisted, reuse', async () => {
  const { db, state } = fakeDb();
  state.order.payos_order_code = null;
  state.order.payos_checkout_url = null;
  // Link reuse checks expiry against the real clock; keep it in the future.
  state.order.expires_at = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const env = { DB: db };
  let seen = null;
  const fetchFn = async (url, init) => {
    seen = { url, init, body: JSON.parse(init.body) };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        code: '00',
        desc: 'success',
        data: {
          orderCode: seen.body.orderCode,
          amount: seen.body.amount,
          paymentLinkId: 'link-abc',
          checkoutUrl: 'https://pay.payos.vn/web/link-abc',
          status: 'PENDING',
        },
      }),
    };
  };
  const link = await svc.createPayosPaymentLink(env, { ...state.order }, 'https://staging.example', fetchFn);
  assert.equal(link.checkoutUrl, 'https://pay.payos.vn/web/link-abc');
  assert.equal(seen.url, 'https://api-merchant.payos.vn/v2/payment-requests');
  assert.equal(seen.init.headers['x-client-id'], 'client-test-1234');
  assert.equal(seen.init.headers['x-api-key'], 'api-test-1234');
  assert.equal(seen.body.amount, 29000);
  assert.equal(seen.body.description, 'OMNIABCD2345');
  assert.match(seen.body.returnUrl, /payos=return/);
  assert.match(seen.body.cancelUrl, /payos=cancel/);
  const expectedSig = await svc.signPayosObject(
    {
      amount: seen.body.amount,
      cancelUrl: seen.body.cancelUrl,
      description: seen.body.description,
      orderCode: seen.body.orderCode,
      returnUrl: seen.body.returnUrl,
    },
    CHECKSUM
  );
  assert.equal(seen.body.signature, expectedSig);
  assert.equal(state.order.payos_checkout_url, 'https://pay.payos.vn/web/link-abc');

  // Second call reuses the stored link without calling payOS again.
  let calls = 0;
  const again = await svc.createPayosPaymentLink(
    env,
    { ...state.order },
    'https://staging.example',
    async () => { calls++; throw new Error('should not be called'); }
  );
  assert.equal(again.checkoutUrl, 'https://pay.payos.vn/web/link-abc');
  assert.equal(calls, 0);
});

test('create payment link fails clearly when keys are not configured', async () => {
  const { db, state } = fakeDb();
  state.settings = { client_id: '', api_key: '', checksum_key: '', webhook_confirmed_at: null };
  await assert.rejects(
    () => svc.createPayosPaymentLink({ DB: db }, { ...order }, 'https://staging.example', async () => { throw new Error('no'); }),
    (err) => err.code === 'not_configured'
  );
});

test('confirm webhook posts to /confirm-webhook with channel headers', async () => {
  const { db } = fakeDb();
  let seen = null;
  const res = await svc.confirmPayosWebhook({ DB: db }, 'https://staging.example/api/payos/webhook', async (url, init) => {
    seen = { url, body: JSON.parse(init.body) };
    return { ok: true, status: 200, json: async () => ({ code: '00', desc: 'success', data: {} }) };
  });
  assert.equal(res.ok, true);
  assert.equal(seen.url, 'https://api-merchant.payos.vn/confirm-webhook');
  assert.equal(seen.body.webhookUrl, 'https://staging.example/api/payos/webhook');
});

test('wiring: payOS routes/admin guards present, SePay webhook removed', () => {
  const api = read('src/routes/api.ts');
  assert.match(api, /apiRoutes\.post\('\/payos\/webhook'/);
  assert.match(api, /verifyPayosWebhook/);
  assert.match(api, /isPayosConfirmTestPing/);
  assert.match(api, /apiRoutes\.post\('\/admin\/payos\/settings'/);
  assert.match(api, /apiRoutes\.post\('\/admin\/payos\/confirm-webhook'/);
  assert.doesNotMatch(api, /\/sepay\/webhook/);
  assert.doesNotMatch(api, /verifySepaySignature/);
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /payOS \(KienlongBank\)/);
  assert.doesNotMatch(pages, /SePay — kích hoạt/);
  const monetization = read('src/ui/monetization-pages.tsx');
  assert.match(monetization, /payOS \(KienlongBank\)/);
  assert.doesNotMatch(monetization, /TPBank/);
  const migration = read('migrations/0033_payos_kienlongbank.sql');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS payos_settings/);
  assert.match(migration, /tx_key TEXT PRIMARY KEY/);
  assert.match(migration, /idx_vip_orders_payos_code/);
});
