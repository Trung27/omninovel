export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || `item-${crypto.randomUUID().slice(0, 6)}`;
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

// Source-site paywall stubs that were crawled as if they were chapter
// bodies (e.g. vBook's "chương mất tiền hoặc bạn chưa đăng nhập nick vào
// web bằng vbook"). OmniNovel never locks translated/convert chapters, so
// this text is missing content, not a lock: import must reject it and the
// reader must not present it as a paywall.
const PLACEHOLDER_CHAPTER_PATTERNS = [
  /chương mất tiền hoặc bạn chưa đăng nhập/i,
  /đăng nhập nick vào web bằng vbook/i,
  /chương này có nội dung ảnh, nếu bạn không thấy nội dung chương/i,
];

export function isPlaceholderChapterContent(text: string | null | undefined): boolean {
  const cleaned = String(text || '').trim();
  if (!cleaned || countWords(cleaned) > 60) return false;
  return PLACEHOLDER_CHAPTER_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function paragraphHash(text: string): string {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 240);
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `p${(hash >>> 0).toString(36)}`;
}

function isSpecialBlock(block: string): boolean {
  return block === '---' || block === '***' || /^#{2,3}\s/.test(block) || block.startsWith('> ');
}
function isDialogueBlock(block: string): boolean {
  return /^[“"‘'—–-]/.test(block.trim());
}
function endsSentence(block: string): boolean {
  return /[.!?…]["”'’)]?$/.test(block.trim());
}

/**
 * Imported chapters often put a blank line after every sentence fragment.
 * Merge only plain continuation fragments; dialogue, headings, quotes and
 * scene breaks stay separate so intentional short paragraphs survive.
 */
export function mergeBrokenParagraphBlocks(blocks: string[]): string[] {
  const out: string[] = [];
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    const prev = out[out.length - 1];
    const startsContinuation = /^[a-zà-ỹ0-9,;:)]/.test(block);
    const shouldMerge =
      prev &&
      !isSpecialBlock(prev) &&
      !isSpecialBlock(block) &&
      !isDialogueBlock(prev) &&
      !isDialogueBlock(block) &&
      !prev.includes('\n') &&
      !block.includes('\n') &&
      ((!endsSentence(prev) && prev.length <= 420) ||
        (startsContinuation && prev.length <= 220));
    if (shouldMerge) out[out.length - 1] = `${prev} ${block}`;
    else out.push(block);
  }
  return out;
}

export interface ParagraphAnchor {
  index: number;
  id: string;
  hash: string;
  text: string;
  excerpt: string;
  kind: 'paragraph' | 'heading' | 'quote' | 'scene-break';
}

