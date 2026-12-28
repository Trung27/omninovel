// Runs Cloudflare Wrangler using either standard Node.js or Electron's built-in Node runtime (ELECTRON_RUN_AS_NODE=1)
const path = require('path');

delete process.versions.electron;
process.defaultApp = false;

const cliPath = path.resolve(__dirname, '../node_modules/wrangler/wrangler-dist/cli.js');
const userArgs = process.argv.slice(2);
process.argv = ['node', cliPath, ...userArgs];

require('module')._load(cliPath, null, true);
