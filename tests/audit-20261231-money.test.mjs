// Audit 2026-12-31, Đợt D (money): regression tests for D1-D5, D8, D10-D12.
// Real SQLite behind a D1 adapter (db.batch = one transaction, like D1),
// statement-level interleaving for races, and failure injection for the
// crash-between-steps scenarios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { bundle } from './helpers.mjs';

const payos = await bundle('src/lib/payos-service.ts', 'omninovel-audit-payos-');
const sepay = await bundle('src/lib/sepay-service.ts', 'omninovel-audit-sepay-');
const coin = await bundle('src/lib/coin-service.ts', 'omninovel-audit-coin-');
const payout = await bundle('src/lib/payout-service.ts', 'omninovel-audit-payout-');

function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, email TEXT);
    CREATE TABLE stories (id TEXT PRIMARY KEY, title TEXT, author_id TEXT, work_type TEXT, is_exclusive_original INTEGER, updated_at TEXT);
  `);
  let failPredicate = null;
  const wrap = (sql, args = []) => ({
    bind: (...next) => wrap(sql, next),
    run: async () => {
      if (failPredicate && failPredicate(sql, args)) {
        failPredicate = null;
        throw new Error('injected db failure');
      }
      const info = sqlite.prepare(sql).run(...args);
      return { meta: { changes: Number(info.changes || 0) } };
    },
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
  });
  // D1 runs each batch as one server-side transaction; concurrent batches
  // never nest. Serialize them here to model that on a single connection.
  let batchChain = Promise.resolve();
  const runBatch = async (stmts) => {
    sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const stmt of stmts) results.push(await stmt.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  };
  return {
    sqlite,
    prepare: (sql) => wrap(sql),
    batch: (stmts) => {
      const result = batchChain.then(() => runBatch(stmts), () => runBatch(stmts));
      batchChain = result.catch(() => undefined);
      return result;
    },
    failNext: (predicate) => { failPredicate = predicate; },
  };
}

const db = makeDb();
const one = (sql, ...args) => db.sqlite.prepare(sql).get(...args);
const now = new Date('2026-12-31T00:00:00.000Z');
// Link-reuse checks expiry against the real clock; keep orders unexpired.
const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

await payos.ensurePayosSchema(db);
await payout.ensurePayoutSchema(db);
db.sqlite.prepare(
  "UPDATE payos_settings SET client_id = 'client-test-1234', api_key = 'api-test-1234', checksum_key = 'test-checksum-key' WHERE id = 1"
).run();

let seq = 0;
const nextId = (prefix) => `${prefix}_${++seq}`;
function seedUser() {
  const id = nextId('u');
  db.sqlite.prepare('INSERT INTO users (id, username, display_name, email) VALUES (?, ?, ?, ?)')
    .run(id, id, id, `${id}@example.com`);
  return id;
}
function seedOrder(over = {}) {
  const order = {
    id: nextId('ord'),
    user_id: over.user_id || seedUser(),
    plan_id: over.plan_id || 'reader',
    amount_vnd: over.amount_vnd ?? 29000,
    payment_code: `OMNI${String(++seq).padStart(8, '0')}`,
    status: over.status || 'pending',
    created_at: now.toISOString(),
    expires_at: over.expires_at || expiresAt,
    paid_at: over.paid_at || null,
    order_type: over.order_type || 'vip',
    coin_package_id: over.coin_package_id || null,
    coins_amount: over.coins_amount || 0,
    payos_order_code: over.payos_order_code ?? null,
    payos_payment_link_id: over.payos_payment_link_id ?? null,
    payos_checkout_url: over.payos_checkout_url ?? null,
  };
  db.sqlite.prepare(
    `INSERT INTO vip_orders (id, user_id, plan_id, amount_vnd, payment_code, status, created_at,
       expires_at, paid_at, order_type, coin_package_id, coins_amount,
       payos_order_code, payos_payment_link_id, payos_checkout_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    order.id, order.user_id, order.plan_id, order.amount_vnd, order.payment_code, order.status,
    order.created_at, order.expires_at, order.paid_at, order.order_type, order.coin_package_id,
    order.coins_amount, order.payos_order_code, order.payos_payment_link_id, order.payos_checkout_url
  );
  return order;
}
function seedPayosTx(over = {}) {
  const tx = {
    tx_key: over.tx_key || `link_${++seq}:ref_${seq}`,
    order_code: over.order_code || 0,
    amount_vnd: over.amount_vnd ?? 29000,
    status: over.status || 'unmatched',
    reason: over.reason ?? 'wrong_amount',
    order_id: over.order_id || null,
  };
  db.sqlite.prepare(
    `INSERT INTO payos_transactions (tx_key, order_code, payment_link_id, reference, description,
       amount_vnd, status, reason, order_id, transaction_datetime)
     VALUES (?, ?, '', '', '', ?, ?, ?, ?, '')`
  ).run(tx.tx_key, tx.order_code, tx.amount_vnd, tx.status, tx.reason, tx.order_id);
  return tx;
}
let sepaySeq = 900000;
function seedSepayTx(over = {}) {
  const tx = {
    sepay_id: ++sepaySeq,
    amount_vnd: over.amount_vnd ?? 29000,
    status: over.status || 'unmatched',
    reason: over.reason ?? 'wrong_amount',
    order_id: over.order_id || null,
    payment_code: over.payment_code || null,
  };
  db.sqlite.prepare(
    `INSERT INTO sepay_transactions (sepay_id, gateway, account_last4, content, payment_code,
       amount_vnd, transfer_type, status, reason, order_id, transaction_date, reference_code)
     VALUES (?, 'TPBank', '6789', '', ?, ?, 'in', ?, ?, ?, '', '')`
  ).run(tx.sepay_id, tx.payment_code, tx.amount_vnd, tx.status, tx.reason, tx.order_id);
  return tx;
}
const entitlementOf = (userId) => one('SELECT * FROM vip_entitlements WHERE user_id = ?', userId);
const balanceOf = (userId) => Number(one('SELECT balance FROM coin_wallets WHERE user_id = ?', userId)?.balance || 0);
const orderRow = (id) => one('SELECT * FROM vip_orders WHERE id = ?', id);

