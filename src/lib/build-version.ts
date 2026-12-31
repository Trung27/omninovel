// Bump on every production deploy that changes public-page HTML/behaviour.
// Every open tab compares this against /api/build-version on load and when
// the user returns to it (pageshow / visibilitychange / focus). A mismatch
// self-refreshes once, or shows an update banner while the user is busy
// (TTS playing, typing, a settings panel open, unsaved studio/admin work),
// so a long-lived iPhone Safari/PWA tab never stays on an old build.
export const BUILD_VERSION = '20261231.17-home-count-consistency';

export const PAGE_FRESHNESS_MAX_AGE_MS = 120_000;
export const PAGE_FRESHNESS_RELOAD_GUARD_MS = 60_000;

// Freshness applies to every HTML page the layout renders: public pages
// (home, browse, ranking, originals, story detail, reader), account pages,
// and studio/admin (banner-only while work is unsaved). Only machine
// endpoints and the offline fallback page are excluded.
const FRESHNESS_EXCLUDED = /^\/(api\/|offline$|sw\.js$|robots\.txt$|sitemap)/;

export function isFreshnessPath(pathname: string): boolean {
  return typeof pathname === 'string' && pathname.startsWith('/') && !FRESHNESS_EXCLUDED.test(pathname);
}

export function shouldCheckFreshness(input: {
  pathname: string;
  renderedAt?: number;
  now?: number;
  degraded?: boolean;
  hiddenForMs?: number;
}): boolean {
  // No age gate: check immediately on load and on every return to the tab.
  // The client throttles bursts, so a deploy is picked up right away
  // instead of after the old 2-minute wait.
  return isFreshnessPath(input.pathname);
}

export type FreshnessAction = 'none' | 'reload' | 'banner';

export function freshnessAction(input: {
  pageVersion: string;
  serverVersion: string;
  degraded?: boolean;
  busy?: boolean;
}): FreshnessAction {
  const stale = Boolean(input.degraded) ||
    (Boolean(input.serverVersion) && input.pageVersion !== input.serverVersion);
  if (!stale) return 'none';
  return input.busy ? 'banner' : 'reload';
}

export function shouldReloadForVersion(input: {
  pageVersion: string;
  serverVersion: string;
  degraded?: boolean;
  interacting?: boolean;
}): boolean {
  return freshnessAction({
    pageVersion: input.pageVersion,
    serverVersion: input.serverVersion,
    degraded: input.degraded,
    busy: input.interacting,
  }) === 'reload';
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
