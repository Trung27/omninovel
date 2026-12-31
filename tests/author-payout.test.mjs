import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { bundle } from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const svc = await bundle('src/lib/payout-service.ts', 'omninovel-payout-');

// Minimal D1 adapter over node:sqlite so service SQL runs for real.
function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, email TEXT);
    CREATE TABLE stories (id TEXT PRIMARY KEY, title TEXT, author_id TEXT, work_type TEXT, is_exclusive_original INTEGER, updated_at TEXT);
  `);
  const wrap = (sql, args = []) => ({
    bind: (...next) => wrap(sql, next),
    run: async () => {
      const info = sqlite.prepare(sql).run(...args);
      return { meta: { changes: Number(info.changes || 0) } };
    },
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
  });
  return {
    sqlite,
    prepare: (sql) => wrap(sql),
    // D1 batch = one transaction: all statements land or none do.
    batch: async (stmts) => {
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
    },
  };
}

const db = makeDb();
const q = (sql, ...args) => db.sqlite.prepare(sql).all(...args);
const one = (sql, ...args) => db.sqlite.prepare(sql).get(...args);

function seedUser(id, username) {
  db.sqlite.prepare('INSERT OR IGNORE INTO users (id, username, display_name, email) VALUES (?, ?, ?, ?)')
    .run(id, username, username, `${username}@example.com`);
}
let revSeq = 0;
function seedRevenue(authorId, amount, status = 'pending', source = 'coin_unlock') {
  revSeq += 1;
  const id = `rev_test_${revSeq}`;
  db.sqlite.prepare(
    `INSERT INTO author_revenue_ledger (id, author_id, story_id, source, gross_vnd, share_percent, author_amount_vnd, ref, status)
     VALUES (?, ?, NULL, ?, ?, 60, ?, ?, ?)`
  ).run(id, authorId, source, amount, amount, `test:${revSeq}`, status);
  return id;
}
async function makeEligible(authorId) {
  const res = await svc.savePayoutProfile(db, authorId, {
    bankName: 'KienlongBank', bankAccount: '1234567890', bankHolder: 'NGUYEN VAN A',
    momoPhone: '', momoHolder: '',
  });
  assert.equal(res.ok, true);
  await svc.acceptPayoutAgreement(db, authorId);
}

test('validate profile: at least one channel, formats enforced', () => {
  assert.equal(svc.validatePayoutProfile({ bankName: '', bankAccount: '', bankHolder: '', momoPhone: '', momoHolder: '' }).ok, false);
  assert.equal(svc.validatePayoutProfile({ bankName: 'VCB', bankAccount: '123', bankHolder: 'A B', momoPhone: '', momoHolder: '' }).ok, false);
  assert.equal(svc.validatePayoutProfile({ bankName: 'VCB', bankAccount: '1234 5678 90', bankHolder: 'A B', momoPhone: '', momoHolder: '' }).ok, true);
  assert.equal(svc.validatePayoutProfile({ bankName: '', bankAccount: '', bankHolder: '', momoPhone: '0901234567', momoHolder: '' }).ok, true);
  assert.equal(svc.validatePayoutProfile({ bankName: '', bankAccount: '', bankHolder: '', momoPhone: '12345', momoHolder: '' }).ok, false);
  // Partial bank channel is rejected.
  assert.equal(svc.validatePayoutProfile({ bankName: 'VCB', bankAccount: '', bankHolder: '', momoPhone: '0901234567', momoHolder: '' }).ok, false);
});

test('masking, eligibility reasons, CSV escaping, transfer note', () => {
  assert.equal(svc.maskAccount('1234567890'), '••••••7890');
  assert.equal(svc.maskAccount(''), '');
  const profile = {
    bank_name: 'VCB', bank_account: '1234567890', bank_holder: 'A B', momo_phone: '', momo_holder: '',
    agreement_version: svc.PAYOUT_AGREEMENT_VERSION, agreement_accepted_at: '2026-12-30 10:00:00',
  };
  assert.equal(svc.evaluatePayoutEligibility({ pendingVnd: 150000, minVnd: 100000, profile }).eligible, true);
  const low = svc.evaluatePayoutEligibility({ pendingVnd: 50000, minVnd: 100000, profile });
  assert.equal(low.eligible, false);
  assert.match(low.reasons.join(' '), /ngưỡng/);
  const bare = svc.evaluatePayoutEligibility({ pendingVnd: 500000, minVnd: 100000, profile: null });
  assert.equal(bare.reasons.length, 2);
  const csv = svc.buildPayoutCsv([{
    authorName: 'Nguyễn, Văn "A"', username: 'a', channel: 'Chuyển khoản ngân hàng', bankName: 'VCB',
    account: '1234567890', holder: 'NGUYEN VAN A', amountVnd: 150000,
    transferNote: svc.transferNoteForPeriod('12/2026'), status: 'Chờ chi',
  }]);
  assert.match(csv, /"Nguyễn, Văn ""A"""/);
  assert.match(csv, /OmniNovel doanh thu thang 12\/2026/);
  assert.equal(svc.transferNoteForPeriod('1/2027'), 'OmniNovel doanh thu thang 01/2027');
});

test('profile save keeps stored account when form field is blank', async () => {
  seedUser('u_keep', 'keep');
  await svc.ensurePayoutSchema(db);
  const first = await svc.savePayoutProfile(db, 'u_keep', {
    bankName: 'VCB', bankAccount: '111122223333', bankHolder: 'KEEP USER', momoPhone: '', momoHolder: '',
  });
  assert.equal(first.ok, true);
  const second = await svc.savePayoutProfile(db, 'u_keep', {
    bankName: 'VCB', bankAccount: '', bankHolder: 'KEEP USER', momoPhone: '0901234567', momoHolder: '',
  });
  assert.equal(second.ok, true);
  const profile = await svc.getPayoutProfile(db, 'u_keep');
  assert.equal(profile.bank_account, '111122223333');
  assert.equal(profile.momo_phone, '0901234567');
});

test('batch: threshold + agreement + channel gate, no double-claim, mark paid once', async () => {
  seedUser('u_a', 'authora');
  seedUser('u_b', 'authorb');
  seedUser('u_c', 'authorc');
  await makeEligible('u_a');
  await makeEligible('u_b');
  // u_c: no profile, no agreement.
  seedRevenue('u_a', 90000);
  seedRevenue('u_a', 60000);
  seedRevenue('u_b', 50000); // below 100k threshold
  seedRevenue('u_c', 200000); // no channel/agreement

  const settings = await svc.getPayoutSettings(db);
  assert.equal(settings.payout_min_vnd, 100000);
  assert.equal(settings.payout_day, 5);
  assert.equal(settings.default_price_coins, 3);

  const batch = await svc.createPayoutBatch(db, { periodLabel: '12/2026', createdBy: 'admin@example.com' });
  assert.equal(batch.ok, true);
  assert.equal(batch.itemCount, 1);
  assert.equal(batch.totalVnd, 150000);
  assert.equal(batch.skipped.length, 2);
  assert.equal(one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id='u_a' AND status='in_batch'").c, 2);
  assert.equal(one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id='u_b' AND status='pending'").c, 1);
  assert.equal(one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id='u_c' AND status='pending'").c, 1);

  // Creating another batch immediately must not double-count u_a.
  const again = await svc.createPayoutBatch(db, { periodLabel: '12/2026', createdBy: 'admin@example.com' });
  assert.equal(again.ok, false);
  assert.equal(one('SELECT COUNT(*) AS c FROM payout_items').c, 1);

  const items = await svc.listPayoutItems(db, batch.batchId);
  assert.equal(items.length, 1);
  const paid = await svc.markPayoutItemPaid(db, {
    itemId: items[0].id, method: 'bank', txnRef: 'FT123456', paidDate: '2026-12-30', note: '',
  });
  assert.equal(paid.ok, true);
  assert.equal(paid.amountVnd, 150000);
  assert.equal(paid.batchCompleted, true);
  assert.equal(one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id='u_a' AND status='paid'").c, 2);

  // Double-mark is refused; paid rows stay locked.
  const twice = await svc.markPayoutItemPaid(db, {
    itemId: items[0].id, method: 'bank', txnRef: 'FT999999', paidDate: '2026-12-30', note: '',
  });
  assert.equal(twice.ok, false);
  assert.match(twice.error, /hai lần/);
  // Missing txn ref is refused.
  const noRef = await svc.markPayoutItemPaid(db, {
    itemId: items[0].id, method: 'bank', txnRef: '', paidDate: '2026-12-30', note: '',
  });
  assert.equal(noRef.ok, false);
});

test('cancel unpaid batch returns rows to pending and allows re-batch', async () => {
  seedUser('u_d', 'authord');
  await makeEligible('u_d');
  seedRevenue('u_d', 120000);
  const batch = await svc.createPayoutBatch(db, { periodLabel: '01/2027', createdBy: 'admin@example.com' });
  assert.equal(batch.ok, true);
  assert.equal(batch.totalVnd, 120000);
  const cancelled = await svc.cancelPayoutBatch(db, batch.batchId);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.releasedVnd, 120000);
  assert.equal(one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id='u_d' AND status='pending'").c, 1);
  const rebatch = await svc.createPayoutBatch(db, { periodLabel: '01/2027', createdBy: 'admin@example.com' });
  assert.equal(rebatch.ok, true);
  assert.equal(rebatch.totalVnd, 120000);
  // A batch with a paid item cannot be cancelled.
  const items = await svc.listPayoutItems(db, rebatch.batchId);
  await svc.markPayoutItemPaid(db, { itemId: items[0].id, method: 'momo', txnRef: 'MMO1', paidDate: '2026-12-30', note: '' });
  const cancelPaid = await svc.cancelPayoutBatch(db, rebatch.batchId);
  assert.equal(cancelPaid.ok, false);
});

test('VIP pool allocation never exceeds the pool; exclusive-original gate', async () => {
  seedUser('u_e', 'authore');
  db.sqlite.prepare("INSERT INTO stories (id, title, author_id, work_type, is_exclusive_original, updated_at) VALUES ('s_excl', 'Truyện Gốc', 'u_e', 'original', 1, '2026-12-30')").run();
  db.sqlite.prepare("INSERT INTO stories (id, title, author_id, work_type, is_exclusive_original, updated_at) VALUES ('s_trans', 'Truyện Dịch', 'u_e', 'translated', 0, '2026-12-30')").run();
  seedRevenue(null, 100000, 'pool', 'vip_pool');

  const bad = await svc.allocateVipPool(db, {
    authorId: 'u_e', storyId: 's_trans', amountVnd: 10000, periodLabel: '12/2026', createdBy: 'admin@example.com',
  });
  assert.equal(bad.ok, false);

  const first = await svc.allocateVipPool(db, {
    authorId: 'u_e', storyId: 's_excl', amountVnd: 60000, periodLabel: '12/2026', note: 'lượt đọc sớm', createdBy: 'admin@example.com',
  });
  assert.equal(first.ok, true);
  assert.equal(first.availableAfterVnd, 40000);
  assert.equal(one("SELECT COUNT(*) AS c FROM author_revenue_ledger WHERE author_id='u_e' AND source='vip_allocation' AND status='pending' AND author_amount_vnd=60000").c, 1);

  const over = await svc.allocateVipPool(db, {
    authorId: 'u_e', storyId: null, amountVnd: 50000, periodLabel: '12/2026', createdBy: 'admin@example.com',
  });
  assert.equal(over.ok, false);
  assert.match(over.error, /40\.000đ/);

  const rest = await svc.allocateVipPool(db, {
    authorId: 'u_e', storyId: null, amountVnd: 40000, periodLabel: '12/2026', createdBy: 'admin@example.com',
  });
  assert.equal(rest.ok, true);
  assert.equal(rest.availableAfterVnd, 0);
  const pool = await svc.getVipPoolAvailable(db);
  assert.deepEqual([pool.poolTotalVnd, pool.allocatedVnd, pool.availableVnd], [100000, 100000, 0]);
});

test('wiring: permissions, audit, masking, migration', () => {
  const api = read('src/routes/api.ts');
  // Author endpoints only touch the signed-in user's own profile.
  assert.match(api, /savePayoutProfile\(c\.env\.DB, user\.id/);
  assert.match(api, /acceptPayoutAgreement\(c\.env\.DB, user\.id/);
  // Every admin payout route is admin-gated.
  const adminPayoutRoutes = api.match(/apiRoutes\.(get|post)\('\/admin\/payout[^']*'/g) || [];
  assert.ok(adminPayoutRoutes.length >= 7, `expected >=7 admin payout routes, got ${adminPayoutRoutes.length}`);
  const payoutSection = api.slice(api.indexOf("apiRoutes.post('/admin/payout/settings'"));
  const guards = payoutSection.match(/!isAdminRole\(user\.role\)/g) || [];
  assert.ok(guards.length >= 7);
  // Reveal + CSV are audit-logged and no-store.
  assert.match(api, /payout_profile_reveal/);
  assert.match(api, /payout_csv_export/);
  assert.match(api, /payout_profile_update/);
  assert.match(api, /Cache-Control': 'no-store, private'/);
  // Author page masks account numbers; full numbers never render there.
  const pages = read('src/ui/payout-pages.tsx');
  assert.match(pages, /maskAccount\(profile\.bank_account\)/);
  assert.doesNotMatch(pages, /value=\{profile\?\.bank_account/);
  // Migration is additive and does not touch the coin price.
  const migration = read('migrations/0034_author_payout.sql');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS author_payout_profiles/);
  assert.match(migration, /payout_min_vnd INTEGER NOT NULL DEFAULT 100000/);
  assert.doesNotMatch(migration, /default_price_coins/);
  // Studio route exists and is login-gated.
  const index = read('src/index.tsx');
  assert.match(index, /app\.get\('\/studio\/payout'/);
});
