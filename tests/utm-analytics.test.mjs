import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('browser telemetry parses all five UTM params including utm_content', () => {
  const layout = read('src/ui/layout.tsx');
  assert.match(
    layout,
    /\['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'\]/
  );
});

test('analytics_logs summary keeps utm_content ahead of story context', () => {
  const svc = read('src/lib/posthog-service.ts');
  const priority = svc.slice(svc.indexOf('const priority'), svc.indexOf('const orderedKeys'));
  assert.ok(priority.indexOf("'utm_content'") > priority.indexOf("'utm_campaign'"));
  assert.ok(priority.indexOf("'utm_content'") < priority.indexOf("'story_slug'"));
  assert.match(svc, /entries\.length >= 7/);
});

test('durable utm_events keeps full attribution columns without retention trim', () => {
  const svc = read('src/lib/posthog-service.ts');
  const migration = read('migrations/0036_utm_events_durable.sql');
  for (const col of ['event_date_vn','utm_source','utm_medium','utm_campaign','utm_content','utm_term','story_slug','chapter_number','is_test','measurement_status','posthog_status']) {
    assert.match(migration, new RegExp(col));
    assert.match(svc, new RegExp(col));
  }
  assert.doesNotMatch(migration, /DELETE FROM utm_events/);
  assert.doesNotMatch(svc, /DELETE FROM utm_events/);
  // Skipped PostHog beacons still land in the durable table.
  assert.match(svc, /recordMeasurement\('skipped'\)/);
  assert.match(svc, /recordMeasurement\('sent'\)/);
  assert.match(svc, /recordMeasurement\('failed'\)/);
});

test('test clicks are explicitly labelled and excluded from real measurement', () => {
  const svc = read('src/lib/posthog-service.ts');
  const layout = read('src/ui/layout.tsx');
  assert.match(layout, /omni_test/);
  assert.match(layout, /measurement_test = true/);
  assert.match(svc, /excluded_test/);
  assert.match(svc, /\^test\[-\_\]\/i/);
  const exporter = read('scripts/export-utm-day.mjs');
  assert.match(exporter, /excluded_test_rows/);
  assert.match(exporter, /dataset_hash/);
  assert.match(exporter, /Number\(r\.is_test\) === 0/);
});
