import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:\\omninovel';
const SQL_ROOT = path.join(ROOT, '.tmp-import-sql');

function execWrangler(dbName, relFile) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'cmd.exe',
      ['/c', 'wrangler.bat', 'd1', 'execute', dbName, '--remote', '--yes', `--file=${relFile}`],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let stderr = '';
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`Exit ${code} on ${dbName} ${relFile}: ${stderr || stdout}`.slice(0, 600)));
    });
  });
}

async function execWithRetry(dbName, relFile, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      await execWrangler(dbName, relFile);
      return;
    } catch (err) {
      if (i === retries) throw err;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
}

async function uploadShard(shardNum) {
  const dir = path.join(SQL_ROOT, `shard-${shardNum}`);
  const dbName = `omninovel-shard-${shardNum}`;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (let i = 0; i < files.length; i++) {
    const rel = `.tmp-import-sql\\shard-${shardNum}\\${files[i]}`;
    await execWithRetry(dbName, rel);
    console.log(`[${dbName}] ${i + 1}/${files.length} (${files[i]}) OK`);
  }
}

async function main() {
  // 1. Upload shards 1..9 with concurrency 5
  const shards = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  let idx = 0;
  async function worker() {
    while (idx < shards.length) {
      const s = shards[idx++];
      await uploadShard(s);
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));

  // 2. Upload primary DB sequentially
  const pDir = path.join(SQL_ROOT, 'primary');
  const pFiles = fs.readdirSync(pDir).filter((f) => f.endsWith('.sql')).sort();
  for (let i = 0; i < pFiles.length; i++) {
    const rel = `.tmp-import-sql\\primary\\${pFiles[i]}`;
    await execWithRetry('omninovel-db', rel);
    console.log(`[omninovel-db] ${i + 1}/${pFiles.length} (${pFiles[i]}) OK`);
  }
  console.log('ALL REMOTE D1 UPLOADS COMPLETED!');
}

main().catch((err) => {
  console.error('UPLOAD FAILED:', err);
  process.exit(1);
});
