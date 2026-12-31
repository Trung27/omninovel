import type { Env, SessionUser } from '../types';
import { ensureDot5Schema, requireFutureScheduledPublishAt, writeDot5Audit } from './dot5-schema';
import { contentHash, countWords, isPlaceholderChapterContent, slugify } from './markdown';
import {
  createStory,
  deleteStoryAndAssets,
  recalculateStoryStats,
  stripChapterTitlePrefix,
} from './novel-service';
import { computePackIndex, hydrateChapterContent, rebuildChapterPack } from './shard-service';
import { canEditStory } from './social-service';
import {
  applyGlossaryTerms,
  listGlossaryTerms,
  notifyGroupedImport,
  purgeStoryPublicArtifacts,
  saveStoryStudioMetadata,
} from './studio-service';

export const IMPORT_LIMITS = {
  maxSourceBytes: 8 * 1024 * 1024,
  maxExtractedChars: 4_000_000,
  maxChapters: 200,
  maxZipEntries: 300,
  maxZipEntryBytes: 4 * 1024 * 1024,
  maxZipTotalBytes: 16 * 1024 * 1024,
  maxCompressionRatio: 100,
};

export interface ImportChapterCandidate {
  index: number;
  sourceName: string;
  chapterNumber: number | null;
  title: string;
  contentMd: string;
  wordCount: number;
  hash: string;
  error?: string;
}

export interface ImportOptions {
  targetStoryId?: string | null;
  newStory?: {
    title: string;
    summary?: string;
    categoryIds?: string[];
    rating?: string;
    status?: string;
    workType?: string;
    audience?: string;
    originalAuthor?: string;
    sourceUrl?: string;
    tags?: string;
    mainCharacters?: string;
    seoTitle?: string;
    seoDescription?: string;
    scheduledPublishAt?: string | null;
  } | null;
  publishChapters: boolean;
  publishStory: boolean;
  duplicateStrategy: 'skip' | 'replace';
  applyGlossary: boolean;
  startChapterNumber?: number | null;
}

export interface ImportReportRow {
  index: number;
  sourceName: string;
  chapterNumber: number | null;
  title: string;
  wordCount: number;
  status: 'ready' | 'duplicate_number' | 'duplicate_content' | 'error';
  message: string;
}

export interface ImportReport {
  rows: ImportReportRow[];
  total: number;
  ready: number;
  duplicates: number;
  errors: number;
  missingNumbers: number[];
  glossaryReplacements: number;
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  crc32: number;
  localHeaderOffset: number;
  flags: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

export function validateZipEntryName(name: string): void {
  const normalized = name.replace(/\\/g, '/');
  if (
    !normalized ||
    normalized.startsWith('/') ||
    /^[a-z]:\//i.test(normalized) ||
    normalized.split('/').includes('..') ||
    normalized.includes('\0')
  ) {
    throw new Error(`Đường dẫn trong ZIP không an toàn: ${name.slice(0, 120)}`);
  }
}

export function parseZipDirectory(bytes: Uint8Array): ZipEntry[] {
  if (bytes.length < 22) throw new Error('Tệp ZIP không hợp lệ.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const minOffset = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minOffset; offset--) {
    if (readUint32(view, offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('Không tìm thấy thư mục trung tâm của ZIP.');
  const entryCount = readUint16(view, eocd + 10);
  const centralSize = readUint32(view, eocd + 12);
  const centralOffset = readUint32(view, eocd + 16);
  if (entryCount > IMPORT_LIMITS.maxZipEntries) {
    throw new Error(`ZIP có quá ${IMPORT_LIMITS.maxZipEntries} tệp.`);
  }
  if (centralOffset + centralSize > bytes.length || centralOffset > eocd) {
    throw new Error('Cấu trúc ZIP không hợp lệ.');
  }
  const entries: ZipEntry[] = [];
  let offset = centralOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < entryCount; i++) {
    if (offset + 46 > bytes.length || readUint32(view, offset) !== 0x02014b50) {
      throw new Error('Thư mục ZIP bị hỏng.');
    }
    const flags = readUint16(view, offset + 8);
    const method = readUint16(view, offset + 10);
    const crc = readUint32(view, offset + 16);
    const compressedSize = readUint32(view, offset + 20);
    const uncompressedSize = readUint32(view, offset + 24);
    const nameLength = readUint16(view, offset + 28);
    const extraLength = readUint16(view, offset + 30);
    const commentLength = readUint16(view, offset + 32);
    const localHeaderOffset = readUint32(view, offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd + extraLength + commentLength > bytes.length) throw new Error('Tên tệp ZIP bị hỏng.');
    const name = new TextDecoder().decode(bytes.slice(nameStart, nameEnd));
    validateZipEntryName(name);
    if (flags & 0x1) throw new Error('ZIP có mật khẩu/mã hóa không được hỗ trợ.');
    if (![0, 8].includes(method)) throw new Error(`ZIP dùng phương thức nén không hỗ trợ (${method}).`);
    if (uncompressedSize > IMPORT_LIMITS.maxZipEntryBytes) {
      throw new Error(`Tệp ${name} vượt quá giới hạn giải nén.`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > IMPORT_LIMITS.maxZipTotalBytes) {
      throw new Error('Tổng dung lượng giải nén ZIP vượt quá giới hạn an toàn.');
    }
    if (
      uncompressedSize > 1024 * 1024 &&
      compressedSize > 0 &&
      uncompressedSize / compressedSize > IMPORT_LIMITS.maxCompressionRatio
    ) {
      throw new Error('ZIP có tỷ lệ nén bất thường, có thể là zip bomb.');
    }
    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      crc32: crc,
      localHeaderOffset,
      flags,
    });
    offset = nameEnd + extraLength + commentLength;
  }
  return entries;
}

async function inflateRaw(bytes: Uint8Array, expectedSize: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Môi trường hiện tại không hỗ trợ giải nén ZIP/DOCX/EPUB.');
  }
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > expectedSize || total > IMPORT_LIMITS.maxZipEntryBytes) {
      await reader.cancel().catch(() => {});
      throw new Error('Dữ liệu giải nén vượt quá kích thước khai báo.');
    }
    chunks.push(value);
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

export async function readZipEntries(
  bytes: Uint8Array
): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  const entries = parseZipDirectory(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const output: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const entry of entries) {
    if (entry.name.endsWith('/')) continue;
    const offset = entry.localHeaderOffset;
    if (offset + 30 > bytes.length || readUint32(view, offset) !== 0x04034b50) {
      throw new Error(`Tiêu đề tệp ${entry.name} trong ZIP bị hỏng.`);
    }
    const nameLength = readUint16(view, offset + 26);
    const extraLength = readUint16(view, offset + 28);
    const dataStart = offset + 30 + nameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > bytes.length) throw new Error(`Tệp ${entry.name} trong ZIP bị cắt ngắn.`);
    const compressed = bytes.slice(dataStart, dataEnd);
    const data = entry.method === 0 ? compressed : await inflateRaw(compressed, entry.uncompressedSize);
    if (data.length !== entry.uncompressedSize) {
      throw new Error(`Kích thước giải nén của ${entry.name} không khớp khai báo.`);
    }
    if (crc32(data) !== entry.crc32) throw new Error(`CRC của ${entry.name} không khớp.`);
    output.push({ name: entry.name, bytes: data });
  }
  return output;
}

