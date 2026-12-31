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
