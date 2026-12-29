// A QuoteLock account paying an ordinary x402 seller through the owner's price guard, on the committed wasm.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import { startFakeTestnet } from './fake-testnet.mjs';
import { startPlainSeller } from '../examples/plain-seller.mjs';

process.env.STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-plain-'));

let chain, vendor, st, RPC, token, guardKey, guard, client, latestLedger, lib;
const thief = S.Keypair.random().publicKey();

before(async () => {
  chain = await startFakeTestnet();
  const context = await import('../src/context.mjs');
  const { setup, call } = await import('../src/chain.mjs');
  const { createGuard } = await import('../src/guard.mjs');
  const { createSigner, unsignedTx } = await import('../src/signer.mjs');
  lib = { ...await import('../src/lib.mjs'), unsignedTx };
  ({ RPC } = context);
  await setup();
  ({ st } = context);
  token = context.token();
  const merchant = context.kp('merchant').publicKey();
  vendor = await startPlainSeller({ port: 4058, payTo: merchant, amount: token.price, asset: token.id, facilitatorSecret: st.keys.facilitator });
  guardKey = S.Keypair.random();   // the owner's, never given to the agent
  await call(context.kp('owner'), st.contract, 'set_seller', lib.bytes(guardKey.rawPublicKey()), lib.addr(merchant), lib.i128(token.price), lib.i128(token.price * 5n));
  latestLedger = async () => (await RPC.getLatestLedger()).sequence;
  guard = createGuard({ signer: guardKey, payTo: merchant, prices: { [`GET ${vendor.url}`]: token.price }, network: 'stellar:testnet', asset: token.id, latestLedger });
  client = createSigner({ account: st.contract, agent: context.kp('agent'), network: 'stellar:testnet', asset: token.id, maxAmount: token.price * 2n, latestLedger });
});
after(() => { vendor?.stop(); chain?.stop(); });

const held = async () => BigInt((await RPC.getAssetBalance(st.contract, token.asset)).balanceEntry.amount);

/** The agent holds a genuine guard quote and tries to move something else with it. Returns the contract's rule. */
async function misuse(to, amount, offer) {
  const agent = S.Keypair.fromSecret(st.keys.agent);
  const entry = lib.signTransfer({ account: st.contract, token: token.id, to, amount, ...offer, agent, expiration: await latestLedger() + 10 });
  const tx = lib.unsignedTx(token.id, 'transfer', [lib.addr(st.contract), lib.addr(to), lib.i128(amount)], entry);
  const sim = await RPC.simulateTransaction(S.TransactionBuilder.fromXDR(tx, S.Networks.TESTNET));
  return Number(/#(\d+)/.exec(sim.error ?? '')?.[1] ?? 0);
}
const approve = () => guard({ url: vendor.url, buyer: st.contract, requirements: { scheme: 'exact', network: 'stellar:testnet', asset: token.id, payTo: S.Keypair.fromSecret(st.keys.merchant).publicKey(), amount: String(token.price) } });

test('an ordinary x402 seller is paid, and receives a standard payment', async () => {
  const before = await held();
  const out = await client.payPlain(vendor.url, guard);
  assert.match(out.data, /ordinary paid data/);
  assert.equal(out.txHash.length, 64);
  assert.equal(before - await held(), token.price);
  assert.equal(vendor.seen[0].accepted.extra.sellerSig, undefined);
});
test('the same request again is refused by the contract and moves nothing', async () => {
  const before = await held();
  await assert.rejects(client.payPlain(vendor.url, guard), /refused the payment/);
  assert.equal(await misuse(S.Keypair.fromSecret(st.keys.merchant).publicKey(), token.price, await approve()), 6);
  assert.equal(await held(), before);
});
test('the guard does not sign a raised price or an unlisted request', async () => {
  vendor.price = String(token.price * 2n);
  await assert.rejects(client.payPlain(vendor.url, guard), /approved price/);
  vendor.price = String(token.price);
  await assert.rejects(client.payPlain(vendor.url + '?other', guard), /not on the price list/);
});
test('a genuine guard quote cannot pay another amount or recipient', async () => {
  const offer = await approve();
  assert.equal(await misuse(S.Keypair.fromSecret(st.keys.merchant).publicKey(), token.price * 3n, offer), 3);
  assert.equal(await misuse(thief, token.price, offer), 3);
});
test('an agent cannot act as its own guard', async () => {
  const self = S.Keypair.fromSecret(st.keys.agent);
  const { signQuote } = await import('../src/quote.mjs');
  const offer = signQuote({ signer: self, buyer: st.contract, payTo: thief, amount: token.price, token: token.id, path: '/x', expires: await latestLedger() + 40 });
  assert.equal(await misuse(thief, token.price, offer), 2);
});