// --- D1: one transfer can never activate two orders ------------------------

test('D1 payOS manual: concurrent activation of one tx for two orders, exactly one wins', async () => {
  const a = seedOrder();
  const b = seedOrder();
  const tx = seedPayosTx({ amount_vnd: 29000 });
  const [ra, rb] = await Promise.all([
    payos.manualActivateFromPayosTransaction(db, tx.tx_key, a.id, now),
    payos.manualActivateFromPayosTransaction(db, tx.tx_key, b.id, now),
  ]);
  assert.equal([ra, rb].filter((r) => r.ok).length, 1);
  const paid = [a, b].filter((o) => orderRow(o.id).status === 'paid');
  assert.equal(paid.length, 1);
  const txRow = one('SELECT * FROM payos_transactions WHERE tx_key = ?', tx.tx_key);
  assert.equal(txRow.status, 'manual_matched');
  assert.equal(txRow.order_id, paid[0].id);
  assert.ok(entitlementOf(paid[0].user_id));
  const loser = paid[0].id === a.id ? b : a;
  assert.equal(entitlementOf(loser.user_id), undefined);
  assert.equal(balanceOf(loser.user_id), 0);
});

test('D1 SePay manual: concurrent activation of one tx for two orders, exactly one wins', async () => {
  const a = seedOrder();
  const b = seedOrder();
  const tx = seedSepayTx({ amount_vnd: 29000 });
  const [ra, rb] = await Promise.all([
    sepay.manualActivateFromTransaction(db, tx.sepay_id, a.id, now),
    sepay.manualActivateFromTransaction(db, tx.sepay_id, b.id, now),
  ]);
  assert.equal([ra, rb].filter((r) => r.ok).length, 1);
  assert.equal([a, b].filter((o) => orderRow(o.id).status === 'paid').length, 1);
});

