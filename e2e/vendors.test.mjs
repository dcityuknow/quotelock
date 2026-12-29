// The owner approves an ordinary x402 seller; the agent buys from it. On the committed wasm.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startFakeTestnet } from './fake-testnet.mjs';
import { startPlainSeller } from '../examples/plain-seller.mjs';

process.env.STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-vendors-'));

test('an approved seller is paid once, a raised price is refused, a removed seller is not payable', async t => {
  const chain = await startFakeTestnet();
  t.after(() => chain.stop());
  const context = await import('../src/context.mjs');
  const { setup } = await import('../src/chain.mjs');
  const { addVendor, removeVendor, listVendors, findVendor, buyVendor } = await import('../src/vendors.mjs');
  await setup();
  const { st, kp, token } = context, payTo = kp('merchant').publicKey();
  const seller = await startPlainSeller({ port: 4057, payTo, amount: token().price, asset: token().id, facilitatorSecret: st.keys.facilitator });
  t.after(() => seller.stop());

  await addVendor({ url: seller.url, payTo, price: '1', daily: '3' });
  assert.equal((await listVendors())[0].guard, undefined);   // the key is never listed
  const vendor = await findVendor(seller.url, 'GET');
  assert.equal(await findVendor(seller.url + '?x', 'GET'), undefined);
  assert.match((await buyVendor(vendor)).data, /ordinary paid data/);
  await assert.rejects(buyVendor(vendor), /refused the payment/);   // the same request again

  seller.price = String(token().price * 2n);
  await assert.rejects(buyVendor(vendor), /above this client's limit/);

  seller.price = String(token().price);
  chain.skip(61);   // past the repeat window
  await removeVendor(seller.url);
  await assert.rejects(buyVendor(vendor), /refused the payment/);
});

test('with the guard in its own service, the agent side holds only the agent key', async t => {
  const chain = await startFakeTestnet();
  t.after(() => chain.stop());
  const context = await import('../src/context.mjs');
  const { setup } = await import('../src/chain.mjs');
  const { addVendor, findVendor, listVendors, buyVendor, agentState } = await import('../src/vendors.mjs');
  const { startGuard } = await import('../src/guard-service.mjs');
  context.reset();
  await setup();
  const { st, kp, token } = context, payTo = kp('merchant').publicKey();
  const seller = await startPlainSeller({ port: 4056, payTo, amount: token().price, asset: token().id, facilitatorSecret: st.keys.facilitator });
  t.after(() => seller.stop());
  await addVendor({ url: seller.url, payTo, price: '1', daily: '3' });
  const service = await startGuard({ dir: process.env.STATE_DIR, port: 4061 });
  t.after(() => { service.close(); delete process.env.QUOTELOCK_GUARD_URL; });
  process.env.QUOTELOCK_GUARD_URL = 'http://127.0.0.1:4061';

  Object.assign(st, agentState(st));
  assert.deepEqual(Object.keys(st.keys), ['agent']);
  assert.equal((await listVendors())[0].guard, undefined);
  const vendor = await findVendor(seller.url, 'GET');
  assert.equal(vendor.guard, undefined);
  assert.match((await buyVendor(vendor)).data, /ordinary paid data/);

  seller.price = String(token().price * 2n);
  await assert.rejects(buyVendor({ ...vendor, price: seller.price }), /approved price/);   // a tampered agent asks for more
  seller.price = String(token().price);
  await assert.rejects(buyVendor({ ...vendor, url: seller.url + '?x' }), /not on the price list/);
});
