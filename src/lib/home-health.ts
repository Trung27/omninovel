// Homepage completeness guards.
//
// Incident 2026-12-30 (iPhone): the homepage showed an old/degraded copy
// with only 2 stories until a manual reload. Degraded renders (a D1 block
// failed and fell back to empty) must never be stored in any cache layer
// (L1 isolate memory, Upstash, guest edge HTML cache, service worker),
// otherwise one transient D1 hiccup is served to everyone for minutes.

export interface HomeSharedLike {
  featured?: unknown[];
  topRanked?: unknown[];
  completed?: unknown[];
  categories?: unknown[];
  tags?: unknown[];
}

function len(value: unknown[] | undefined | null): number {
  return Array.isArray(value) ? value.length : 0;
}

/**
 * A home-shared payload is only cacheable when the core discovery blocks
 * actually loaded: categories plus at least one story-bearing block.
 * Empty categories or zero stories across featured/hot/completed means a
 * query failed (or the catalog is empty) — never cache that.
 */
export function isCompleteHomeShared(value: HomeSharedLike | null | undefined): boolean {
  if (!value) return false;
  if (len(value.categories) === 0) return false;
  return len(value.featured) + len(value.topRanked) + len(value.completed) > 0;
}

/** Latest-updated list (limit 6): cacheable only when it has stories. */
export function isCompleteHomeLatest(value: unknown[] | null | undefined): boolean {
  return len(value) > 0;
}

export interface HomeDegradedInput {
  /** Any tracked home query threw (D1 overload etc.). */
  queryFailed: boolean;
  shared: HomeSharedLike | null | undefined;
  latest: unknown[] | null | undefined;
  newest: unknown[] | null | undefined;
}

/**
 * The rendered homepage is degraded when a tracked query failed or a core
 * block came back empty. Degraded HTML is served no-store with a marker so
 * the client can refresh itself once instead of trapping the reader on a
 * half-empty page until they reload by hand.
 */
export function isHomeDegraded(input: HomeDegradedInput): boolean {
  if (input.queryFailed) return true;
  if (!isCompleteHomeShared(input.shared)) return true;
  if (len(input.latest) === 0) return true;
  if (len(input.newest) === 0) return true;
  return false;
}
