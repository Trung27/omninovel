import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const slogan = 'Thế Giới Mới — nơi bước vào thế giới mộng tưởng của bạn.';

test('homepage hero and SEO description use the new slogan', () => {
  const pages = read('src/ui/pages.tsx');
  assert.ok(pages.includes(`>${slogan}</p>`), 'hero subtitle');
  assert.ok(pages.includes(`description="${slogan}`), 'SEO description');
  assert.doesNotMatch(pages, /Đọc truyện đang hot, chương mới nhất và những bộ hoàn thành đáng cày/);
});

test('PWA manifest description uses the new slogan', () => {
  assert.ok(read('src/index.tsx').includes(`description: '${slogan}`));
});