export function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function assertSafeXml(xml: string, label: string): void {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error(`${label} chứa DOCTYPE/ENTITY, bị chặn để chống XXE.`);
  }
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\b[^>]*\/>/gi, '\t')
      .replace(/<w:br\b[^>]*\/>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  ).replace(/[ \t]+\n/g, '\n').trim();
}

export function htmlToMarkdown(html: string): string {
  assertSafeXml(html, 'HTML');
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, body) => {
      return `\n\n${'#'.repeat(Number(level))} ${stripXmlTags(body)}\n\n`;
    })
    .replace(/<img[^>]+src=["'](https:\/\/[^"']+|\/media\/[^"']+)["'][^>]*>/gi, '\n\n![]($1)\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|blockquote)>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '- ');
  text = stripXmlTags(text);
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function parseChapterHeading(line: string): { number: number | null; title: string } | null {
  const trimmed = line.trim();
  if (trimmed === '===CHAPTER===' || trimmed === '---CHAPTER---') {
    return { number: null, title: '' };
  }
  const markdown = trimmed.match(/^#{1,3}\s+(.+)$/);
  const headingText = markdown ? markdown[1].trim() : trimmed;
  const chapter = headingText.match(
    /^(?:quyển|quyen|tập|tap|volume)\s*(\d+)\s*[-–—:,.]*\s*(?:chương|chuong|chapter|ch\.?|c\.?)\s*(\d+)\s*[:\-–—.,]*\s*(.*)$/i
  );
  if (chapter) {
    return {
      number: Number(chapter[2]),
      title: stripChapterTitlePrefix(chapter[3] || ''),
    };
  }
  const simple = headingText.match(/^(?:chương|chuong|chapter|ch\.?|c\.?)\s*(\d+)\s*[:\-–—.,]*\s*(.*)$/i);
  if (simple && (markdown || trimmed.length <= 180)) {
    return {
      number: Number(simple[1]),
      title: stripChapterTitlePrefix(simple[2] || ''),
    };
  }
  if (markdown) return { number: null, title: stripChapterTitlePrefix(headingText) };
  return null;
}

export function splitTextIntoChapters(
  text: string,
  sourceName: string,
  startIndex = 0
): ImportChapterCandidate[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];
  const lines = normalized.split('\n');
  const sections: Array<{ number: number | null; title: string; lines: string[] }> = [];
  let current: { number: number | null; title: string; lines: string[] } | null = null;
  for (const line of lines) {
    const heading = parseChapterHeading(line);
    if (heading) {
      if (current && (current.lines.join('\n').trim() || sections.length)) sections.push(current);
      current = { number: heading.number, title: heading.title, lines: [] };
    } else {
      if (!current) current = { number: null, title: '', lines: [] };
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);
  const useful = sections.filter((section) => section.lines.join('\n').trim() || section.title);
  if (!useful.length) return [];
  if (useful.length === 1 && !useful[0].title && useful[0].number === null) {
    const fileTitle = sourceName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const numberMatch = fileTitle.match(/(?:chương|chuong|chapter|ch|c)?\s*(\d{1,5})\b/i);
    useful[0].title = stripChapterTitlePrefix(fileTitle);
    useful[0].number = numberMatch ? Number(numberMatch[1]) : null;
  }
  return useful.map((section, offset) => {
    const contentMd = section.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const title = stripChapterTitlePrefix(section.title);
    return {
      index: startIndex + offset,
      sourceName,
      chapterNumber: section.number,
      title: title.slice(0, 240),
      contentMd,
      wordCount: countWords(contentMd),
      hash: contentHash(contentMd),
      error: contentMd.length < 20 ? 'Nội dung chương quá ngắn hoặc trống.' : undefined,
    };
  });
}

async function parseDocx(bytes: Uint8Array, sourceName: string): Promise<ImportChapterCandidate[]> {
  const entries = await readZipEntries(bytes);
  if (entries.some((entry) => /vbaProject|macros/i.test(entry.name))) {
    throw new Error('DOCX chứa macro bị chặn vì lý do an toàn.');
  }
  const document = entries.find((entry) => entry.name === 'word/document.xml');
  if (!document) throw new Error('DOCX thiếu word/document.xml.');
  const xml = new TextDecoder().decode(document.bytes);
  assertSafeXml(xml, 'DOCX');
  const paragraphs: string[] = [];
  const paragraphPattern = /<w:p\b[\s\S]*?<\/w:p>/gi;
  for (const match of xml.matchAll(paragraphPattern)) {
    const paragraphXml = match[0];
    const style = paragraphXml.match(/<w:pStyle[^>]+w:val="([^"]+)"/i)?.[1] || '';
    const text = stripXmlTags(paragraphXml);
    if (!text) continue;
    if (/heading\s*1|title/i.test(style)) paragraphs.push(`# ${text}`);
    else if (/heading\s*2/i.test(style)) paragraphs.push(`## ${text}`);
    else if (/heading/i.test(style)) paragraphs.push(`### ${text}`);
    else paragraphs.push(text);
  }
  return splitTextIntoChapters(paragraphs.join('\n\n'), sourceName);
}

function resolveZipPath(baseFile: string, relative: string): string {
  const decoded = decodeURIComponent(relative.split('#')[0]);
  const parts = baseFile.split('/').slice(0, -1);
  for (const part of decoded.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  const resolved = parts.join('/');
  validateZipEntryName(resolved);
  return resolved;
}

async function parseEpub(bytes: Uint8Array, sourceName: string): Promise<ImportChapterCandidate[]> {
  const entries = await readZipEntries(bytes);
  const byName = new Map(entries.map((entry) => [entry.name, entry.bytes]));
  if (byName.has('META-INF/encryption.xml')) {
    throw new Error('EPUB có mã hóa/DRM không được hỗ trợ.');
  }
  const containerBytes = byName.get('META-INF/container.xml');
  if (!containerBytes) throw new Error('EPUB thiếu META-INF/container.xml.');
  const container = new TextDecoder().decode(containerBytes);
  assertSafeXml(container, 'EPUB container');
  const opfPath = container.match(/full-path="([^"]+)"/i)?.[1];
  if (!opfPath) throw new Error('EPUB không khai báo OPF.');
  validateZipEntryName(opfPath);
  const opfBytes = byName.get(opfPath);
  if (!opfBytes) throw new Error('EPUB thiếu tệp OPF đã khai báo.');
  const opf = new TextDecoder().decode(opfBytes);
  assertSafeXml(opf, 'EPUB OPF');
  const manifest = new Map<string, string>();
  for (const match of opf.matchAll(/<item\b[^>]*>/gi)) {
    const tag = match[0];
    const id = tag.match(/\bid="([^"]+)"/i)?.[1];
    const href = tag.match(/\bhref="([^"]+)"/i)?.[1];
    if (id && href) manifest.set(id, resolveZipPath(opfPath, href));
  }
  const spineIds = Array.from(opf.matchAll(/<itemref\b[^>]*\bidref="([^"]+)"/gi)).map((m) => m[1]);
  const chapters: ImportChapterCandidate[] = [];
  for (const id of spineIds) {
    const path = manifest.get(id);
    if (!path || !/\.(xhtml|html|htm)$/i.test(path)) continue;
    const contentBytes = byName.get(path);
    if (!contentBytes) continue;
    const markdown = htmlToMarkdown(new TextDecoder().decode(contentBytes));
    const parsed = splitTextIntoChapters(markdown, path, chapters.length);
    chapters.push(...parsed);
    if (chapters.length > IMPORT_LIMITS.maxChapters) break;
  }
  if (!chapters.length) throw new Error('Không đọc được chương nào từ EPUB.');
  return chapters.map((chapter, index) => ({ ...chapter, index, sourceName }));
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' });
}

