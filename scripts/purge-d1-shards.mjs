import fs from 'node:fs';
import path from 'node:path';

/**
 * Safe verification-gated D1 shard purge script.
 * Only purges `omninovel-shard-1..9` when:
 *   1) EVERY story with `chapter_count > 0` in `omninovel-db` has its TOC and ALL 50-ch packs present in R2.
 *   2) There are NO unpublished/VIP/password chapters still relying on D1 shards.
 *   3) `--confirm-purge` flag is explicitly passed.
 */

const ACCOUNT_ID = 'e2791a6250da21eeb192cef487854851';
const BUCKET_NAME = 'omninovel-media';
const PRIMARY_DB_ID = '53fa8673-2e51-4166-9572-ad624f297b48';
const SHARD_DB_IDS = [
  '9e2d2d99-600f-44dd-997c-9ada4fc5f684',
  'ea5b1504-d006-4c44-8166-17fd04156e10',
  'b404b68b-e312-4bea-a288-3fed27ad9bff',
  '358b7169-60fe-477e-90c6-9c806f638757',
  'd4643b95-f657-46f4-a707-ef1e04280542',
  'c81f4a61-fb6c-4979-ba37-76618e94e83d',
  '2f3a6a72-1fd8-45aa-8926-5807a104142f',
  '5c3b025a-8d5d-45b2-b2f1-76e3b8166a3f',
  'a25ffee2-4165-4d1e-b8a6-c9e809f42560',
];

const CONFIRM_PURGE = process.argv.includes('--confirm-purge');

function getWranglerOAuthToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const cfgPath = path.join(process.env.APPDATA || '', 'xdg.config', '.wrangler', 'config', 'default.toml');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const match = raw.match(/oauth_token\s*=\s*"([^"]+)"/);
  if (!match) throw new Error('Wrangler OAuth token not found. Run `wrangler.bat whoami` first.');
  return match[1];
}

async function d1Query(token, dbId, sql, params = []) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${dbId}/query`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
    }
  );
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(`D1 query failed on ${dbId}: ${JSON.stringify(json.errors || json).slice(0, 300)}`);
  }
  return (json.result && json.result[0] && json.result[0].results) || [];
}

async function listAllR2Keys(token, prefix) {
  const keys = new Set();
  let cursor = '';
  for (let page = 0; page < 50; page++) {
    const url =
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/r2/buckets/${BUCKET_NAME}/objects?prefix=${encodeURIComponent(prefix)}&per_page=1000` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
    const json = await (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (!json.success) {
      throw new Error(`R2 list failed for ${prefix}: ${JSON.stringify(json.errors || json).slice(0, 200)}`);
    }
    for (const o of json.result || []) keys.add(o.key);
    const info = json.result_info || {};
    if (!info.is_truncated && !info.truncated) break;
    cursor = info.cursor || '';
    if (!cursor) break;
  }
  return keys;
}

async function main() {
  const token = getWranglerOAuthToken();
  const stories = await d1Query(token, PRIMARY_DB_ID, 'SELECT id, chapter_count FROM stories ORDER BY id ASC');
  const privRows = await d1Query(
    token,
    PRIMARY_DB_ID,
    "SELECT COUNT(*) AS c FROM chapters WHERE is_published = 0 OR is_vip = 1 OR (password_hash IS NOT NULL AND password_hash != '')"
  );
  const privCount = Number(privRows[0]?.c || 0);
  const tocs = await listAllR2Keys(token, 'toc/');
  const packs = await listAllR2Keys(token, 'packs/');

  const missing = [];
  let expectedPacks = 0;
  for (const s of stories) {
    if (s.chapter_count <= 0) continue;
    const ep = Math.ceil(s.chapter_count / 50);
    expectedPacks += ep;
    if (!tocs.has(`toc/${s.id}.json.gz`)) missing.push(`${s.id}:toc`);
    for (let i = 0; i < ep; i++) {
      if (!packs.has(`packs/${s.id}/p50-${i}.json.gz`)) missing.push(`${s.id}:p50-${i}`);
    }
  }

  console.log(
    `R2 Audit: stories=${stories.length}, tocs=${tocs.size}, expectedPacks=${expectedPacks}, r2Packs=${packs.size}, privateOrDraft=${privCount}, missing=${missing.length}`
  );
  if (missing.length > 0) {
    throw new Error(`ABORT: Missing R2 objects: ${missing.slice(0, 20).join(', ')}`);
  }
  if (!CONFIRM_PURGE) {
    console.log('Verification passed! Re-run with `--confirm-purge` to actually clear D1 shards.');
    return;
  }
  if (privCount > 0) {
    throw new Error(`ABORT: ${privCount} private/VIP/draft chapters exist in primary D1.`);
  }

  await d1Query(
    token,
    PRIMARY_DB_ID,
    "UPDATE chapters SET pack_shard = 100, content_shard = 0, content_md = '' WHERE pack_shard != 100 OR content_shard != 0 OR content_md != ''"
  );
  await d1Query(
    token,
    PRIMARY_DB_ID,
    "UPDATE content_shards SET chapter_count = 0, total_bytes = 0, pack_count = 0, pack_compressed_bytes = 0, pack_raw_bytes = 0, updated_at = datetime('now')"
  );

  for (let i = 0; i < SHARD_DB_IDS.length; i++) {
    const dbId = SHARD_DB_IDS[i];
    await d1Query(token, dbId, 'DELETE FROM chapter_packs');
    await d1Query(token, dbId, 'DELETE FROM chapter_contents');
    console.log(`  [omninovel-shard-${i + 1}] cleared to 0 rows.`);
  }
  console.log('DONE! All D1 shards purged safely.');
}

main().catch((err) => {
  console.error('ABORTED:', err.message || err);
  process.exit(1);
});
