import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';

/**
 * OmniNovel Zero-Cost R2 Uploader:
 * - Packs chapter texts into 50-chapter Gzip files (`packs/{storyId}/p50-{packIndex}.json.gz`)
 * - Builds pre-compressed story Table of Contents (`toc/{storyId}.json.gz`)
 * - Uploads directly to Cloudflare R2 (`omninovel-media` -> `https://cdn.thegioimoiomninovel.id.vn`)
 * - Optionally generates metadata-only D1 SQL batches (`--emit-d1-sql`) with `content_md = ''` & `pack_shard = 100`
 */

const ACCOUNT_ID = 'e2791a6250da21eeb192cef487854851';
const D1_DB_ID = '53fa8673-2e51-4166-9572-ad624f297b48';
const BUCKET_NAME = 'omninovel-media';
const PACK_SIZE = 50;
const CONCURRENCY = 3;
const R2_PACK_MARKER = 100;

const DEFAULT_DBS = [
  'D:\\epub-novel-parser\\output\\novels.db',
  'D:\\epub-novel-parser\\output-truyen-moi\\novels.db',
];

const args = process.argv.slice(2);
function getArg(name, defVal) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : defVal;
}

const emitD1Sql = args.includes('--emit-d1-sql');
const AUTHOR_ID = getArg('--author-id', 'usr-4a85554d-985');
const PSEUD_ID = getArg('--pseud-id', 'psd-abaa1f4d-7');
const PSEUD_NAME = getArg('--pseud-name', 'HNT Kira');
const WORK_TYPE = getArg('--work-type', 'translated');
const STORY_STATUS = getArg('--status', 'completed');
const SOURCE_URL = getArg('--source-url', 'https://tangthuvien.org/');
const customDbIdx = args.indexOf('--db');
const dbPaths =
  customDbIdx >= 0 && args[customDbIdx + 1]
    ? [args[customDbIdx + 1]]
    : DEFAULT_DBS.filter((p) => fs.existsSync(p));

let currentToken = '';

function getWranglerOAuthToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const appData = process.env.APPDATA || '';
  const cfgPath = path.join(appData, 'xdg.config', '.wrangler', 'config', 'default.toml');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const match = raw.match(/oauth_token\s*=\s*"([^"]+)"/);
  if (!match) {
    throw new Error('Could not find Wrangler OAuth token. Run `wrangler.bat login` first.');
  }
  currentToken = match[1];
  return currentToken;
}

function refreshWranglerOAuthToken() {
  try {
    execFileSync('cmd.exe', ['/c', 'wrangler.bat', 'whoami'], { cwd: 'D:\\omninovel', stdio: 'ignore' });
  } catch {}
  return getWranglerOAuthToken();
}

function sha10(str) {
  return crypto.createHash('sha1').update(str).digest('hex').slice(0, 10);
}