export async function parseImportSource(input: {
  name: string;
  type?: string;
  bytes: Uint8Array;
}): Promise<ImportChapterCandidate[]> {
  if (input.bytes.length > IMPORT_LIMITS.maxSourceBytes) {
    throw new Error(`Tệp import tối đa ${Math.floor(IMPORT_LIMITS.maxSourceBytes / 1024 / 1024)}MB.`);
  }
  const lowerName = input.name.toLowerCase();
  let chapters: ImportChapterCandidate[] = [];
  if (lowerName.endsWith('.docx')) {
    chapters = await parseDocx(input.bytes, input.name);
  } else if (lowerName.endsWith('.epub')) {
    chapters = await parseEpub(input.bytes, input.name);
  } else if (lowerName.endsWith('.zip')) {
    const entries = (await readZipEntries(input.bytes)).sort((a, b) => naturalCompare(a.name, b.name));
    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      let parsed: ImportChapterCandidate[] = [];
      if (/\.(txt|md|markdown)$/.test(lower)) {
        parsed = splitTextIntoChapters(new TextDecoder().decode(entry.bytes), entry.name, chapters.length);
      } else if (/\.(html|htm|xhtml)$/.test(lower)) {
        parsed = splitTextIntoChapters(htmlToMarkdown(new TextDecoder().decode(entry.bytes)), entry.name, chapters.length);
      } else if (lower.endsWith('.docx')) {
        parsed = await parseDocx(entry.bytes, entry.name);
      } else if (lower.endsWith('.epub')) {
        parsed = await parseEpub(entry.bytes, entry.name);
      } else {
        continue;
      }
      chapters.push(...parsed.map((chapter) => ({ ...chapter, index: chapters.length + parsed.indexOf(chapter) })));
      if (chapters.length > IMPORT_LIMITS.maxChapters) break;
    }
  } else if (/\.(html|htm|xhtml)$/.test(lowerName)) {
    chapters = splitTextIntoChapters(htmlToMarkdown(new TextDecoder().decode(input.bytes)), input.name);
  } else if (/\.(txt|md|markdown)$/.test(lowerName) || !lowerName.includes('.')) {
    chapters = splitTextIntoChapters(new TextDecoder().decode(input.bytes), input.name);
  } else {
    throw new Error('Chỉ hỗ trợ TXT, Markdown, HTML, DOCX, EPUB hoặc ZIP.');
  }
  chapters = chapters.slice(0, IMPORT_LIMITS.maxChapters + 1).map((chapter, index) => ({ ...chapter, index }));
  if (!chapters.length) throw new Error('Không tìm thấy chương nào trong nguồn import.');
  if (chapters.length > IMPORT_LIMITS.maxChapters) {
    throw new Error(`Mỗi lần import tối đa ${IMPORT_LIMITS.maxChapters} chương.`);
  }
  const totalChars = chapters.reduce((sum, chapter) => sum + chapter.contentMd.length, 0);
  if (totalChars > IMPORT_LIMITS.maxExtractedChars) {
    throw new Error('Tổng nội dung trích xuất vượt quá giới hạn an toàn.');
  }
  return chapters;
}

