// Regression: Ở Rể (dich-chue-te) chapters 270-276 looked "locked"
// because the crawled body was the source site's vBook paywall stub.
// OmniNovel never locks translated/convert chapters; the stub is
// missing content. Import must reject it and the reader must not
// present it as a paywall.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bundle as bundleEntry } from './helpers.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('placeholder stub detection', async () => {
  const mod = await bundleEntry('src/lib/markdown.ts', 'omninovel-placeholder-');
  const stub =
    'Đây là chương mất tiền hoặc bạn chưa đăng nhập nick vào web bằng vbook. Đăng nhập rồi load lại nhé!';
  assert.equal(mod.isPlaceholderChapterContent(stub), true);
  assert.equal(
    mod.isPlaceholderChapterContent(
      '*Chương này có nội dung ảnh, nếu bạn không thấy nội dung chương, vui lòng bật chế độ hiện hình ảnh của trình duyệt để đọc.\n\n------------------'
    ),
    true
  );
  assert.equal(mod.isPlaceholderChapterContent('Ninh Nghị rút đao đứng dậy. '.repeat(30)), false);
  assert.equal(mod.isPlaceholderChapterContent(''), false);
  assert.equal(mod.isPlaceholderChapterContent(null), false);
  // A long real chapter merely mentioning the phrase is not a stub.
  assert.equal(mod.isPlaceholderChapterContent(stub + ' ' + 'chữ '.repeat(80)), false);
});

test('import rejects placeholder chapters and reader hides the stub', () => {
  const importService = read('src/lib/import-service.ts');
  assert.match(importService, /isPlaceholderChapterContent\(chapter\.contentMd\)/);
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /isPlaceholderChapterContent\(chapter\.content_md\)/);
  assert.match(pages, /Chương này đang thiếu nội dung trên web/);
});

test('coin gate stays exclusive-original only', () => {
  const index = read('src/index.tsx');
  assert.match(
    index,
    /story\.work_type === 'original' && Number\(story\.is_exclusive_original\) === 1/
  );
});
