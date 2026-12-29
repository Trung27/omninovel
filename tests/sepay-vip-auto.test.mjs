import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { bundle } from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const svc = await bundle('src/lib/sepay-service.ts', 'omninovel-sepay-');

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
};
const payload = {
  id: 123,
  gateway: 'TPBank',
  accountNumber: '0123456789',
  code: 'OMNIABCD2345',
  content: 'OMNIABCD2345 chuyen tien',
  transferType: 'in',
  transferAmount: 29000,
};

test('payment code format and extraction from memo', () => {
  const code = svc.generatePaymentCode(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.match(code, /^OMNI[A-Z2-9]{8}$/);
  assert.equal(svc.extractPaymentCode(null, 'ck omniabcd2345 vip'), 'OMNIABCD2345');
  assert.equal(svc.extractPaymentCode('khong co ma'), null);
});

test('webhook match: correct code, amount, account, money-in', () => {
  const out = svc.evaluateSepayMatch(payload, order, '0123456789', now);
  assert.equal(out.kind, 'matched');
});

test('webhook mismatch: wrong amount / account / gateway / money-out / unknown code', () => {
  assert.equal(svc.evaluateSepayMatch({ ...payload, transferAmount: 1000 }, order, '0123456789', now).reason, 'wrong_amount');
  assert.equal(svc.evaluateSepayMatch({ ...payload, accountNumber: '999999' }, order, '0123456789', now).reason, 'wrong_account');
  assert.equal(svc.evaluateSepayMatch({ ...payload, gateway: 'Vietcombank' }, order, '0123456789', now).reason, 'wrong_gateway');
  assert.equal(svc.evaluateSepayMatch({ ...payload, transferType: 'out' }, order, '0123456789', now).reason, 'not_money_in');
  assert.equal(svc.evaluateSepayMatch(payload, null, '0123456789', now).reason, 'unknown_code');
});

test('expired or already-paid order never auto-activates', () => {
  const later = new Date(now.getTime() + 25 * 3600 * 1000);
  assert.equal(svc.evaluateSepayMatch(payload, order, '0123456789', later).reason, 'order_expired');
  assert.equal(
    svc.evaluateSepayMatch(payload, { ...order, status: 'expired' }, '0123456789', now).reason,
    'order_expired'
  );
  assert.equal(
    svc.evaluateSepayMatch(payload, { ...order, status: 'paid' }, '0123456789', now).reason,
    'order_already_paid'
  );
});

test('VIP expiry stacks 30 days from current expiry, else from payment time', () => {
  const paidAt = new Date('2026-12-30T00:00:00.000Z');
  assert.equal(svc.computeVipUntil(null, paidAt), '2027-01-29T00:00:00.000Z');
  assert.equal(svc.computeVipUntil('2027-01-15T00:00:00.000Z', paidAt), '2027-02-14T00:00:00.000Z');
  assert.equal(svc.computeVipUntil('2026-12-01T00:00:00.000Z', paidAt), '2027-01-29T00:00:00.000Z');
});

test('HMAC-SHA256 signature verification incl. stale timestamp and tampering', async () => {
  const secret = 'test-secret';
  const ts = '1767225600';
  const body = JSON.stringify(payload);
  const sig = 'sha256=' + createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  assert.equal(await svc.verifySepaySignature(secret, ts, sig, body, Number(ts)), true);
  assert.equal(await svc.verifySepaySignature(secret, ts, sig, body + ' ', Number(ts)), false);
  assert.equal(await svc.verifySepaySignature('wrong', ts, sig, body, Number(ts)), false);
  assert.equal(await svc.verifySepaySignature(secret, ts, sig, body, Number(ts) + 301), false);
  assert.equal(await svc.verifySepaySignature(secret, null, sig, body, Number(ts)), false);
});

test('dynamic QR URL carries TPBank, amount and payment code', () => {
  const url = svc.buildOrderQrUrl('0123 456 789', 49000, 'OMNIABCD2345');
  assert.ok(url.startsWith('https://vietqr.app/img?'));
  assert.ok(url.includes('acc=0123456789'));
  assert.ok(url.includes('bank=TPBank'));
  assert.ok(url.includes('amount=49000'));
  assert.ok(url.includes('des=OMNIABCD2345'));
});

test('dedup, auth and admin guards are wired in code', () => {
  const service = read('src/lib/sepay-service.ts');
  assert.match(service, /INSERT OR IGNORE INTO sepay_transactions/);
  assert.match(service, /status: 'duplicate'/);
  assert.match(service, /sepay_transaction_id = \?/);
  const api = read('src/routes/api.ts');
  assert.match(api, /apiRoutes\.post\('\/sepay\/webhook'/);
  assert.match(api, /verifySepaySignature/);
  assert.match(api, /\{ success: false, message: 'Unauthorized' \}, 401/);
  assert.match(api, /user\.role !== 'super_admin'/);
  const migration = read('migrations/0031_sepay_vip_auto.sql');
  assert.match(migration, /payment_code TEXT NOT NULL UNIQUE/);
  assert.match(migration, /sepay_id INTEGER PRIMARY KEY/);
});
