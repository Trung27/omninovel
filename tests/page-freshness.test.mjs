import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// Incident 2026-12-31 (iPhone): opening the site still showed the old
// build until a manual reset. The previous mechanism only checked
// /, /browse, /ranking and only after the page was 2 minutes old, so
// reader/story tabs and quick returns never updated. Now every HTML
// page checks immediately on load/return; busy states (TTS, typing,
// settings panel, unsaved form) get an update banner instead.

const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('freshness logic: every HTML page checks immediately, no age gate', async () => {
  const mod = await bundle('src/lib/build-version.ts', 'omninovel-freshness-');
  const now = 1_000_000_000;
  for (const pathname of ['/', '/browse', '/ranking', '/truyen-goc', '/vip', '/xu',
    '/story/bien-di-the-gioi', '/story/bien-di-the-gioi/chapter/3',
    '/library', '/profile', '/settings', '/studio', '/admin', '/requests']) {
    assert.equal(mod.shouldCheckFreshness({ pathname, renderedAt: now, now }), true, pathname);
  }
  for (const pathname of ['/api/build-version', '/offline', '/sw.js', '/robots.txt']) {
    assert.equal(mod.shouldCheckFreshness({ pathname, renderedAt: 0, now }), false, pathname);
  }
});

test('freshness logic: reload when idle, banner when busy, none when current', async () => {
  const mod = await bundle('src/lib/build-version.ts', 'omninovel-freshness-');
  assert.equal(mod.freshnessAction({ pageVersion: 'v1', serverVersion: 'v2' }), 'reload');
  assert.equal(mod.freshnessAction({ pageVersion: 'v1', serverVersion: 'v2', busy: true }), 'banner');
  assert.equal(mod.freshnessAction({ pageVersion: 'v2', serverVersion: 'v2' }), 'none');
  assert.equal(mod.freshnessAction({ pageVersion: 'v2', serverVersion: 'v2', degraded: true }), 'reload');
  assert.equal(mod.freshnessAction({ pageVersion: 'v2', serverVersion: 'v2', degraded: true, busy: true }), 'banner');
  assert.equal(mod.freshnessAction({ pageVersion: 'v1', serverVersion: '' }), 'none');
  assert.equal(mod.shouldReloadForVersion({ pageVersion: 'v1', serverVersion: 'v2', interacting: true }), false);
});

test('freshness logic: loop guard blocks same target, allows newer deploy', async () => {
  const mod = await bundle('src/lib/build-version.ts', 'omninovel-freshness-');
  const now = 1_000_000_000;
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: now - 5_000, lastTargetVersion: 'v2', targetVersion: 'v2', now }), true);
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: now - 5_000, lastTargetVersion: 'v2', targetVersion: 'v3', now }), false);
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: now - 61_000, lastTargetVersion: 'v2', targetVersion: 'v2', now }), false);
  assert.equal(mod.isReloadLoopGuarded({ lastReloadAt: 0, lastTargetVersion: '', targetVersion: 'v2', now }), false);
});