test('D1 payOS manual: not_success and processing transfers are refused', async () => {
  const order = seedOrder();
  const failed = seedPayosTx({ reason: 'not_success' });
  assert.equal((await payos.manualActivateFromPayosTransaction(db, failed.tx_key, order.id, now)).ok, false);
  const inFlight = seedPayosTx({ status: 'processing', reason: '' });
  assert.equal((await payos.manualActivateFromPayosTransaction(db, inFlight.tx_key, order.id, now)).ok, false);
  const legacyProcessing = seedPayosTx({ status: 'unmatched', reason: 'processing' });
  assert.equal((await payos.manualActivateFromPayosTransaction(db, legacyProcessing.tx_key, order.id, now)).ok, false);
  assert.equal(orderRow(order.id).status, 'pending');
  assert.equal(entitlementOf(order.user_id), undefined);
});

// --- D2: paid but unfulfilled is retryable, never stuck -------------------

test('D2 payOS webhook: fulfil failure keeps order paid, webhook retry fulfils once', async () => {
  const order = seedOrder({ payos_order_code: 555001 });
  const data = {
    orderCode: 555001, amount: 29000, description: order.payment_code,
    reference: 'FT-D2', paymentLinkId: 'link-d2', code: '00',
    transactionDateTime: '2026-12-31 07:00:00',
  };
  db.failNext((sql) => sql.includes('INSERT INTO vip_entitlements'));
  await assert.rejects(() => payos.processPayosWebhook(db, data, now), /injected db failure/);
  assert.equal(orderRow(order.id).status, 'paid');
  assert.equal(entitlementOf(order.user_id), undefined);
  const txRow = one("SELECT * FROM payos_transactions WHERE tx_key = 'link-d2:FT-D2'");
  assert.equal(txRow.status, 'unmatched');
  assert.equal(txRow.reason, 'fulfil_failed');
  assert.equal(txRow.order_id, order.id);

  const retry = await payos.processPayosWebhook(db, data, now);
  assert.equal(retry.status, 'matched');
  assert.equal(retry.vipUntil, '2027-01-30T00:00:00.000Z');
  assert.equal(balanceOf(order.user_id), 50);
  assert.equal(one("SELECT status FROM payos_transactions WHERE tx_key = 'link-d2:FT-D2'").status, 'matched');

  const replay = await payos.processPayosWebhook(db, data, now);
  assert.equal(replay.status, 'duplicate');
  assert.equal(balanceOf(order.user_id), 50);
  assert.equal(entitlementOf(order.user_id).vip_until, '2027-01-30T00:00:00.000Z');
});

test('D2 manual retry: paid coin order without credit is fulfilled by re-activation', async () => {
  const order = seedOrder({
    order_type: 'coin', plan_id: 'coin50', coin_package_id: 'coin50',
    coins_amount: 525, amount_vnd: 50000, status: 'paid', paid_at: now.toISOString(),
  });
  const tx = seedPayosTx({ amount_vnd: 50000, reason: 'fulfil_failed', order_id: order.id });
  const res = await payos.manualActivateFromPayosTransaction(db, tx.tx_key, order.id, now);
  assert.equal(res.ok, true);
  assert.equal(res.coinsCredited, 525);
  assert.equal(balanceOf(order.user_id), 525);
  const again = await payos.manualActivateFromPayosTransaction(db, tx.tx_key, order.id, now);
  assert.equal(again.ok, false);
  assert.equal(balanceOf(order.user_id), 525);
});

