import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

const read = (p) => readFileSync(path.join(root, p), 'utf8');
const novel = await bundle('src/lib/novel-service.ts', 'omninovel-tester2-');

const rows = [
  { id: 'dau-la', slug: 'dau-la-dai-luc', title: 'Đấu La Đại Lục', summary: '', original_author: '', author_name: 'A', author_username: 'a', category_name: 'Huyền Huyễn', tags_text: '', views: 5, last_chapter_at: '2026-01-01' },
  { id: 'weak-summary', slug: 'thap-nien-70', title: 'Thập Niên 70', summary: 'Nàng là người tranh đấu vì gia đình', original_author: '', author_name: 'B', author_username: 'b', category_name: 'Ngôn Tình', tags_text: '', views: 9999, last_chapter_at: '2026-12-31' },
  { id: 'weak-cross', slug: 'cung-dinh', title: 'Cung Đình Ký', summary: 'Nàng là phi tần', original_author: '', author_name: 'C', author_username: 'c', category_name: 'Ngôn Tình', tags_text: 'Cung Đấu', views: 8888, last_chapter_at: '2026-12-31' },
  { id: 'phrase-summary', slug: 'truyen-khac', title: 'Truyện Khác', summary: 'Thế giới Đấu La rộng lớn', original_author: '', author_name: 'D', author_username: 'd', category_name: 'Huyền Huyễn', tags_text: '', views: 1, last_chapter_at: '2026-01-01' },
];
function fakeDb(calls) {
  return { prepare(sql) { return { bind(...args) { calls.push({ sql, args }); return {
    all: async () => ({ results: sql.includes('tags_text') ? rows : [] }),
    first: async () => ({ cnt: rows.length }),
  }; } }; } };
}

test('short-token query drops scattered summary/tag matches (Đấu La vs là)', async () => {
  for (const q of ['Đấu La', 'dau la']) {
    const ids = await novel.resolveSearchStoryIds(fakeDb([]), q, { maxChapters: 100 });
    assert.deepEqual(ids.sort(), ['dau-la', 'phrase-summary'], q);
  }
});

test('FTS prefilter ANDs folded tokens', async () => {
  const calls = [];
  await novel.resolveSearchStoryIds(fakeDb(calls), 'Đấu La');
  const fts = calls.find((c) => c.sql.includes('stories_fts MATCH'));
  assert.ok(fts.args.some((a) => a === '"dau"* AND "la"*'));
});

test('reader papers own accent-text; theme switch has no transition flash', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /data-reader-bg="paper"\][^}]*--accent-text: #fff9f0/);
  assert.match(layout, /data-reader-bg="light"\][^}]*--accent-text: #ffffff/);
  assert.match(layout, /html\.theme-switching \*/);
  assert.match(layout, /reader-tab-btn:focus-visible/);
});

test('coin gate wording separates early-access from coin lock; ledger empty state', () => {
  const mon = read('src/ui/monetization-pages.tsx');
  assert.match(mon, /VIP đọc miễn phí ngay/);
  assert.doesNotMatch(mon, /VIP chỉ \{vipPriceCoins/);
  assert.match(mon, /id="lich-su-xu"/);
  assert.match(mon, /Chưa có giao dịch xu nào/);
  assert.match(mon, /href="\/xu#lich-su-xu"/);
});

test('TOC badges coin/early-access chapters from gate data', () => {
  const svc = read('src/lib/novel-service.ts');
  const pages = read('src/ui/pages.tsx');
  assert.match(svc, /coinGate,/);
  assert.match(pages, /chapterGateBadge/);
  assert.match(pages, /Đọc sớm VIP/);
});
