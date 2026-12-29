import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const pages = read('src/ui/pages.tsx');
const layout = read('src/ui/layout.tsx');
const api = read('src/routes/dot6-api.ts');

// Real iPhone report 2026-12-29: as a guest, "Dành riêng cho bạn" cards
// (Vị Ngọt Trái Cấm, Biến Dị Thế Giới) had no cover frame at all and tall
// empty bodies. Members were fine because their cards are server-rendered
// with StoryCard; guests load /api/recommendations and build cards in JS,
// and that JS template never emitted the cover even though the API returns
// cover_url.
test('recommendations API exposes cover_url for guest cards', () => {
  assert.match(api, /cover_url: story\.cover_url \|\| null,/);
});

test('guest recommendation template renders the 2:3 cover frame', () => {
  const guestTemplate = pages.slice(pages.indexOf("fetch('/api/recommendations"));
  assert.ok(guestTemplate.length > 0, 'guest recommendations fetch not found');
  // Cover image: real cover, alt naming the story, lazy, intrinsic 2:3 size.
  assert.match(guestTemplate, /s\.cover_url/);
  assert.match(guestTemplate, /<img src="' \+ esc\(s\.cover_url\) \+ '" alt="Bìa truyện ' \+ esc\(s\.title\)/);
  assert.match(guestTemplate, /class="story-cover" width="360" height="540" loading="lazy" decoding="async"/);
  // Same cover frame/link as the server StoryCard.
  assert.match(guestTemplate, /class="story-cover-wrap" aria-label="Đọc ' \+ esc\(s\.title\)/);
  // Missing cover falls back to the standard placeholder, not an empty frame.
  assert.match(guestTemplate, /story-cover story-cover-placeholder/);
  assert.match(guestTemplate, /story-cover-placeholder-title/);
  // Reason chip + hide button survive the cover fix.
  assert.match(guestTemplate, /reco-reason/);
  assert.match(guestTemplate, /hideOmniRecommendation/);
  assert.match(guestTemplate, /Không quan tâm/);
});

test('mobile recommendation rows size to content, not the tallest row', () => {
  assert.match(
    layout,
    /@media \(max-width: 820px\) \{\s*\.reco-grid \{ grid-auto-rows: auto; \}\s*\.reco-item \{ height: auto; \}/
  );
  assert.match(layout, /\.reco-grid \.story-card \{\s*content-visibility: auto; contain-intrinsic-size: auto 210px;/);
  // Cover frame keeps the standard 2:3 ratio the guest template relies on.
  assert.match(layout, /\.story-cover-wrap \{ width: 156px; aspect-ratio: 2 \/ 3;/);
});