async function buildImportReport(
  db: D1Database,
  chapters: ImportChapterCandidate[],
  options: ImportOptions,
  glossaryReplacements: number
): Promise<ImportReport> {
  const existingNumbers = new Map<number, string>();
  const existingHashes = new Set<string>();
  if (options.targetStoryId) {
    const existing = await db
      .prepare('SELECT id, chapter_number, content_hash FROM chapters WHERE story_id = ? LIMIT 5000')
      .bind(options.targetStoryId)
      .all<{ id: string; chapter_number: number; content_hash: string | null }>();
    for (const row of existing.results || []) {
      existingNumbers.set(row.chapter_number, row.id);
      if (row.content_hash) existingHashes.add(row.content_hash);
    }
  }
  const seenNumbers = new Set<number>();
  const seenHashes = new Set<string>();
  const rows: ImportReportRow[] = chapters.map((chapter) => {
    let status: ImportReportRow['status'] = 'ready';
    let message = 'Sẵn sàng import.';
    if (chapter.error) {
      status = 'error';
      message = chapter.error;
    } else if (isPlaceholderChapterContent(chapter.contentMd)) {
      status = 'error';
      message =
        'Nội dung là thông báo khóa chương của trang nguồn (thiếu chính văn), không import. Hãy lấy lại chính văn rồi import lại chương này.';
    } else if (chapter.chapterNumber !== null && seenNumbers.has(chapter.chapterNumber)) {
      status = 'duplicate_number';
      message = `Trùng số chương ${chapter.chapterNumber} trong nguồn import.`;
    } else if (
      chapter.chapterNumber !== null &&
      existingNumbers.has(chapter.chapterNumber) &&
      options.duplicateStrategy === 'skip'
    ) {
      status = 'duplicate_number';
      message = `Chương ${chapter.chapterNumber} đã tồn tại; sẽ bỏ qua.`;
    } else if (seenHashes.has(chapter.hash) || existingHashes.has(chapter.hash)) {
      status = 'duplicate_content';
      message = 'Nội dung trùng với một chương đã có hoặc trong cùng đợt import.';
    } else if (
      chapter.chapterNumber !== null &&
      existingNumbers.has(chapter.chapterNumber) &&
      options.duplicateStrategy === 'replace'
    ) {
      message = `Chương ${chapter.chapterNumber} đã tồn tại; sẽ thay nội dung theo lựa chọn của bạn.`;
    }
    if (chapter.chapterNumber !== null) seenNumbers.add(chapter.chapterNumber);
    seenHashes.add(chapter.hash);
    return {
      index: chapter.index,
      sourceName: chapter.sourceName,
      chapterNumber: chapter.chapterNumber,
      title: chapter.title,
      wordCount: chapter.wordCount,
      status,
      message,
    };
  });
  const numbers = chapters
    .map((chapter) => chapter.chapterNumber)
    .filter((number): number is number => number !== null)
    .sort((a, b) => a - b);
  const missingNumbers: number[] = [];
  if (numbers.length > 1) {
    const present = new Set(numbers);
    for (let number = numbers[0]; number <= numbers[numbers.length - 1] && missingNumbers.length < 200; number++) {
      if (!present.has(number)) missingNumbers.push(number);
    }
  }
  return {
    rows,
    total: rows.length,
    ready: rows.filter((row) => row.status === 'ready').length,
    duplicates: rows.filter((row) => row.status.startsWith('duplicate')).length,
    errors: rows.filter((row) => row.status === 'error').length,
    missingNumbers,
    glossaryReplacements,
  };
}

