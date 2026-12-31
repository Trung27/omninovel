import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const layout = read('src/ui/layout.tsx');
const pages = read('src/ui/pages.tsx');
const manage = read('src/ui/manage-pages.tsx');
const convert = read('src/ui/convert-studio.tsx');
const chips = read('src/ui/category-chips.tsx');

test('reader prev/next keep a disabled box at first/last chapter (server markup)', () => {
  // Bottom bar previously rendered nothing for prev at chapter 1 and plain
  // muted text for next at the latest chapter.
  assert.match(pages, /<span class="btn is-disabled" aria-disabled="true">← Chương trước<\/span>/);
  assert.match(pages, /<span class="btn is-disabled" aria-disabled="true">Chương mới nhất<\/span>/);
  assert.doesNotMatch(pages, /Đã đến chương mới nhất/);
  // Top bar + mobile bar disabled states share the same treatment.
  assert.match(pages, /<span class="btn btn-sm is-disabled" aria-disabled="true">← Chương trước<\/span>/);
  assert.match(pages, /<span class="is-disabled" aria-disabled="true">← Trước<\/span>/);
});

test('reader pack navigation JS also renders disabled boxes, never empty slots', () => {
  assert.match(pages, /prevSlot\.innerHTML = '<span class="btn is-disabled" aria-disabled="true">← Chương trước<\/span>';/);
  assert.match(pages, /nextSlot\.innerHTML = '<span class="btn is-disabled" aria-disabled="true">Chương mới nhất<\/span>';/);
  assert.doesNotMatch(pages, /prevSlot\.innerHTML = '';/);
});

test('disabled reader nav buttons keep the same box and are not clickable', () => {
  assert.match(layout, /\.btn\.is-disabled, span\.btn\[aria-disabled="true"\] \{\s*opacity: 0\.45; cursor: not-allowed; pointer-events: none;/);
  assert.match(layout, /#reader-prev-slot \.btn, #reader-next-slot \.btn \{\s*min-width: 9\.5rem; min-height: 44px;/);
  assert.match(layout, /\.reader-top-nav \{\s*display: grid; grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\);/);
  assert.match(layout, /\.reader-mobile-bar \.is-disabled \{[\s\S]{0,200}border: 1px solid var\(--border\); border-radius: 11px;/);
});

test('category multi-select is chips of real category_ids checkboxes, no native select multiple', () => {
  assert.match(chips, /type="checkbox"\s+name="category_ids"/);
  assert.match(chips, /checked=\{selectedIds\.includes\(c\.id\)\}/);
  for (const src of [pages, manage, convert]) {
    assert.doesNotMatch(src, /<select name="category_ids" multiple/);
    assert.match(src, /<CategoryChips categories=\{categories\}/);
  }
  assert.match(manage, /<CategoryChips categories=\{categories\} selectedIds=\{categoryIds\} \/>/);
  assert.match(layout, /\.cat-chip:has\(input:checked\)/);
});

test('repeated category_ids values are parsed as an array on story/import endpoints', () => {
  const api = read('src/routes/api.ts');
  assert.equal((api.match(/parseBody\(\{ all: true \}\)/g) || []).length, 2);
  assert.match(read('src/routes/dot5-api.ts'), /parseBody\(\{ all: true \}\)/);
  assert.match(read('src/routes/phase3-api.ts'), /Array\.isArray\(body\.category_ids\)/);
});

test('studio meta grids align to top so schedule note cannot offset neighbours', () => {
  assert.match(layout, /form \.studio-meta-grid \{ align-items: start; \}/);
  assert.match(layout, /\.studio-meta-grid \.input:not\(textarea\), \.studio-meta-grid select \{ height: 44px; \}/);
  assert.match(manage, /grid grid-3 studio-meta-grid/);
  assert.match(manage, /Lịch đăng truyện<\/label><VnDateTimeInput name="scheduled_publish_at" value=\{story\.scheduled_publish_at\} \/><div class="muted field-note">/);
  assert.match(pages, /grid grid-2 studio-meta-grid/);
  assert.match(convert, /studio-meta-grid/);
});

test('studio field grids wrap by width instead of slicing text in narrow cards', () => {
  assert.match(layout, /\.card form \.grid-3, form\.grid-3 \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 190px\), 1fr\)\); \}/);
  assert.match(layout, /\.card form \.grid-2, form\.grid-2 \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 240px\), 1fr\)\); \}/);
  assert.match(layout, /\.card form \.field-note,\s*\.card form div\.muted \{\s*white-space: normal; overflow: visible;/);
});

test('studio select options and placeholders fit narrow columns, detail moves to hints', () => {
  for (const src of [pages, manage, convert]) {
    assert.doesNotMatch(src, /Truyện Nam \(|Truyện Nữ \(/);
    assert.doesNotMatch(src, /13\+ — Thanh thiếu niên/);
    assert.doesNotMatch(src, /placeholder="[^"]*để trống nếu công khai/);
    assert.doesNotMatch(src, /placeholder="Tên nhân vật chính, phân cách bằng dấu phẩy"/);
  }
  assert.match(pages, /placeholder="VD: Nguyễn Văn A, Trần Thị B" \/><div class="muted field-note">Nhiều nhân vật cách nhau bằng dấu phẩy\.<\/div>/);
  assert.match(pages, /placeholder="Mật khẩu chương \(tùy chọn\)" \/><div class="muted field-note">Để trống nếu chương công khai\.<\/div>/);
  assert.match(convert, /placeholder="Mật khẩu chương \(tùy chọn\)" \/><div class="muted field-note">Để trống nếu chương công khai\.<\/div>/);
  assert.match(manage, /placeholder="Mật khẩu chương \(tùy chọn\)" \/><div class="muted field-note">Để trống nếu chương công khai\.<\/div>/);
});
