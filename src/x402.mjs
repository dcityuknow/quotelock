// x402 v2 "exact" on Stellar: the smart-account client signer and the demo wiring of seller and facilitator.
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import { x402Client, x402HTTPClient } from '@x402/core/client';
import { BASE, RPC, XLM, NETWORK, PRICE, st, kp, sha, DIR, ROOT } from './context.mjs';
import { createPaywall, requirements } from './paywall.mjs';
import { createFacilitator } from './facilitator.mjs';
import { reqHash } from './quote.mjs';
import { signTransfer, addr, i128 } from './lib.mjs';
const { Operation, TransactionBuilder, Networks, Address, rpc, xdr } = S;
const NULL_ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

const terms = { network: NETWORK, asset: XLM };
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
  return Object.assign(new Error(error.slice(0, 400)), { code, refused: /Error\(Auth, InvalidAction\)/.test(error) });
}

export async function settle(payload, required) {
  const f = facilitator();
  const checked = await f.verify(payload, required);
  if (!checked.isValid) throw await reason(payload, checked.invalidReason);
  const done = await f.settle(payload, required);
  if (!done.success) throw new Error(done.errorReason);
  return done;
}

/** x402 client scheme for a QuoteLock smart account: standard payload, custom account signature. */
const quoteLockScheme = {
  scheme: 'exact',
  async createPaymentPayload(x402Version, r) {
    const { quote, sellerSig } = r.extra;
    const { sequence } = await RPC.getLatestLedger();
    const entry = signTransfer({ account: st.contract, token: r.asset, to: r.payTo, amount: r.amount,
      quote, sellerSig, agent: kp('agent'), expiration: sequence + 10 });
    const transaction = unsignedTx(r.asset, 'transfer', [addr(st.contract), addr(r.payTo), i128(r.amount)], entry, r.maxTimeoutSeconds);
    return { x402Version, payload: { transaction } };
  },
};
/** The transaction the facilitator completes: one token call plus the account's signed auth entry. */
export function unsignedTx(token, fn, args, entry, timeout = 60) {
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({
    contractAddress: new Address(token).toScAddress(), functionName: fn, args }));
  return new TransactionBuilder(new S.Account(NULL_ACCOUNT, '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeHostFunction({ func, auth: [entry] })).setTimeout(timeout).build().toXDR();
}
// The client may spend only XLM, and at most twice the listed price per call.
const agentClient = () => new x402HTTPClient(x402Client.fromConfig({
  schemes: [{ network: NETWORK, client: quoteLockScheme }],
  spendControls: { allowedAssets: [{ network: NETWORK, asset: XLM, maxAmountPerPayment: String(PRICE * 2n) }] },
}));

/** The agent: ask, receive 402, check the quote, sign, ask again with PAYMENT-SIGNATURE. */
export async function buy(path) {
  const http402 = agentClient();
  const first = await fetch(BASE + path, { headers: { 'x-buyer': st.contract } });
  if (first.status !== 402) throw new Error('expected 402');
  const required = http402.getPaymentRequiredResponse(n => first.headers.get(n), await first.json());
  const { quote } = required.accepts[0].extra;
  if (quote.request !== reqHash(path) || quote.buyer !== st.contract) throw new Error('quote is for another request or wallet');
  const payload = await http402.createPaymentPayload(required);
  const paid = await fetch(BASE + path, { headers: http402.encodePaymentSignatureHeader(payload) });
  const body = await paid.json();
  if (!paid.ok) throw Object.assign(new Error(body.error), { code: body.code, refused: body.refused });
  // Paid already: a mismatch cannot be refunded, but the seller's signature proves what was promised.
  if (sha(body.data) !== quote.response) throw new Error(`paid, but the data differs from the signed commitment (tx ${body.txHash})`);
  return body;
}

// One paywall per set of demo keys, so "Start over" gets a fresh one.
let shop, shopKey;
export function seller(req, res) {
  if (shopKey !== st.keys.seller) {
    shopKey = st.keys.seller;
    shop = createPaywall({ signer: kp('seller'), payTo: kp('merchant').publicKey(), price: PRICE, ...terms, baseUrl: BASE, settle,
      latestLedger: async () => (await RPC.getLatestLedger()).sequence });
  }
  return shop(req, res, () => JSON.stringify({ symbol: 'XLM', insight: 'sample paid data', request: req.url, at: new Date().toISOString() }));
}

/** A hostile 402: the agent is talked into paying `payTo` using the given quote. */
export async function attack(payTo, amount, offer) {
  const required = requirements(terms, payTo, amount, offer);
  const body = await quoteLockScheme.createPaymentPayload(2, required);
  return (await settle({ ...body, accepted: required }, required)).transaction;
}
