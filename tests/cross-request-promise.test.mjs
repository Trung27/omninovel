import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { bundle, root } from './helpers.mjs';

// User report 2026-12-30: GET /story/bach-luyen-thanh-tien failed with
// Cloudflare Workers handle_cross_request_promise_resolution because
// ensureDot5Schema cached its Promise in a module-global WeakMap keyed by
// the shared D1 binding; a later request awaited a Promise created by an
// already-ended request. Same pattern existed in collection, challenge
// voting and nomination schema guards. Only boolean ready-flags may live
// at module scope; every request must run its own idempotent DDL.

function serverFiles(dir) {
  const out = [];
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...serverFiles(rel));
    else if (/\.tsx?$/.test(entry.name)) out.push(rel);
  }
  return out;
}

test('no module-scope Promise cache in server code', () => {
  const files = [...serverFiles('src/lib'), ...serverFiles('src/routes'), 'src/index.tsx'];
  const offenders = [];
  for (const file of files) {
    const src = readFileSync(path.join(root, file), 'utf8');
    for (const [i, line] of src.split('\n').entries()) {
      // Top-level (column 0) declarations only: locals inside a request
      // handler are fine, module globals are shared across requests.
      if (/^(let|var|const)\s/.test(line) && /Promise/.test(line)) {
        offenders.push(`${file}:${i + 1}: ${line.trim()}`);
      }
      if (/WeakMap<[^>]*Promise|Map<[^>]*Promise|Set<Promise/.test(line)) {
        offenders.push(`${file}:${i + 1}: ${line.trim()}`);
      }
    }
    for (const name of [
      'schemaPromiseByDb',
      '_collectionEnhancementsPromise',
      '_challengeVotesSchemaPromise',
      '_nominationSchemaPromise',
    ]) {
      if (src.includes(name)) offenders.push(`${file}: still references ${name}`);
    }
  }
  assert.deepEqual(offenders, []);
});

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

test('concurrent ensureDot5Schema calls each run their own queries', async () => {
  const mod = await bundle('src/lib/dot5-schema.ts', 'omninovel-dot5-');
  let prepares = 0;
  const db = {
    prepare(sql) {
      prepares += 1;
      return {
        bind() { return this; },
        async first() { await delay(20); return { name: 'import_jobs' }; },
        async all() { await delay(20); return { results: [{ name: 'paragraph_id' }] }; },
        async run() { await delay(5); return {}; },
      };
    },
  };
  // Five "requests" racing before the ready flag is set: with the old
  // shared-Promise cache only the first would query (2 prepares); now each
  // call issues its own sentinel + pragma queries (2 prepares each).
  await Promise.all(Array.from({ length: 5 }, () => mod.ensureDot5Schema(db)));
  assert.equal(prepares, 10);
  // Once ready, later calls are a no-op.
  await mod.ensureDot5Schema(db);
  assert.equal(prepares, 10);
});

test('concurrent collection schema ensures are not shared either', async () => {
  const mod = await bundle('src/lib/social-service.ts', 'omninovel-social-');
  let batches = 0;
  const stmt = {
    bind() { return this; },
    async run() { await delay(10); return {}; },
    async first() { return null; },
    async all() { return { results: [] }; },
  };
  const db = {
    prepare() { return stmt; },
    async batch() { batches += 1; await delay(20); return []; },
  };
  await Promise.all(Array.from({ length: 4 }, () => mod.ensureCollectionEnhancementsOnce(db)));
  assert.equal(batches, 4);
  await mod.ensureCollectionEnhancementsOnce(db);
  assert.equal(batches, 4);
});
