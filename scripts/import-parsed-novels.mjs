import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
function getArg(name, defVal) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : defVal;
}

const NOVELS_DB_PATH = getArg('--db', 'D:\\epub-novel-parser\\output\\novels.db');
const DEFAULT_STATUS = getArg('--status', 'completed');
const OUT_SQL_DIR = 'D:\\omninovel\\.tmp-import-sql';
const CHUNK_HEX_LEN = 90000;

const AUTHOR_ID = 'usr-4a85554d-985'; // trungykh2017@gmail.com (super_admin)
const PSEUD_ID = 'psd-abaa1f4d-7'; // HNT Kira
const TOTAL_SHARDS = 9;
const PACK_SIZE = 10;
const MAX_SQL_FILE_BYTES = 1.4 * 1024 * 1024; // ~1.4 MB per remote D1 batch file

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

function resolvePackShardId(storyId, packIndex) {
  let hash = 0;
  for (let i = 0; i < storyId.length; i++) {
    hash = (hash * 31 + storyId.charCodeAt(i)) >>> 0;
  }
  const slot = (hash + Math.max(0, Math.floor(packIndex))) % TOTAL_SHARDS;
  return slot + 1;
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

function main() {
  fs.rmSync(OUT_SQL_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT_SQL_DIR, 'primary'), { recursive: true });
  for (let s = 1; s <= TOTAL_SHARDS; s++) {
    fs.mkdirSync(path.join(OUT_SQL_DIR, `shard-${s}`), { recursive: true });
  }

  const srcDb = new DatabaseSync(NOVELS_DB_PATH, { readOnly: true });
  const targetBooks = srcDb
    .prepare("SELECT * FROM books WHERE slug != 'dau-pha-thuong-khung' ORDER BY id ASC")
    .all();
  console.log(`Preparing ${targetBooks.length} stories from novels.db for OmniNovel import...`);

  const shardWriters = new Map();
  for (let s = 1; s <= TOTAL_SHARDS; s++) {
    shardWriters.set(s, {
      fileIdx: 1,
      buf: '',
      bytes: 0,
      packCount: 0,
      compBytes: 0,
      rawBytes: 0,
    });
  }

  const flushShardBuf = (s) => {
    const w = shardWriters.get(s);
    if (!w.buf) return;
    const file = path.join(OUT_SQL_DIR, `shard-${s}`, `part_${String(w.fileIdx).padStart(4, '0')}.sql`);
    fs.writeFileSync(file, w.buf, 'utf8');
    w.fileIdx++;
    w.buf = '';
    w.bytes = 0;
  };

  const appendShardSql = (s, stmt) => {
    const w = shardWriters.get(s);
    const stmtBytes = Buffer.byteLength(stmt, 'utf8');
    if (w.bytes > 0 && w.bytes + stmtBytes > MAX_SQL_FILE_BYTES) {
      flushShardBuf(s);
    }
    w.buf += stmt;
    w.bytes += stmtBytes;
  };

  let primaryFileIdx = 1;
  let primaryBuf = '';
  let primaryBytes = 0;
  const flushPrimary = () => {
    if (!primaryBuf) return;
    const file = path.join(OUT_SQL_DIR, 'primary', `part_${String(primaryFileIdx).padStart(4, '0')}.sql`);
    fs.writeFileSync(file, primaryBuf, 'utf8');
    primaryFileIdx++;
    primaryBuf = '';
    primaryBytes = 0;
  };
  const appendPrimary = (stmt) => {
    const b = Buffer.byteLength(stmt, 'utf8');
    if (primaryBytes > 0 && primaryBytes + b > MAX_SQL_FILE_BYTES) {
      flushPrimary();
    }
    primaryBuf += stmt;
    primaryBytes += b;
  };

  let totalStories = 0;
  let totalChapters = 0;
  let totalPacks = 0;
  let totalRaw = 0;
  let totalComp = 0;

  const getChaptersStmt = srcDb.prepare(
    'SELECT chapter_number, title, paragraphs_json FROM chapters WHERE book_id = ? ORDER BY chapter_number ASC'
  );

  for (const book of targetBooks) {
    const genres = (() => {
      try {
        return JSON.parse(book.genres || '[]');
      } catch {
        return [];
      }
    })();

    // Strip leading title page if epub-novel-parser included it as chapter 1
    let rawChapters = getChaptersStmt.all(book.id);
    if (
      rawChapters.length > 1 &&
      (rawChapters[0].title === book.title || /^giới thiệu$/i.test(String(rawChapters[0].title || '').trim()))
    ) {
      rawChapters = rawChapters.slice(1);
    }

    const storySlug = slugify(book.title);
    const storyId = `sty-${sha10(storySlug)}`;
    const categoryId = pickCategoryId(book.title, genres);

    let storyWords = 0;
    const chaptersData = [];
    for (let i = 0; i < rawChapters.length; i++) {
      const chRow = rawChapters[i];
      const paragraphs = JSON.parse(chRow.paragraphs_json || '[]');
      const chNum = i + 1;
      const md = paragraphs.join('\n\n');
      const words = countWords(md);
      storyWords += words;
      chaptersData.push({
        id: `chp-${sha10(`${storyId}:${chNum}`)}`,
        n: chNum,
        title: (chRow.title || `Chương ${chNum}`).trim(),
        slug: slugify(`chuong-${chNum}-${chRow.title || ''}`),
        words,
        md,
      });
    }

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);

    // Build 10-chapter Gzip BLOB packs
    for (let startIdx = 0; startIdx < chaptersData.length; startIdx += PACK_SIZE) {
      const slice = chaptersData.slice(startIdx, startIdx + PACK_SIZE);
      const packIndex = Math.floor(startIdx / PACK_SIZE);
      const shardId = resolvePackShardId(storyId, packIndex);
      const startCh = slice[0].n;
      const endCh = slice[slice.length - 1].n;
      const packKey = `${storyId}:${packIndex}`;

      let packRawBytes = 0;
      const items = slice.map((c) => {
        packRawBytes += Buffer.byteLength(c.md, 'utf8');
        c.packShard = shardId;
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
      const gzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
      const compBytes = gzipBytes.byteLength;
      const hexBlob = gzipBytes.toString('hex');

      const sw = shardWriters.get(shardId);
      sw.packCount += 1;
      sw.compBytes += compBytes;
      sw.rawBytes += packRawBytes;

      totalPacks++;
      totalRaw += packRawBytes;
      totalComp += compBytes;

      const packStmt = `INSERT INTO chapter_packs (pack_key, story_id, pack_index, start_chapter, end_chapter, chapter_count, raw_bytes, compressed_bytes, gzip_blob, updated_at) VALUES (${sqlStr(packKey)}, ${sqlStr(storyId)}, ${packIndex}, ${startCh}, ${endCh}, ${slice.length}, ${packRawBytes}, ${compBytes}, X'${hexBlob.slice(0, CHUNK_HEX_LEN)}', datetime('now')) ON CONFLICT(pack_key) DO UPDATE SET start_chapter=excluded.start_chapter, end_chapter=excluded.end_chapter, chapter_count=excluded.chapter_count, raw_bytes=excluded.raw_bytes, compressed_bytes=excluded.compressed_bytes, gzip_blob=excluded.gzip_blob, updated_at=datetime('now');\n`;
      appendShardSql(shardId, packStmt);
      for (let hi = CHUNK_HEX_LEN; hi < hexBlob.length; hi += CHUNK_HEX_LEN) {
        const chunk = hexBlob.slice(hi, hi + CHUNK_HEX_LEN);
        appendShardSql(
          shardId,
          `UPDATE chapter_packs SET gzip_blob = unhex(hex(gzip_blob) || '${chunk}') WHERE pack_key = ${sqlStr(packKey)};\n`
        );
      }
    }

    // Story insert
    appendPrimary(
      `INSERT INTO stories (id, slug, title, summary, cover_r2_key, cover_url, author_id, pseud_id, category_id, rating, status, work_type, audience, original_author, source_url, word_count, chapter_count, is_published, last_chapter_at, updated_at) VALUES (${sqlStr(storyId)}, ${sqlStr(storySlug)}, ${sqlStr(book.title)}, ${sqlStr((book.description || '').slice(0, 4000))}, NULL, NULL, ${sqlStr(AUTHOR_ID)}, ${sqlStr(PSEUD_ID)}, ${sqlStr(categoryId)}, 'G', ${sqlStr(DEFAULT_STATUS)}, 'translated', 'male', ${sqlStr(book.author || '')}, 'https://tangthuvien.org/', ${storyWords}, ${chaptersData.length}, 1, ${sqlStr(nowIso)}, datetime('now')) ON CONFLICT(id) DO UPDATE SET title=excluded.title, summary=excluded.summary, pseud_id=excluded.pseud_id, category_id=excluded.category_id, status=excluded.status, work_type=excluded.work_type, original_author=excluded.original_author, word_count=excluded.word_count, chapter_count=excluded.chapter_count, is_published=1, updated_at=datetime('now');\n`
    );

    // Chapter metadata inserts (batched 200 rows per INSERT for speed & compactness)
    for (let i = 0; i < chaptersData.length; i += 200) {
      const batch = chaptersData.slice(i, i + 200);
      const values = batch
        .map(
          (c) =>
            `(${sqlStr(c.id)}, ${sqlStr(storyId)}, ${c.n}, ${sqlStr(c.title)}, ${sqlStr(c.slug)}, '', 0, ${c.packShard}, '', '', ${c.words}, 1, 0)`
        )
        .join(',\n');
      appendPrimary(
        `INSERT INTO chapters (id, story_id, chapter_number, title, slug, content_md, content_shard, pack_shard, author_note_top, author_note_bottom, word_count, is_published, is_vip) VALUES\n${values}\nON CONFLICT(id) DO UPDATE SET title=excluded.title, pack_shard=excluded.pack_shard, word_count=excluded.word_count, content_md='', content_shard=0, is_published=1;\n`
      );
    }

    // FTS sync
    appendPrimary(
      `DELETE FROM stories_fts WHERE story_id = ${sqlStr(storyId)};\n` +
        `INSERT INTO stories_fts (story_id, title, summary, author_name, tags_text) VALUES (${sqlStr(storyId)}, ${sqlStr(book.title)}, ${sqlStr((book.description || '').slice(0, 2000))}, 'HNT Kira', ${sqlStr(book.author || '')});\n`
    );

    totalStories++;
    totalChapters += chaptersData.length;
    console.log(`[${totalStories}/${targetBooks.length}] ${book.title}: ${chaptersData.length} ch, ${storyWords} words`);
  }

  // Update content_shards metrics
  for (let s = 1; s <= TOTAL_SHARDS; s++) {
    const w = shardWriters.get(s);
    appendPrimary(
      `UPDATE content_shards SET pack_count = COALESCE(pack_count, 0) + ${w.packCount}, pack_compressed_bytes = COALESCE(pack_compressed_bytes, 0) + ${w.compBytes}, pack_raw_bytes = COALESCE(pack_raw_bytes, 0) + ${w.rawBytes}, updated_at = datetime('now') WHERE shard_id = ${s};\n`
    );
    flushShardBuf(s);
  }
  flushPrimary();

  const savedPct = totalRaw > 0 ? Math.round((1 - totalComp / totalRaw) * 100) : 0;
  console.log(`\nDONE building SQL batches:`);
  console.log(`- Stories: ${totalStories}, Chapters: ${totalChapters}, Packs: ${totalPacks}`);
  console.log(`- Raw text: ${(totalRaw / (1024 * 1024)).toFixed(2)} MB -> Gzip BLOBs: ${(totalComp / (1024 * 1024)).toFixed(2)} MB (saved ~${savedPct}%)`);
}

main();
