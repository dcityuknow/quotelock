// Buyer side: the smart-account signer and the agent's purchase flow. No demo state here.
import * as S from '@stellar/stellar-sdk';
import { x402Client, x402HTTPClient } from '@x402/core/client';
import { decodePaymentRequiredHeader, decodePaymentResponseHeader, encodePaymentSignatureHeader } from '@x402/core/http';
import { reqHash } from './quote.mjs';
import { signTransfer, addr, i128 } from './lib.mjs';

const { Operation, TransactionBuilder, Networks, Address, xdr } = S;
const NULL_ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const sha = text => Buffer.from(S.hash(Buffer.from(text))).toString('hex');

/** The transaction the facilitator completes: one token call plus the account's signed auth entry. */
export function unsignedTx(token, fn, args, entry, timeout = 60) {
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({
    contractAddress: new Address(token).toScAddress(), functionName: fn, args }));
  return new TransactionBuilder(new S.Account(NULL_ACCOUNT, '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeHostFunction({ func, auth: [entry] })).setTimeout(timeout).build().toXDR();
}

/**
 * account: the QuoteLock contract. agent: its agent Keypair. latestLedger(): current ledger number.
 * maxAmount: the most this client signs for one payment, whatever the seller asks.
 */
export function createSigner({ account, agent, network, asset, maxAmount, latestLedger }) {
  /** x402 client scheme: standard "exact" payload, custom account signature. */
  const scheme = {
    scheme: 'exact',
    async createPaymentPayload(x402Version, r) {
      const { quote, sellerSig } = r.extra;
      const entry = signTransfer({ account, token: r.asset, to: r.payTo, amount: r.amount,
        quote, sellerSig, agent, expiration: await latestLedger() + 10 });
      const transaction = unsignedTx(r.asset, 'transfer', [addr(account), addr(r.payTo), i128(r.amount)], entry, r.maxTimeoutSeconds);
      return { x402Version, payload: { transaction } };
    },
  };
  const http402 = () => new x402HTTPClient(x402Client.fromConfig({
    schemes: [{ network, client: scheme }],
    spendControls: { allowedAssets: [{ network, asset, maxAmountPerPayment: String(maxAmount) }] },
  }));

  /** Ask, receive 402, check the quote against what was asked, sign, ask again with PAYMENT-SIGNATURE. */
  async function buy(url, { method = 'GET', body, headers = {} } = {}) {
    const client = http402(), request = { method, body, redirect: 'error' };
    const first = await fetch(url, { ...request, headers: { ...headers, 'x-buyer': account } });
    if (first.status !== 402) throw new Error(`expected 402, got ${first.status}`);
    const required = client.getPaymentRequiredResponse(n => first.headers.get(n), await first.json());
    const { quote } = required.accepts[0].extra;
    const { pathname, search } = new URL(url);
    if (quote.request !== reqHash(pathname + search, method, Buffer.from(body ?? '')) || quote.buyer !== account) throw new Error('quote is for another request or wallet');
    const payload = await client.createPaymentPayload(required);
    const paid = await fetch(url, { ...request, headers: { ...headers, ...client.encodePaymentSignatureHeader(payload) } });
    const answer = await paid.json();
    if (!paid.ok) throw Object.assign(new Error(answer.error), { code: answer.code, refused: answer.refused, diagnosticEvents: answer.diagnosticEvents });
    // Paid already: a mismatch cannot be refunded, but the seller's signature proves what was promised.
    if (sha(answer.data) !== quote.response) throw new Error(`paid, but the data differs from the signed commitment (tx ${answer.txHash})`);
    const receipt = { version: 1, network, method, path: pathname + search, ...(body && { body: String(body) }),
      data: answer.data, quote, sellerSig: required.accepts[0].extra.sellerSig, txHash: answer.txHash };
    return { ...answer, dataHash: quote.response, receipt };   // verified: the data hashes to what the seller signed
  }
  /**
   * Pay an ordinary x402 seller. `guard` is the owner's price guard (guard.mjs): it returns { quote, sellerSig } or throws.
   * The seller receives a standard payment; the quote travels only inside the account's signature.
   */
  async function payPlain(url, guard, { method = 'GET', body, headers = {} } = {}) {
    const request = { method, body, redirect: 'error' };
    const first = await fetch(url, { ...request, headers });
    if (first.status !== 402) throw new Error(`expected 402, got ${first.status}`);
    const header = first.headers.get('payment-required');
    const required = header ? decodePaymentRequiredHeader(header) : await first.json();
    const r = required.accepts.find(a => a.scheme === 'exact' && a.network === network && a.asset === asset);
    if (!r) throw new Error('the seller does not accept this token');
    if (BigInt(r.amount) > BigInt(maxAmount)) throw new Error(`the price ${r.amount} is above this client's limit`);
    const offer = await guard({ url, method, body, buyer: account, requirements: r });
    const entry = signTransfer({ account, token: r.asset, to: r.payTo, amount: r.amount, ...offer, agent,
      expiration: await latestLedger() + Math.min(10, Math.ceil((r.maxTimeoutSeconds ?? 60) / 5)) });
    const transaction = unsignedTx(r.asset, 'transfer', [addr(account), addr(r.payTo), i128(r.amount)], entry, r.maxTimeoutSeconds);
    const payment = { x402Version: 2, resource: required.resource, accepted: r, payload: { transaction } };
    const paid = await fetch(url, { ...request, headers: { ...headers, 'PAYMENT-SIGNATURE': encodePaymentSignatureHeader(payment) } });
    const data = await paid.text();
    if (!paid.ok) throw new Error(`the seller refused the payment (${paid.status}): ${data.slice(0, 300)}`);
    const settled = paid.headers.get('payment-response');
    return { data, txHash: settled ? decodePaymentResponseHeader(settled).transaction : undefined };
  }
  return { scheme, buy, payPlain };
}
