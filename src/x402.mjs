// x402 v2 "exact" on Stellar: seller (402), official facilitator and the smart-account client signer.
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import { x402Client, x402HTTPClient } from '@x402/core/client';
import { x402Facilitator } from '@x402/core/facilitator';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { encodePaymentRequiredHeader, decodePaymentSignatureHeader, encodePaymentResponseHeader } from '@x402/core/http';
import { ExactStellarScheme } from '@x402/stellar/exact/facilitator';
import { createEd25519Signer } from '@x402/stellar';
import { BASE, RPC, XLM, NETWORK, PRICE, st, kp, reqHash, sha, DIR } from './context.mjs';
import { makeQuote } from './chain.mjs';
import { signTransfer, quoteHash, addr, i128 } from './lib.mjs';
import { send } from './http.mjs';
const { Operation, TransactionBuilder, Networks, Address, rpc, xdr } = S;
const NULL_ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

/** x402 v2 "exact" requirements. The signed quote travels in `extra`, which other clients ignore. */
const requirements = (payTo, amount, extra = {}) => ({ scheme: 'exact', network: NETWORK, asset: XLM, amount: String(amount),
  payTo, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true, ...extra } });

/** Official x402 Stellar facilitator, in process. Set FACILITATOR_URL to use a hosted one instead. */
function facilitator() {
  if (process.env.FACILITATOR_URL) return new HTTPFacilitatorClient({ url: process.env.FACILITATOR_URL });
  const scheme = new ExactStellarScheme([createEd25519Signer(st.keys.facilitator, NETWORK)],
    { maxTransactionFeeStroops: 1_000_000 });   // smart-account auth costs more than the 50,000 default
  return new x402Facilitator().register(NETWORK, scheme);
}

/** Find a contract error code anywhere inside decoded diagnostic events. */
export function findCode(v, seen = new Set()) {
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || seen.has(v)) return 0;
  seen.add(v);
  if (v.type === 'sceContract') return v.contractCode;
  for (const x of Object.values(v)) { const c = findCode(x, seen); if (c) return c; }
  return 0;
}

/** Ask the network why a payment was refused, to show the contract's error code. */
async function reason(payload, fallback) {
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

async function settle(payload, required) {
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
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({
      contractAddress: new Address(r.asset).toScAddress(), functionName: 'transfer',
      args: [addr(st.contract), addr(r.payTo), i128(r.amount)] }));
    const tx = new TransactionBuilder(new S.Account(NULL_ACCOUNT, '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.invokeHostFunction({ func, auth: [entry] })).setTimeout(r.maxTimeoutSeconds).build();
    return { x402Version, payload: { transaction: tx.toXDR() } };
  },
};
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

const promised = new Map();   // quote id -> data the seller committed to

export async function seller(req, res, path) {
  const header = req.headers['payment-signature'];
  const merchant = kp('merchant').publicKey();
  if (!header) {
    // The smart-account buyer names its wallet and gets a signed quote. Other x402 clients get plain requirements.
    const buyer = req.headers['x-buyer'];
    let extra = {};
    if (buyer && S.StrKey.isValidContract(buyer)) {
      const data = JSON.stringify({ symbol: 'XLM', insight: 'sample paid data', request: path, at: new Date().toISOString() });
      extra = await makeQuote(path, kp('seller'), merchant, PRICE, data, buyer);
      promised.set(extra.quote.id, data);
      if (promised.size > 200) promised.delete(promised.keys().next().value);
    }
    const required = { x402Version: 2, resource: { url: BASE + path }, accepts: [requirements(merchant, PRICE, extra)] };
    return send(res, 402, required, 'application/json', { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(required) });
  }
  try {
    const payload = decodePaymentSignatureHeader(header);
    const { quote, sellerSig } = payload.accepted.extra;
    if (!kp('seller').verify(quoteHash(quote), Buffer.from(sellerSig, 'base64')) || quote.request !== reqHash(path))
      return send(res, 402, { error: 'not our quote for this request' });
    const data = promised.get(quote.id);
    if (!data) return send(res, 402, { error: 'unknown or expired quote' });   // never take money we cannot serve
    // Price and recipient come from the seller, never from the payer.
    const done = await settle(payload, requirements(merchant, PRICE));
    send(res, 200, { txHash: done.transaction, data },
      'application/json', { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(done) });
  } catch (e) { send(res, 402, { error: e.message, code: e.code, refused: e.refused }); }
}

/** A hostile 402: the agent is talked into paying `payTo` using the given quote. */
export async function attack(payTo, amount, offer) {
  const required = requirements(payTo, amount, offer);
  const body = await quoteLockScheme.createPaymentPayload(2, required);
  return (await settle({ ...body, accepted: required }, required)).transaction;
}

