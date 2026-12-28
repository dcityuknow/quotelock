// QuoteLock demo server (testnet only). Logic lives in src/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import * as S from '@stellar/stellar-sdk';
import { PORT, BASE, RPC, ROOT, st, save, reset } from './src/context.mjs';
import { setup, progress, resetProgress } from './src/chain.mjs';
import { seller } from './src/x402.mjs';
import { run } from './src/actions.mjs';
import { aiKey } from './src/agent.mjs';
import { send } from './src/http.mjs';
const { Asset, Networks } = S;

let busy = false;
async function balanceNow() {
  if (st.ready) try { return Number((await RPC.getAssetBalance(st.contract, Asset.native(), Networks.TESTNET)).balanceEntry.amount) / 1e7; } catch {}
  return null;
}
async function state() {
  const balance = await balanceNow();
  return { ai: !!aiKey(), ready: !!st.ready, revoked: !!st.revoked, contract: st.contract, balance, progress, log: st.log };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  if (req.headers.host !== `127.0.0.1:${PORT}`) return send(res, 403, { error: 'local only' });
  try {
    if (url.pathname === '/') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public/index.html')), 'text/html');
    if (url.pathname === '/api/data') return await seller(req, res);
    if (url.pathname === '/api/state') return send(res, 200, await state());
    if (req.method !== 'POST' || req.headers['x-quotelock'] !== '1') return send(res, 404, { error: 'not found' });
    if (busy) return send(res, 409, { error: 'busy' });
    busy = true;
    try {
      const kind = url.pathname.slice('/api/do/'.length);
      if (kind === 'setup') await setup();
      else if (kind === 'reset') { reset(); resetProgress(); }
      else {
        let entry;
        const before = await balanceNow();   // shows on screen that a refused payment moved nothing
        try { entry = { kind, ...await run(kind) }; }
        catch (e) { entry = { kind, ok: false, code: e.code, refused: e.refused, note: e.message.split('\n')[0].slice(0, 160) }; }
        st.log.unshift({ ...entry, before, after: await balanceNow(), at: new Date().toISOString() }); save();
      }
      send(res, 200, await state());
    } finally { busy = false; }
  } catch (e) { console.error(e); send(res, 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`\n  QuoteLock is running: ${BASE}\n  Keep this window open. Ctrl+C to stop.\n`);
  if (!process.env.NO_OPEN) exec(process.platform === 'win32' ? `start "" "${BASE}"` : process.platform === 'darwin' ? `open ${BASE}` : `xdg-open ${BASE}`);
});
