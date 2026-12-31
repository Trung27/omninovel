/**
 * Vietnamese-aware search text helpers.
 *
 * SQLite FTS5's default unicode61 tokenizer does not fold every Vietnamese
 * tone mark (for example "hiep" does not match "Hiệp" and "dai" does not
 * match "Đại"), so discovery search normalizes both the query and the
 * candidate fields before scoring them in the Worker.
 */
export function normalizeSearchText(value: string | null | undefined): string {
  return String(value || '')
    .replace(/[đĐ]/g, (ch) => (ch === 'Đ' ? 'D' : 'd'))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function searchTokens(value: string | null | undefined): string[] {
  const normalized = normalizeSearchText(value);
  return normalized ? normalized.split(' ').filter(Boolean).slice(0, 8) : [];
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  const lenDiff = Math.abs(a.length - b.length);
  if (lenDiff > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function tokenScore(token: string, normalizedField: string, weight: number): number {
  if (!token || !normalizedField) return 0;
  const words = normalizedField.split(' ');
  if (words.some((word) => word === token)) return weight * 4;
  // Short tokens ("la" folded from "La"/"là") must match a whole word:
  // prefix/substring would match "làm", "lại", slug fragments, etc.
  if (token.length <= 2) return 0;
  if (words.some((word) => word.startsWith(token))) return weight * 3;
  if (normalizedField.includes(token)) return weight * 2;
  if (
    token.length >= 5 &&
    words.some((word) => word.length >= 4 && editDistanceAtMostOne(token, word))
  ) {
    return weight;
  }
  return 0;
}

/**
 * Score a query against weighted fields. Every query token must match at
 * least one field (exact word, prefix, substring, or one-edit fuzzy match
 * for longer tokens); otherwise the candidate is rejected with -1.
 */
export function scoreSearchFields(
  query: string,
  fields: Array<{ text: string | null | undefined; weight: number }>
): number {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return -1;
  const normalizedFields = fields.map((field) => ({
    text: normalizeSearchText(field.text),
    weight: field.weight,
  }));
  const normalizedQuery = tokens.join(' ');
  let score = 0;
  for (const field of normalizedFields) {
    if (field.text === normalizedQuery) score += field.weight * 8;
    else if (field.text.startsWith(normalizedQuery)) score += field.weight * 5;
    else if (field.text.includes(normalizedQuery)) score += field.weight * 3;
  }
  for (const token of tokens) {
    let best = 0;
    for (const field of normalizedFields) {
      best = Math.max(best, tokenScore(token, field.text, field.weight));
    }
    if (best === 0) return -1;
    score += best;
  }
  return score;
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