test('D2 SePay webhook retry: duplicate delivery finishes a paid unfulfilled order', async () => {
  const order = seedOrder({ status: 'paid', paid_at: now.toISOString() });
  const tx = seedSepayTx({ reason: 'fulfil_failed', order_id: order.id, payment_code: order.payment_code });
  const res = await sepay.processSepayWebhook(db, {
    id: tx.sepay_id, gateway: 'TPBank', accountNumber: '0123456789',
    code: order.payment_code, content: order.payment_code,
    transferType: 'in', transferAmount: 29000,
  }, '0123456789', now);
  assert.equal(res.status, 'matched');
  assert.equal(entitlementOf(order.user_id).vip_until, '2027-01-30T00:00:00.000Z');
  assert.equal(balanceOf(order.user_id), 50);
});

// --- D3: grantVip idempotent, stacks, never downgrades ---------------------

test('D3 concurrent fulfilment of two plans stacks days and keeps higher plan', async () => {
  const userId = seedUser();
  const patron = seedOrder({ user_id: userId, plan_id: 'patron', amount_vnd: 99000, status: 'paid', paid_at: now.toISOString() });
  const reader = seedOrder({ user_id: userId, plan_id: 'reader', amount_vnd: 29000, status: 'paid', paid_at: now.toISOString() });
  await Promise.all([
    sepay.fulfilPaidOrder(db, patron, now),
    sepay.fulfilPaidOrder(db, reader, now),
  ]);
  const ent = entitlementOf(userId);
  assert.equal(ent.plan_id, 'patron');
  assert.equal(ent.vip_until, '2027-03-01T00:00:00.000Z');
  assert.equal(balanceOf(userId), 300);
});

test('D3 same order fulfilled twice concurrently extends once', async () => {
  const order = seedOrder({ status: 'paid', paid_at: now.toISOString() });
  await Promise.all([
    sepay.fulfilPaidOrder(db, order, now),
    sepay.fulfilPaidOrder(db, order, now),
  ]);
  await sepay.fulfilPaidOrder(db, order, now);
  assert.equal(entitlementOf(order.user_id).vip_until, '2027-01-30T00:00:00.000Z');
  assert.equal(balanceOf(order.user_id), 50);
  assert.equal(one('SELECT COUNT(*) AS c FROM coin_ledger WHERE ref = ?', `vip_grant:${order.id}`).c, 1);
});

test('D3 expired higher plan does not block a lower plan taking over', async () => {
  const userId = seedUser();
  db.sqlite.prepare('INSERT INTO vip_entitlements (user_id, plan_id, vip_until, updated_at) VALUES (?, ?, ?, ?)')
    .run(userId, 'patron', '2026-01-01T00:00:00.000Z', '2025-12-01T00:00:00.000Z');
  const order = seedOrder({ user_id: userId, plan_id: 'reader', status: 'paid', paid_at: now.toISOString() });
  await sepay.fulfilPaidOrder(db, order, now);
  const ent = entitlementOf(userId);
  assert.equal(ent.plan_id, 'reader');
  assert.equal(ent.vip_until, '2027-01-30T00:00:00.000Z');
});

// --- D4: coin credit / unlock atomicity ------------------------------------

test('D4 creditCoins: concurrent same ref credits once; failure rolls back ledger too', async () => {
  const userId = seedUser();
  const [r1, r2] = await Promise.all([
    coin.creditCoins(db, { userId, amount: 100, reason: 'topup', ref: `topup:d4-${userId}` }),
    coin.creditCoins(db, { userId, amount: 100, reason: 'topup', ref: `topup:d4-${userId}` }),
  ]);
  assert.deepEqual([r1, r2].sort(), [false, true]);
  assert.equal(balanceOf(userId), 100);

  db.failNext((sql) => sql.includes('INSERT INTO coin_wallets'));
  await assert.rejects(
    () => coin.creditCoins(db, { userId, amount: 40, reason: 'topup', ref: `topup:d4-fail-${userId}` }),
    /injected db failure/
  );
  assert.equal(balanceOf(userId), 100);
  assert.equal(one('SELECT COUNT(*) AS c FROM coin_ledger WHERE ref = ?', `topup:d4-fail-${userId}`).c, 0);
  assert.equal(await coin.creditCoins(db, { userId, amount: 40, reason: 'topup', ref: `topup:d4-fail-${userId}` }), true);
  assert.equal(balanceOf(userId), 140);
});

