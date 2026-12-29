// Receipts: each of the three checks must fail on its own when what it covers is altered.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '@stellar/stellar-sdk';
import { verifyReceipt } from '../src/receipt.mjs';
import { signQuote } from '../src/quote.mjs';
import { signTransfer, addr, i128 } from '../src/lib.mjs';
import { unsignedTx } from '../src/signer.mjs';

const seller = S.Keypair.random(), agent = S.Keypair.random();
const id = n => S.StrKey.encodeContract(Buffer.alloc(32, n));
const data = '{"insight":"sample"}', path = '/api/data?n=1';
const offer = signQuote({ signer: seller, buyer: id(1), payTo: id(2), amount: 5n, token: id(3), path, data, expires: 100 });
const receipt = { method: 'GET', path, data, txHash: 'ab', ...offer };
/** An RPC whose transaction carries the account signature over `signed`. */
const chain = (signed = offer, status = 'SUCCESS') => ({ getTransaction: async () => {
  const entry = signTransfer({ account: id(1), token: id(3), to: id(2), amount: 5n, ...signed, agent, expiration: 100 });
  const xdr = unsignedTx(id(3), 'transfer', [addr(id(1)), addr(id(2)), i128(5n)], entry);
  return { status, envelopeXdr: S.xdr.TransactionEnvelope.fromXDR(xdr, 'base64') };
} });
const hex = Buffer.from(seller.rawPublicKey()).toString('hex');

test('a genuine receipt passes all three checks', async () => {
  assert.deepEqual(await verifyReceipt(receipt, { rpc: chain(), seller: hex }), { signed: true, data: true, chain: true });
});
test('altered data, request, amount or seller are each noticed', async () => {
  assert.equal((await verifyReceipt({ ...receipt, data: data + ' ' })).data, false);
  assert.equal((await verifyReceipt({ ...receipt, path: '/api/data?n=2' })).signed, false);
  assert.equal((await verifyReceipt({ ...receipt, quote: { ...offer.quote, amount: '6' } })).signed, false);
  assert.equal((await verifyReceipt(receipt, { seller: '00'.repeat(32) })).signed, false);
});
test('the chain check rejects another quote and admits what it cannot see', async () => {
  const other = signQuote({ signer: seller, buyer: id(1), payTo: id(2), amount: 5n, token: id(3), path, data, expires: 101 });
  assert.equal((await verifyReceipt(receipt, { rpc: chain(other) })).chain, false);
  assert.equal((await verifyReceipt(receipt, { rpc: chain(offer, 'FAILED') })).chain, false);
  assert.equal((await verifyReceipt(receipt, { rpc: { getTransaction: async () => ({ status: 'NOT_FOUND' }) } })).chain, null);
  assert.deepEqual(await verifyReceipt({}), { signed: false, data: false, chain: null });
});