test('endpoint + SW: build-version and sw.js are no-store, SW never caches them', () => {
  const src = read('src/index.tsx');
  const endpointAt = src.indexOf("app.get('/api/build-version'");
  const sessionAt = src.indexOf('// Attach current session user');
  assert.ok(endpointAt > 0 && sessionAt > endpointAt);
  const block = src.slice(endpointAt, sessionAt);
  assert.match(block, /BUILD_VERSION/);
  assert.match(block, /no-store/);
  assert.ok(!/c\.env\.DB|getSessionUser/.test(block));
  assert.match(src, /omninovel-shell-v6/);
  assert.match(src, /url\.pathname === '\/sw\.js' \|\| url\.pathname === '\/api\/build-version'/);
  const swRoute = src.slice(src.indexOf("app.get('/sw.js'"), src.indexOf("app.get('/offline'"));
  assert.match(swRoute, /Cache-Control': 'no-store, max-age=0'/);
  assert.match(swRoute, /CDN-Cache-Control': 'no-store'/);
  // Guest edge HTML cache is build-versioned and the freshness reload
  // bypasses it, so a self-refresh can never land on the old build again.
  assert.match(src, /__guest_edge_v11', ageOk \+ '-' \+ BUILD_VERSION/);
  assert.match(src, /!c\.req\.query\('__omni_refresh'\)/);
});

test('client: immediate checks on return, busy banner, scroll preserved', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /omni-build-version/);
  assert.match(layout, /fetch\('\/api\/build-version\?t='/);
  assert.match(layout, /cache: 'no-store', credentials: 'omit'/);
  assert.match(layout, /document\.addEventListener\('visibilitychange'/);
  assert.match(layout, /window\.addEventListener\('focus'/);
  assert.match(layout, /window\.addEventListener\('pageshow'/);
  assert.match(layout, /event\.persisted \? 'bfcache' : 'pageshow'/);
  assert.match(layout, /omniSwRegistration\.update\(\)/);
  assert.match(layout, /omni_freshness_reload/);
  assert.match(layout, /omni_freshness_scroll/);
  assert.match(layout, /omni-update-banner/);
  assert.match(layout, /Có bản mới/);
  assert.match(layout, /Bấm để cập nhật/);
  assert.match(layout, /tts-floating-bar\.visible/);
  assert.match(layout, /reader-tool-panel-open/);
  assert.ok(!/MAX_AGE_MS = 120000/.test(layout));
  assert.ok(!/PATHS\[window\.location\.pathname\]/.test(layout));
  assert.ok(!/window\.location\.pathname !== '\/'/.test(layout));
});

function fakeElement(tag) {
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children: [],
    style: {},
    listeners: {},
    textContent: '',
    setAttribute() {},
    getAttribute() { return null; },
    appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
    removeChild(child) { this.children = this.children.filter((c) => c !== child); },
    addEventListener(name, fn) { this.listeners[name] = fn; },
  };
}

async function runScenario({ serverVersion, pathname = '/', busyKind = null }) {
  const vm = await import('node:vm');
  const layout = read('src/ui/layout.tsx');
  const start = layout.indexOf('var omniSwRegistration');
  const end = layout.indexOf('try {\n  var storyMatch');
  assert.ok(start > 0 && end > start);
  const script = layout.slice(start, end);

  const listeners = { window: {}, document: {} };
  const replaced = [];
  const store = new Map();
  const body = fakeElement('body');
  body.classList = { contains: (c) => busyKind === 'panel' && c === 'reader-tool-panel-open' };
  const sandbox = {
    console, URL, URLSearchParams, Promise, JSON, Number, String, Boolean, Date, setTimeout,
    navigator: {},
    sessionStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    },
    fetch: async () => ({ ok: true, json: async () => ({ version: serverVersion }) }),
    document: {
      visibilityState: 'visible',
      readyState: 'complete',
      activeElement: busyKind === 'typing'
        ? { tagName: 'TEXTAREA', getAttribute: () => null }
        : null,
      body,
      createElement: (tag) => fakeElement(tag),
      getElementById: (id) => body.children.find((c) => c.id === id) || null,
      querySelector: (sel) => {
        if (sel.includes('omni-rendered-at')) return { getAttribute: () => String(Date.now()) };
        if (sel.includes('omni-build-version')) return { getAttribute: () => 'v-old' };
        if (sel.includes('tts-floating-bar.visible')) return busyKind === 'tts' ? {} : null;
        return null;
      },
      querySelectorAll: () => [],
      addEventListener: (name, fn) => { listeners.document[name] = fn; },
    },
    window: null,
  };
  sandbox.window = {
    location: {
      pathname, search: '', hash: '',
      href: 'https://example.test' + pathname,
      replace: (url) => replaced.push(url),
      reload: () => replaced.push('reload'),
    },
    history: { replaceState: () => {} },
    scrollY: 640,
    scrollTo: () => {},
    setInterval: () => 1,
    addEventListener: (name, fn) => { listeners.window[name] = fn; },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  listeners.document.visibilitychange();
  listeners.window.focus();
  listeners.window.pageshow({ persisted: false });
  await new Promise((r) => setTimeout(r, 30));
  listeners.document.visibilitychange();
  await new Promise((r) => setTimeout(r, 30));
  return { replaced, body, store };
}

test('simulation: fresh reader tab on old build reloads once immediately', async () => {
  const { replaced, store } = await runScenario({
    serverVersion: 'v-new',
    pathname: '/story/bien-di-the-gioi/chapter/3',
  });
  assert.equal(replaced.length, 1);
  assert.match(replaced[0], /__omni_refresh=/);
  const scroll = JSON.parse(store.get('omni_freshness_scroll'));
  assert.equal(scroll.path, '/story/bien-di-the-gioi/chapter/3');
  assert.equal(scroll.y, 640);
});

test('simulation: same version never reloads or banners', async () => {
  const { replaced, body } = await runScenario({ serverVersion: 'v-old' });
  assert.equal(replaced.length, 0);
  assert.equal(body.children.length, 0);
});

test('simulation: TTS playing shows banner, tap updates', async () => {
  const { replaced, body } = await runScenario({
    serverVersion: 'v-new',
    pathname: '/story/bien-di-the-gioi/chapter/3',
    busyKind: 'tts',
  });
  assert.equal(replaced.length, 0);
  assert.equal(body.children.length, 1);
  const banner = body.children[0];
  assert.equal(banner.id, 'omni-update-banner');
  const updateBtn = banner.children.find((c) => c.textContent === 'Bấm để cập nhật');
  assert.ok(updateBtn);
  updateBtn.listeners.click();
  assert.equal(replaced.length, 1);
  assert.match(replaced[0], /__omni_refresh=/);
});

test('simulation: typing a comment shows banner instead of reloading', async () => {
  const { replaced, body } = await runScenario({
    serverVersion: 'v-new',
    pathname: '/story/bien-di-the-gioi',
    busyKind: 'typing',
  });
  assert.equal(replaced.length, 0);
  assert.equal(body.children.length, 1);
  assert.equal(body.children[0].id, 'omni-update-banner');
});