const story = { id: 'story-d4', work_type: 'original', is_exclusive_original: 1, author_id: 'author-d4' };
db.sqlite.prepare(
  "INSERT OR IGNORE INTO stories (id, title, author_id, work_type, is_exclusive_original, updated_at) VALUES ('story-d4', 'Gốc', 'author-d4', 'original', 1, '2026-12-31')"
).run();
db.sqlite.prepare(
  "INSERT OR REPLACE INTO story_coin_config (story_id, lock_from_chapter, price_coins) VALUES ('story-d4', 1, 6)"
).run();
const unlockInput = (userId, chapterId) => ({
  userId, story, chapterId, chapterNumber: 15,
  publishedAt: '2020-01-01T00:00:00.000Z', isVipActive: false,
});

test('D4 unlock: concurrent unlocks charge once, ledger + revenue written once', async () => {
  const userId = seedUser();
  await coin.creditCoins(db, { userId, amount: 100, reason: 'topup', ref: `topup:unlock-${userId}` });
  const [r1, r2] = await Promise.all([
    coin.unlockChapterWithCoins(db, unlockInput(userId, 'chap-d4-a')),
    coin.unlockChapterWithCoins(db, unlockInput(userId, 'chap-d4-a')),
  ]);
  assert.equal(r1.ok && r2.ok, true);
  assert.equal([r1, r2].filter((r) => !r.alreadyUnlocked).length, 1);
  assert.equal(balanceOf(userId), 94);
  assert.equal(one('SELECT COUNT(*) AS c FROM coin_ledger WHERE ref = ?', `unlock:${userId}:chap-d4-a`).c, 1);
  const revenue = one('SELECT * FROM author_revenue_ledger WHERE ref = ?', `coin_unlock:${userId}:chap-d4-a`);
  assert.equal(revenue.author_amount_vnd, 360);
});

test('D4 unlock: revenue failure rolls back debit + unlock; retry succeeds', async () => {
  const userId = seedUser();
  await coin.creditCoins(db, { userId, amount: 100, reason: 'topup', ref: `topup:unlock-fail-${userId}` });
  db.failNext((sql) => sql.includes('INSERT OR IGNORE INTO author_revenue_ledger'));
  await assert.rejects(
    () => coin.unlockChapterWithCoins(db, unlockInput(userId, 'chap-d4-b')),
    /injected db failure/
  );
  assert.equal(balanceOf(userId), 100);
  assert.equal(one('SELECT COUNT(*) AS c FROM chapter_unlocks WHERE user_id = ? AND chapter_id = ?', userId, 'chap-d4-b').c, 0);
  assert.equal(one('SELECT COUNT(*) AS c FROM coin_ledger WHERE ref = ?', `unlock:${userId}:chap-d4-b`).c, 0);
  const retry = await coin.unlockChapterWithCoins(db, unlockInput(userId, 'chap-d4-b'));
  assert.equal(retry.ok, true);
  assert.equal(balanceOf(userId), 94);
});

test('D4 unlock: insufficient balance charges nothing; legacy partial spend is repaired', async () => {
  const poor = seedUser();
  await coin.creditCoins(db, { userId: poor, amount: 2, reason: 'topup', ref: `topup:poor-${poor}` });
  const res = await coin.unlockChapterWithCoins(db, unlockInput(poor, 'chap-d4-c'));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'insufficient');
  assert.equal(balanceOf(poor), 2);

  const legacy = seedUser();
  db.sqlite.prepare('INSERT INTO coin_wallets (user_id, balance) VALUES (?, 94)').run(legacy);
  db.sqlite.prepare(
    `INSERT INTO coin_ledger (id, user_id, delta, balance_after, reason, ref, story_id, chapter_id)
     VALUES (?, ?, -6, 94, 'unlock', ?, 'story-d4', 'chap-d4-d')`
  ).run(`coin_legacy_${legacy}`, legacy, `unlock:${legacy}:chap-d4-d`);
  const repaired = await coin.unlockChapterWithCoins(db, unlockInput(legacy, 'chap-d4-d'));
  assert.equal(repaired.ok, true);
  assert.equal(balanceOf(legacy), 94);
  assert.equal(one('SELECT COUNT(*) AS c FROM chapter_unlocks WHERE user_id = ? AND chapter_id = ?', legacy, 'chap-d4-d').c, 1);
  assert.equal(one('SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE ref = ?', `coin_unlock:${legacy}:chap-d4-d`).c, 1);
});

