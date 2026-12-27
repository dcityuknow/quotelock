// A paid weather API (sample numbers) in a few lines.
// Run: SELLER_SECRET=S... PAY_TO=G... node examples/weather-api.mjs
// The buyer's owner must first call set_seller(<your public key>, PAY_TO, price cap, daily budget).
import http from 'node:http';
import * as S from '@stellar/stellar-sdk';
import { createPaywall } from '../src/paywall.mjs';
import { createFacilitator } from '../src/facilitator.mjs';

const { SELLER_SECRET, PAY_TO, FACILITATOR_URL, FACILITATOR_API_KEY, FACILITATOR_SECRET, PORT = 4030 } = process.env;
if (!SELLER_SECRET || !PAY_TO) throw new Error('set SELLER_SECRET and PAY_TO');
const network = 'stellar:testnet', rpc = new S.rpc.Server('https://soroban-testnet.stellar.org');
const facilitator = createFacilitator({ url: FACILITATOR_URL, apiKey: FACILITATOR_API_KEY, secret: FACILITATOR_SECRET, network });

const paywall = createPaywall({
  signer: S.Keypair.fromSecret(SELLER_SECRET), payTo: PAY_TO, price: 10_000_000n,   // 1 XLM
  network, asset: S.Asset.native().contractId(S.Networks.TESTNET), baseUrl: `http://127.0.0.1:${PORT}`,
  latestLedger: async () => (await rpc.getLatestLedger()).sequence,
  async settle(payload, required) {
    const checked = await facilitator.verify(payload, required);
    if (!checked.isValid) throw new Error(checked.invalidReason);
    const done = await facilitator.settle(payload, required);
    if (!done.success) throw new Error(done.errorReason);
    return done;
  },
});
http.createServer((req, res) => paywall(req, res, () => JSON.stringify({ city: 'Bangkok', sample: true, celsius: 31 })))
  .listen(Number(PORT), '127.0.0.1', () => console.log(`Weather API on http://127.0.0.1:${PORT}`));
