import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { bundle } from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const svc = await bundle('src/lib/monetization-service.ts', 'omninovel-monetization-');

test('VIP plans are 29k/49k/99k and perks only reference original stories', () => {
  assert.deepEqual(
    svc.VIP_PLANS.map((p) => p.priceVnd),
    [29000, 49000, 99000]
  );
  const text = JSON.stringify(svc.VIP_PLANS).toLowerCase();
  assert.ok(!text.includes('truyện dịch'), 'VIP perks must not sell translated stories');
});

test('payment config: unconfigured by default, no partial account leaks', () => {
  const none = svc.resolveVipPaymentConfig({}, null);
  assert.equal(none.configured, false);
  assert.equal(none.bankAccount, '');
  assert.equal(none.momoNumber, '');

  const partial = svc.resolveVipPaymentConfig(
    {},
    { enabled: 1, bank_name: 'Bank', bank_account: '123456', bank_holder: '' }
  );
  assert.equal(partial.configured, false, 'partial bank details must not open registration');
  assert.equal(partial.bankAccount, '', 'partial account number must not be exposed');
});

test('payment config: complete DB row opens; env overrides DB; disabled stays closed', () => {
  const db = svc.resolveVipPaymentConfig(
    {},
    { enabled: 1, bank_name: 'Bank', bank_account: '123456', bank_holder: 'OWNER' }
  );
  assert.equal(db.configured, true);
  assert.equal(db.hasBank, true);

  const env = svc.resolveVipPaymentConfig(
    { VIP_ENABLED: '1', VIP_MOMO_NUMBER: '0900000000', VIP_MOMO_HOLDER: 'OWNER' },
    { enabled: 0, bank_name: 'Bank', bank_account: '123456', bank_holder: 'OWNER' }
  );
  assert.equal(env.configured, true);
  assert.equal(env.hasMomo, true);
  assert.equal(env.source, 'env');

  const off = svc.resolveVipPaymentConfig(
    { VIP_ENABLED: '0' },
    { enabled: 1, bank_name: 'Bank', bank_account: '123456', bank_holder: 'OWNER' }
  );
  assert.equal(off.configured, false);
});

test('exclusive badge only for admin-marked originals, never translated/convert', () => {
  assert.equal(svc.isExclusiveOriginal({ work_type: 'original', is_exclusive_original: 1 }), true);
  assert.equal(svc.isExclusiveOriginal({ work_type: 'original', is_exclusive_original: 0 }), false);
  assert.equal(svc.isExclusiveOriginal({ work_type: 'translated', is_exclusive_original: 1 }), false);
  assert.equal(svc.isExclusiveOriginal({ work_type: 'convert', is_exclusive_original: 1 }), false);
  assert.equal(svc.isExclusiveOriginal(null), false);
});

test('service enforces rights-safe rules in SQL and marking', () => {
  const src = read('src/lib/monetization-service.ts');
  assert.match(src, /s\.work_type = 'original'/);
  assert.match(src, /story\.work_type !== 'original'/);
  assert.match(src, /is_exclusive_original INTEGER NOT NULL DEFAULT 0/);
});

test('routes, ready-gate, footer policy links and VIP coming-soon state exist', () => {
  const index = read('src/index.tsx');
  for (const route of ['/truyen-goc', '/vip', '/ban-quyen', '/lien-he', '/terms', '/privacy']) {
    assert.ok(index.includes(`app.get('${route}'`), `route ${route}`);
  }
  // Ready-gate: homepage + original area only surface admin-marked originals.
  assert.match(index, /listOriginalStories\(c\.env\.DB, \{ limit: 4, exclusiveOnly: true, throwOnError: true \}\)/);
  assert.match(index, /const exclusiveOnly = true;/);

  const layout = read('src/ui/layout.tsx');
  for (const href of ['/truyen-goc', '/vip', '/terms', '/privacy', '/ban-quyen', '/lien-he']) {
    assert.ok(layout.includes(`href="${href}"`), `footer/nav link ${href}`);
  }

  const vip = read('src/ui/monetization-pages.tsx');
  assert.match(vip, /không thu phí đọc truyện dịch\/convert/i);
  assert.match(vip, /Cổng đăng ký VIP sắp mở/);
  // Owner-provided payment QR images are shown only inside configured methods.
  // Automatic payment moved to payOS/KienlongBank: no static bank QR/account
  // on the VIP page; MoMo stays as the manual fallback channel.
  assert.match(vip, /payOS \(KienlongBank\)/);
  assert.doesNotMatch(vip, /vip-qr-tpbank/);
  assert.match(vip, /src="\/vip-qr-momo\.png"/);
  assert.ok(readFileSync(path.join(root, 'public/vip-qr-momo.png')).length > 10000);
  assert.match(vip, /Truyện gốc độc quyền sắp ra mắt/);
  assert.doesNotMatch(vip, /BIẾN DỊ THẾ GIỚI/);
  assert.match(layout, /utm_source/);
});

test('migration 0030 defaults exclusive flag off and seeds no payment details', () => {
  const sql = read('migrations/0030_monetization_original_vip.sql');
  assert.match(sql, /is_exclusive_original INTEGER NOT NULL DEFAULT 0/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS vip_settings/);
  assert.doesNotMatch(sql, /bank_account[^)]*'\d/);
});

test('admin endpoints require admin role and audit without account numbers', () => {
  const api = read('src/routes/api.ts');
  assert.match(api, /apiRoutes\.post\('\/admin\/vip\/settings'/);
  assert.match(api, /apiRoutes\.post\('\/admin\/stories\/exclusive'/);
  const vipBlock = api.slice(api.indexOf("'/admin/vip/settings'"), api.indexOf("'/admin/stories/exclusive'"));
  assert.match(vipBlock, /isAdminRole\(user\.role\)/);
  assert.doesNotMatch(vipBlock, /writeAuditLog\([\s\S]*bank_account/);
});
