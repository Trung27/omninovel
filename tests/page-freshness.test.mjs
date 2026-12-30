import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// Incident 2026-12-30 evening (iPhone Safari private tabs): a new tab got
// the fixed homepage, but an older homepage tab restored by Safari stayed
// on the very old UI. pageshow only fired the refresh for bfcache
// (event.persisted) and private-tab SW/storage may not persist, so open
// tabs must probe build version on return (visibility/focus/pageshow).

const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('freshness logic: stale public page checks, reader/form paths never do', async () => {
  const mod = await bundle('src/lib/build-version.ts', 'omninovel-freshness-');
  const now = 1_000_000_000;
  assert.equal(mod.shouldCheckFreshness({ pathname: '/', renderedAt: now - 121_000, now }), true);
  assert.equal(mod.shouldCheckFreshness({ pathname: '/', renderedAt: now - 10_000, now }), false);
  assert.equal(mod.shouldCheckFreshness({ pathname: '/', renderedAt: now - 10_000, now, hiddenForMs: 300_000 }), true);
  assert.equal(mod.shouldCheckFreshness({ pathname: '/', renderedAt: now, now, degraded: true }), true);
  assert.equal(mod.shouldCheckFreshness({ pathname: '/browse', renderedAt: 0, now }), true);
  // Reader / studio / admin are never auto-reloaded.
  assert.equal(mod.shouldCheckFreshness({ pathname: '/story/x/chapter/3', renderedAt: 0, now }), false);
  assert.equal(mod.shouldCheckFreshness({ pathname: '/studio', renderedAt: 0, now, degraded: true }), false);
});

test('freshness logic: reload once on version change, never while interacting', async () => {
  const mod = await bundle('src/lib/build-version.ts', 'omninovel-freshness-');
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v1', serverVersion: 'v2' }), true);
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v2', serverVersion: 'v2' }), false);
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v1', serverVersion: '' }), false);
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v2', serverVersion: 'v2', degraded: true }), true);
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v1', serverVersion: 'v2', interacting: true }), false);
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v1', serverVersion: 'v2', degraded: true, interacting: true }), false);
});

test('freshness logic: loop guard blocks same target, allows newer deploy', async () => {
  const mod = await bundle('src/lib/build-version.ts', 'omninovel-freshness-');
  const now = 1_000_000_000;
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: now - 5_000, lastTargetVersion: 'v2', targetVersion: 'v2', now }), true);
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: now - 5_000, lastTargetVersion: 'v2', targetVersion: 'v3', now }), false);
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: now - 61_000, lastTargetVersion: 'v2', targetVersion: 'v2', now }), false);
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: 0, lastTargetVersion: '', targetVersion: 'v2', now }), false);
});

test('endpoint: /api/build-version is no-store and registered before session/D1 middleware', () => {
  const src = read('src/index.tsx');
  const endpointAt = src.indexOf("app.get('/api/build-version'");
  const sessionAt = src.indexOf('// Attach current session user');
  assert.ok(endpointAt > 0 && sessionAt > endpointAt);
  const block = src.slice(endpointAt, sessionAt);
  assert.match(block, /BUILD_VERSION/);
  assert.match(block, /no-store/);
  assert.ok(!/c\.env\.DB|getSessionUser/.test(block));
});

test('client: version marker + return-to-tab checks independent of SW', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /omni-build-version/);
  assert.match(layout, /BUILD_VERSION/);
  assert.match(layout, /fetch\('\/api\/build-version\?t='/);
  assert.match(layout, /cache: 'no-store', credentials: 'omit'/);
  assert.match(layout, /document\.addEventListener\('visibilitychange'/);
  assert.match(layout, /window\.addEventListener\('focus'/);
  assert.match(layout, /window\.addEventListener\('pageshow'/);
  // Plain pageshow (Safari tab restore) must also check, not only bfcache.
  assert.match(layout, /event\.persisted \? 'bfcache' : 'pageshow'/);
  assert.match(layout, /omniSwRegistration\.update\(\)/);
  assert.match(layout, /omni_freshness_reload/);
  assert.match(layout, /formDirtyAt/);
  assert.match(layout, /isContentEditable/);
});

test('client simulation: returning to an old tab reloads once, same version does not', async () => {
  const vm = await import('node:vm');
  const layout = read('src/ui/layout.tsx');
  const start = layout.indexOf('var omniSwRegistration');
  const end = layout.indexOf('try {\n  var storyMatch');
  assert.ok(start > 0 && end > start);
  const script = layout.slice(start, end);

  async function runScenario(serverVersion) {
    const listeners = { window: {}, document: {} };
    const replaced = [];
    const store = new Map();
    const renderedAt = Date.now() - 600_000; // tab rendered 10 minutes ago
    const sandbox = {
      console, URL, URLSearchParams, Promise, JSON, Number, String, Boolean, Date, setTimeout,
      navigator: {},
      sessionStorage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, v),
      },
      fetch: async () => ({ ok: true, json: async () => ({ version: serverVersion }) }),
      document: {
        visibilityState: 'visible',
        activeElement: null,
        querySelector: (sel) => {
          if (sel.includes('omni-rendered-at')) return { getAttribute: () => String(renderedAt) };
          if (sel.includes('omni-build-version')) return { getAttribute: () => 'v-old' };
          return null;
        },
        addEventListener: (name, fn) => { listeners.document[name] = fn; },
      },
      window: null,
    };
    sandbox.window = {
      location: {
        pathname: '/', search: '', hash: '',
        href: 'https://example.test/',
        replace: (url) => replaced.push(url),
        reload: () => replaced.push('reload'),
      },
      history: { replaceState: () => {} },
      addEventListener: (name, fn) => { listeners.window[name] = fn; },
    };
    sandbox.window.window = sandbox.window;
    vm.createContext(sandbox);
    vm.runInContext(script, sandbox);
    // User returns to the tab: visibilitychange visible + focus + pageshow.
    listeners.document.visibilitychange();
    listeners.window.focus();
    listeners.window.pageshow({ persisted: false });
    await new Promise((r) => setTimeout(r, 30));
    // A second return within the guard window must not loop.
    listeners.document.visibilitychange();
    await new Promise((r) => setTimeout(r, 30));
    return replaced;
  }

  const changed = await runScenario('v-new');
  assert.equal(changed.length, 1);
  assert.match(changed[0], /__home_refresh=/);
  const same = await runScenario('v-old');
  assert.equal(same.length, 0);
});
