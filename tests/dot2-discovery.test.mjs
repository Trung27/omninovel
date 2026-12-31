import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  normalizeSearchText,
  scoreSearchFields,
  searchTokens,
} from '../src/lib/search-text.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('Vietnamese search normalization folds diacritics and đ', () => {
  assert.equal(normalizeSearchText('Đại Chúa Tể — Tiên Hiệp!'), 'dai chua te tien hiep');
  assert.deepEqual(searchTokens('  Độc   Tôn Tam Giới '), ['doc', 'ton', 'tam', 'gioi']);
  assert.ok(scoreSearchFields('dai chua te', [{ text: 'Đại Chúa Tể', weight: 10 }]) > 0);
  assert.ok(scoreSearchFields('tien hiep', [{ text: 'Phi Thiên Tiên Hiệp', weight: 10 }]) > 0);
  assert.ok(scoreSearchFields('nguyen ton', [{ text: 'Nguyên Tôn', weight: 10 }]) > 0);
  assert.equal(scoreSearchFields('dai khong co', [{ text: 'Đại Chúa Tể', weight: 10 }]), -1);
});

test('search scoring supports prefix and one-edit fuzzy tokens', () => {
  assert.ok(scoreSearchFields('dai chu', [{ text: 'Đại Chúa Tể', weight: 10 }]) > 0);
  assert.ok(scoreSearchFields('nguyem ton', [{ text: 'Nguyên Tôn', weight: 10 }]) > 0);
  assert.ok(
    scoreSearchFields('HNT Kira', [
      { text: 'Đại Chúa Tể', weight: 10 },
      { text: 'HNT Kira', weight: 7 },
    ]) > 0
  );
});

