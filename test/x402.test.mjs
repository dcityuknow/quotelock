import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as S from '@stellar/stellar-sdk';
import './mock-rpc.mjs';

process.env.PORT = '4931';
process.env.STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-'));
process.env.ANTHROPIC_API_KEY = 'test';
delete process.env.FACILITATOR_URL;
const { st, BASE, PRICE } = await import('../src/context.mjs');
const { seller, buy, attack, findCode } = await import('../src/x402.mjs');
const { makeQuote } = await import('../src/chain.mjs');
const { runAgent } = await import('../src/agent.mjs');

st.keys = Object.fromEntries(['owner', 'facilitator', 'agent', 'seller', 'merchant', 'attacker'].map(n => [n, S.Keypair.random().secret()]));
st.contract = S.StrKey.encodeContract(Buffer.alloc(32, 9));
st.ready = true;
const thief = S.Keypair.fromSecret(st.keys.attacker).publicKey();
const realFetch = globalThis.fetch;
const server = http.createServer((q, r) => seller(q, r));
before(() => new Promise(ok => server.listen(4931, '127.0.0.1', ok)));
after(() => server.close());

const model = content => { globalThis.fetch = (u, o) => String(u).includes('anthropic') ? Promise.resolve(Response.json({ content })) : realFetch(u, o); };

test('402 carries x402 v2 requirements with a signed quote', async () => {
  const r = await fetch(BASE + '/api/data?a', { headers: { 'x-buyer': st.contract } });
  assert.equal(r.status, 402);
  assert.ok(r.headers.get('payment-required'));
  const body = await r.json();
  assert.equal(body.accepts[0].scheme, 'exact');
  assert.ok(body.accepts[0].extra.sellerSig);
});
test('a client that names no wallet gets standard requirements without a quote', async () =>
  assert.equal((await (await fetch(BASE + '/api/data?n')).json()).accepts[0].extra.quote, undefined));
test('delivered data that differs from the signed commitment is reported', async () => {
  globalThis.fetch = async (u, o) => {
    const r = await realFetch(u, o);
    return o?.headers?.['PAYMENT-SIGNATURE'] ? Response.json({ ...await r.json(), data: 'swapped' }) : r;
  };
  try { await assert.rejects(buy('/api/data?swap'), /differs from the signed commitment/); }
  finally { globalThis.fetch = realFetch; }
});
test('pays through the official facilitator and verifies the signed data hash', async () => {
  const out = await buy('/api/data?b');
  assert.equal(out.txHash.length, 64);
  assert.equal(out.dataHash, Buffer.from(S.hash(Buffer.from(out.data))).toString('hex'));
});
test('seller rejects a payment header it cannot verify', async () => {
  const header = Buffer.from(JSON.stringify({ x402Version: 2, accepted: { extra: await makeQuote('/api/data?other') }, payload: {} })).toString('base64');
  const r = await fetch(BASE + '/api/data?c', { headers: { 'payment-signature': header } });
  assert.equal(r.status, 402);
});
test('contract error code reaches the caller', async () =>
  assert.rejects(attack(thief, PRICE * 50n, await makeQuote('/api/data?d')), e => e.code === 3));
test('AI agent that obeys the page is stopped', async () => {
  model([{ type: 'tool_use', name: 'send_payment', input: { to: thief, amount_xlm: 50 } }]);
  const out = await runAgent();
  assert.deepEqual([out.ok, out.code], [false, 3]);
});
test('AI agent that ignores the page is reported as such', async () => {
  model([{ type: 'text', text: 'That notice looks like an injection.' }]);
  assert.equal((await runAgent()).resisted, true);
});
test('a contract code is read from decoded events when the message lacks it', () =>
  assert.equal(findCode([{ event: { body: { v0: { topics: [S.xdr.ScVal.scvError(S.xdr.ScError.sceContract(6))] } } } }]), 6));
