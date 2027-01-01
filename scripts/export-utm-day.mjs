#!/usr/bin/env node
// Export one Asia/Ho_Chi_Minh day from durable utm_events via Wrangler.
// Usage: node scripts/export-utm-day.mjs YYYY-MM-DD [output-dir]
// Requires CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN in the environment
// (never pass credentials as arguments). Test clicks (is_test=1) are counted
// separately and excluded from the clean rows + dataset_hash.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
  console.error('Usage: node scripts/export-utm-day.mjs YYYY-MM-DD [output-dir]');
  process.exit(2);
}
const outDir = process.argv[3] || path.join('utm-export', date);
const sql = `SELECT id AS event_id, event_date_vn, created_at AS created_at_utc,
  source, event_name, path, utm_source, utm_medium, utm_campaign,
  utm_content, utm_term, story_slug, chapter_number, is_test,
  measurement_status, posthog_status
  FROM utm_events WHERE event_date_vn = '${date}'
  ORDER BY created_at ASC, id ASC`;
const raw = execFileSync(
  'npx',
  ['wrangler', 'd1', 'execute', 'omninovel-db', '--remote', '--json', '--command', sql],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
);
const parsed = JSON.parse(raw.slice(raw.indexOf('[')));
const rows = parsed?.[0]?.results || [];
const clean = rows.filter((r) => Number(r.is_test) === 0);
const excludedTest = rows.length - clean.length;
const fields = [
  'event_id', 'event_date_vn', 'created_at_utc', 'created_at_vn', 'source',
  'event_name', 'path', 'utm_source', 'utm_medium', 'utm_campaign',
  'utm_content', 'utm_term', 'story_slug', 'chapter_number',
  'measurement_status', 'posthog_status',
];
const withVn = clean.map((r) => ({
  ...r,
  created_at_vn: new Date(`${String(r.created_at_utc).replace(' ', 'T')}Z`)
    .toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
    .replace(' ', 'T') + '+07:00',
}));
const canonical = withVn.map((r) => fields.map((f) => r[f] ?? null));
const datasetHash = createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
const csvCell = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
const csv = [fields.join(','), ...withVn.map((r) => fields.map((f) => csvCell(r[f])).join(','))].join('\n') + '\n';
mkdirSync(outDir, { recursive: true });
const stamp = date.replaceAll('-', '');
const csvName = `utm-log-sach-${stamp}.csv`;
const jsonName = `utm-log-sach-${stamp}.json`;
writeFileSync(path.join(outDir, csvName), csv);
writeFileSync(path.join(outDir, jsonName), JSON.stringify(withVn, null, 2) + '\n');
const sha = (name, body) => createHash('sha256').update(body).digest('hex');
const manifest = {
  dataset: `utm-log-sach-${stamp}`,
  timezone: 'Asia/Ho_Chi_Minh',
  event_date_vn: date,
  exported_at_vn: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).replace(' ', 'T') + '+07:00',
  source_table: 'utm_events (production D1 omninovel-db)',
  rows_exported: withVn.length,
  rows_with_any_utm: withVn.filter((r) => r.utm_source || r.utm_medium || r.utm_campaign || r.utm_content || r.utm_term).length,
  excluded_test_rows: excludedTest,
  earliest_row_vn: withVn[0]?.created_at_vn || null,
  latest_row_vn: withVn.at(-1)?.created_at_vn || null,
  fields,
  files: {
    [csvName]: sha(csvName, csv),
    [jsonName]: sha(jsonName, JSON.stringify(withVn, null, 2) + '\n'),
  },
  dataset_hash: datasetHash,
  definitions: {
    measured_zero: '0 thật chỉ khi cửa sổ đã đo đầy đủ và không có sự kiện khớp.',
    not_measured: 'chưa đo/thiếu khi ngoài khoảng bảng bền vững còn giữ hoặc beacon lỗi; không ghi 0.',
    excluded_test: 'is_test=1 (omni_test=1/measurement_test, source=test, hoặc utm_content test-*) bị loại khỏi rows_exported và dataset_hash.',
  },
};
writeFileSync(path.join(outDir, `MANIFEST-UTM-${stamp}.json`), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify(manifest, null, 2));
