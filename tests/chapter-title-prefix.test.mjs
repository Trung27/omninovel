import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// User request 2026-12-30: chapter titles stored as "Chương 1: Biến dị"
// duplicate the "Chương {số}" the TOC/reader already render. The shared
// stripChapterTitlePrefix must remove only the leading prefix, on every
// write path (studio create/edit, import, split draft), and a title that
// is only the prefix becomes empty instead of being kept verbatim.

test('stripChapterTitlePrefix removes only the leading Chương prefix', async () => {
  const { stripChapterTitlePrefix: strip } = await bundle('src/lib/novel-service.ts');
  const cases = [
    ['Chương 1: Biến dị', 'Biến dị'],
    ['chương 2003: Kim Tinh Thảo', 'Kim Tinh Thảo'],
    ['CHƯƠNG 12: TÂN HOÀNG', 'TÂN HOÀNG'],
    ['Chuong 5: Khong dau', 'Khong dau'],
    ['Chương 11 - Hỗn Độn Thành Chủ', 'Hỗn Độn Thành Chủ'],
    ['Chương 18. Tương lai rạng rỡ.', 'Tương lai rạng rỡ.'],
    ['Chương 493, tính nôn nóng', 'tính nôn nóng'],
    ['Chương 1013 tứ phương chấn động!', 'tứ phương chấn động!'],
    ['Chương 558.1 : Đây là ngươi lựa chọn', 'Đây là ngươi lựa chọn'],
    ['Chương 214-2: Danh sách bồi thường (Hạ)', 'Danh sách bồi thường (Hạ)'],
    ['Chương: 1177 - Sỉ Nhục Ta', 'Sỉ Nhục Ta'],
    ['Chương Đoạn 965: Dịch Vụ Hậu Mãi', 'Dịch Vụ Hậu Mãi'],
    ['Chương CHƯƠNG 124: TÂN HOÀNG ĐĂNG CƠ', 'TÂN HOÀNG ĐĂNG CƠ'],
    ['Chương 1: Chương 2: Lặp tiền tố', 'Lặp tiền tố'],
    ['Chương 813: C813: Không có thực lực', 'Không có thực lực'],
    ['229. Chương 229: ngươi xứng sao?', 'ngươi xứng sao?'],
    ['Quyển 7 - Chương 18: Nguyên nhân', 'Quyển 7 - Nguyên nhân'],
    ['Quyển 13 - Chương 4', 'Quyển 13'],
    ['QUYỂN 1: 100M, 4 GIÂY! -- Chương 1: La Phong', 'QUYỂN 1: 100M, 4 GIÂY! - La Phong'],
    ['Chương Mười Một: Thập nhất', 'Thập nhất'],
    ['Chương IV: Tứ', 'Tứ'],
    ['Chương Thông báo : Thông báo', 'Thông báo: Thông báo'],
    ['Chương Phiên ngoại một : Lạc Huyền Thanh', 'Phiên ngoại một: Lạc Huyền Thanh'],
    // Only the prefix: becomes empty, never kept verbatim
    ['Chương 1', ''],
    ['Chương 633-1', ''],
    ['Chương 4070:', ''],
    ['Chương 5532: Chương 5532', ''],
    // No prefix / Chương as content: untouched
    ['Biến dị', 'Biến dị'],
    ['Hồi ức chương ba', 'Hồi ức chương ba'],
    ['Ma Chương Tám Vòi', 'Ma Chương Tám Vòi'],
    ['Chương Doãn ngu xuẩn', 'Chương Doãn ngu xuẩn'],
    ['Chương trình học thông linh (1)', 'Chương trình học thông linh (1)'],
    ['Chương gia', 'Chương gia'],
    ['', ''],
  ];
  for (const [input, expected] of cases) {
    assert.equal(strip(input), expected, JSON.stringify(input));
  }
});

test('import split keeps empty titles instead of re-adding Chương N', async () => {
  const { splitTextIntoChapters } = await bundle('src/lib/import-service.ts');
  const chapters = splitTextIntoChapters(
    'Chương 1: Biến dị\nNội dung chương một đủ dài để qua kiểm tra tối thiểu.\n\nChương 2\nNội dung chương hai cũng đủ dài để qua kiểm tra tối thiểu.',
    'truyen.txt'
  );
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].title, 'Biến dị');
  assert.equal(chapters[1].title, '');
});

test('no write path reintroduces a Chương N fallback title', () => {
  for (const file of ['src/lib/import-service.ts', 'src/lib/novel-service.ts', 'src/lib/studio-service.ts']) {
    const src = readFileSync(path.join(root, file), 'utf8');
    assert.ok(!/stripChapterTitlePrefix\([^)]*\)\s*\|\|\s*`Chương/.test(src), file);
    assert.ok(!src.includes("|| 'Chương mới'"), file);
  }
  const novel = readFileSync(path.join(root, 'src/lib/novel-service.ts'), 'utf8');
  assert.ok(!novel.includes('Tiêu đề chương không được để trống'), 'empty title must be editable');
});
