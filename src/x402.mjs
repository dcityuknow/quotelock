// Demo wiring of the three roles: signer.mjs (buyer), paywall.mjs (seller), facilitator.mjs.
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import { BASE, RPC, NETWORK, st, kp, DIR, ROOT, token } from './context.mjs';
import { createPaywall, requirements } from './paywall.mjs';
import { createFacilitator, submit } from './facilitator.mjs';
import { createSigner } from './signer.mjs';

import { step } from './progress.mjs';
export { unsignedTx } from './signer.mjs';
const { TransactionBuilder, Networks, rpc } = S;

const terms = () => ({ network: NETWORK, asset: token().id });
/** In process by default. A key in facilitator-key.txt (or FACILITATOR_URL) switches to a hosted service. */
export function facilitatorChoice() {
  let apiKey = process.env.FACILITATOR_API_KEY;
  try { apiKey ||= fs.readFileSync(path.join(ROOT, 'facilitator-key.txt'), 'utf8').trim(); } catch {}
  const url = process.env.FACILITATOR_URL || (apiKey ? 'https://channels.openzeppelin.com/x402/testnet' : '');
  return { url, apiKey };
}
const facilitator = () => createFacilitator({ ...facilitatorChoice(), secret: st.keys.facilitator, network: NETWORK });

/** Find a contract error code anywhere inside decoded diagnostic events. */
export function findCode(v, seen = new Set()) {
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || seen.has(v)) return 0;
  seen.add(v);
  if (v.type === 'sceContract') return v.contractCode;
  for (const x of Object.values(v)) { const c = findCode(x, seen); if (c) return c; }
  return 0;
}

/** Ask the network why a payment was refused, to show the contract's error code. */
export async function reason(payload, fallback) {
  const sim = await RPC.simulateTransaction(TransactionBuilder.fromXDR(payload.payload.transaction, Networks.TESTNET));
  const failed = rpc.Api.isSimulationError(sim);
  const error = failed ? sim.error : fallback;
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(error)?.[1]) || (failed && findCode(sim.events)) || 0;
  // Append the raw answer for debugging, so one refusal does not overwrite the previous one.
  const events = (failed && sim.events || []).map(e => { try { return e.toXDR('base64'); } catch { return JSON.stringify(e); } });
  try { fs.appendFileSync(path.join(DIR, 'last-error.txt'), [`=== ${new Date().toISOString()} code ${code}`, error, ...events, ''].join('\n')); } catch {}
  // Auth/InvalidAction means the account's __check_auth refused, even when the rule code is not reported.
  return Object.assign(new Error(error.slice(0, 400)), { code, refused: /Error\(Auth, InvalidAction\)/.test(error), diagnosticEvents: events });
}

/** Hand a signed payment to the facilitator. The comparison wallet uses this one, which reports no step of its own. */
export const send = (payload, required) => submit(facilitator(), payload, required, reason);
/** The same for a payment from the QuoteLock account. */
export const settle = (payload, required) => { step('pSettle'); return send(payload, required); };

// Built per call: "Start over" replaces the demo's wallet and keys. The agent pays at most twice the listed price.
const signer = () => createSigner({ account: st.contract, agent: kp('agent'), ...terms(), maxAmount: token().price * 2n,
  latestLedger: async () => (await RPC.getLatestLedger()).sequence });
export const buy = path => { step('pQuote'); return signer().buy(BASE + path); };
/** Buy from any QuoteLock paywall, with any method and body. */
export const buyFrom = (url, init) => signer().buy(url, init);

// One paywall per set of demo keys, so "Start over" gets a fresh one.
let shop, shopKey;
export function seller(req, res) {
  const key = `${st.keys.seller} ${token().code}`;
  if (shopKey !== key) {
    shopKey = key;
    shop = createPaywall({ signer: kp('seller'), payTo: kp('merchant').publicKey(), price: token().price, ...terms(), baseUrl: BASE, settle,
      latestLedger: async () => (await RPC.getLatestLedger()).sequence });
  }
  return shop(req, res, () => JSON.stringify({ symbol: token().code, insight: 'sample paid data', request: req.url, at: new Date().toISOString() }));
}

/** A hostile 402: the agent is talked into paying `payTo` using the given quote. */
export async function attack(payTo, amount, offer) {
  const required = requirements(terms(), payTo, amount, offer);
  step('pSign');
  const body = await signer().scheme.createPaymentPayload(2, required);
  return (await settle({ ...body, accepted: required }, required)).transaction;
}