// --- D5: VIP early access does not waive a coin lock ------------------------

test('D5 chapter both early-access and coin-locked still costs VIP xu', () => {
  const settings = { default_price_coins: 3, early_access_days: 3, early_access_from: '2026-12-30T00:00:00.000Z' };
  const base = {
    story: { work_type: 'original', is_exclusive_original: 1 },
    chapterNumber: 15,
    publishedAt: '2026-12-31T00:00:00.000Z',
    settings, hasUnlocked: false, isOwnerOrAdmin: false,
    now: new Date('2027-01-01T00:00:00.000Z'),
  };
  const both = coin.evaluateChapterAccess({
    ...base, isVipActive: true,
    config: { story_id: 's', lock_from_chapter: 10, price_coins: 6 },
  });
  assert.equal(both.allowed, false);
  assert.equal(both.reason, 'coin_locked');
  assert.equal(both.vipPriceCoins, 4);
  const earlyOnly = coin.evaluateChapterAccess({ ...base, isVipActive: true, config: null });
  assert.equal(earlyOnly.allowed, true);
  assert.equal(earlyOnly.reason, 'vip_early');
});

// --- D8: concurrent payment-link creation mints one orderCode --------------

test('D8 concurrent createPayosPaymentLink: one mint, both callers get the same link', async () => {
  const order = seedOrder();
  let calls = 0;
  const fetchFn = async (url, init) => {
    calls++;
    const body = JSON.parse(init.body);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      ok: true, status: 200,
      json: async () => ({
        code: '00', desc: 'success',
        data: {
          orderCode: body.orderCode, amount: body.amount,
          paymentLinkId: `link-${body.orderCode}`,
          checkoutUrl: `https://pay.payos.vn/web/${body.orderCode}`,
          status: 'PENDING',
        },
      }),
    };
  };
  const [l1, l2] = await Promise.all([
    payos.createPayosPaymentLink({ DB: db }, { ...order }, 'https://example.test', fetchFn),
    payos.createPayosPaymentLink({ DB: db }, { ...order }, 'https://example.test', fetchFn),
  ]);
  assert.equal(calls, 1);
  assert.equal(l1.orderCode, l2.orderCode);
  assert.equal(l1.checkoutUrl, l2.checkoutUrl);
  assert.equal(Number(orderRow(order.id).payos_order_code), l1.orderCode);
  assert.equal(orderRow(order.id).payos_checkout_url, l1.checkoutUrl);
});

test('D8 stale link claim (creator crashed) can be taken over', async () => {
  const order = seedOrder({
    payos_order_code: 424242,
    payos_payment_link_id: 'claim:2020-01-01T00:00:00.000Z:deadbeef',
    payos_checkout_url: null,
  });
  const fetchFn = async (url, init) => {
    const body = JSON.parse(init.body);
    return {
      ok: true, status: 200,
      json: async () => ({
        code: '00', desc: 'success',
        data: {
          orderCode: body.orderCode, amount: body.amount,
          paymentLinkId: 'link-fresh', checkoutUrl: 'https://pay.payos.vn/web/fresh', status: 'PENDING',
        },
      }),
    };
  };
  const link = await payos.createPayosPaymentLink({ DB: db }, { ...order }, 'https://example.test', fetchFn);
  assert.notEqual(link.orderCode, 424242);
  assert.equal(Number(orderRow(order.id).payos_order_code), link.orderCode);
});

