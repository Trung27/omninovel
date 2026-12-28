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

/**
 * Renders safe HTML paragraphs from Markdown with data-p-index attributes
 * so Phase 2 paragraph-level comments (Novel-Plus style) attach cleanly.
 */
export function renderChapterMarkdown(md: string): string {
  const blocks = md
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

function formatInline(raw: string): string {
  let text = escapeHtml(raw);
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
  text = text.replace(/`(.+?)`/g, '<code>$1</code>');
  return text;
}
