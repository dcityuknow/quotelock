// What each button does.
import crypto from 'node:crypto';
import { PRICE, st, kp } from './context.mjs';
import { call, makeQuote } from './chain.mjs';
import { buy, attack } from './x402.mjs';
import { runAgent } from './agent.mjs';
import { bytes } from './lib.mjs';

export async function run(kind) {
  if (!st.ready) throw new Error('not set up');
  if (kind === 'revoke' || kind === 'restore') {
    const off = kind === 'revoke';
    const r = await call(kp('owner'), st.contract, off ? 'revoke' : 'set_agent', ...(off ? [] : [bytes(kp('agent').rawPublicKey())]));
    st.revoked = off; return { ok: true, hash: r.hash };
  }
  if (kind === 'pay') {
    const path = `/api/data?n=${crypto.randomBytes(4).toString('hex')}`;
    const out = await buy(path); st.lastPath = path; return { ok: true, hash: out.txHash, dataHash: out.dataHash };
  }
  if (kind === 'retry') { if (!st.lastPath) return { ok: false, note: 'payFirst' }; const out = await buy(st.lastPath); return { ok: true, hash: out.txHash, dataHash: out.dataHash }; }
  if (kind === 'ai') return runAgent();
  const thief = kp('attacker').publicKey();
  // Both stay under the 2 XLM cap, so a spending limit would not stop either one.
  if (kind === 'overpay') return { ok: true, hash: await attack(kp('merchant').publicKey(), PRICE * 3n / 2n, await makeQuote('/api/data?z')) };
  if (kind === 'tamper') return { ok: true, hash: await attack(thief, PRICE, await makeQuote('/api/data?x')) };   // injected "send it here instead"
  if (kind === 'fake') return { ok: true, hash: await attack(thief, PRICE, await makeQuote('/api/data?y', kp('attacker'), thief)) };
  throw new Error('unknown action');
}

