import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pages = readFileSync(new URL('../src/ui/pages.tsx', import.meta.url), 'utf8');

test('reader toolbar has an early ES5 guard before inline onclick handlers', () => {
  const guard = pages.indexOf('window.setReaderToolbarCollapsed=function(collapsed)');
  const toolbar = pages.indexOf('id="reader-toolbar-wrap"');
  assert.ok(guard > -1 && toolbar > guard);
  assert.match(pages, /window\.toggleReaderToolPanel=window\.toggleReaderToolPanel\|\|function\(\)\{\}/);
});

test('reader script avoids optional chaining and nullish syntax for old iPhone Safari', () => {
  const start = pages.indexOf('let activePIndex = null;');
  const end = pages.indexOf('function setReaderToolbarCollapsed(collapsed)', start);
  const readerScript = pages.slice(start, end);
  assert.doesNotMatch(readerScript, /\?\.|\?\?/);
});