export async function createImportPreview(
  env: Env,
  user: SessionUser,
  input: { name: string; type?: string; bytes: Uint8Array; options: ImportOptions }
): Promise<{ jobId: string; report: ImportReport; chapters: ImportChapterCandidate[] }> {
  await ensureDot5Schema(env.DB);
  const options: ImportOptions = {
    ...input.options,
    duplicateStrategy: input.options.duplicateStrategy === 'replace' ? 'replace' : 'skip',
  };
  if (options.targetStoryId) {
    const allowed = await canEditStory(
      env.DB,
      options.targetStoryId,
      user.id,
      ['admin', 'super_admin'].includes(user.role)
    );
    if (!allowed) throw new Error('Bạn không có quyền import vào truyện này.');
  } else if (!options.newStory?.title?.trim()) {
    throw new Error('Cần chọn truyện đích hoặc nhập tên truyện mới.');
  }
  if (!options.targetStoryId) {
    // Fail at preview time, not after chapters are written at commit.
    requireFutureScheduledPublishAt(options.newStory?.scheduledPublishAt, 'Lịch đăng truyện');
  }
  let chapters = await parseImportSource(input);
  let glossaryReplacements = 0;
  if (options.applyGlossary) {
    const terms = await listGlossaryTerms(env.DB, user.id, options.targetStoryId || null);
    chapters = chapters.map((chapter) => {
      const applied = applyGlossaryTerms(chapter.contentMd, terms);
      glossaryReplacements += applied.replacements;
      return {
        ...chapter,
        contentMd: applied.text,
        wordCount: countWords(applied.text),
        hash: contentHash(applied.text),
      };
    });
  }
  if (options.startChapterNumber && options.startChapterNumber > 0) {
    let next = Math.floor(options.startChapterNumber);
    chapters = chapters.map((chapter) => ({
      ...chapter,
      chapterNumber: chapter.chapterNumber ?? next++,
    }));
  }
  const report = await buildImportReport(env.DB, chapters, options, glossaryReplacements);
  const jobId = `imp-${crypto.randomUUID().slice(0, 12)}`;
  const payload = JSON.stringify(chapters);
  if (payload.length > 4_500_000) throw new Error('Bản xem trước import quá lớn để lưu tạm.');
  await env.DB
    .prepare(
      `INSERT INTO import_jobs (
         id, owner_id, target_story_id, status, source_name, source_type, source_size,
         source_hash, options_json, payload_json, report_json, chapter_count,
         skipped_count, error_count, expires_at
       ) VALUES (?, ?, ?, 'preview', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+1 day'))`
    )
    .bind(
      jobId,
      user.id,
      options.targetStoryId || null,
      input.name.slice(0, 240),
      input.type || '',
      input.bytes.length,
      contentHash(new TextDecoder().decode(input.bytes.slice(0, 100_000))),
      JSON.stringify(options),
      payload,
      JSON.stringify(report),
      chapters.length,
      report.duplicates,
      report.errors
    )
    .run();
  await writeDot5Audit(env.DB, user, {
    action: 'import.preview_created',
    targetType: 'import_job',
    targetId: jobId,
    details: `${input.name}: ${chapters.length} chương, ${report.ready} sẵn sàng.`,
  });
  return { jobId, report, chapters };
}

export async function getImportJob(
  db: D1Database,
  user: SessionUser,
  jobId: string
): Promise<Record<string, unknown> | null> {
  await ensureDot5Schema(db);
  const job = await db
    .prepare('SELECT * FROM import_jobs WHERE id = ? LIMIT 1')
    .bind(jobId)
    .first<Record<string, unknown>>();
  if (!job) return null;
  if (job.owner_id !== user.id && !['admin', 'super_admin'].includes(user.role)) return null;
  return job;
}

export async function expireImportJobs(db: D1Database): Promise<number> {
  await ensureDot5Schema(db);
  const result = await db
    .prepare(
      `UPDATE import_jobs SET status = 'expired', payload_json = '[]', updated_at = datetime('now')
       WHERE status = 'preview' AND expires_at <= datetime('now')`
    )
    .run()
    .catch(() => null);
  return result?.meta?.changes || 0;
}

