import type { ChapterRow, StoryRow } from '../types';
import { escapeHtml, renderChapterMarkdown } from './markdown';

const encoder = new TextEncoder();

// CRC32 table for valid Store-mode ZIP / EPUB 3.0 archive in Cloudflare Workers
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function buildStoreZip(entries: ZipEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // Store (no compression) — required for EPUB mimetype & ultra-fast on Edge
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export function buildStandaloneHtmlExport(story: StoryRow, chapters: ChapterRow[]): string {
  const chHtml = chapters
    .map(
      (ch) => `
      <section class="chapter" id="ch-${ch.chapter_number}">
        <h2>Chương ${ch.chapter_number}${ch.title ? `: ${escapeHtml(ch.title)}` : ''}</h2>
        ${renderChapterMarkdown(ch.content_md)}
      </section>`
    )
    .join('\n<hr />\n');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(story.language || 'vi')}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(story.title)}</title>
  <style>
    body { max-width: 740px; margin: 40px auto; padding: 0 20px; font-family: Georgia, serif; line-height: 1.8; color: #1f2937; }
    h1, h2 { font-family: system-ui, sans-serif; }
    .meta { color: #4b5563; margin-bottom: 24px; border-bottom: 1px solid #e5e7eb; padding-bottom: 16px; }
    hr { border: none; border-top: 1px solid #e5e7eb; margin: 36px 0; }
  </style>
</head>
<body>
  <header class="meta">
    <h1>${escapeHtml(story.title)}</h1>
    <p><strong>Tác giả gốc:</strong> ${escapeHtml(story.original_author || story.author_name || 'Ẩn danh')} · <strong>Người đăng:</strong> ${escapeHtml(story.author_name || 'Ẩn danh')} · <strong>Số chương:</strong> ${chapters.length}</p>
    <p>${escapeHtml(story.summary || '')}</p>
  </header>
  ${chHtml}
</body>
</html>`;
}

/**
 * Generates a standards-compliant EPUB 3.0 binary (Uint8Array) directly on Cloudflare Workers.
 */
export interface EpubBuildOptions {
  subjects?: string[];
  uploaderName?: string;
  originalAuthor?: string;
  fromChapter?: number;
  toChapter?: number;
  watermark?: string;
  cover?: { bytes: Uint8Array; mediaType: string; extension: string } | null;
  identifierSuffix?: string;
}

export function buildEpub3Binary(story: StoryRow, chapters: ChapterRow[], options: EpubBuildOptions = {}): Uint8Array {
  const entries: ZipEntry[] = [];
  const bookId = `urn:omninovel:${story.id}${options.identifierSuffix ? `:${options.identifierSuffix}` : ''}`;
  const updatedIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  // 1. mimetype MUST be first and uncompressed
  entries.push({ name: 'mimetype', data: encoder.encode('application/epub+zip') });

  // 2. META-INF/container.xml
  entries.push({
    name: 'META-INF/container.xml',
    data: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`),
  });

  // 3. Chapters XHTML
  const manifestItems: string[] = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>`,
    `<item id="copyright" href="copyright.xhtml" media-type="application/xhtml+xml"/>`,
  ];
  const spineItems: string[] = [
    `<itemref idref="titlepage"/>`,
    `<itemref idref="copyright"/>`,
    `<itemref idref="nav"/>`,
  ];
  const navLinks: string[] = [];
  const ncxPoints: string[] = [];
  const rangeLabel = options.fromChapter && options.toChapter
    ? `Chương ${options.fromChapter}–${options.toChapter}`
    : `${chapters.length} chương`;
  if (options.cover?.bytes?.length) {
    const coverName = `cover.${options.cover.extension}`;
    manifestItems.push(`<item id="cover-image" href="${coverName}" media-type="${escapeHtml(options.cover.mediaType)}" properties="cover-image"/>`);
    entries.push({ name: `OEBPS/${coverName}`, data: options.cover.bytes });
  }
  entries.push({
    name: 'OEBPS/titlepage.xhtml',
    data: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${escapeHtml(story.language || 'vi')}">
<head><title>${escapeHtml(story.title)}</title></head>
<body>
  <h1>${escapeHtml(story.title)}</h1>
  <p>${escapeHtml(rangeLabel)}</p>
  ${options.originalAuthor ? `<p>Tác giả gốc: ${escapeHtml(options.originalAuthor)}</p>` : ''}
  ${options.uploaderName ? `<p>Người đăng: ${escapeHtml(options.uploaderName)}</p>` : ''}
  <p>${escapeHtml(story.summary || '')}</p>
</body>
</html>`),
  });
  entries.push({
    name: 'OEBPS/copyright.xhtml',
    data: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${escapeHtml(story.language || 'vi')}">
<head><title>Bản quyền và nguồn</title></head>
<body>
  <h1>Bản quyền và nguồn</h1>
  <p>Tệp EPUB này được xuất từ Thế Giới Mới cho mục đích đọc cá nhân. Quyền đối với tác phẩm thuộc về tác giả/chủ thể quyền liên quan.</p>
  ${options.watermark ? `<p>${escapeHtml(options.watermark)}</p>` : ''}
</body>
</html>`),
  });

  for (const ch of chapters) {
    const fileName = `ch-${ch.chapter_number}.xhtml`;
    const itemId = `ch${ch.chapter_number}`;
    manifestItems.push(`<item id="${itemId}" href="${fileName}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${itemId}"/>`);
    navLinks.push(`<li><a href="${fileName}">Chương ${ch.chapter_number}${ch.title ? `: ${escapeHtml(ch.title)}` : ''}</a></li>`);
    ncxPoints.push(`<navPoint id="nav-${ch.chapter_number}" playOrder="${ncxPoints.length + 1}"><navLabel><text>Chương ${ch.chapter_number}${ch.title ? `: ${escapeHtml(ch.title)}` : ''}</text></navLabel><content src="${fileName}"/></navPoint>`);

    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${escapeHtml(story.language || 'vi')}">
<head><title>${escapeHtml(ch.title || `Chương ${ch.chapter_number}`)}</title></head>
<body>
  <h1>Chương ${ch.chapter_number}${ch.title ? `: ${escapeHtml(ch.title)}` : ''}</h1>
  ${renderChapterMarkdown(ch.content_md)}
</body>
</html>`;
    entries.push({ name: `OEBPS/${fileName}`, data: encoder.encode(xhtml) });
  }

  // 4. OEBPS/nav.xhtml
  entries.push({
    name: 'OEBPS/nav.xhtml',
    data: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Mục Lục — ${escapeHtml(story.title)}</title></head>
<body>
  <nav epub:type="toc">
    <h1>${escapeHtml(story.title)}</h1>
    <ol>${navLinks.join('\n')}</ol>
  </nav>
</body>
</html>`),
  });

  entries.push({
    name: 'OEBPS/toc.ncx',
    data: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${escapeHtml(bookId)}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
  <docTitle><text>${escapeHtml(story.title)}</text></docTitle>
  <navMap>${ncxPoints.join('\n')}</navMap>
</ncx>`),
  });

  // 5. OEBPS/content.opf
  entries.push({
    name: 'OEBPS/content.opf',
    data: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${bookId}</dc:identifier>
    <dc:title>${escapeHtml(story.title)}</dc:title>
    <dc:creator id="creator">${escapeHtml(options.originalAuthor || story.original_author || story.author_name || 'OmniNovel Author')}</dc:creator>
    <meta refines="#creator" property="role" scheme="marc:relators">aut</meta>
    ${options.uploaderName ? `<dc:contributor id="uploader">${escapeHtml(options.uploaderName)}</dc:contributor><meta refines="#uploader" property="role" scheme="marc:relators">edt</meta>` : ''}
    <dc:language>${escapeHtml(story.language || 'vi')}</dc:language>
    <dc:description>${escapeHtml(story.summary || '')}</dc:description>
    ${(options.subjects || []).map((subject) => `<dc:subject>${escapeHtml(subject)}</dc:subject>`).join('\n    ')}
    <dc:publisher>Thế Giới Mới</dc:publisher>
    <dc:rights>Quyền tác phẩm thuộc về tác giả/chủ thể quyền liên quan; tệp xuất cho mục đích đọc cá nhân.</dc:rights>
    ${options.cover?.bytes?.length ? '<meta name="cover" content="cover-image"/>' : ''}
    <meta property="dcterms:modified">${updatedIso}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`),
  });

  return buildStoreZip(entries);
}
