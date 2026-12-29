// An ordinary x402 seller, built only from the official x402 packages. It knows nothing about QuoteLock.
// The one setting it needs is its facilitator's fee ceiling: smart-account signatures cost more than the default.
import http from 'node:http';
import { x402Facilitator } from '@x402/core/facilitator';
import { x402ResourceServer } from '@x402/core/server';
import { encodePaymentRequiredHeader, decodePaymentSignatureHeader, encodePaymentResponseHeader } from '@x402/core/http';
import { ExactStellarScheme as Facilitator } from '@x402/stellar/exact/facilitator';
import { ExactStellarScheme as Server } from '@x402/stellar/exact/server';
import { createEd25519Signer } from '@x402/stellar';

export async function startPlainSeller({ port, payTo, amount, asset, facilitatorSecret, maxTransactionFeeStroops = 1_000_000 }) {
  const network = 'stellar:testnet';
  const facilitator = new x402Facilitator().register(network,
    new Facilitator([createEd25519Signer(facilitatorSecret, network)], { maxTransactionFeeStroops }));
  const x402 = new x402ResourceServer(facilitator).register(network, new Server());
  await x402.initialize();
  const seen = [];   // what arrived in each payment, for the test
  const seller = { price: String(amount), seen };
  const server = http.createServer(async (req, res) => {
    const reply = (code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
    try {
      const accepts = await x402.buildPaymentRequirements({ scheme: 'exact', network, payTo, price: { amount: seller.price, asset }, maxTimeoutSeconds: 60 });
      const header = req.headers['payment-signature'];
      if (!header) {
        const required = { x402Version: 2, resource: { url: `http://127.0.0.1:${port}${req.url}` }, accepts };
        return reply(402, required, { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(required) });
      }
      const payment = decodePaymentSignatureHeader(header);
      seen.push(payment);
      const match = x402.findMatchingRequirements(accepts, payment);
      if (!match) return reply(402, { error: 'no matching requirements' });
      const checked = await x402.verifyPayment(payment, match);
      if (!checked.isValid) return reply(402, { error: checked.invalidReason });
      const done = await x402.settlePayment(payment, match);
      if (!done.success) return reply(402, { error: done.errorReason });
      reply(200, { forecast: 'ordinary paid data' }, { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(done) });
    } catch (e) { reply(402, { error: e.message }); }
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  return Object.assign(seller, { url: `http://127.0.0.1:${port}/forecast`, stop: () => server.close() });
}
