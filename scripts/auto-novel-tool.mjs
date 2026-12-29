import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';
import { load } from 'file:///D:/truyenfull/node_modules/cheerio/dist/esm/index.js';
import { parseEpub } from 'file:///D:/epub-novel-parser/src/parser.js';

const ACCOUNT_ID = 'e2791a6250da21eeb192cef487854851';
const D1_DB_ID = '53fa8673-2e51-4166-9572-ad624f297b48';
const BUCKET_NAME = 'omninovel-media';
const CDN_BASE = 'https://cdn.thegioimoiomninovel.id.vn';

const OMNINOVEL_DIR = 'D:\\omninovel';
const TRUYENFULL_DIR = 'D:\\truyenfull';
const TRUYENHH_DIR = 'D:\\truyenhh-epub';
const WORK_DB_DIR = 'D:\\epub-novel-parser\\output-auto-tool';

const DEFAULT_AUTHOR_ID = 'usr-4a85554d-985';
const DEFAULT_PSEUD_ID = 'psd-abaa1f4d-7';
const DEFAULT_PSEUD_NAME = 'HNT Kira';

const FETCH_TIMEOUT_MS = 15000;
const DOWNLOAD_DELAY_MS = 1200;

const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith('--') ? args[0] : 'all';

function getArg(name, defVal) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : defVal;
}
const hasFlag = (name) => args.includes(name);

function printHelp() {
  console.log(`
OmniNovel Auto Novel Tool
Cách dùng:
  node scripts/auto-novel-tool.mjs [command] [options]

Commands:
  all      Chạy Audit dọn dẹp trước, sau đó Import truyện mới (mặc định)
  audit    Kiểm tra & dọn dẹp truyện lỗi 429, vi phạm, trùng lặp trên D1 + R2
  import   Tải, kiểm duyệt và đăng truyện mới từ nguồn lên R2 + D1

Options:
  --source <url>       URL nguồn truyện (mặc định: https://truyenfull.live/the-loai/truyen-sang-tac/)
  --count <n>          Số truyện mục tiêu cần import (mặc định: 1)
  --apply / --delete   Thực sự xóa truyện lỗi/trùng khi chạy audit (mặc định: dry-run)
  --work-type <type>   Ép kiểu work_type (original | translated | convert)
  --status <status>    Trạng thái truyện (mặc định: completed)
  --clean-epub         Xóa file EPUB sau khi import thành công
  -h, --help           Hiển thị hướng dẫn này
`);
}

