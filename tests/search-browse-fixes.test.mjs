import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';
import { scoreSearchFields } from '../src/lib/search-text.ts';

const read = (p) => readFileSync(path.join(root, p), 'utf8');
const novel = await bundle('src/lib/novel-service.ts', 'omninovel-search-browse-');
const pages = await bundle('src/ui/pages.tsx', 'omninovel-search-browse-pages-');

// The exact-title story is older and far less viewed than the loose
// matches, so any recency/views ordering buries it (the reported bug:
// "Ngạo Thế Đan Thần" at position ~12 of 26).
const candidates = [
  {
    id: 'loose-newer',
    slug: 'ngao-the-dan-than-chi-lo',
    title: 'Ngạo Thế Đan Thần Chi Lộ',
    summary: '',
    original_author: '',
    author_name: 'Ai Đó',
    author_username: 'aido',
    category_name: 'Tiên Hiệp',
    tags_text: '',
    views: 99999,
    last_chapter_at: '2026-12-31 00:00:00',
  },
  {
    id: 'loose-scattered',
    slug: 'dan-than-ngao-the',
    title: 'Đan Thần Ngạo Thế',
    summary: '',
    original_author: '',
    author_name: 'Ai Đó',
    author_username: 'aido',
    category_name: 'Tiên Hiệp',
    tags_text: '',
    views: 50000,
    last_chapter_at: '2026-12-30 00:00:00',
  },
  {
    id: 'exact',
    slug: 'ngao-the-dan-than',
    title: 'Ngạo Thế Đan Thần',
    summary: '',
    original_author: '',
    author_name: 'Ai Đó',
    author_username: 'aido',
    category_name: 'Tiên Hiệp',
    tags_text: '',
    views: 10,
    last_chapter_at: '2020-01-01 00:00:00',
  },
];

function fakeDb(calls) {
  return {
    prepare(sql) {
      return {
        bind(...args) {
          calls.push({ sql, args });
          return {
            all: async () => ({
              results: sql.includes('tags_text') ? candidates : [],
            }),
            first: async () => ({ cnt: candidates.length }),
          };
        },
      };
    },
  };
}

test('exact title outscores looser matches, with and without diacritics', () => {
  for (const q of ['Ngạo Thế Đan Thần', 'ngao the dan than']) {
    const exact = scoreSearchFields(q, [{ text: 'Ngạo Thế Đan Thần', weight: 10 }]);
    const longer = scoreSearchFields(q, [{ text: 'Ngạo Thế Đan Thần Chi Lộ', weight: 10 }]);
    const scattered = scoreSearchFields(q, [{ text: 'Đan Thần Ngạo Thế', weight: 10 }]);
    assert.ok(exact > longer, `${q}: exact ${exact} > longer ${longer}`);
    assert.ok(exact > scattered, `${q}: exact ${exact} > scattered ${scattered}`);
  }
});

test('keyword browse keeps relevance order in SQL (exact title first)', async () => {
  for (const q of ['Ngạo Thế Đan Thần', 'ngao the dan than']) {
    const calls = [];
    await novel.browseStoriesPaginated(fakeDb(calls), { q, sort: 'relevance', limit: 20, page: 1 });
    const main = calls.find((c) => c.sql.includes('INSTR('));
    assert.ok(main, `${q}: main query orders by ranked ids, not recency`);
    assert.doesNotMatch(main.sql, /ORDER BY s\.last_chapter_at DESC\s+LIMIT/);
    // Binds: ranked ids for the IN filter, one comma-joined ranked list
    // for the INSTR order (keeps D1's 100-parameter limit), then
    // pageSize/offset. Exact title must lead both.
    const ranked = main.args.slice(0, candidates.length);
    assert.equal(ranked[0], 'exact', `${q}: exact title ranked first`);
    assert.equal(main.args[candidates.length], ranked.join(','));
    assert.deepEqual(main.args.slice(-2), [20, 0]);
  }
});

