import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';

// User report 2026-12-30: GET /api/trollbox/ws failed with Cloudflare
// Workers "RangeError: Responses may only be constructed with status codes
// in the range 200 to 599" because the global security-headers/SEO
// middleware rebuilt every response via
// `new Response(c.res.body, { status: c.res.status, ... })`, which throws
// for the 101 WebSocket upgrade (and would drop the webSocket anyway).
// The middleware must return 1xx / webSocket responses untouched, and the
// trollbox route must answer 426 when Upgrade: websocket is missing.

const indexSrc = readFileSync(path.join(root, 'src/index.tsx'), 'utf8');
const apiSrc = readFileSync(path.join(root, 'src/routes/api.ts'), 'utf8');
const doSrc = readFileSync(path.join(root, 'src/lib/trollbox-service.ts'), 'utf8');

test('global middleware guards 101/webSocket before clone or rebuild', () => {
  const mwStart = indexSrc.indexOf("app.use('*', async (c, next) => {");
  assert.ok(mwStart >= 0, 'global middleware not found');
  const mw = indexSrc.slice(mwStart, indexSrc.indexOf("app.use('/api/*'", mwStart));
  const guardAt = mw.indexOf('c.res.status < 200');
  assert.ok(guardAt >= 0, 'missing status < 200 guard');
  assert.ok(mw.includes('webSocket'), 'guard must also check response.webSocket');
  for (const danger of ['new Response(c.res.body', 'c.res.clone()', 'new Headers(c.res.headers)']) {
    const at = mw.indexOf(danger);
    assert.ok(at === -1 || guardAt < at, `guard must precede ${danger}`);
  }
});

test('no other global middleware rebuilds a response from c.res.status', () => {
  // The only rebuilds from an upstream status allowed in src/index.tsx are
  // inside the guarded security-headers middleware and the guest edge
  // cache, which only stores/serves status-200 HTML on public paths
  // (two c.res rebuilds there: stored copy headers + client headers)
  // (never /api/trollbox/ws).
  const rebuilds = [...indexSrc.matchAll(/new Response\([^)]*status:\s*([a-zA-Z0-9_.]+)\.status/g)]
    .map((m) => m[1]);
  assert.deepEqual(rebuilds.sort(), ['c.res', 'c.res', 'cached']);
  assert.ok(indexSrc.includes('c.res.status === 200'), 'edge cache must stay 200-only');
});

test('trollbox ws route returns 426 before checking the DO binding', () => {
  const routeAt = apiSrc.indexOf("apiRoutes.get('/trollbox/ws'");
  assert.ok(routeAt >= 0);
  const route = apiSrc.slice(routeAt, routeAt + 900);
  const upgradeAt = route.indexOf("c.req.header('Upgrade')");
  const status426At = route.indexOf(', 426)');
  const bindingAt = route.indexOf('c.env.TROLL_BOX_DO');
  assert.ok(upgradeAt >= 0 && status426At > upgradeAt, 'route must check Upgrade and return 426');
  assert.ok(bindingAt > status426At, '426 check must precede the DO binding check');
  assert.ok(route.includes('stub.fetch(c.req.raw)'), 'upgrade must pass through to the DO');
});

test('Durable Object returns 426 without Upgrade and 101 with webSocket', () => {
  assert.ok(doSrc.includes("new Response('Expected WebSocket Upgrade', { status: 426 })"));
  assert.ok(doSrc.includes('new Response(null, { status: 101, webSocket: client })'));
});

test('simulated middleware pass-through keeps a 101 response identical', async () => {
  // Node cannot construct a real 101 Response (same 200-599 rule), so model
  // the guard predicate directly against the shapes Workers produces.
  const passesThrough = (res) => res.status < 200 || Boolean(res.webSocket);
  assert.equal(passesThrough({ status: 101, webSocket: {} }), true);
  assert.equal(passesThrough({ status: 101 }), true);
  assert.equal(passesThrough({ status: 200, webSocket: {} }), true);
  assert.equal(passesThrough({ status: 200 }), false);
  assert.equal(passesThrough({ status: 426 }), false);
  assert.equal(passesThrough({ status: 302 }), false);
  assert.throws(() => new Response(null, { status: 101 }), RangeError);
});