function normalizeSourceUrl(u) {
  try {
    const raw = String(u || '').trim();
    const mdMatch = raw.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
    const cleaned = mdMatch ? mdMatch[1] : raw;
    const parsed = new URL(cleaned);
    parsed.searchParams.delete('fbclid');
    parsed.searchParams.delete('utm_source');
    parsed.searchParams.delete('utm_medium');
    parsed.searchParams.delete('utm_campaign');
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`.toLowerCase();
  } catch {
    return String(u || '').trim().toLowerCase();
  }
}

const RAW_SOURCE_URL = getArg('--source', 'https://truyenfull.live/the-loai/truyen-sang-tac/');
const SOURCE_URL = (() => {
  const mdMatch = String(RAW_SOURCE_URL).match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
  return mdMatch ? mdMatch[1] : RAW_SOURCE_URL;
})();
const TARGET_COUNT = Math.max(1, Number(getArg('--count', '1')) || 1);
const APPLY_DELETE = hasFlag('--apply') || hasFlag('--delete');
const CLEAN_EPUB = hasFlag('--clean-epub');
const FORCE_WORK_TYPE = getArg('--work-type', '');
const FORCE_STATUS = getArg('--status', 'completed');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getWranglerOAuthToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const cfgPath = path.join(process.env.APPDATA || '', 'xdg.config', '.wrangler', 'config', 'default.toml');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const match = raw.match(/oauth_token\s*=\s*"([^"]+)"/);
  if (!match) throw new Error('Wrangler OAuth token not found. Run `wrangler.bat login` first.');
  return match[1];
}

function refreshWranglerOAuthToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  try {
    execFileSync('cmd.exe', ['/c', 'wrangler.bat', 'whoami'], { cwd: OMNINOVEL_DIR, stdio: 'ignore' });
  } catch {}
  return getWranglerOAuthToken();
}

function initToken() {
  try {
    return getWranglerOAuthToken();
  } catch {
    return refreshWranglerOAuthToken();
  }
}

let activeToken = '';

async function cfFetch(url, options = {}, retried = false) {
  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${activeToken}`,
  };
  const res = await fetch(url, {
    ...options,
    headers,
    signal: options.signal || AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if ((res.status === 401 || res.status === 403) && !retried) {
    activeToken = refreshWranglerOAuthToken();
    return cfFetch(url, options, true);
  }
  return res;
}

async function d1Query(sql, params = [], retried = false) {
  const res = await cfFetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${D1_DB_ID}/query`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
    },
    retried
  );
  const json = await res.json();
  if (!res.ok || !json.success) {
    const isAuthErr = Array.isArray(json.errors) && json.errors.some((e) => e.code === 10000);
    if (isAuthErr && !retried) {
      activeToken = refreshWranglerOAuthToken();
      return d1Query(sql, params, true);
    }
    throw new Error(`D1 query failed: ${JSON.stringify(json.errors || json).slice(0, 300)}`);
  }
  return json.result?.[0]?.results || [];
}

async function listR2Keys(prefix) {
  const keys = [];
  let cursor = '';
  for (let page = 0; page < 50; page++) {
    const url =
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/objects?prefix=${encodeURIComponent(prefix)}&per_page=1000` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
    const res = await cfFetch(url);
    const json = await res.json();
    if (!json.success) break;
    for (const o of json.result || []) keys.push(o.key);
    const info = json.result_info || {};
    if (!info.is_truncated && !info.truncated) break;
    cursor = info.cursor || '';
    if (!cursor) break;
  }
  return keys;
}

async function deleteR2Key(key) {
  const encodedKey = key.split('/').map((s) => encodeURIComponent(s)).join('/');
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/objects/${encodedKey}`;
  const res = await cfFetch(url, { method: 'DELETE' });
  return res.ok || res.status === 404;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = items[idx++];
      await fn(current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

function slugify(input) {
  return (
    String(input)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72) || `item-${crypto.randomUUID().slice(0, 6)}`
  );
}

function normTitle(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/^\[(dich|convert|cv|full|edit)\]\s*/i, '')
    .replace(/\((dich|convert|cv|full|edit)\)/gi, '')
    .replace(/\b(dich|full)\b/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Compliance rules: Sắc hiệp / 18+, community violations, Vietnamese licensed books
const SAC_HIEP_META_RE =
  /(?<![\p{L}\p{N}])(sắc hiệp|truyện sắc|cao h|thịt văn|np sắc|18\+|loạn luân|cưỡng hiếp|dâm hiệp|đam mỹ h|ngôn tình h)(?![\p{L}\p{N}])/iu;
const SAC_HIEP_TEXT_RE =
  /(?<![\p{L}\p{N}])(làm tình cuồng nhiệt|cưỡng hiếp|loạn luân|thô bạo tình dục|đâm rút|cao trào hoan ái|bộ ngực trần|âm hộ|quy đầu|bắn tinh)(?![\p{L}\p{N}])/giu;
const COMMUNITY_VIOLATION_RE =
  /(?<![\p{L}\p{N}])(hướng dẫn tự sát|kích động khủng bố|ấu dâm|bạn cần đăng nhập để đọc)(?![\p{L}\p{N}])/giu;
const VN_LICENSED_RE =
  /(?<![\p{L}\p{N}])(nxb kim đồng|nhà xuất bản kim đồng|công ty.*nhã nam|nhã nam phát hành|nxb trẻ|nhà xuất bản trẻ|ipm phát hành|đinh tị books|az vietnam|cẩm phong books|chibooks|quảng văn|bách việt|nxb văn học|nxb hội nhà văn|bản quyền tiếng việt|đã mua bản quyền xuất bản tại việt nam)(?![\p{L}\p{N}])/iu;

function checkCompliance({ title, genres = [], summary = '', chaptersText = [] }) {
  const metaText = `${title} ${genres.join(' ')} ${summary}`;
  if (SAC_HIEP_META_RE.test(metaText)) {
    return { ok: false, reason: 'sac_hiep_metadata' };
  }
  if (VN_LICENSED_RE.test(metaText)) {
    return { ok: false, reason: 'vn_licensed_metadata' };
  }
  if (COMMUNITY_VIOLATION_RE.test(metaText)) {
    return { ok: false, reason: 'community_violation_metadata' };
  }

  let sacHits = 0;
  let sacChapters = 0;
  let commHits = 0;
  let vnHits = 0;

  for (const txt of chaptersText) {
    const sMatches = txt.match(SAC_HIEP_TEXT_RE);
    if (sMatches && sMatches.length > 0) {
      sacHits += sMatches.length;
      if (sMatches.length >= 2) sacChapters++;
    }
    const cMatches = txt.match(COMMUNITY_VIOLATION_RE);
    if (cMatches && cMatches.length > 0) commHits += cMatches.length;
    if (VN_LICENSED_RE.test(txt)) vnHits++;
  }

  if (sacHits >= 6 || sacChapters >= 2) {
    return { ok: false, reason: `sac_hiep_content (hits=${sacHits}, chapters=${sacChapters})` };
  }
  if (commHits >= 3) {
    return { ok: false, reason: `community_violation_content (hits=${commHits})` };
  }
  if (vnHits >= 1) {
    return { ok: false, reason: `vn_licensed_content (hits=${vnHits})` };
  }
  return { ok: true };
}

function scoreTranslationQuality(story, sampleText) {
  let score = 0;
  if (story.work_type === 'original') score += 50;
  else if (story.work_type === 'translated') score += 40;
  else if (story.work_type === 'convert') score += 10;

  if (story.status === 'completed') score += 15;
  score += Math.min(20, (story.chapter_count || 0) / 100);

  const avgWords = story.chapter_count > 0 ? (story.word_count || 0) / story.chapter_count : 0;
  if (avgWords >= 1200) score += 10;
  else if (avgWords >= 600) score += 5;

  if (sampleText) {
    const convertMarkers =
      sampleText.match(/\b(đích|liễu|tại|nhất|hắn nói|ngươi nói|cái này|như thế nào|vì cái gì)\b/gi) || [];
    const density = (convertMarkers.length * 1000) / Math.max(1, sampleText.length);
    score -= Math.min(35, density * 8);
  }
  return Number(score.toFixed(2));
}

function textShingles(text, maxWords = 250) {
  const words = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, maxWords);
  const set = new Set();
  for (let i = 0; i <= words.length - 4; i++) {
    set.add(`${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`);
  }
  return set;
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} khi tải ${url}`);
  }
  return res.text();
}

