// The demo's HTTP API, shared by server.mjs and the in-browser demo (web/).
import * as S from '@stellar/stellar-sdk';
import { RPC, st, save, reset, switchToken, token, kp } from './context.mjs';
import { setup, progress, resetProgress } from './chain.mjs';
import { seller } from './x402.mjs';
import { run, strike, duel, scenario, staleRepeat, purchase } from './actions.mjs';
import { prepareCompare } from './duel.mjs';
import { aiKey } from './agent.mjs';
import { send } from './http.mjs';
import { begin, setRound, step, current } from './progress.mjs';
import { runLoop } from './loop.mjs';
import { verifyReceipt } from './receipt.mjs';
const { Networks } = S;

let busy = false, settingUp = false;

/** Check a receipt. `tamper` first alters one character of the data, to show that the check notices. */
async function verify(req, res) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 32 * 1024) return send(res, 413, { error: 'receipt too large' });
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks)); } catch { return send(res, 400, { error: 'not a receipt' }); }
  const receipt = { ...body.receipt };
  if (body.tamper && typeof receipt.data === 'string') receipt.data = receipt.data.replace('sample', 'sampIe');
  const seller = st.keys && kp('seller').rawPublicKey();
  send(res, 200, await verifyReceipt(receipt, { rpc: RPC, seller: seller && Buffer.from(seller).toString('hex') }));
}

const note = e => ({ ok: false, code: e.code, refused: e.refused, note: e.message.split('\n')[0].slice(0, 160) });
const record = entry => { st.log.unshift({ ...entry, token: token().code, at: new Date().toISOString() }); save(); };
async function balanceNow() {
  if (st.ready) try { return Number((await RPC.getAssetBalance(st.contract, token().asset, Networks.TESTNET)).balanceEntry.amount) / 1e7; } catch {}
  return null;
}
async function state() {
  const balance = await balanceNow();
  return { settingUp, ai: !!aiKey(), ready: !!st.ready, revoked: !!st.revoked, contract: st.contract, token: token().code, price: Number(token().price) / 1e7, balance, progress, log: st.log };
}

export async function api(req, res, url) {
  if (url.pathname === '/api/data') return await seller(req, res);
  if (url.pathname === '/api/state') return send(res, 200, await state());
  // Cheap on purpose: the page asks twice a second while an action runs, and it costs no RPC call.
  if (url.pathname === '/api/progress') return send(res, 200, { ...current(), percent: progress });
  if (req.method !== 'POST' || req.headers['x-quotelock'] !== '1') return send(res, 404, { error: 'not found' });
  if (url.pathname === '/api/verify') return await verify(req, res);
  if (busy) return send(res, 409, { error: 'busy' });
  busy = true;
  begin();
  try {
    const kind = url.pathname.slice('/api/do/'.length);
    if (kind === 'setup') {
      settingUp = true;
      try { await setup(prepareCompare); } finally { settingUp = false; }
    }
    else if (kind === 'reset') { reset(); resetProgress(); }
    else if (kind.startsWith('token-')) switchToken(kind.slice(6));
    else if (kind === 'loop') {
      if (!st.ready) return send(res, 409, { error: 'not set up' });
      const before = await balanceNow();
      let entry;
      try { entry = await runLoop({ step: setRound, bought: paid => record({ kind: 'pay', ...paid }) }); }
      catch (e) { entry = note(e); }
      record({ kind, ...entry, before, after: await balanceNow() });
    }
    else {
      let entry;
      let unpaid;
      const attacking = !!(st.ready && scenario(kind));
      // An old purchase may be paid again by design, so buy once more (and log it) before repeating it.
      if (kind === 'retry' && st.ready && await staleRepeat()) {
        step('pAgain');
        try { record({ kind: 'pay', ...await purchase(st.lastPath) }); }
        // A rule refusing it refuses the repeat too. After any other failure, repeating could really pay.
        catch (e) { if (!e.code && !e.refused) unpaid = e; }
      }
      const versus = attacking && !unpaid ? await duel(kind) : {};
      const before = await balanceNow();   // shows on screen that a refused payment moved nothing
      try {
        if (unpaid) throw unpaid;
        entry = { kind, ...await (attacking ? strike(kind) : run(kind)) };
      }
      catch (e) { entry = { kind, ...note(e) }; }
      record({ ...entry, ...versus, before, after: await balanceNow() });
    }
    send(res, 200, await state());
  } finally { busy = false; }
}
