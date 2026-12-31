import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const layout = read('src/ui/layout.tsx');
const schema = read('src/lib/dot5-schema.ts');
const component = read('src/ui/datetime-vn.tsx');

test('all single-line studio fields share one 44px height and equal columns', () => {
  assert.match(layout, /\.card form \.input:not\(textarea\), \.card form select \{ height: 44px; min-height: 44px; \}/);
  assert.match(layout, /\.card form \.grid-2 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.match(layout, /\.card form \.grid-3 \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  // Textareas keep their rows (min-height only): a fixed 44px height
  // squashed the 2-row SEO description to one visible line.
  assert.match(layout, /\.studio-meta-grid textarea \{ height: auto; min-height: 44px; \}/);
  assert.match(layout, /\.cat-chip-grid \{ max-height: 148px; overflow-y: auto; \}/);
});

test('schedule fields use dd/mm/yyyy hh:mm masked input with calendar button', () => {
  for (const f of ['src/ui/pages.tsx', 'src/ui/manage-pages.tsx', 'src/ui/convert-studio.tsx']) {
    const src = read(f);
    assert.doesNotMatch(src, /type="datetime-local" name="scheduled_publish_at"/, f);
    assert.match(src, /<VnDateTimeInput name="scheduled_publish_at"/, f);
  }
  assert.match(component, /placeholder="dd\/mm\/yyyy hh:mm"/);
  assert.match(component, /vn-datetime-btn/);
  assert.match(layout, /initVnDateTime/);
  assert.match(layout, /showPicker/);
  assert.match(layout, /replace\(\/\\\\D\/g/);
});

test('server parses dd/mm/yyyy hh:mm as Vietnam time and rejects invalid dates', () => {
  assert.match(schema, /Vietnamese masked input dd\/mm\/yyyy hh:mm/);
  assert.match(schema, /check\.getUTCDate\(\) !== day/);
  assert.match(schema, /\+07:00/);
});

test('private studio pages are never served from stale browser cache', () => {
  const index = read('src/index.tsx');
  assert.match(index, /Cache-Control', 'private, no-store'/);
  assert.match(index, /studio\|convert-studio/);
});

test('studio form labels are Vietnamese', () => {
  for (const f of ['src/ui/pages.tsx', 'src/ui/manage-pages.tsx', 'src/ui/convert-studio.tsx']) {
    assert.match(read(f), />Tiêu đề SEO</, f);
    assert.match(read(f), />Mô tả SEO</, f);
    assert.doesNotMatch(read(f), />SEO (title|description)</, f);
  }
});