async function fetchCandidateList(sourceUrl) {
  const html = await fetchHtml(sourceUrl);
  const $ = load(html);
  const candidates = [];
  const seenHrefs = new Set();

  const addCandidate = (title, rawHref, sourceSite) => {
    if (!title || !rawHref) return;
    let absHref;
    try {
      absHref = new URL(rawHref, sourceUrl).href;
    } catch {
      return;
    }
    if (seenHrefs.has(absHref)) return;
    seenHrefs.add(absHref);
    candidates.push({ title, href: absHref, sourceSite });
  };

  if (sourceUrl.includes('truyenfull.live')) {
    if ($('h3.title').length > 0 && $('#list-chapter').length > 0) {
      addCandidate($('h3.title').first().text().trim(), sourceUrl, 'truyenfull');
    } else {
      $('.col-truyen-main h3.truyen-title a, .list-side a, .panel-body a').each((_, el) => {
        const title = $(el).text().trim();
        const href = $(el).attr('href');
        if (href && href.includes('truyenfull.live/') && !href.includes('/chuong-') && !href.includes('/the-loai/')) {
          addCandidate(title, href, 'truyenfull');
        }
      });
    }
  } else if (sourceUrl.includes('truyenhh.com')) {
    if ($('h1').length > 0 && $('a[href*="/chuong-"]').length > 0 && !sourceUrl.includes('/bang-xep-hang')) {
      addCandidate($('h1').first().text().trim(), sourceUrl, 'truyenhh');
    } else {
      $('a[href*="/truyen/"]').each((_, el) => {
        const href = $(el).attr('href');
        const rawTitle = $(el).text().trim();
        const title = rawTitle.replace(/^Hạng\s+\d+:\s*/i, '').trim();
        if (!title || title.length < 4 || !href || href.includes('/chuong-') || /^(FULL|Thể loại|Đọc tiếp)$/i.test(title)) return;
        addCandidate(title, href, 'truyenhh');
      });
    }
  }
  return candidates;
}