export async function commitImportJob(
  env: Env,
  user: SessionUser,
  jobId: string,
  mapping?: Array<{ index: number; chapterNumber?: number | null; title?: string; include?: boolean }>
): Promise<{ storyId: string; storySlug: string; imported: number; skipped: number; errors: number }> {
  await ensureDot5Schema(env.DB);
  const job = await getImportJob(env.DB, user, jobId);
  if (!job) throw new Error('Không tìm thấy phiên import.');
  if (job.status === 'completed' && job.created_story_id) {
    const story = await env.DB
      .prepare('SELECT slug FROM stories WHERE id = ? LIMIT 1')
      .bind(String(job.created_story_id))
      .first<{ slug: string }>();
    return {
      storyId: String(job.created_story_id),
      storySlug: story?.slug || '',
      imported: Number(job.imported_count) || 0,
      skipped: Number(job.skipped_count) || 0,
      errors: Number(job.error_count) || 0,
    };
  }
  if (job.status !== 'preview') throw new Error('Phiên import này không còn ở trạng thái xem trước.');
  const claim = await env.DB
    .prepare(
      `UPDATE import_jobs SET status = 'committing', updated_at = datetime('now')
       WHERE id = ? AND status = 'preview' AND expires_at > datetime('now')`
    )
    .bind(jobId)
    .run();
  if ((claim.meta?.changes ?? 0) !== 1) throw new Error('Phiên import đã hết hạn hoặc đang được xử lý.');

  const options = JSON.parse(String(job.options_json || '{}')) as ImportOptions;
  let chapters = JSON.parse(String(job.payload_json || '[]')) as ImportChapterCandidate[];
  if (mapping?.length) {
    const byIndex = new Map(mapping.map((row) => [row.index, row]));
    chapters = chapters
      .filter((chapter) => byIndex.get(chapter.index)?.include !== false)
      .map((chapter) => {
        const row = byIndex.get(chapter.index);
        return {
          ...chapter,
          chapterNumber:
            row?.chapterNumber === null
              ? null
              : row?.chapterNumber
                ? Math.max(1, Math.floor(row.chapterNumber))
                : chapter.chapterNumber,
          title: stripChapterTitlePrefix(row?.title || chapter.title).slice(0, 240),
        };
      });
  }

  if (!options.targetStoryId) {
    try {
      // The schedule may have slipped into the past while the preview sat
      // uncommitted; never drop it silently and publish immediately.
      requireFutureScheduledPublishAt(options.newStory?.scheduledPublishAt, 'Lịch đăng truyện');
    } catch (error) {
      await env.DB
        .prepare(
          "UPDATE import_jobs SET status = 'preview', updated_at = datetime('now') WHERE id = ? AND status = 'committing'"
        )
        .bind(jobId)
        .run()
        .catch(() => {});
      throw error;
    }
  }

  let storyId = options.targetStoryId || '';
  let storySlug = '';
  let storyTitle = '';
  let createdStory = false;
  // Whether the story is (or, for a new story, will end up) publicly
  // visible. Chapter packs are public CDN artifacts, so a scheduled /
  // hidden / moderated story must never get one built by an import.
  let storyWillBePublic = false;
  const createdChapterIds: string[] = [];
  const replacedSnapshots: Array<Record<string, unknown>> = [];
  const affectedPackIndexes = new Set<number>();
  let imported = 0;
  let skipped = 0;
  let errors = 0;
  const importedNumbers: number[] = [];

  try {
    if (storyId) {
      const allowed = await canEditStory(env.DB, storyId, user.id, ['admin', 'super_admin'].includes(user.role));
      if (!allowed) throw new Error('Bạn không có quyền import vào truyện này.');
      const story = await env.DB
        .prepare('SELECT * FROM stories WHERE id = ? LIMIT 1')
        .bind(storyId)
        .first<any>();
      if (!story) throw new Error('Truyện đích không tồn tại.');
      storySlug = story.slug;
      storyTitle = story.title;
      storyWillBePublic = Boolean(
        story.is_published &&
          (story.moderation_status || 'visible') === 'visible' &&
          !story.deleted_at &&
          !story.scheduled_publish_at
      );
    } else {
      const meta = options.newStory!;
      const created = await createStory(env.DB, {
        // An admin committing someone else's job must not become the
        // story's author: the job owner owns the imported story.
        authorId: String(job.owner_id || user.id),
        title: meta.title,
        summary: meta.summary || '',
        categoryId: meta.categoryIds?.[0] || null,
        rating: (meta.rating || 'G') as any,
        status: (meta.status || 'ongoing') as any,
        workType: (meta.workType || 'convert') as any,
        audience: (meta.audience || 'male') as any,
        originalAuthor: meta.originalAuthor || '',
        sourceUrl: meta.sourceUrl || '',
        tagsRaw: meta.tags || '',
        isPublished: false,
      });
      storyId = created.id;
      storySlug = created.slug;
      storyTitle = meta.title;
      createdStory = true;
      storyWillBePublic = Boolean(options.publishStory && !meta.scheduledPublishAt);
      // env lets a scheduled/hidden import purge public packs/TOC/EPUB
      // instead of leaving CDN artifacts behind.
      await saveStoryStudioMetadata(env.DB, storyId, {
        categoryIds: meta.categoryIds || [],
        mainCharacters: meta.mainCharacters || '',
        seoTitle: meta.seoTitle || '',
        seoDescription: meta.seoDescription || '',
        scheduledPublishAt: meta.scheduledPublishAt || null,
      }, env);
    }

    const existingRows = await env.DB
      .prepare('SELECT * FROM chapters WHERE story_id = ? LIMIT 5000')
      .bind(storyId)
      .all<any>();
    const existingByNumber = new Map<number, any>();
    const existingHashes = new Set<string>();
    let maxNumber = 0;
    for (const row of existingRows.results || []) {
      existingByNumber.set(row.chapter_number, row);
      if (row.content_hash) existingHashes.add(row.content_hash);
      maxNumber = Math.max(maxNumber, row.chapter_number);
    }
    const seenNumbers = new Set<number>();
    const seenHashes = new Set<string>();
    const packOverrides = new Map<number, Map<string, string>>();

    for (const chapter of chapters) {
      if (chapter.error || chapter.contentMd.trim().length < 20) {
        errors++;
        continue;
      }
      let chapterNumber = chapter.chapterNumber;
      if (chapterNumber === null) {
        maxNumber += 1;
        chapterNumber = maxNumber;
      } else {
        maxNumber = Math.max(maxNumber, chapterNumber);
      }
      if (seenNumbers.has(chapterNumber) || seenHashes.has(chapter.hash) || existingHashes.has(chapter.hash)) {
        skipped++;
        continue;
      }
      const existing = existingByNumber.get(chapterNumber);
      if (existing && options.duplicateStrategy === 'skip') {
        skipped++;
        continue;
      }
      seenNumbers.add(chapterNumber);
      seenHashes.add(chapter.hash);
      const title = stripChapterTitlePrefix(chapter.title);
      const packIndex = computePackIndex(chapterNumber);
      affectedPackIndexes.add(packIndex);
      if (existing && options.duplicateStrategy === 'replace') {
        const hydrated = await hydrateChapterContent(env, existing).catch(() => null);
        replacedSnapshots.push({ ...existing, content_md: hydrated?.content_md || existing.content_md || '' });
        // Replace updates prose only: moderation/deletion state and any
        // schedule survive untouched, and a hidden/deleted/scheduled
        // chapter is never resurrected into public view by an import.
        const blockedFromPublic = Boolean(
          (existing.moderation_status || 'visible') !== 'visible' ||
            existing.deleted_at ||
            existing.scheduled_publish_at
        );
        const nextPublished = blockedFromPublic ? 0 : options.publishChapters ? 1 : 0;
        const becamePublished = nextPublished === 1 && !existing.is_published;
        await env.DB
          .prepare(
            `UPDATE chapters SET title = ?, slug = ?, content_md = ?, content_shard = 0,
                    pack_shard = 0, word_count = ?, is_published = ?, content_hash = ?,
                    published_at = CASE WHEN ? = 1 THEN datetime('now') ELSE published_at END,
                    updated_at = datetime('now')
             WHERE id = ?`
          )
          .bind(
            title,
            slugify(`chuong-${chapterNumber}-${title}`),
            chapter.contentMd,
            chapter.wordCount,
            nextPublished,
            chapter.hash,
            becamePublished ? 1 : 0,
            existing.id
          )
          .run();
        if (!packOverrides.has(packIndex)) packOverrides.set(packIndex, new Map());
        if (nextPublished === 1) {
          packOverrides.get(packIndex)!.set(existing.id, chapter.contentMd);
        }
      } else {
        const chapterId = `chp-${crypto.randomUUID().slice(0, 10)}`;
        await env.DB
          .prepare(
            `INSERT INTO chapters (
               id, story_id, chapter_number, title, slug, content_md, word_count,
               is_published, is_vip, content_hash, published_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))`
          )
          .bind(
            chapterId,
            storyId,
            chapterNumber,
            title,
            slugify(`chuong-${chapterNumber}-${title}`),
            chapter.contentMd,
            chapter.wordCount,
            options.publishChapters ? 1 : 0,
            chapter.hash
          )
          .run();
        createdChapterIds.push(chapterId);
        if (!packOverrides.has(packIndex)) packOverrides.set(packIndex, new Map());
        if (options.publishChapters) {
          packOverrides.get(packIndex)!.set(chapterId, chapter.contentMd);
        }
      }
      imported++;
      importedNumbers.push(chapterNumber);
    }

    if (storyWillBePublic) {
      // Rebuild every touched pack even when chapters were imported as
      // drafts: replacing a public chapter with a draft/hidden one must
      // also remove its old prose from the public pack.
      for (const [packIndex, overrides] of packOverrides) {
        const built = await rebuildChapterPack(env, storyId, packIndex, {
          overrideTexts: overrides,
          purgePlainAfterPack: true,
        });
        for (const [chapterId, content] of overrides) {
          const packedRow = await env.DB.prepare(
            'SELECT COALESCE(pack_shard, 0) AS pack_shard, COALESCE(content_shard, 0) AS content_shard, content_md FROM chapters WHERE id = ? LIMIT 1'
          )
            .bind(chapterId)
            .first<{ pack_shard: number; content_shard: number; content_md: string }>()
            .catch(() => null);
          if (
            built.shardId === 0 ||
            (packedRow &&
              packedRow.pack_shard === 0 &&
              packedRow.content_shard === 0 &&
              !packedRow.content_md)
          ) {
            await env.DB.prepare(
              'UPDATE chapters SET content_md = ?, pack_shard = 0, content_shard = 0 WHERE id = ?'
            )
              .bind(content, chapterId)
              .run();
          }
        }
      }
    } else if (imported > 0) {
      // Scheduled/hidden story: no public pack may be built, and any
      // pre-existing pack/TOC/EPUB must go (prose is preserved privately
      // by the purge). saveStoryStudioMetadata already purged before the
      // chapters existed; this covers the chapters just imported.
      await purgeStoryPublicArtifacts(env, storyId).catch(() => {});
    }
    await recalculateStoryStats(env.DB, storyId);
    if (createdStory && options.publishStory && !options.newStory?.scheduledPublishAt) {
      await env.DB
        .prepare("UPDATE stories SET is_published = 1, updated_at = datetime('now') WHERE id = ?")
        .bind(storyId)
        .run();
    }
    await env.DB
      .prepare(
        `UPDATE import_jobs SET status = 'completed', created_story_id = ?,
                imported_count = ?, skipped_count = ?, error_count = ?,
                payload_json = '[]', completed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(storyId, imported, skipped, errors, jobId)
      .run();
    await writeDot5Audit(env.DB, user, {
      action: 'import.committed',
      targetType: 'import_job',
      targetId: jobId,
      details: `Import ${imported} chương vào ${storyTitle}; bỏ qua ${skipped}, lỗi ${errors}.`,
      after: { storyId, imported, skipped, errors },
    });
    if (!createdStory && storyWillBePublic && options.publishChapters && importedNumbers.length) {
      await notifyGroupedImport(env.DB, {
        storyId,
        storySlug,
        storyTitle,
        firstChapter: Math.min(...importedNumbers),
        lastChapter: Math.max(...importedNumbers),
        chapterCount: imported,
      }).catch(() => {});
    }
    return { storyId, storySlug, imported, skipped, errors };
  } catch (error) {
    try {
      if (createdStory && storyId) {
        await deleteStoryAndAssets(env, storyId);
      } else {
        for (const chapterId of createdChapterIds) {
          await env.DB.prepare('DELETE FROM chapters WHERE id = ?').bind(chapterId).run().catch(() => {});
        }
        for (const snapshot of replacedSnapshots) {
          // Restore the full pre-import state, not just prose: pack/shard
          // pointers, schedule, moderation/deletion and published_at all
          // return to the snapshot (columns absent on old DBs are skipped).
          const restoreColumns = [
            'title', 'slug', 'content_md', 'content_shard', 'pack_shard',
            'word_count', 'is_published', 'content_hash', 'published_at',
            'scheduled_publish_at', 'moderation_status', 'deleted_at',
          ].filter((column) => column in snapshot);
          await env.DB
            .prepare(
              `UPDATE chapters SET ${restoreColumns.map((c) => `${c} = ?`).join(', ')},
                      updated_at = datetime('now')
               WHERE id = ?`
            )
            .bind(
              ...restoreColumns.map((c) =>
                c === 'content_hash' ? snapshot[c] || '' : snapshot[c] ?? null
              ),
              snapshot.id
            )
            .run()
            .catch(() => {});
        }
        if (storyId && affectedPackIndexes.size) {
          // A pack may already have been rebuilt with imported prose (or
          // with created chapters that were just deleted): rebuild it from
          // the restored rows, or purge it entirely for a hidden story.
          if (storyWillBePublic) {
            for (const packIndex of affectedPackIndexes) {
              await rebuildChapterPack(env, storyId, packIndex, {
                purgePlainAfterPack: true,
              }).catch(() => {});
            }
          } else {
            await purgeStoryPublicArtifacts(env, storyId).catch(() => {});
          }
        }
        if (storyId) await recalculateStoryStats(env.DB, storyId).catch(() => {});
      }
    } finally {
      await env.DB
        .prepare(
          `UPDATE import_jobs SET status = 'rolled_back', payload_json = '[]',
                  error_count = error_count + 1, updated_at = datetime('now') WHERE id = ?`
        )
        .bind(jobId)
        .run()
        .catch(() => {});
      await writeDot5Audit(env.DB, user, {
        action: 'import.rolled_back',
        targetType: 'import_job',
        targetId: jobId,
        details: error instanceof Error ? error.message : 'Import thất bại và đã rollback.',
        result: 'failed',
      }).catch(() => {});
    }
    throw error;
  }
}

export async function rollbackImportPreview(
  db: D1Database,
  user: SessionUser,
  jobId: string
): Promise<void> {
  await ensureDot5Schema(db);
  const job = await getImportJob(db, user, jobId);
  if (!job) throw new Error('Không tìm thấy phiên import.');
  if (job.status !== 'preview') throw new Error('Chỉ hủy được phiên import đang xem trước.');
  await db
    .prepare(
      `UPDATE import_jobs SET status = 'rolled_back', payload_json = '[]', updated_at = datetime('now')
       WHERE id = ? AND status = 'preview'`
    )
    .bind(jobId)
    .run();
  await writeDot5Audit(db, user, {
    action: 'import.preview_rolled_back',
    targetType: 'import_job',
    targetId: jobId,
    details: 'Người dùng hủy bản xem trước import.',
  });
}