test('suggestions API is allowlisted, published-only and age-gated', () => {
  const api = read('src/routes/phase3-api.ts');
  assert.match(api, /\/search\/suggestions/);
  assert.match(api, /ageGateAccepted: getCookie\(c, 'omninovel_age_ok'\) === '1'/);
  const svc = read('src/lib/novel-service.ts');
  const start = svc.indexOf('async function listSearchCandidates');
  const end = svc.indexOf('export async function browseStories', start);
  const searchSvc = svc.slice(start, end);
  assert.match(searchSvc, /PUBLIC_STORY_WHERE_SQL/);
  assert.match(svc, /PUBLIC_STORY_WHERE_SQL =\s*\n?\s*"s\.is_published = 1/);
  assert.match(searchSvc, /s\.rating NOT IN \('M', 'E'\)/);
  assert.doesNotMatch(searchSvc, /password_hash|source_url|cover_r2_key|epub_r2_key|u\.email/);
  assert.match(searchSvc, /original_author/);
  assert.match(searchSvc, /author_name/);
});

test('browse keyword search resolves diacritic-insensitive story ids', () => {
  const svc = read('src/lib/novel-service.ts');
  assert.match(svc, /resolveSearchStoryIds\(db, filters\.q, filters\)/g);
  assert.match(svc, /REPLACE\(s\.slug, '-', ' '\) LIKE/);
  const index = read('src/index.tsx');
  assert.match(index, /c\.req\.query\('q'\) \|\| c\.req\.query\('keyword'\)/);
});

test('header is one-row discovery with search, account menu and admin guard', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /data-omni-search/);
  assert.match(layout, /name="keyword"/);
  assert.match(layout, /\/api\/search\/suggestions/);
  assert.match(layout, /omni_search_history/);
  assert.match(layout, /ArrowDown/);
  assert.match(layout, /AbortController/);
  assert.match(layout, /Khám phá ▾/);
  assert.match(layout, /account-summary/);
  assert.match(layout, /\{isAdmin && <a class="dropdown-link" href="\/admin">/);
  assert.doesNotMatch(layout, /title=\{`Hồ sơ tài khoản \(\$\{user\.email\}\)`\}/);
  const headerStart = layout.indexOf('<header class="topbar">');
  const headerEnd = layout.indexOf('</header>', headerStart);
  const header = layout.slice(headerStart, headerEnd);
  assert.doesNotMatch(header, /Trang Chủ<\/a>\s*<a href="\/browse" class=\{`nav-link/);
  assert.match(header, /mobile-search-row/);
  assert.match(header, /min-height:44px|header-icon-btn/);
  // Hotfix: magnifier lives in the round submit button, not left of the input.
  assert.equal((header.match(/<SearchIcon \/>/g) || []).length, 3);
  assert.equal((header.match(/class="omni-search-submit" aria-label="Tìm kiếm"><SearchIcon \/><\/button>/g) || []).length, 2);
  assert.doesNotMatch(header, /class="omni-search-submit"[^>]*>→</);
  assert.doesNotMatch(header, /omni-search-box">\s*<SearchIcon \/>/);
  assert.doesNotMatch(header, /⌕/);
  assert.match(layout, /\.omni-search-icon \{[^}]*width: 20px; height: 20px;/);
  assert.match(layout, /\.omni-search-box \{[^}]*align-items: center;[^}]*height: 50px;/);
  assert.match(layout, /\.omni-search-input \{[^}]*height: 100%;[^}]*padding: 0;/);
  assert.match(layout, /\.account-summary \{[^}]*height: 50px;/);
  assert.match(layout, /\.omni-search \{[^}]*margin: 0;/);
});

test('home keeps featured above personalized for every A/B variant', () => {
  const pages = read('src/ui/pages.tsx');
  const homeStart = pages.indexOf('export const HomePage');
  const home = pages.slice(homeStart);
  assert.doesNotMatch(home, /abVariant === '[AB]' \? personalizedSection/);
  const featuredPos = home.indexOf('⭐ Truyện Đề Cử');
  const personalizedPos = home.indexOf('{personalizedSection}');
  assert.ok(featuredPos >= 0 && personalizedPos > featuredPos);
});

test('hotfix4: featured carousel loops seamlessly through end clones', () => {
  const pages = read('src/ui/pages.tsx');
  const start = pages.indexOf('Seamless infinite featured carousel');
  const end = pages.indexOf('Homepage Taste Collections', start);
  const carousel = pages.slice(start, end);
  assert.ok(start >= 0 && end > start);
  // Clone of last slide is prepended and clone of first appended.
  assert.match(carousel, /insertBefore\(prepareClone\(realSlides\[totalSlides - 1\]\), realSlides\[0\]\)/);
  assert.match(carousel, /appendChild\(prepareClone\(realSlides\[0\]\)\)/);
  assert.match(carousel, /clone\.dataset\.featuredClone = 'true'/);
  assert.match(carousel, /clone\.setAttribute\('aria-hidden', 'true'\)/);
  // Wrap moves one physical step into a clone, then rebases instantly.
  assert.match(carousel, /animateTo\(pos \+ delta\)/);
  assert.match(carousel, /if \(pos === 0\) instantTo\(totalSlides\)/);
  assert.match(carousel, /else if \(pos === totalSlides \+ 1\) instantTo\(1\)/);
  assert.match(carousel, /track\.style\.scrollBehavior = 'auto'/);
  // Adjacent dot jumps across the boundary also travel through the clone.
  assert.match(carousel, /current === totalSlides - 1 && target === 0\) animateTo\(totalSlides \+ 1\)/);
  assert.match(carousel, /current === 0 && target === totalSlides - 1\) animateTo\(0\)/);
  // Native swipe settles on a clone and rebases; autoplay pauses politely.
  assert.match(carousel, /Native swipe\/drag/);
  assert.match(carousel, /prefers-reduced-motion: reduce/);
  assert.match(carousel, /visibilitychange/);
  assert.match(carousel, /focusin/);
  assert.doesNotMatch(carousel, /jumpFeaturedCarousel\(curSlide \+ delta\)/);
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\) \{\s*\.featured-track \{ scroll-behavior: auto; \}/);
});

test('StoryCard standardizes cover, placeholder, creator, updated time and zero metrics', () => {
  const pages = read('src/ui/pages.tsx');
  const start = pages.indexOf('const StoryCard:');
  const end = pages.indexOf('export const HomePage:', start);
  const card = pages.slice(start, end);
  assert.match(card, /story-cover-placeholder/);
  assert.match(card, /story-cover-placeholder-title/);
  assert.match(card, /alt=\{`Bìa truyện \$\{story\.title\}`\}/);
  assert.match(card, /coverImageAttrs\(story\.cover_url, priority, eagerCover\)/);
  assert.match(card, /formatStoryCreatorLineVi\(story\)/);
  assert.match(card, /formatRelativeTimeVi/);
  assert.match(card, /story\.views > 0/);
  assert.match(card, /ratingAvg > 0 && \(story\.review_count \|\| 0\) > 0/);
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /\.story-cover-wrap \{ width: 156px; aspect-ratio: 2 \/ 3;/);
  assert.match(layout, /@media \(max-width: 420px\)[\s\S]*?\.story-cover-wrap \{ width: 104px; \}/);
  assert.match(layout, /-webkit-line-clamp: 2/);
});

test('homepage order follows reader intent and Hot supports real periods', () => {
  const pages = read('src/ui/pages.tsx');
  const homeStart = pages.indexOf('export const HomePage:');
  const homeEnd = pages.indexOf('export const BrowsePage:', homeStart);
  const home = pages.slice(homeStart, homeEnd);
  const markers = [
    '⭐ Truyện Đề Cử',
    '🔥 Truyện Hot',
    '🆕 Mới Cập Nhật',
    '🌱 Mới Đăng / Mới Lên Kệ',
    '✅ Truyện Hoàn Thành',
    '<h2>🏆 Bảng Xếp Hạng</h2>',
    'Thể loại phổ biến',
  ];
  const positions = markers.map((marker) => home.indexOf(marker));
  assert.ok(positions.every((pos) => pos >= 0), markers.join(', '));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  for (const period of ['hour', 'day', 'week', 'month']) {
    assert.match(home, new RegExp(`data-hot-period="${period}"`));
  }
  assert.match(home, /loadHot/);
  assert.match(home, /searchParams\.set\('hot', period\)/);
  const svc = read('src/lib/novel-service.ts');
  assert.match(svc, /hour: '-1 hour'/);
  assert.match(svc, /HAVING SUM\(COALESCE\(view_count, 1\)\) > 0/);
});

test('browse has active chips, facet search and mobile filter toggle', () => {
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /active-filter-chips/);
  assert.match(pages, /Xóa tất cả/);
  assert.match(pages, /browse-filter-toggle/);
  assert.match(pages, /Tìm trong danh sách thể loại/);
  assert.match(pages, /buildBrowseHrefClear/);
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /\.browse-filter-form \{ display: none !important; \}/);
});

test('ranking supports hour period plus category/status filters and metric note', () => {
  const pages = read('src/ui/pages.tsx');
  assert.match(pages, /period: 'hour'/);
  assert.match(pages, /name="category"/);
  assert.match(pages, /name="status"/);
  assert.match(pages, /điểm Bayesian/);
  const svc = read('src/lib/novel-service.ts');
  assert.match(svc, /category\?: string/);
  assert.match(svc, /status\?: string/);
});

test('hotfix3: personalized grid cells are equal height with reason pinned to bottom', () => {
  const pages = read('src/ui/pages.tsx');
  const layout = read('src/ui/layout.tsx');
  assert.match(pages, /id="home-personalized-list" class="grid grid-2 reco-grid"/);
  assert.match(pages, /<div class="reco-item" data-recommendation-id=\{item\.story\.id\}>/);
  assert.match(pages, /<div class="reco-actions">\s*<span class="pill reco-reason"/);
  assert.doesNotMatch(pages, /justify-content:space-between;gap:8px;align-items:center;margin-top:6px/);
  assert.match(layout, /\.reco-grid \{ grid-auto-rows: 1fr; \}/);
  assert.match(layout, /\.reco-item \{ display: flex; flex-direction: column; height: 100%;/);
  assert.match(layout, /\.reco-item > \.story-card \{ flex: 1; \}/);
  assert.match(layout, /\.story-grid \{ grid-auto-rows: 1fr; \}/);
  // Badge row must never clip category badges behind a fixed height.
  assert.match(layout, /\.story-card-badges \{[^}]*min-height: 58px; height: auto; overflow: visible;/);
  assert.doesNotMatch(layout, /\.story-card-badges \{[^}]*height: 58px; overflow: hidden;/);
  assert.match(layout, /\.story-card-title \{[^}]*min-height: 2\.64em;/);
  assert.match(layout, /\.story-card-summary \{[^}]*min-height: 4\.65em;/);
});

test('hotfix3: client inline scripts have no single-backslash escapes eaten by template literals', () => {
  // Inside `__html: \`...\`` template literals, a single \' or \/ or \d is
  // consumed by the template, producing invalid client JS (this killed
  // switchOmniTheme: the whole layout script failed to parse).
  for (const file of ['src/ui/layout.tsx', 'src/ui/pages.tsx']) {
    const src = read(file);
    const bad = [];
    src.split('\n').forEach((line, i) => {
      // Server-side regexes (outside client templates) are fine; only flag
      // lines that are clearly client script (var/function/window/document
      // or string-concatenated HTML with onclick handlers).
      if (!/(window\.|document\.|var |function |onclick=|onsubmit=|activePExcerpt|ttsSysVoices|renderClientComment|spoiler)/.test(line)) return;
      if (/(?<!\\)\\['/sd]/.test(line)) bad.push(`${file}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
    assert.deepEqual(bad, [], bad.join('\n'));
  }
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /function switchOmniTheme\(theme\)/);
  assert.match(layout, /localStorage\.setItem\('omni_theme', theme\)/);
  assert.match(layout, /data-set-theme="light" onclick="switchOmniTheme\('light'\)"/);
});
