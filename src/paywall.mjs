// Seller side: put a price on any GET endpoint and sign what you ask for.
import * as S from '@stellar/stellar-sdk';
import { encodePaymentRequiredHeader, decodePaymentSignatureHeader, encodePaymentResponseHeader } from '@x402/core/http';
import { signQuote, reqHash } from './quote.mjs';
import { quoteHash } from './lib.mjs';
import { send } from './http.mjs';

/** x402 v2 "exact" requirements. The signed quote travels in `extra`, which other clients ignore. */
export const requirements = ({ network, asset }, payTo, amount, extra = {}) => ({ scheme: 'exact', network, asset,
  amount: String(amount), payTo, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true, ...extra } });

const MAX_BODY = 64 * 1024;
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > MAX_BODY) throw new Error('request body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * signer: the Keypair registered with `set_seller`. payTo: the address registered with it.
 * settle(payload, required): verify and submit through a facilitator. latestLedger(): current ledger number.
 * Returns handle(req, res, produce), where produce(req, body) returns the data to sell as a string.
 * A quote is bound to the method, path and body, so a POST paid for one input cannot be spent on another.
 * produce() runs before payment, so quotesPerMinute limits how often one client address can make it run.
 */
export function createPaywall({ signer, payTo, price, network, asset, baseUrl, settle, latestLedger, quoteLife = 40, quotesPerMinute = 60 }) {
  const terms = { network, asset }, pending = new Map();   // quote id -> data promised in that quote

  const asked = new Map();   // client address -> quotes signed in the current minute
  let minute = 0;
  function tooMany(address) {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) { minute = now; asked.clear(); }
    const n = (asked.get(address) ?? 0) + 1;
    asked.set(address, n);
    return n > quotesPerMinute;
  }

  return async function handle(req, res, produce) {
    const path = req.url, header = req.headers['payment-signature'];
    try {
      const body = await readBody(req);
      if (!header) {
        // A smart-account buyer names its wallet and gets a signed quote. Without one, the 402 shows the price,
        // but only QuoteLock payments are accepted.
        const buyer = req.headers['x-buyer'];
        let extra = {};
        if (buyer && S.StrKey.isValidContract(buyer)) {
          if (tooMany(req.socket.remoteAddress)) return send(res, 429, { error: 'too many quote requests, retry in a minute' });
          const data = String(await produce(req, body));
          extra = signQuote({ signer, buyer, payTo, amount: price, token: asset, path, method: req.method, body, data, expires: await latestLedger() + quoteLife });
          pending.set(extra.quote.id, data);
          if (pending.size > 200) pending.delete(pending.keys().next().value);
        }
        const required = { x402Version: 2, resource: { url: baseUrl + path }, accepts: [requirements(terms, payTo, price, extra)] };
        return send(res, 402, required, 'application/json', { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(required) });
      }
      const payload = decodePaymentSignatureHeader(header);
      const { quote, sellerSig } = payload.accepted?.extra ?? {};
      if (!quote) return send(res, 402, { error: 'this endpoint only accepts QuoteLock smart-account payments' });
      if (!signer.verify(quoteHash(quote), Buffer.from(sellerSig, 'base64')) || quote.request !== reqHash(path, req.method, body))
        return send(res, 402, { error: 'not our quote for this request' });
      const data = pending.get(quote.id);
      if (data === undefined) return send(res, 402, { error: 'unknown or expired quote' });   // never take money we cannot serve
      // Price and recipient come from the seller, never from the payer.
      const done = await settle(payload, requirements(terms, payTo, price));
      send(res, 200, { txHash: done.transaction, data },
        'application/json', { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(done) });
    } catch (e) { send(res, 402, { error: e.message, code: e.code, refused: e.refused, diagnosticEvents: e.diagnosticEvents }); }
  };
}