async function resolveTruyenfullFallback(title) {
  try {
    const url = `https://truyenfull.live/tim-kiem/?tukhoa=${encodeURIComponent(title)}`;
    const html = await fetchHtml(url);
    const $ = load(html);
    const targetNorm = normTitle(title);

    let best = null;
    $('.list-truyen .row h3.truyen-title a').each((_, el) => {
      if (best) return;
      const candTitle = $(el).text().trim();
      const candHref = $(el).attr('href');
      if (!candHref) return;
      if (normTitle(candTitle) === targetNorm) {
        best = { title: candTitle, href: new URL(candHref, url).href, sourceSite: 'truyenfull' };
      }
    });
    return best;
  } catch {
    return null;
  }
}

const BROKEN_CHAPTER_RE = /\[Lỗi khi tải chương này|HTTP\s*429|Too Many Requests/i;

function countBrokenChapters(book) {
  let broken = 0;
  for (const ch of book.chapters || []) {
    const txt = `${(ch.paragraphs || []).join(' ')} ${ch.contentHtml || ''} ${ch.md || ''}`;
    if (BROKEN_CHAPTER_RE.test(txt)) broken++;
  }
  return broken;
}

function buildSqliteFromBook(book, dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const ext of ['', '-wal', '-shm', '-journal']) {
    fs.rmSync(dbPath + ext, { force: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE books (
      id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
      author TEXT, description TEXT, genres TEXT NOT NULL DEFAULT '[]', language TEXT DEFAULT 'vi',
      total_chapters INTEGER NOT NULL DEFAULT 0, total_words INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
    );
    CREATE TABLE chapters (
      id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER NOT NULL, chapter_number INTEGER NOT NULL,
      slug TEXT NOT NULL, title TEXT NOT NULL, word_count INTEGER NOT NULL DEFAULT 0,
      content_html TEXT NOT NULL, paragraphs_json TEXT NOT NULL,
      UNIQUE(book_id, chapter_number), FOREIGN KEY(book_id) REFERENCES books(id) ON DELETE CASCADE
    );
  `);
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO books (slug, title, author, description, genres, language, total_chapters, total_words, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    book.slug,
    book.title,
    book.author,
    book.description,
    JSON.stringify(book.genres),
    book.language,
    book.totalChapters,
    book.totalWords,
    nowIso
  );
  const { id: bookId } = db.prepare('SELECT id FROM books WHERE slug = ?').get(book.slug);
  const insChap = db.prepare(
    `INSERT INTO chapters (book_id, chapter_number, slug, title, word_count, content_html, paragraphs_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  db.exec('BEGIN');
  for (const ch of book.chapters) {
    insChap.run(bookId, ch.chapterNumber, ch.slug, ch.title, ch.wordCount, ch.contentHtml, JSON.stringify(ch.paragraphs));
  }
  db.exec('COMMIT');
  db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
  db.close();
}

function downloadCleanEpub(cliDir, href, epubOut, cliArgs) {
  fs.rmSync(epubOut, { force: true });
  try {
    execFileSync('node', ['src/cli.js', href, '-o', epubOut, ...cliArgs], {
      cwd: cliDir,
      stdio: 'inherit',
    });
  } catch {
    return { ok: false, reason: 'cli_error' };
  }
  if (!fs.existsSync(epubOut)) {
    return { ok: false, reason: 'missing_output' };
  }
  const checkBook = parseEpub(epubOut, { minWords: 1, filterJunk: false });
  const brokenCnt = countBrokenChapters(checkBook);
  if (brokenCnt > 0) {
    fs.rmSync(epubOut, { force: true });
    return { ok: false, reason: `broken_429 (${brokenCnt}/${checkBook.chapters.length})` };
  }
  return { ok: true };
}

async function acquireCleanEpub(cand, epubOut) {
  if (cand.sourceSite === 'truyenhh') {
    const resHH = downloadCleanEpub(TRUYENHH_DIR, cand.href, epubOut, ['-c', '4', '-d', '450']);
    if (resHH.ok) return { ok: true, usedFallback: false, sourceHref: cand.href };

    console.log(`[WARN] truyenhh.com (${resHH.reason}), thử tìm "${cand.title}" trên truyenfull.live...`);
    const fb = await resolveTruyenfullFallback(cand.title);
    if (!fb) return { ok: false, reason: 'no_truyenfull_fallback' };

    const resFB = downloadCleanEpub(TRUYENFULL_DIR, fb.href, epubOut, ['-c', '6']);
    if (!resFB.ok) return { ok: false, reason: `fallback_${resFB.reason}` };
    return { ok: true, usedFallback: true, sourceHref: fb.href };
  }

  const resTF = downloadCleanEpub(TRUYENFULL_DIR, cand.href, epubOut, ['-c', '6']);
  if (!resTF.ok) return { ok: false, reason: resTF.reason };
  return { ok: true, usedFallback: false, sourceHref: cand.href };
}

async function runAudit() {
  const t0 = Date.now();
  console.log(`\n=== [1/2 AUDIT] Kiểm tra toàn bộ truyện đang đăng trên web (${APPLY_DELETE ? 'CHẾ ĐỘ XÓA THẬT' : 'DRY-RUN'}) ===`);
  const stories = await d1Query(
    'SELECT id, slug, title, original_author, work_type, status, category_id, chapter_count, word_count, summary, cover_r2_key FROM stories ORDER BY title ASC;'
  );
  console.log(`Tổng số truyện trên D1: ${stories.length}`);

  const packCache = new Map();
  const withChapters = stories.filter((s) => s.chapter_count > 0);
  await runPool(withChapters, 8, async (s) => {
    try {
      const res = await fetch(`${CDN_BASE}/packs/${s.id}/p50-0.json.gz`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const raw =
          buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b
            ? zlib.gunzipSync(buf).toString('utf8')
            : buf.toString('utf8');
        const json = JSON.parse(raw);
        packCache.set(s.id, json.chapters || []);
      }
    } catch {}
  });
  console.log(`Đã tải & giải nén pack đầu từ R2 cho ${packCache.size}/${stories.length} truyện.`);

  const toDelete = new Map(); // id -> { story, reason }

  // 1) Kiểm tra chương lỗi 429 & vi phạm nội dung
  for (const s of stories) {
    const chaps = packCache.get(s.id) || [];
    const broken429 = countBrokenChapters({ chapters: chaps });
    if (broken429 > 0) {
      toDelete.set(s.id, { story: s, reason: `BROKEN_429_CHAPTERS (${broken429} chapters in pack 0)` });
      continue;
    }
    const chTexts = chaps.map((c) => c.md || '');
    const res = checkCompliance({
      title: s.title,
      summary: s.summary || '',
      chaptersText: chTexts,
    });
    if (!res.ok) {
      toDelete.set(s.id, { story: s, reason: `VIOLATION: ${res.reason}` });
    }
  }

  // 2) Kiểm tra trùng lặp (chỉ tính shingle cho các truyện chưa bị đánh dấu xóa)
  const shingleMap = new Map();
  for (const s of stories) {
    if (toDelete.has(s.id)) continue;
    const chaps = packCache.get(s.id) || [];
    const sample = chaps.slice(0, 3).map((c) => c.md || '').join(' ');
    shingleMap.set(s.id, { sample, shingles: textShingles(sample, 300) });
  }

  for (let i = 0; i < stories.length; i++) {
    const a = stories[i];
    if (toDelete.has(a.id)) continue;
    const na = normTitle(a.title);
    for (let j = i + 1; j < stories.length; j++) {
      const b = stories[j];
      if (toDelete.has(b.id)) continue;
      const nb = normTitle(b.title);

      const simText = jaccard(shingleMap.get(a.id).shingles, shingleMap.get(b.id).shingles);
      if (na === nb || simText >= 0.35) {
        const scoreA = scoreTranslationQuality(a, shingleMap.get(a.id).sample);
        const scoreB = scoreTranslationQuality(b, shingleMap.get(b.id).sample);
        const winner = scoreA >= scoreB ? a : b;
        const loser = scoreA >= scoreB ? b : a;
        toDelete.set(loser.id, {
          story: loser,
          reason: `DUPLICATE_OF(${winner.id} "${winner.title}" [${winner.work_type}] score=${Math.max(scoreA, scoreB)} vs loser [${loser.work_type}] score=${Math.min(scoreA, scoreB)}, sim=${simText.toFixed(2)})`,
        });
        if (loser.id === a.id) break;
      }
    }
  }

  console.log(`\nKết quả Audit: Phát hiện ${toDelete.size} truyện cần xóa.`);
  for (const [id, info] of toDelete) {
    console.log(`  - [${id}] "${info.story.title}" (${info.story.work_type}, ${info.story.chapter_count} ch) -> ${info.reason}`);
  }

  let deletedCount = 0;
  if (APPLY_DELETE && toDelete.size > 0) {
    console.log('\nĐang tiến hành xóa khỏi D1 và R2...');
    for (const [id, info] of toDelete) {
      try {
        await d1Query('DELETE FROM stories_fts WHERE story_id = ?;', [id]);
        await d1Query('DELETE FROM stories WHERE id = ?;', [id]);
        const packKeys = await listR2Keys(`packs/${id}/`);
        const keysToDelete = [`toc/${id}.json.gz`, ...packKeys];
        if (info.story.cover_r2_key) keysToDelete.push(info.story.cover_r2_key);
        await runPool(keysToDelete, 5, (k) => deleteR2Key(k));
        deletedCount++;
        console.log(`  [DELETED] ${id} (${info.story.title}) + ${packKeys.length} R2 packs`);
      } catch (err) {
        console.error(`  [DELETE-ERROR] ${id} (${info.story.title}): ${err.message}`);
      }
    }
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`=== [AUDIT DONE] ${deletedCount}/${toDelete.size} truyện đã xóa (${elapsed}s) ===`);
}

async function runImport() {
  const t0 = Date.now();
  console.log(`\n=== [2/2 IMPORT] Nguồn: ${SOURCE_URL} (mục tiêu: ${TARGET_COUNT} truyện) ===`);
  const existingRows = await d1Query('SELECT id, slug, title, source_url FROM stories;');
  const existingTitles = new Set(existingRows.map((r) => normTitle(r.title)));
  const existingSlugs = new Set(existingRows.map((r) => r.slug));
  const existingSourceUrls = new Set(existingRows.map((r) => normalizeSourceUrl(r.source_url)).filter(Boolean));

  const rawCandidates = await fetchCandidateList(SOURCE_URL);
  console.log(`Tìm thấy ${rawCandidates.length} ứng viên từ nguồn.`);

  // Bước 1: Sàng lọc sớm theo tiêu đề, slug, source_url & từ khóa vi phạm
  const candidates = [];
  let skippedExisting = 0;
  let skippedViolation = 0;
  for (const cand of rawCandidates) {
    const cSlug = slugify(cand.title);
    const cNorm = normTitle(cand.title);
    const cUrl = normalizeSourceUrl(cand.href);
    if (existingTitles.has(cNorm) || existingSlugs.has(cSlug) || (cUrl && existingSourceUrls.has(cUrl))) {
      skippedExisting++;
      console.log(`[SKIP-EXISTING] "${cand.title}" đã có sẵn trên Thế Giới Mới.`);
      continue;
    }

    const metaCheck = checkCompliance({ title: cand.title });
    if (!metaCheck.ok) {
      skippedViolation++;
      console.log(`[SKIP-VIOLATION] "${cand.title}" vi phạm (${metaCheck.reason}).`);
      continue;
    }

    candidates.push(cand);
  }
  console.log(
    `Sau sàng lọc sớm: còn ${candidates.length} ứng viên hợp lệ (loại ${skippedExisting} có sẵn, ${skippedViolation} vi phạm tiêu đề).`
  );

  let imported = 0;
  let failed = 0;
  const sqlDir = path.join(OMNINOVEL_DIR, '.tmp-r2-metadata-sql');
  const dbPath = path.join(WORK_DB_DIR, 'novels.db');

  for (let idx = 0; idx < candidates.length; idx++) {
    if (imported >= TARGET_COUNT) break;
    const cand = candidates[idx];
    const cSlug = slugify(cand.title);
    const cNorm = normTitle(cand.title);
    const cUrl = normalizeSourceUrl(cand.href);
    const epubOut = path.join(TRUYENFULL_DIR, 'output', `${cand.title.replace(/[\\/:*?"<>|]/g, '_')}.epub`);

    if (idx > 0) await sleep(DOWNLOAD_DELAY_MS);
    console.log(`\n--- [${idx + 1}/${candidates.length}] Xử lý: "${cand.title}" (${cand.sourceSite}) ---`);

    try {
      // Bước 2: Tải EPUB sạch (không lỗi 429)
      const dl = await acquireCleanEpub(cand, epubOut);
      if (!dl.ok) {
        failed++;
        console.log(`[WARN] Không tải được EPUB sạch cho "${cand.title}" (${dl.reason}), chuyển truyện khác.`);
        continue;
      }

      // Bước 3: Parse & kiểm duyệt toàn bộ nội dung TRƯỚC KHI ghi SQLite
      const parsedBook = parseEpub(epubOut, { minWords: 15, filterJunk: true });
      if (!parsedBook.chapters || parsedBook.chapters.length === 0) {
        failed++;
        console.log(`[SKIP-EMPTY] "${cand.title}" không có chương hợp lệ -> Xóa EPUB.`);
        fs.rmSync(epubOut, { force: true });
        continue;
      }

      const parsedNorm = normTitle(parsedBook.title);
      const parsedSlug = slugify(parsedBook.title);
      if (existingTitles.has(parsedNorm) || existingSlugs.has(parsedSlug)) {
        skippedExisting++;
        console.log(`[SKIP-EXISTING-EPUB] "${parsedBook.title}" đã có sẵn trên Thế Giới Mới -> Xóa EPUB.`);
        fs.rmSync(epubOut, { force: true });
        continue;
      }

      const chaptersText = parsedBook.chapters.map((c) => (c.paragraphs || []).join(' '));
      const fullCheck = checkCompliance({
        title: parsedBook.title,
        genres: parsedBook.genres,
        summary: parsedBook.description,
        chaptersText,
      });
      if (!fullCheck.ok) {
        skippedViolation++;
        console.log(`[DELETE-VIOLATION] "${parsedBook.title}" vi phạm (${fullCheck.reason}) -> Xóa EPUB.`);
        fs.rmSync(epubOut, { force: true });
        continue;
      }

      // Bước 4: Ghi SQLite tạm sau khi đã qua hết kiểm duyệt
      buildSqliteFromBook(parsedBook, dbPath);

      const workType =
        FORCE_WORK_TYPE ||
        (SOURCE_URL.includes('truyen-sang-tac') || (parsedBook.genres || []).some((g) => /sáng tác/i.test(g))
          ? 'original'
          : 'translated');

      // Bước 5: Dọn thư mục SQL tạm, upload R2 & nạp D1
      fs.rmSync(sqlDir, { recursive: true, force: true });
      try {
        execFileSync(
          'node',
          [
            'scripts/upload-novels-to-r2.mjs',
            '--db',
            dbPath,
            '--emit-d1-sql',
            '--author-id',
            DEFAULT_AUTHOR_ID,
            '--pseud-id',
            DEFAULT_PSEUD_ID,
            '--pseud-name',
            DEFAULT_PSEUD_NAME,
            '--work-type',
            workType,
            '--status',
            FORCE_STATUS,
            '--source-url',
            cand.href,
          ],
          { cwd: OMNINOVEL_DIR, stdio: 'inherit' }
        );

        if (fs.existsSync(sqlDir)) {
          const files = fs.readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
          for (const f of files) {
            execFileSync(
              'cmd.exe',
              ['/c', 'wrangler.bat', 'd1', 'execute', 'omninovel-db', '--remote', '--yes', `--file=.tmp-r2-metadata-sql\\${f}`],
              { cwd: OMNINOVEL_DIR, stdio: 'inherit' }
            );
          }
        }
      } finally {
        fs.rmSync(sqlDir, { recursive: true, force: true });
      }

      if (CLEAN_EPUB) {
        fs.rmSync(epubOut, { force: true });
      }

      existingTitles.add(cNorm);
      existingTitles.add(parsedNorm);
      existingSlugs.add(cSlug);
      existingSlugs.add(parsedSlug);
      if (cUrl) existingSourceUrls.add(cUrl);
      imported++;
      console.log(`[IMPORTED ${imported}/${TARGET_COUNT}] "${parsedBook.title}" đã lên R2 + D1.`);
    } catch (err) {
      failed++;
      console.error(`[ERROR] Lỗi khi xử lý "${cand.title}": ${err.message}`);
    }
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `\n=== [IMPORT DONE] Đã đăng ${imported}/${TARGET_COUNT} truyện | Bỏ qua: ${skippedExisting} có sẵn, ${skippedViolation} vi phạm | Lỗi: ${failed} (${elapsed}s) ===`
  );
}

async function main() {
  if (hasFlag('--help') || hasFlag('-h')) {
    printHelp();
    return;
  }
  if (!['all', 'audit', 'import'].includes(cmd)) {
    console.error(`Command không hợp lệ: "${cmd}"`);
    printHelp();
    process.exit(1);
  }

  activeToken = initToken();

  // Trình tự chuẩn: Audit dọn dữ liệu D1/R2 trước -> Import truyện mới sau
  if (cmd === 'audit' || cmd === 'all') {
    await runAudit();
  }
  if (cmd === 'import' || cmd === 'all') {
    await runImport();
  }
}

main().catch((err) => {
  console.error('TOOL ERROR:', err);
  process.exit(1);
});
