import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '@stellar/stellar-sdk';
import { createGuard } from '../src/guard.mjs';
import { quoteHash } from '../src/lib.mjs';
import { reqHash } from '../src/quote.mjs';

const contract = n => S.StrKey.encodeContract(Buffer.alloc(32, n));
const signer = S.Keypair.random(), payTo = S.Keypair.random().publicKey(), url = 'https://vendor.example/data';
const good = { scheme: 'exact', network: 'stellar:testnet', asset: contract(4), payTo, amount: '100' };
const guard = createGuard({ signer, payTo, prices: { [`GET ${url}`]: '100' }, network: good.network, asset: good.asset, latestLedger: async () => 1000 });
const ask = (change = {}, req = {}) => guard({ url, buyer: contract(3), ...req, requirements: { ...good, ...change } });

test('the guard signs the listed price for this request', async () => {
  const { quote, sellerSig } = await ask();
  assert.deepEqual([quote.amount, quote.payTo, quote.expires, quote.request], ['100', payTo, 1040, reqHash(url)]);
  assert.ok(signer.verify(quoteHash(quote), Buffer.from(sellerSig, 'base64')));
});
test('the guard refuses anything that differs from the price list', async () => {
  for (const change of [{ amount: '101' }, { amount: '99' }, { payTo: S.Keypair.random().publicKey() }, { asset: contract(5) }, { network: 'stellar:pubnet' }, { scheme: 'upto' }])
    await assert.rejects(ask(change), /price guard/, JSON.stringify(change));
  await assert.rejects(ask({}, { url: url + '?x' }), /not on the price list/);
  await assert.rejects(ask({}, { method: 'POST' }), /not on the price list/);
});
