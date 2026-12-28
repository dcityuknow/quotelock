// QuoteLock demo server (testnet only). Logic lives in src/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { PORT, BASE, ROOT } from './src/context.mjs';
import { api } from './src/api.mjs';
import { send } from './src/http.mjs';

http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  if (req.headers.host !== `127.0.0.1:${PORT}`) return send(res, 403, { error: 'local only' });
  try {
    if (url.pathname === '/') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public/index.html')), 'text/html');
    // The same demo running inside the page, where a Freighter wallet can own the account.
    if (url.pathname === '/wallet') return send(res, 200, fs.readFileSync(path.join(ROOT, 'docs/demo/index.html')), 'text/html');
    await api(req, res, url);
  } catch (e) { console.error(e); send(res, 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`\n  QuoteLock is running: ${BASE}\n  Keep this window open. Ctrl+C to stop.\n`);
  if (!process.env.NO_OPEN) exec(process.platform === 'win32' ? `start "" "${BASE}"` : process.platform === 'darwin' ? `open ${BASE}` : `xdg-open ${BASE}`);
});
