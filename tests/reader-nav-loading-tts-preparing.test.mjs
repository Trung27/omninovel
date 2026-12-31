import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { root } from './helpers.mjs';

// 2026-12-31 device report, items 4-5:
// 4. Chapter/TOC switches were slow with no loading state, and opening
//    chapter 1 from a TOC landed mid-chapter (~57%) instead of the top.
// 5. TTS claimed "Đang đọc/Tạm dừng" for >6s with no sound, the
//    "giọng hệ thống chưa nạp" status stuck after voices loaded, and
//    segment 1/38 got no highlight/scroll. Follow-up: follow-scroll is
//    opt-in (default off); manual scrolling is never yanked back.

const pages = readFileSync(path.join(root, 'src/ui/pages.tsx'), 'utf8');
const layout = readFileSync(path.join(root, 'src/ui/layout.tsx'), 'utf8');

function sliceBetween(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  const end = src.indexOf(endMarker, start);
  assert.ok(start > 0 && end > start, `slice ${startMarker} .. ${endMarker}`);
  return src.slice(start, end);
}

// ---------- Item 4: nav loading + start-top (layout, simulated) ----------

function loadNavLoading() {
  // Raw slice still carries template-literal escapes (\\/ for \/).
  const code = sliceBetween(
    layout,
    '// --- CHAPTER/TOC NAV LOADING + START-TOP (begin) ---',
    '// --- CHAPTER/TOC NAV LOADING + START-TOP (end) ---',
  ).replace(/\\\\/g, '\\');
  const listeners = {};
  const store = new Map();
  const body = {
    children: [],
    appendChild(el) { el.parentNode = this; this.children.push(el); },
    removeChild(el) { this.children = this.children.filter((c) => c !== el); },
  };
  const document = {
    body,
    createElement(tag) {
      return {
        tag, children: [], attrs: {}, className: '', id: '', textContent: '',
        setAttribute(k, v) { this.attrs[k] = v; },
        appendChild(c) { c.parentNode = this; this.children.push(c); },
      };
    },
    getElementById(id) { return body.children.find((c) => c.id === id) || null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { listeners[type] = fn; },
  };
  const window = {
    location: { pathname: '/story/cua-tran-vu', href: 'https://x.test/story/cua-tran-vu', origin: 'https://x.test' },
    addEventListener(type, fn) { listeners['window:' + type] = fn; },
  };
  const sandbox = {
    window, document, URL, JSON, Date, setTimeout, clearTimeout,
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const click = (href, closestMap) => {
    const classes = new Set();
    const link = {
      attrs: {},
      getAttribute: (k) => (k === 'href' ? href : null),
      hasAttribute: () => false,
      setAttribute(k, v) { this.attrs[k] = v; },
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
      closest: (sel) => (closestMap[sel] ? link : null),
    };
    listeners.click({ defaultPrevented: false, button: 0, target: { closest: () => link } });
    return { link, classes };
  };
  return { sandbox, body, store, listeners, click };
}

test('TOC chapter tap shows loading and marks start-at-top', () => {
  const { body, store, click } = loadNavLoading();
  const { classes } = click('/story/cua-tran-vu/chapter/1', { 'a.toc-link': true });
  const pill = body.children.find((c) => c.id === 'omni-nav-loading');
  assert.ok(pill, 'loading pill shown');
  assert.match(pill.children[1].textContent, /Đang tải chương/);
  assert.ok(classes.has('omni-nav-link-loading'));
  const flag = JSON.parse(store.get('omni_reader_start_top'));
  assert.equal(flag.path, '/story/cua-tran-vu/chapter/1');
});

test('resume link and unrelated links get no loading/start-top; pageshow clears', () => {
  const { body, store, listeners, click, sandbox } = loadNavLoading();
  click('/story/cua-tran-vu/chapter/1?resume=1', { 'a.toc-link': true });
  assert.equal(body.children.length, 0);
  assert.equal(store.has('omni_reader_start_top'), false);
  click('/browse', {});
  assert.equal(body.children.length, 0);
  // Reader instant-nav hides the pill when the chapter lands.
  sandbox.window.omniChapterNavLoading(true, 'Đang tải chương 2…');
  assert.equal(body.children.length, 1);
  listeners['window:pageshow']();
  assert.equal(body.children.length, 0);
});

test('reader: TOC pick starts at top, back/forward restores, freshness untouched', () => {
  // Current chapter re-picked from TOC scrolls to top (drawer unlock used
  // to restore the 57% spot and nothing reset it).
  assert.match(pages, /if \(opts\.fromToc\) \{[\s\S]{0,400}?window\.scrollTo\(\{ top: 0, behavior: 'instant' \}\)/);
  // Instant swap: top for TOC/prev/next, restore only on popstate.
  assert.match(pages, /if \(opts\.restoreProgress\) \{\s*readerProgressRestored = false;\s*setTimeout\(restoreReaderProgress, 60\);/);
  assert.match(pages, /navigateReaderChapterInstant\(chNum, window\.location\.pathname, false, \{ restoreProgress: true \}\)/);
  assert.match(pages, /fromToc: Boolean\(link\.closest && link\.closest\('#rtoc-list a\.toc-drawer-item'\)\)/);
  // Full-page entry consumes the start-top flag once; resume=1 exempt.
  assert.match(pages, /omni_reader_start_top[\s\S]{0,500}?params\.get\('resume'\) !== '1'[\s\S]{0,200}?window\.scrollTo\(\{ top: 0, behavior: 'instant' \}\)/);
  // Per-chapter progress so back/forward can restore that chapter.
  assert.match(pages, /readerProgressStorageKey\(\) \+ ':by-chapter'/);
  // Freshness auto-reload scroll preservation is not touched.
  assert.match(layout, /omni_freshness_scroll/);
  assert.match(layout, /function restoreScroll\(\)/);
  // Loading pill also covers TOC pagination/sort and reader TOC list.
  assert.match(layout, /Đang tải mục lục…/);
  assert.match(pages, /listEl\.setAttribute\('aria-busy', 'true'\)/);
  assert.match(pages, /omniChapterNavLoading\(true, 'Đang tải chương ' \+ num/);
});

// ---------- Item 5: honest preparing state ----------

test('preparing state: shown until audio really plays, on every path', () => {
  assert.match(pages, /let ttsPreparing = false;/);
  assert.match(pages, /function setTtsPreparing\(on\)/);
  // Dock + tab label say "Đang chuẩn bị", not "Tạm dừng/Đang đọc".
  assert.match(pages, /Đang chuẩn bị<\/span>/);
  assert.match(pages, /preparing \? '⏳ Đang chuẩn bị' : ttsState === 'playing' \? '🔊 Đang đọc'/);
  // Continuous: preparing at fetch start, cleared on play() resolve and
  // on the audio 'playing' event; buffering re-enters preparing.
  assert.match(pages, /ttsContinuousPreparing = true;\s*setTtsPreparing\(true\);/);
  assert.match(pages, /audio\.onplaying = \(\) => \{[\s\S]{0,300}?setTtsPreparing\(false\)/);
  assert.match(pages, /audio\.onwaiting = \(\) => \{\s*if \(ttsState === 'playing'\) setTtsPreparing\(true\);/);
  // Chunk/system voice: status is preparing first, "Đang đọc đoạn" only
  // from markChunkStarted (play resolved / utterance onstart).
  assert.match(pages, /setTtsStatus\('⏳ Đang chuẩn bị đoạn ' \+ segLabel/);
  assert.match(pages, /utter\.onstart = \(\) => \{[\s\S]{0,200}?onStarted\(\)/);
  // Pause during preparation and stop both clear it.
  assert.match(pages, /ttsState = 'paused';\s*setTtsPreparing\(false\);/);
  assert.match(pages, /function stopCurrentPlaybackOnly\(\) \{\s*if \(typeof setTtsPreparing === 'function'\) setTtsPreparing\(false\);/);
  // Auto-next adoption also prepares honestly (background play kept).
  assert.match(pages, /setTtsPreparing\(true\);\s*const playPromise = audio\.play\(\);/);
});

test('dock button shows preparing instead of pause while silent (simulated)', () => {
  const code = sliceBetween(pages, 'var TTS_DOCK_COLLAPSED_KEY', 'function updateTtsButtons()');
  const els = {};
  const mk = () => ({
    innerHTML: '', title: '', attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    classList: { toggle() {}, contains: () => false },
  });
  ['tts-floating-bar', 'tts-collapse-btn', 'tts-dock-play-btn'].forEach((id) => { els[id] = mk(); });
  const sandbox = {
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: (id) => els[id] || null },
    ttsState: 'playing',
    ttsPreparing: true,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  sandbox.syncTtsDockCollapsed();
  assert.equal(els['tts-dock-play-btn'].innerHTML, '⏳<span class="tts-dock-label">Đang chuẩn bị</span>');
  assert.equal(els['tts-dock-play-btn'].attrs['aria-busy'], 'true');
  sandbox.ttsPreparing = false;
  sandbox.syncTtsDockCollapsed();
  assert.equal(els['tts-dock-play-btn'].innerHTML, '⏸<span class="tts-dock-label">Tạm dừng</span>');
});

// ---------- Item 5: system voices loading late ----------

test('voices arriving late clear the stuck "chưa nạp được" status (simulated)', () => {
  const code =
    sliceBetween(pages, 'function classifyTtsVoice(voice)', 'function saveListeningPosition()') +
    sliceBetween(pages, 'function populateTtsVoices()', '(function initTtsUI()');
  let voices = [];
  const status = { textContent: 'Giọng hệ thống chưa nạp được; đang chờ trình duyệt cung cấp danh sách giọng. Giọng Việt trực tuyến vẫn dùng được ngay.' };
  const mkEl = () => ({
    children: [], value: '', label: '', textContent: '',
    appendChild(c) { this.children.push(c); },
    set innerHTML(v) { if (v === '') this.children = []; },
    get innerHTML() { return ''; },
    get options() {
      const out = [];
      const walk = (el) => el.children.forEach((c) => { if (c.value !== undefined && c.tag !== 'optgroup') out.push(c); walk(c); });
      walk(this);
      return out;
    },
  });
  const sel = mkEl();
  const sandbox = {
    window: { speechSynthesis: { getVoices: () => voices } },
    document: {
      getElementById: (id) => (id === 'tts-voice' ? sel : id === 'tts-status' ? status : null),
      createElement: (tag) => Object.assign(mkEl(), { tag }),
    },
    ttsState: 'idle',
    ttsSysVoices: [],
    getTtsPrefs: () => ({}),
    setTtsStatus: (t) => { status.textContent = t; },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  // First paint: no voices yet, status explains and online voice exists.
  sandbox.populateTtsVoices();
  assert.match(status.textContent, /chưa nạp được/);
  assert.equal(sel.value, 'online-vi');
  // HoaiMy arrives late (voiceschanged/retry): status must not stick.
  voices = [{ name: 'Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)', lang: 'vi-VN' }];
  sandbox.populateTtsVoices();
  assert.match(status.textContent, /Đã nạp 1 giọng tiếng Việt/);
  assert.ok(sel.options.some((o) => o.value.startsWith('sys:')), 'HoaiMy selectable');
  assert.ok(sel.options.some((o) => o.value === 'online-vi'), 'online voice still offered');
  // Late-voice retries + listener are wired, play path re-reads voices.
  assert.match(pages, /addEventListener\('voiceschanged', populateTtsVoices\)/);
  assert.match(pages, /\[400, 1200, 3000\]\.forEach/);
  assert.match(pages, /function refreshTtsSysVoices\(\)/);
});

// ---------- Item 5 follow-up: follow-scroll opt-in (simulated) ----------

function loadFollow(prefs) {
  const code =
    sliceBetween(pages, '// --- TTS FOLLOW MODE', '(function initReaderMobileBarAutoHide()') +
    sliceBetween(pages, 'function highlightParagraph(el)', 'function splitVietnameseChunks');
  const scrolls = [];
  const savedPrefs = [];
  const firstPara = {
    classes: new Set(),
    classList: { add(c) { firstPara.classes.add(c); }, remove(c) { firstPara.classes.delete(c); } },
    getBoundingClientRect: () => ({ top: -900, bottom: -800, height: 100 }),
    isConnected: true,
  };
  const followBtn = { style: {} };
  const followBox = { checked: false };
  const sandbox = {
    window: {
      innerHeight: 800, scrollY: 2000,
      matchMedia: () => ({ matches: false }),
      scrollBy: (o) => scrolls.push(o),
      addEventListener() {},
    },
    document: {
      getElementById: (id) => (id === 'tts-follow-btn' ? followBtn : id === 'tts-follow-scroll' ? followBox : null),
      querySelector: () => firstPara,
      querySelectorAll: () => [],
    },
    ttsState: 'playing',
    ttsQueue: [{ el: null, displaySeg: 1 }],
    ttsIndex: 0,
    getTtsPrefs: () => prefs,
    saveTtsPrefs: (p) => savedPrefs.push(p),
    ensureParagraphVisibleOnReaderPage() {},
    clearTtsHighlight() { firstPara.classes.delete('tts-reading'); },
    requestAnimationFrame: (fn) => fn(),
    Date, Math, Boolean,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { sandbox, scrolls, savedPrefs, firstPara, followBtn, followBox };
}

test('follow off by default: segment 1 highlights, page never yanked', () => {
  const { sandbox, scrolls, firstPara, followBtn, followBox } = loadFollow({});
  assert.equal(followBox.checked, false);
  // Title segment (el null) highlights the first paragraph, no scroll.
  sandbox.highlightParagraph(null);
  assert.ok(firstPara.classes.has('tts-reading'));
  assert.equal(scrolls.length, 0);
  // Return button is offered while playing without follow.
  assert.equal(followBtn.style.display, 'inline-flex');
  // Manual scroll evaluation cannot re-enable follow when opted out.
  sandbox.evaluateTtsFollowOnUserScroll();
  sandbox.highlightParagraph(firstPara);
  assert.equal(scrolls.length, 0);
});

test('return button jumps once, does not enable follow or save a pref', () => {
  const { sandbox, scrolls, savedPrefs } = loadFollow({});
  sandbox.returnToTtsReading();
  assert.equal(scrolls.length, 1);
  assert.equal(savedPrefs.length, 0);
  // Next paragraph highlight still does not scroll.
  sandbox.highlightParagraph(null);
  assert.equal(scrolls.length, 1);
});

test('opting in saves the choice and follows; manual scroll away pauses it', () => {
  const { sandbox, scrolls, savedPrefs, followBox } = loadFollow({});
  sandbox.onTtsFollowToggle({ checked: true });
  assert.equal(JSON.stringify(savedPrefs), JSON.stringify([{ followScroll: true }]));
  assert.ok(scrolls.length >= 1, 'jumps to current paragraph when enabled');
  const before = scrolls.length;
  sandbox.highlightParagraph(null);
  assert.ok(scrolls.length > before, 'highlight follows while opted in');
  // Reader scrolls far away manually: follow pauses, no more yanking.
  sandbox.evaluateTtsFollowOnUserScroll();
  const pausedAt = scrolls.length;
  sandbox.highlightParagraph(null);
  assert.equal(scrolls.length, pausedAt);
  // Saved preference reloads as on.
  const again = loadFollow({ followScroll: true });
  assert.equal(again.followBox.checked, true);
  again.sandbox.highlightParagraph(null);
  assert.ok(again.scrolls.length >= 1);
});
