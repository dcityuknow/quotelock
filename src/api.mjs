// The demo's HTTP API, shared by server.mjs and the in-browser demo (web/).
import * as S from '@stellar/stellar-sdk';
import { RPC, st, save, reset } from './context.mjs';
import { setup, progress, resetProgress } from './chain.mjs';
import { seller } from './x402.mjs';
import { run } from './actions.mjs';
import { aiKey } from './agent.mjs';
import { send } from './http.mjs';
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

export async function api(req, res, url) {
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
}
