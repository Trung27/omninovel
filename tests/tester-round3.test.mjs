import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('related stories: exclusive originals do not leak into translated story pages', () => {
  const src = read('src/lib/novel-service.ts');
  assert.match(src, /storyIsExclusive\} = 1 OR COALESCE\(s\.is_exclusive_original, 0\) = 0/);
});

test('register form: password rule hint and required terms agreement', () => {
  const ui = read('src/ui/pages.tsx');
  assert.match(ui, /Mật khẩu cần tối thiểu 6 ký tự/);
  assert.match(ui, /name="agree_terms" value="1" required/);
  assert.match(ui, /href="\/terms"/);
  assert.match(ui, /href="\/privacy"/);
  const api = read('src/routes/api.ts');
  assert.match(api, /form\.agree_terms/);
});
