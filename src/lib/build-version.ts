// Bump on every production deploy that changes public-page HTML/behaviour.
// Open tabs compare this against /api/build-version when the user returns to
// them (pageshow / visibilitychange / focus) and self-refresh once when it
// differs, so a long-lived Safari tab never stays on an old homepage.
export const BUILD_VERSION = '20261230.6-session-secret-resilience';

export const PAGE_FRESHNESS_MAX_AGE_MS = 120_000;
export const PAGE_FRESHNESS_RELOAD_GUARD_MS = 60_000;

const FRESHNESS_PATHS = new Set(['/', '/browse', '/ranking']);

export function isFreshnessPath(pathname: string): boolean {
  return FRESHNESS_PATHS.has(pathname);
}

export function shouldCheckFreshness(input: {
  pathname: string;
  renderedAt: number;
  now: number;
  degraded?: boolean;
  hiddenForMs?: number;
}): boolean {
  if (!isFreshnessPath(input.pathname)) return false;
  if (input.degraded) return true;
  if (!input.renderedAt) return true;
  if (input.now - input.renderedAt > PAGE_FRESHNESS_MAX_AGE_MS) return true;
  if ((input.hiddenForMs || 0) > PAGE_FRESHNESS_MAX_AGE_MS) return true;
  return false;
}

export function shouldReloadForVersion(input: {
  pageVersion: string;
  serverVersion: string;
  degraded?: boolean;
  interacting?: boolean;
}): boolean {
  if (input.interacting) return false;
  if (input.degraded) return true;
  if (!input.serverVersion) return false;
  return input.pageVersion !== input.serverVersion;
}

export function isReloadLoopGuarded(input: {
  lastReloadAt: number;
  lastTargetVersion: string;
  targetVersion: string;
  now: number;
}): boolean {
  if (!input.lastReloadAt) return false;
  if (input.now - input.lastReloadAt >= PAGE_FRESHNESS_RELOAD_GUARD_MS) return false;
  // Same target within the guard window: we already reloaded for it and the
  // page still reports the old version (e.g. edge replay) — do not loop.
  // A different target is a genuinely newer deploy and may reload again.
  return input.lastTargetVersion === input.targetVersion;
}