// --- D10: CSV formula injection + leading zeros ----------------------------

test('D10 csvEscape neutralises formulas incl. leading whitespace/tab', () => {
  assert.equal(payout.csvEscape('=2+2'), "'=2+2");
  assert.equal(payout.csvEscape('  +cmd'), "'  +cmd");
  assert.equal(payout.csvEscape('\t@SUM(A1:A9)'), "'\t@SUM(A1:A9)");
  assert.equal(payout.csvEscape('-2+3'), "'-2+3");
  assert.equal(payout.csvEscape('\r=cmd'), `"'\r=cmd"`);
  assert.equal(payout.csvEscape('Nguyễn Văn A'), 'Nguyễn Văn A');
  assert.equal(payout.csvEscape('a,b'), '"a,b"');
});

test('D10 payout CSV keeps account leading zeros as text and escapes holder formula', () => {
  const csv = payout.buildPayoutCsv([{
    authorName: 'Tác Giả', username: 'tg', channel: 'MoMo', bankName: '',
    account: '0012345678', holder: '=HYPERLINK("http://evil")',
    amountVnd: 150000, transferNote: 'OmniNovel doanh thu thang 12/2026', status: 'Chờ chi',
  }]);
  assert.ok(csv.includes('"=""0012345678"""'), csv);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil"")"`), csv);
  assert.ok(csv.includes(',150000,'));
});

// --- D11: VIP pool allocation atomic + double-submit guard ------------------

function seedPool(amountVnd) {
  const id = nextId('revpool');
  db.sqlite.prepare(
    `INSERT INTO author_revenue_ledger (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
     VALUES (?, NULL, NULL, 'vip_pool', ?, 50, ?, ?, 'pool')`
  ).run(id, amountVnd * 2, amountVnd, `vip_pool:${id}`);
}

test('D11 concurrent identical allocation (double-submit) allocates once', async () => {
  const authorId = seedUser();
  seedPool(100000);
  const input = {
    authorId, storyId: null, amountVnd: 60000, periodLabel: '12/2026',
    note: 'đợt D11', createdBy: 'admin@example.com',
  };
  const [r1, r2] = await Promise.all([
    payout.allocateVipPool(db, input),
    payout.allocateVipPool(db, input),
  ]);
  assert.equal([r1, r2].filter((r) => r.ok).length, 1);
  const loser = r1.ok ? r2 : r1;
  assert.match(loser.error, /bấm hai lần/);
  assert.equal(one('SELECT COALESCE(SUM(amount_vnd),0) AS s FROM vip_pool_allocations WHERE author_id = ?', authorId).s, 60000);
  assert.equal(
    one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id = ? AND source = 'vip_allocation'", authorId).c,
    1
  );
  const rest = await payout.allocateVipPool(db, { ...input, amountVnd: 40000, note: 'phần còn lại' });
  assert.equal(rest.ok, true);
});

test('D11 allocation failure rolls back allocation row; idempotency key replays safely', async () => {
  const authorId = seedUser();
  seedPool(50000);
  const input = {
    authorId, storyId: null, amountVnd: 20000, periodLabel: '01/2027',
    note: 'd11 fail', createdBy: 'admin@example.com',
  };
  db.failNext((sql) => sql.includes("'vip_allocation'"));
  await assert.rejects(() => payout.allocateVipPool(db, input), /injected db failure/);
  assert.equal(one('SELECT COUNT(*) AS c FROM vip_pool_allocations WHERE author_id = ?', authorId).c, 0);
  const retry = await payout.allocateVipPool(db, input);
  assert.equal(retry.ok, true);

  const keyed = { ...input, amountVnd: 10000, note: 'keyed', idempotencyKey: `key-${authorId}` };
  const first = await payout.allocateVipPool(db, keyed);
  const replay = await payout.allocateVipPool(db, keyed);
  assert.equal(first.ok && replay.ok, true);
  assert.equal(first.allocationId, replay.allocationId);
  assert.equal(one('SELECT COALESCE(SUM(amount_vnd),0) AS s FROM vip_pool_allocations WHERE author_id = ?', authorId).s, 30000);
});

