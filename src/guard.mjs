// Price guard: lets a QuoteLock account pay an ordinary x402 seller, which signs no quote.
// The owner runs it with a key the agent does not hold, and registers that key once per vendor:
//   set_seller(guardKey, vendorAddress, priceCap, dailyBudget)
// The guard signs only what is on the owner's price list; the contract checks the transfer against that quote.
import { signQuote } from './quote.mjs';

/**
 * signer: the guard Keypair for this vendor. payTo: the vendor's address, taken from the owner, never from a 402.
 * prices: { 'GET https://vendor.example/data': '10000000' }, the exact method and URL. latestLedger(): current ledger.
 * The quote promises no data (the vendor signs nothing), so delivery is not proven, only the payee and the price.
 */
export function createGuard({ signer, payTo, prices, network, asset, latestLedger, quoteLife = 40 }) {
  return async function approve({ url, method = 'GET', body = '', buyer, requirements: r }) {
    const price = Object.hasOwn(prices, `${method} ${url}`) ? String(prices[`${method} ${url}`]) : undefined;
    const refuse = why => { throw new Error(`price guard: ${why}`); };
    if (price === undefined) refuse('this request is not on the price list');
    if (r?.scheme !== 'exact' || r.network !== network || r.asset !== asset) refuse('wrong scheme, network or token');
    if (r.payTo !== payTo) refuse('the 402 names another recipient');
    if (String(r.amount) !== price) refuse(`the 402 asks ${r.amount}, the approved price is ${price}`);
    return signQuote({ signer, buyer, payTo, amount: price, token: asset, path: url, method, body: Buffer.from(body),
      expires: await latestLedger() + quoteLife });
  };
}