function sqlStr(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function escapeHtml(input) {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function formatInline(raw) {
  let text = escapeHtml(raw);
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
  text = text.replace(/`(.+?)`/g, '<code>$1</code>');
  return text;
}

function renderChapterMarkdown(md) {
  const blocks = String(md || '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks
    .map((block, idx) => {
      if (block === '---' || block === '***') {
        return '<hr class="scene-break" />';
      }
      if (block.startsWith('### ')) {
        return `<h3 data-p-index="${idx}">${formatInline(block.slice(4))}</h3>`;
      }
      if (block.startsWith('## ')) {
        return `<h2 data-p-index="${idx}">${formatInline(block.slice(3))}</h2>`;
      }
      if (block.startsWith('> ')) {
        const quote = block
          .split('\n')
          .map((line) => line.replace(/^>\s?/, ''))
          .join('<br />');
        return `<blockquote data-p-index="${idx}">${formatInline(quote)}</blockquote>`;
      }
      const html = formatInline(block).replace(/\n/g, '<br />');
      return `<p class="reader-paragraph" data-p-index="${idx}">${html}</p>`;
    })
    .join('\n');
}

function pickCategoryId(title, genres) {
  const text = `${title} ${(genres || []).join(' ')}`.toLowerCase();
  if (/mạt thế|hung thú|tai biến/i.test(text)) return 'cat-apocalypse';
  if (/hệ thống|hack|cày quái|luyện cấp|cửa hàng/i.test(text)) return 'cat-litrpg';
  if (/kiếm thần|kiếm đạo|kiếm/i.test(text)) return 'cat-wuxia';
  if (/tu tiên|tiên|vĩnh hằng|khí vận|đại thừa|sư huynh|ma hoàng|ma chủ|độc đoán/i.test(text))
    return 'cat-xianxia';
  if (/vũ trụ|khoa huyễn|cao võ/i.test(text)) return 'cat-scifi';
  if (/trùng sinh|đô thị|câu lạc bộ/i.test(text)) return 'cat-urban';
  return 'cat-fantasy';
}

async function putR2GzipObject(token, key, gzipBuffer, retries = 8) {
  const encodedKey = key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/objects/${encodedKey}`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const activeToken = currentToken || token;
      const res = await fetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Encoding': 'gzip',
          'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        },
        body: gzipBuffer,
      });
      if (res.ok) {
        await new Promise((r) => setTimeout(r, 120));
        return;
      }
      if (res.status === 401 && attempt < retries) {
        refreshWranglerOAuthToken();
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      const errText = await res.text().catch(() => '');
      if (attempt === retries) {
        throw new Error(`HTTP ${res.status} on R2 PUT ${key}: ${errText.slice(0, 240)}`);
      }
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after') || 0);
        const waitMs = Math.max(retryAfter * 1000, 3000 * Math.pow(2, Math.min(attempt, 5))) + Math.floor(Math.random() * 500);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
    } catch (err) {
      if (attempt === retries) throw err;
    }
    await new Promise((r) => setTimeout(r, 1500 * Math.pow(2, Math.min(attempt, 4))));
  }
}

async function fetchExistingStoriesFromD1(token) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${D1_DB_ID}/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql: 'SELECT id, slug, title FROM stories;' }),
  });
  let rows = [];
  if (res.ok) {
    const data = await res.json();
    rows = data?.result?.[0]?.results || [];
  } else {
    try {
      const raw = execFileSync(
        'cmd.exe',
        ['/c', 'wrangler.bat', 'd1', 'execute', 'omninovel-db', '--remote', '--json', '--command', 'SELECT id, slug, title FROM stories;'],
        { cwd: 'D:\\omninovel', encoding: 'utf8' }
      );
      const parsed = JSON.parse(raw);
      rows = parsed?.[0]?.results || [];
    } catch {
      console.warn(`Warning: Could not query existing stories from D1 (HTTP ${res.status}).`);
      return { ids: new Set(), slugs: new Set(), titles: new Set() };
    }
  }
  return {
    ids: new Set(rows.map((r) => String(r.id))),
    slugs: new Set(rows.map((r) => String(r.slug))),
    titles: new Set(rows.map((r) => String(r.title || '').trim().toLowerCase())),
  };
}

async function runPool(tasks, concurrency) {
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const cur = idx++;
      await tasks[cur]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
}

async function main() {
  if (dbPaths.length === 0) {
    throw new Error('No novels.db found to upload.');
  }
  const token = getWranglerOAuthToken();
  const existing = await fetchExistingStoriesFromD1(token);
  console.log(`Found ${existing.ids.size} existing stories on web (will skip duplicates).`);
  const outSqlDir = 'D:\\omninovel\\.tmp-r2-metadata-sql';
  if (emitD1Sql) {
    fs.rmSync(outSqlDir, { recursive: true, force: true });
    fs.mkdirSync(outSqlDir, { recursive: true });
  }

  let sqlBuf = '';
  let sqlFileIdx = 1;
  const flushSql = () => {
    if (!emitD1Sql || !sqlBuf) return;
    fs.writeFileSync(
      path.join(outSqlDir, `meta_${String(sqlFileIdx++).padStart(4, '0')}.sql`),
      sqlBuf,
      'utf8'
    );
    sqlBuf = '';
  };
  const appendSql = (stmt) => {
    if (!emitD1Sql) return;
    if (Buffer.byteLength(sqlBuf, 'utf8') > 1.3 * 1024 * 1024) flushSql();
    sqlBuf += stmt;
  };

  let totalStories = 0;
  let totalChapters = 0;
  let totalPacks = 0;
  let totalRawBytes = 0;
  let totalGzipBytes = 0;
  const startedAt = Date.now();

  for (const dbPath of dbPaths) {
    console.log(`\n=== Reading source DB: ${dbPath} ===`);
    const srcDb = new DatabaseSync(dbPath, { readOnly: true });
    const books = srcDb.prepare('SELECT * FROM books ORDER BY id ASC').all();
    const getChaptersStmt = srcDb.prepare(
      'SELECT chapter_number, title, paragraphs_json FROM chapters WHERE book_id = ? ORDER BY chapter_number ASC'
    );

    for (const book of books) {
      let rawChapters = getChaptersStmt.all(book.id);
      if (
        rawChapters.length > 1 &&
        (rawChapters[0].title === book.title ||
          /^giới thiệu$/i.test(String(rawChapters[0].title || '').trim()))
      ) {
        rawChapters = rawChapters.slice(1);
      }
      if (rawChapters.length === 0) continue;

      const storySlug =
        book.slug === 'dau-pha-thuong-khung' ? 'dau-pha-thuong-khung' : slugify(book.title);
      const storyId =
        book.slug === 'dau-pha-thuong-khung'
          ? 'sty-dp-thuong-khung'
          : `sty-${sha10(storySlug)}`;

      const normTitle = String(book.title || '').trim().toLowerCase();
      if (existing.ids.has(storyId) || existing.slugs.has(storySlug) || existing.titles.has(normTitle)) {
        console.log(`[SKIP] ${book.title} (${storySlug}) đã có trên web.`);
        continue;
      }

      let storyWords = 0;
      const chaptersData = [];
      for (let i = 0; i < rawChapters.length; i++) {
        const chRow = rawChapters[i];
        const paragraphs = JSON.parse(chRow.paragraphs_json || '[]');
        const chNum = i + 1;
        const md = paragraphs.join('\n\n');
        const words = countWords(md);
        storyWords += words;
        const chId =
          storyId === 'sty-dp-thuong-khung'
            ? `chp-dptk-${chNum}`
            : `chp-${sha10(`${storyId}:${chNum}`)}`;
        chaptersData.push({
          id: chId,
          n: chNum,
          title: (chRow.title || `Chương ${chNum}`).trim(),
          slug: slugify(`chuong-${chNum}-${chRow.title || ''}`),
          words,
          md,
        });
      }

      const uploadTasks = [];

      // 1) Build 50-chapter .json.gz packs
      let storyPacks = 0;
      for (let startIdx = 0; startIdx < chaptersData.length; startIdx += PACK_SIZE) {
        const slice = chaptersData.slice(startIdx, startIdx + PACK_SIZE);
        const packIndex = Math.floor(startIdx / PACK_SIZE);
        const startCh = slice[0].n;
        const endCh = slice[slice.length - 1].n;

        let packRaw = 0;
        const items = slice.map((c) => {
          packRaw += Buffer.byteLength(c.md, 'utf8');
          return {
            id: c.id,
            n: c.n,
            title: c.title,
            slug: c.slug,
            words: c.words,
            views: 0,
            noteTop: '',
            noteBottom: '',
            md: c.md,
            html: renderChapterMarkdown(c.md),
          };
        });

        const payload = {
          v: 1,
          sid: storyId,
          pIdx: packIndex,
          start: startCh,
          end: endCh,
          chapters: items,
        };
        const gzBuf = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
        totalRawBytes += packRaw;
        totalGzipBytes += gzBuf.byteLength;
        totalPacks++;
        storyPacks++;

        const objectKey = `packs/${storyId}/p50-${packIndex}.json.gz`;
        uploadTasks.push(() => putR2GzipObject(token, objectKey, gzBuf));
      }

      // 2) Build full story TOC .json.gz
      const tocPayload = {
        v: 1,
        sid: storyId,
        slug: storySlug,
        title: book.title,
        total: chaptersData.length,
        chapters: chaptersData.map((c) => ({
          id: c.id,
          n: c.n,
          t: c.title,
          r: 0,
          v: 0,
          h: 0,
        })),
      };
      const tocGz = zlib.gzipSync(Buffer.from(JSON.stringify(tocPayload), 'utf8'), { level: 9 });
      totalGzipBytes += tocGz.byteLength;
      uploadTasks.push(() => putR2GzipObject(token, `toc/${storyId}.json.gz`, tocGz));

      await runPool(uploadTasks, CONCURRENCY);

      if (emitD1Sql && storyId !== 'sty-dp-thuong-khung') {
        const genres = (() => {
          try {
            return JSON.parse(book.genres || '[]');
          } catch {
            return [];
          }
        })();
        const categoryId = pickCategoryId(book.title, genres);
        const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
        appendSql(
          `INSERT INTO stories (id, slug, title, summary, cover_r2_key, cover_url, author_id, pseud_id, category_id, rating, status, work_type, audience, original_author, source_url, word_count, chapter_count, is_published, last_chapter_at, updated_at) VALUES (${sqlStr(storyId)}, ${sqlStr(storySlug)}, ${sqlStr(book.title)}, ${sqlStr((book.description || '').slice(0, 4000))}, NULL, NULL, ${sqlStr(AUTHOR_ID)}, ${sqlStr(PSEUD_ID)}, ${sqlStr(categoryId)}, 'G', ${sqlStr(STORY_STATUS)}, ${sqlStr(WORK_TYPE)}, 'male', ${sqlStr(book.author || '')}, ${sqlStr(SOURCE_URL)}, ${storyWords}, ${chaptersData.length}, 1, ${sqlStr(nowIso)}, datetime('now')) ON CONFLICT(id) DO UPDATE SET word_count=excluded.word_count, chapter_count=excluded.chapter_count, updated_at=datetime('now');\n`
        );
        appendSql(
          `DELETE FROM stories_fts WHERE story_id = ${sqlStr(storyId)};\n` +
            `INSERT INTO stories_fts (story_id, title, summary, author_name, tags_text) VALUES (${sqlStr(storyId)}, ${sqlStr(book.title)}, ${sqlStr((book.description || '').slice(0, 2000))}, ${sqlStr(PSEUD_NAME)}, ${sqlStr(book.author || '')});\n`
        );
        for (let i = 0; i < chaptersData.length; i += 200) {
          const batch = chaptersData.slice(i, i + 200);
          const vals = batch
            .map(
              (c) =>
                `(${sqlStr(c.id)}, ${sqlStr(storyId)}, ${c.n}, ${sqlStr(c.title)}, ${sqlStr(c.slug)}, '', 0, ${R2_PACK_MARKER}, '', '', ${c.words}, 1, 0)`
            )
            .join(',\n');
          appendSql(
            `INSERT INTO chapters (id, story_id, chapter_number, title, slug, content_md, content_shard, pack_shard, author_note_top, author_note_bottom, word_count, is_published, is_vip) VALUES\n${vals}\nON CONFLICT(id) DO UPDATE SET pack_shard=${R2_PACK_MARKER}, content_shard=0, content_md='', word_count=excluded.word_count;\n`
          );
        }
      }

      existing.ids.add(storyId);
      existing.slugs.add(storySlug);
      existing.titles.add(normTitle);
      totalStories++;
      totalChapters += chaptersData.length;
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      console.log(
        `[${totalStories}] ${storyId} | ${book.title} -> ${chaptersData.length} ch (${storyPacks} packs + TOC) uploaded to R2 [${elapsedSec}s]`
      );
    }
    srcDb.close();
  }

  flushSql();

  const rawMb = (totalRawBytes / (1024 * 1024)).toFixed(2);
  const gzMb = (totalGzipBytes / (1024 * 1024)).toFixed(2);
  const savedPct = totalRawBytes > 0 ? Math.round((1 - totalGzipBytes / totalRawBytes) * 100) : 0;
  console.log(`\n========================================================`);
  console.log(`COMPLETED R2 CDN UPLOAD!`);
  console.log(`- Stories uploaded: ${totalStories}`);
  console.log(`- Chapters packed:  ${totalChapters} (${totalPacks} x 50-ch packs + ${totalStories} TOCs)`);
  console.log(`- Raw UTF-8 text:   ${rawMb} MB -> R2 Gzip: ${gzMb} MB (saved ~${savedPct}% — uses ${(Number(gzMb) / 102.4).toFixed(2)}% of 10 GB Free R2)`);
  console.log(`- Live CDN URL:     https://cdn.thegioimoiomninovel.id.vn/packs/<storyId>/p50-0.json.gz`);
  console.log(`========================================================`);
}

main().catch((err) => {
  console.error('R2 UPLOAD FAILED:', err);
  process.exit(1);
});
