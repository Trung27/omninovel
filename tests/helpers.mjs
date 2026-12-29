// Shared helpers for the test suite. Must run identically on Linux and
// Windows: no POSIX paths, no node_modules/.bin shims (esbuild has no
// extensionless executable on Windows), no external python3.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// fileURLToPath (not URL.pathname) so Windows gets "D:\omninovel\"
// instead of the unusable "/D:/omninovel/".
export const root = fileURLToPath(new URL('..', import.meta.url));

// Resolve esbuild's JS entry from the repo root and run it with the
// current Node binary. This avoids .bin/esbuild vs esbuild.cmd entirely.
const requireFromRoot = createRequire(join(root, 'package.json'));
let esbuildBin;
function resolveEsbuildBin() {
  if (!esbuildBin) esbuildBin = requireFromRoot.resolve('esbuild/bin/esbuild');
  return esbuildBin;
}

// Bundle a TypeScript entry (repo-relative, forward slashes) to a temp
// ESM file and import it. pathToFileURL keeps import() valid on Windows,
// where a bare "D:\..." path is not a legal module specifier.
export function bundle(entry, prefix = 'omninovel-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const out = join(dir, 'bundle.mjs');
  execFileSync(process.execPath, [
    resolveEsbuildBin(),
    join(root, ...entry.split('/')),
    '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`,
  ], { encoding: 'utf8' });
  return import(pathToFileURL(out).href);
}