// --- D12: cancel batch vs mark-paid race ------------------------------------

function seedBatch({ batchStatus = 'open', itemStatus = 'pending', ledgerStatus = 'in_batch' } = {}) {
  const authorId = seedUser();
  const batchId = nextId('batch');
  const itemId = nextId('item');
  const ledgerId = nextId('rev');
  db.sqlite.prepare('INSERT INTO payout_batches (id, period_label, status, created_by) VALUES (?, ?, ?, ?)')
    .run(batchId, '12/2026', batchStatus, 'admin@example.com');
  db.sqlite.prepare('INSERT INTO payout_items (id, batch_id, author_id, amount_vnd, status) VALUES (?, ?, ?, 120000, ?)')
    .run(itemId, batchId, authorId, itemStatus);
  db.sqlite.prepare(
    `INSERT INTO author_revenue_ledger (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
     VALUES (?, ?, NULL, 'coin_unlock', 120000, 60, 120000, ?, ?)`
  ).run(ledgerId, authorId, `test:${ledgerId}`, ledgerStatus);
  db.sqlite.prepare('INSERT INTO payout_item_ledger (item_id, ledger_id, amount_vnd, active) VALUES (?, ?, 120000, 1)')
    .run(itemId, ledgerId);
  return { authorId, batchId, itemId, ledgerId };
}

test('D12 cancel vs mark-paid race: exactly one wins, state stays consistent', async () => {
  const { batchId, itemId, ledgerId } = seedBatch();
  const [cancel, paid] = await Promise.all([
    payout.cancelPayoutBatch(db, batchId),
    payout.markPayoutItemPaid(db, { itemId, method: 'bank', txnRef: 'FT-D12', paidDate: '2026-12-30' }),
  ]);
  assert.equal([cancel, paid].filter((r) => r.ok).length, 1);
  const batch = one('SELECT status FROM payout_batches WHERE id = ?', batchId);
  const item = one('SELECT status FROM payout_items WHERE id = ?', itemId);
  const ledger = one('SELECT status FROM author_revenue_ledger WHERE id = ?', ledgerId);
  if (cancel.ok) {
    assert.equal(batch.status, 'cancelled');
    assert.equal(item.status, 'cancelled');
    assert.equal(ledger.status, 'pending');
  } else {
    assert.equal(item.status, 'paid');
    assert.equal(ledger.status, 'paid');
    assert.notEqual(batch.status, 'cancelled');
  }
});

test('D12 mark-paid refused inside cancelled batch; cancel resumes after crash', async () => {
  const stuck = seedBatch({ batchStatus: 'cancelled' });
  const paid = await payout.markPayoutItemPaid(db, {
    itemId: stuck.itemId, method: 'bank', txnRef: 'FT-X', paidDate: '2026-12-30',
  });
  assert.equal(paid.ok, false);
  assert.equal(one('SELECT status FROM payout_items WHERE id = ?', stuck.itemId).status, 'pending');
  assert.equal(one('SELECT status FROM author_revenue_ledger WHERE id = ?', stuck.ledgerId).status, 'in_batch');

  const resumed = await payout.cancelPayoutBatch(db, stuck.batchId);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.releasedVnd, 120000);
  assert.equal(one('SELECT status FROM payout_items WHERE id = ?', stuck.itemId).status, 'cancelled');
  assert.equal(one('SELECT status FROM author_revenue_ledger WHERE id = ?', stuck.ledgerId).status, 'pending');
  const again = await payout.cancelPayoutBatch(db, stuck.batchId);
  assert.equal(again.ok, false);
});