test('explicit sort still wins over relevance for keyword browse', async () => {
  const calls = [];
  await novel.browseStoriesPaginated(fakeDb(calls), {
    q: 'Ngạo Thế Đan Thần',
    sort: 'views',
    limit: 20,
    page: 1,
  });
  const main = calls.find((c) => c.sql.includes('FROM stories s') && c.sql.includes('LIMIT ? OFFSET ?') && !c.sql.includes('tags_text'));
  assert.ok(main);
  assert.doesNotMatch(main.sql, /INSTR\(/);
  assert.match(main.sql, /ORDER BY s\.views DESC/);
});

test('browse route defaults keyword search to relevance, semantic stays out of total', () => {
  const index = read('src/index.tsx');
  assert.match(index, /searchQuery && searchQuery\.trim\(\) \? 'relevance' : 'updated'/);
  assert.match(index, /total: browseResult\.total,/);
  assert.doesNotMatch(index, /total: browseResult\.total \+/);
  assert.match(index, /semanticStories=\{semanticStories\}/);
  assert.doesNotMatch(index, /stories = \[\.\.\.keywordStories/);
});

test('category browse selects secondary categories for the badge', async () => {
  const calls = [];
  await novel.browseStoriesPaginated(fakeDb(calls), { category: 'tien-hiep', limit: 20, page: 1 });
  const main = calls.find((c) => c.sql.includes('secondary_categories'));
  assert.ok(main, 'main query selects secondary_categories');
  assert.match(main.sql, /story_categories sc JOIN categories c2/);
  assert.match(main.sql, /sc\.category_id <> s\.category_id/);
  // Category filter itself still matches primary OR secondary.
  assert.match(main.sql, /EXISTS \(SELECT 1 FROM story_categories/);
});

function storyRow(overrides = {}) {
  return {
    id: 's1',
    slug: 'truyen-mau',
    title: 'Truyện Mẫu',
    summary: 'Tóm tắt.',
    cover_url: null,
    rating: 'G',
    status: 'ongoing',
    work_type: 'translated',
    audience: 'male',
    chapter_count: 10,
    views: 100,
    kudos_count: 0,
    nominations_count: 0,
    rating_avg: 0,
    review_count: 0,
    last_chapter_at: '2026-12-31 00:00:00',
    updated_at: '2026-12-31 00:00:00',
    author_name: 'Ai Đó',
    category_name: 'Huyền Huyễn',
    category_slug: 'huyen-huyen',
    secondary_categories: '',
    ...overrides,
  };
}

async function renderBrowse(props) {
  return String(await pages.BrowsePage(props).toString());
}

test('nonsense keyword shows empty state; semantic suggestions are separate and uncounted', async () => {
  const html = await renderBrowse({
    user: null,
    stories: [],
    categories: [{ id: 'c1', slug: 'tien-hiep', name: 'Tiên Hiệp' }],
    tags: [],
    filters: { q: 'xyzabc123khongtontai', sort: 'relevance' },
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
    semanticStories: [storyRow({ id: 'sem1', slug: 'goi-y', title: 'Truyện Gợi Ý' })],
  });
  assert.match(html, /0 kết quả/);
  assert.match(html, /Không tìm thấy truyện nào khớp “xyzabc123khongtontai”/);
  assert.match(html, /Gợi ý cùng chủ đề/);
  assert.match(html, /không tính vào/);
  assert.ok(
    html.indexOf('Không tìm thấy truyện nào khớp') < html.indexOf('Gợi ý cùng chủ đề'),
    'empty state comes before the suggestion section'
  );
  assert.ok(
    html.indexOf('Gợi ý cùng chủ đề') < html.indexOf('Truyện Gợi Ý'),
    'suggested story only appears inside the suggestion section'
  );
});

test('category filter explains secondary-category matches with a Phụ badge', async () => {
  const html = await renderBrowse({
    user: null,
    stories: [storyRow({ secondary_categories: 'tien-hiep:Tiên Hiệp' })],
    categories: [
      { id: 'c1', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { id: 'c2', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    ],
    tags: [],
    filters: { category: 'tien-hiep', sort: 'updated' },
    pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    semanticStories: [],
  });
  assert.match(html, /Huyền Huyễn/);
  assert.match(html, /Phụ · Tiên Hiệp/);
  assert.match(html, /thể loại chính hoặc thể loại phụ/);
});

test('filtered category badge wins a slot even when it is the 4th secondary', async () => {
  // Tester case: "Chư Giới Tận Thế Online" filtered by Tiên Hiệp showed
  // Mạt Thế + Phụ Võng Du/Dị Năng/Đô Thị only — Tiên Hiệp was 4th in
  // storage order and sliced off, so nothing explained its presence.
  const html = await renderBrowse({
    user: null,
    stories: [storyRow({
      title: 'Chư Giới Tận Thế Online',
      category_name: 'Mạt Thế',
      category_slug: 'mat-the',
      secondary_categories: 'vong-du:Võng Du|di-nang:Dị Năng|do-thi:Đô Thị|tien-hiep:Tiên Hiệp',
    })],
    categories: [{ id: 'c1', slug: 'tien-hiep', name: 'Tiên Hiệp' }],
    tags: [],
    filters: { category: 'tien-hiep', sort: 'updated' },
    pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    semanticStories: [],
  });
  assert.match(html, /Phụ · Tiên Hiệp/);
  assert.ok(
    html.indexOf('Phụ · Tiên Hiệp') < html.indexOf('Phụ · Võng Du'),
    'filtered category badge comes first among secondary badges'
  );
  assert.equal((html.match(/>\s*Phụ · /g) || []).length, 2, 'at most 2 secondary badges so unclipped cards stay compact');
});

test('story card badge row never clips category badges (desktop + mobile)', () => {
  // Visual tester: Phụ · Tiên Hiệp existed in HTML but was invisible on
  // desktop — .story-card-badges was height:58px;overflow:hidden, slicing
  // every badge past the second row (work-type/audience/rating fill row 1-2,
  // primary+secondary categories land below the clip).
  const layout = read('src/ui/layout.tsx');
  const base = layout.match(/\.story-card-badges \{([^}]*)\}/);
  assert.ok(base, 'base badge rule exists');
  assert.match(base[1], /height: auto/);
  assert.match(base[1], /overflow: visible/);
  assert.doesNotMatch(base[1], /(^|[^-])height: \d+px/);
  assert.doesNotMatch(layout, /\.story-card-badges \{[^}]*overflow: hidden/);
});
