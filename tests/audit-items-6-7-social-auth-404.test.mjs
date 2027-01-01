import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundle } from './helpers.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const layout = read('src/ui/layout.tsx');
const pages = read('src/ui/pages.tsx');
const monetization = read('src/ui/monetization-pages.tsx');
const index = read('src/index.tsx');

test('item 6: official Facebook/TikTok/YouTube links in footer and /lien-he', () => {
  // Single source of truth with the exact official URLs.
  assert.match(layout, /https:\/\/www\.facebook\.com\/thegioimoiomninovel/);
  assert.match(layout, /https:\/\/www\.tiktok\.com\/@th\.gii\.mi\.omninov/);
  assert.match(layout, /@th\.gii\.mi\.omninov/);
  assert.match(layout, /https:\/\/www\.youtube\.com\/@thegioimoiomninovel/);
  // External links open safely in a new tab.
  assert.match(layout, /target="_blank"\s*\n\s*rel="noopener noreferrer"/);
  // Footer renders them; the contact page reuses the same component.
  assert.match(layout, /Kênh chính thức:[\s\S]{0,120}<SocialLinks \/>/);
  assert.match(monetization, /import \{ Layout, SocialLinks \} from '\.\/layout';/);
  assert.match(monetization, /Kênh chính thức[\s\S]{0,600}<SocialLinks showDetail \/>/);
});

test('item 7: /auth hides the form when a server session exists', () => {
  // Both the Clerk pane and the native form are gated on !user; the
  // signed-in state shows account links + logout instead.
  assert.match(pages, /\{!user && clerkActive && clerkConfig && \(/);
  assert.match(pages, /\{!user && \(showLegacy \|\| !clerkActive\) && \(/);
  assert.match(pages, /Bạn đã đăng nhập/);
  assert.match(pages, /href="\/profile" class="btn btn-sm">👤 Tài khoản của tôi</);
  assert.match(pages, /<form action="\/api\/auth\/logout" method="post" style="margin:0;">\s*\n\s*<button type="submit" class="btn btn-sm">Đăng xuất<\/button>/);
  // The route passes the server-side session user into the page.
  assert.match(index, /const renderAuthHandler = async \(c: any\) => \{\s*\n\s*const user = c\.get\('user'\);/);
});

test('item 7: 404 pages use the full site layout (header/footer)', () => {
  assert.match(index, /app\.notFound\(\(c\) => \{[\s\S]{0,400}return c\.html\(<NotFoundPage user=\{c\.get\('user'\) \|\| null\} \/>, 404\);/);
  // API 404s stay JSON.
  assert.match(index, /c\.req\.path\.startsWith\('\/api\/'\)[\s\S]{0,120}c\.json\(\{ error: 'Không tìm thấy tài nguyên\.' \}, 404\)/);
  // Story detail 404s are no longer bare text.
  assert.match(index, /<NotFoundPage user=\{user\} message="Không tìm thấy truyện này\." \/>, 404/);
  assert.match(index, /<NotFoundPage user=\{user\} message="Tác phẩm này đang tạm ẩn\." \/>, 404/);
  assert.doesNotMatch(index, /c\.text\('Không tìm thấy truyện\.', 404\)/);
  // NotFoundPage itself is wrapped in Layout with noIndex.
  assert.match(pages, /<Layout title="Không Tìm Thấy Trang" user=\{user\} activePath="" noIndex>/);
});

test('item 7: studio fields no longer truncate label/textarea/select text', () => {
  // Labels wrap instead of one-line ellipsis.
  assert.match(
    layout,
    /\.studio-meta-grid > div > label\.muted,[\s\S]{0,300}white-space: normal; overflow: visible; text-overflow: clip;/
  );
  // Textareas keep their rows; single-line fields keep a diacritic-safe
  // line box and select text clears the chevron.
  assert.match(layout, /\.studio-meta-grid textarea \{ height: auto; min-height: 44px; \}/);
  assert.match(layout, /\.card form textarea\[rows="4"\] \{ height: auto; min-height: 118px; \}/);
  assert.match(layout, /\.card form \.input:not\(textarea\), \.card form select \{ line-height: 1\.45; \}/);
  assert.match(layout, /\.card form select \{ padding-right: 32px; \}/);
  // 3-column meta grids widen to 2 columns on medium screens.
  assert.match(
    layout,
    /@media \(min-width: 821px\) and \(max-width: 1100px\) \{\s*\n\s*\.card form \.grid-3 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/
  );
});

test('item 7: lazy covers show a skeleton placeholder, no layout shift', () => {
  assert.match(layout, /\.story-cover-wrap, \.featured-cover-box \{[\s\S]{0,400}animation: omni-cover-skeleton/);
  assert.match(layout, /img\.story-cover \{\s*\n\s*aspect-ratio: 2 \/ 3;/);
  assert.match(layout, /\.story-cover-wrap \{ width: 156px; aspect-ratio: 2 \/ 3; height: auto;/);
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\) \{\s*\n\s*\.story-cover-wrap, \.featured-cover-box \{ animation: none; \}/);
});

test('item 7: cua-tran-vu alias resolves to the canonical cua-huyen-vu slug', async () => {
  const dot6 = await bundle('src/lib/dot6-service.ts');
  assert.equal(
    dot6.staticStorySlugAlias('cua-tran-vu-ngu-gat-be-ha-doi-tao-phan'),
    'cua-huyen-vu-ngu-gat-be-ha-doi-tao-phan'
  );
  assert.equal(
    dot6.staticStorySlugAlias('chu-gioi-tan-the-online'),
    'chu-gioi-tan-the-online-ngay-tan-cua-the-gioi'
  );
  // The canonical slug itself and unrelated slugs are untouched.
  assert.equal(dot6.staticStorySlugAlias('cua-huyen-vu-ngu-gat-be-ha-doi-tao-phan'), null);
  assert.equal(dot6.staticStorySlugAlias('chu-gioi-tan-the-online-ngay-tan-cua-the-gioi'), null);
  assert.equal(dot6.staticStorySlugAlias('bien-di-the-gioi'), null);
  // Resolver safety: a real story slug wins, DB history wins over the
  // static alias, and the alias target must still exist.
  const src = read('src/lib/dot6-service.ts');
  assert.match(src, /if \(current\) return null;/);
  assert.match(src, /if \(row\?\.slug && row\.slug !== slug\) return row\.slug;[\s\S]{0,200}staticStorySlugAlias\(slug\)/);
});