export function normalizeParagraphText(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function extractParagraphAnchors(md: string): ParagraphAnchor[] {
  const blocks = mergeBrokenParagraphBlocks(String(md || '').replace(/\r\n/g, '\n').split(/\n{2,}/));
  const seen = new Map<string, number>();
  return blocks.map((block, index) => {
    const hash = paragraphHash(block);
    const occurrence = (seen.get(hash) || 0) + 1;
    seen.set(hash, occurrence);
    const id = occurrence > 1 ? `${hash}-${occurrence}` : hash;
    const kind = block === '---' || block === '***'
      ? 'scene-break'
      : /^#{2,3}\s/.test(block)
        ? 'heading'
        : block.startsWith('> ')
          ? 'quote'
          : 'paragraph';
    const text = block
      .replace(/^#{2,3}\s+/, '')
      .replace(/^>\s?/gm, '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    return { index, id, hash, text, excerpt: text.slice(0, 280), kind };
  });
}

function tokenSimilarity(a: string, b: string): number {
  const left = new Set(normalizeParagraphText(a).split(' ').filter((x) => x.length > 1));
  const right = new Set(normalizeParagraphText(b).split(' ').filter((x) => x.length > 1));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return shared / Math.max(left.size, right.size);
}

/**
 * Resolve a stored paragraph comment after a chapter edit:
 * exact paragraph id -> excerpt similarity -> original index fallback.
 */
export function resolveParagraphAnchor(
  paragraphs: ParagraphAnchor[],
  stored: { paragraphId?: string | null; paragraphIndex?: number | null; paragraphExcerpt?: string | null }
): ParagraphAnchor | null {
  const usable = paragraphs.filter((p) => p.kind !== 'scene-break');
  if (!usable.length) return null;
  if (stored.paragraphId) {
    const exact = usable.find((p) => p.id === stored.paragraphId);
    if (exact) return exact;
    const baseHash = String(stored.paragraphId).replace(/-\d+$/, '');
    const sameHash = usable.filter((p) => p.hash === baseHash);
    if (sameHash.length === 1) return sameHash[0];
    if (sameHash.length > 1 && typeof stored.paragraphIndex === 'number') {
      return [...sameHash].sort(
        (a, b) => Math.abs(a.index - stored.paragraphIndex!) - Math.abs(b.index - stored.paragraphIndex!)
      )[0];
    }
  }
  const excerpt = String(stored.paragraphExcerpt || '').trim();
  if (excerpt) {
    const ranked = usable
      .map((p) => ({ p, score: tokenSimilarity(excerpt, p.text) }))
      .sort((a, b) => b.score - a.score);
    if (ranked[0] && ranked[0].score >= 0.42) return ranked[0].p;
  }
  if (typeof stored.paragraphIndex === 'number' && Number.isFinite(stored.paragraphIndex)) {
    return (
      usable.find((p) => p.index === stored.paragraphIndex) ||
      usable[Math.max(0, Math.min(usable.length - 1, Math.floor(stored.paragraphIndex)))] ||
      null
    );
  }
  return null;
}

export function contentHash(text: string): string {
  const normalized = normalizeParagraphText(text);
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 = Math.imul(h2, 33) ^ code;
  }
  return `c${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${normalized.length}`;
}

/**
 * Renders safe HTML paragraphs from Markdown with stable paragraph anchors
 * so paragraph comments and reading-progress restore attach cleanly.
 */
export function renderChapterMarkdown(md: string): string {
  const blocks = mergeBrokenParagraphBlocks(
    md.replace(/\r\n/g, '\n').split(/\n{2,}/)
  );
  const anchors = extractParagraphAnchors(md);

  return blocks
    .map((block, idx) => {
      if (block === '---' || block === '***') {
        return '<hr class="scene-break" />';
      }
      const pId = anchors[idx]?.id || paragraphHash(block);
      const attrs = `id="para-${idx}" data-p-index="${idx}" data-p-id="${pId}" tabindex="0" aria-label="Đoạn ${idx + 1}"`;
      if (block.startsWith('### ')) {
        return `<h3 ${attrs}>${formatInline(block.slice(4))}</h3>`;
      }
      if (block.startsWith('## ')) {
        return `<h2 ${attrs}>${formatInline(block.slice(3))}</h2>`;
      }
      if (block.startsWith('> ')) {
        // Format each line first, then join: joining with '<br />' before
        // formatInline would escape it into a literal &lt;br /&gt;.
        const quote = block
          .split('\n')
          .map((line) => formatInline(line.replace(/^>\s?/, '')))
          .join('<br />');
        return `<blockquote ${attrs}>${quote}</blockquote>`;
      }
      const html = formatInline(block).replace(/\n/g, '<br />');
      return `<p class="reader-paragraph" ${attrs}>${html}</p>`;
    })
    .join('\n');
}

function formatInline(raw: string): string {
  let text = escapeHtml(raw);
  text = text.replace(
    /!\[([^\]]{0,160})\]\((https:\/\/[^\s)]+|\/media\/[^\s)]+)\)/g,
    '<img src="$2" alt="$1" loading="lazy" style="max-width:100%;height:auto;border-radius:10px;" />'
  );
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
  text = text.replace(/`(.+?)`/g, '<code>$1</code>');
  return text;
}
