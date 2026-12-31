import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('home original block has a clear VIP early-access CTA with web UTM', () => {
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /Chương mới truyện gốc: VIP đọc ngay, độc giả thường chờ 3 ngày/);
  assert.match(pages, /\/vip\?utm_source=web&utm_medium=home&utm_campaign=vip-doc-som/);
  assert.match(pages, /\/xu\?utm_source=web&utm_medium=home&utm_campaign=nap-xu-mo-chuong/);
  assert.match(pages, /VIP từ 29\.000đ\/tháng/);
});

test('guest /xu shows all four coin packages plus login and register CTAs', () => {
  const pages = read('src/ui/monetization-pages.tsx');
  assert.match(pages, /Bạn chưa đăng nhập/);
  assert.match(pages, /20\.000đ = 200 xu, 50\.000đ = 525 xu, 100\.000đ = 1\.100 xu/);
  assert.match(pages, /200\.000đ = 2\.300 xu/);
  assert.match(pages, /href="\/auth\?next=\/xu"[^>]*>Đăng nhập để nạp xu/);
  assert.match(pages, /href="\/auth\?mode=register&next=\/xu"[^>]*>Đăng ký miễn phí/);
  assert.match(pages, /aria-label="Bốn gói nạp xu"/);
});

test('exclusive original story page leads to chapter 1 and VIP early access', () => {
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /Truyện gốc độc quyền của Thế Giới Mới/);
  assert.match(pages, /Đọc từ Chương \$\{firstChapterNum\}/); // single chapter-1 CTA (tester 22:56 dedupe)
  assert.match(pages, /utm_medium=story&utm_campaign=vip-doc-som-/);
  assert.match(pages, /VIP đọc sớm từ 29\.000đ/);
});

test('related stories on exclusive originals prioritize other exclusive originals', () => {
  const svc = read('src/lib/novel-service.ts');
  assert.match(svc, /storyIsExclusive/);
  assert.match(svc, /s\.work_type = 'original' AND s\.is_exclusive_original = 1/);
  assert.match(svc, /✦ Truyện gốc độc quyền/);
  const index = read('src/index.tsx');
  assert.match(index, /similarStories\.filter\(/);
});
