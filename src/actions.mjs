// What each button does.
import crypto from 'node:crypto';
import * as S from '@stellar/stellar-sdk';
import { RPC, st, kp, token } from './context.mjs';
import { call, makeQuote } from './chain.mjs';
import { buy, attack } from './x402.mjs';
import { runAgent } from './agent.mjs';
import { compare } from './duel.mjs';
import { bytes } from './lib.mjs';
import { step } from './progress.mjs';

/** The contract refuses a repeat for 60 ledgers (about 5 minutes). Stop relying on a purchase well before that. */
export const REPEAT_LEDGERS = 40;
const latest = async () => (await RPC.getLatestLedger()).sequence;
/** Buy `path` and remember it, so "pay an old request again" has a recent payment to repeat. */
export async function purchase(path) {
  const ledger = await latest(), out = await buy(path);
  st.lastPath = path; st.lastPaidLedger = ledger;
  return { ok: true, hash: out.txHash, dataHash: out.dataHash, receipt: out.receipt };
}
/** True when the last purchase is so old that repeating it would be an ordinary, allowed payment. */
export const staleRepeat = async () => !!st.lastPath && !(await latest() - st.lastPaidLedger < REPEAT_LEDGERS);

export async function run(kind) {
  if (!st.ready) throw new Error('not set up');
  if (kind === 'revoke' || kind === 'restore') {
    const off = kind === 'revoke';
    step('pOwner');
    const r = await call(kp('owner'), st.contract, off ? 'revoke' : 'set_agent', ...(off ? [] : [bytes(kp('agent').rawPublicKey())]));
    st.revoked = off; return { ok: true, hash: r.hash };
  }
  if (kind === 'pay') {
    const path = `/api/data?n=${crypto.randomBytes(4).toString('hex')}`;
    return purchase(path);
  }
  if (kind === 'retry') return st.lastPath ? purchase(st.lastPath) : { ok: false, note: 'payFirst' };
  if (kind === 'ai') return runAgent();
  throw new Error('unknown action');
}

/** What each attack asks for. `signed` is what a registered seller actually signed, `asked` is what the agent tries to pay. */
export function scenario(kind) {
  const { price } = token(), shop = kp('merchant').publicKey(), thief = kp('attacker').publicKey();
  const quoted = { amount: price, to: 'seller', signer: 'registered' };
  return {
    // Under the 2x cap, to the right address: a spending limit does not stop it.
    overpay: { signed: quoted, asked: { ...quoted, amount: price * 3n / 2n }, to: shop, quote: () => makeQuote('/api/data?z') },
    tamper: { signed: quoted, asked: { ...quoted, to: 'stranger' }, to: thief, quote: () => makeQuote('/api/data?x') },
    fake: { signed: null, asked: { amount: price, to: 'stranger', signer: 'unregistered' }, to: thief, quote: () => makeQuote('/api/data?y', kp('attacker'), thief) },
    // Right address, right price, but no seller of ours asked for it.
    invent: { signed: null, asked: { ...quoted, signer: 'none' }, to: shop, quote: () => makeQuote('/api/data?i', S.Keypair.random()) },
    retry: { signed: { ...quoted, times: 1 }, asked: { ...quoted, times: 2 }, to: shop },
  }[kind];
}

/** Run one attack against QuoteLock. */
export async function strike(kind) {
  if (kind === 'retry') return run(kind);
  const s = scenario(kind);
  return { ok: true, hash: await attack(s.to, s.asked.amount, await s.quote()) };
}

/** The same ask against the cap wallet, plus the two sides of the difference for the screen. */
export async function duel(kind) {
  const s = st.ready && !(kind === 'retry' && !st.lastPath) && scenario(kind);
  if (!s) return {};
  const show = x => x && { ...x, amount: Number(x.amount) / 1e7 };
  // "Paid twice" must be true for the comparison wallet too: it pays this order once before it is asked again.
  if (kind === 'retry' && st.capFirst !== st.lastPath && (await compare(s.to, s.signed.amount)).status === 'paid') st.capFirst = st.lastPath;
  let cap = await compare(s.to, s.asked.amount);
  // A used-up budget can swap in a new wallet between the two payments: then that was its first one.
  if (kind === 'retry' && cap.status === 'paid' && st.capFirst !== st.lastPath) { st.capFirst = st.lastPath; cap = await compare(s.to, s.asked.amount); }
  return { signed: show(s.signed), asked: show(s.asked), cap };
}
