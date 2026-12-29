// The demo API end to end against the offline RPC stand-in: token switch, setup, and the side-by-side answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import './mock-rpc.mjs';

process.env.STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-'));
delete process.env.FACILITATOR_URL;
delete process.env.FACILITATOR_API_KEY;
const made = () => S.Address.contract(Buffer.alloc(32, 7)).toScVal();
const P = S.rpc.Server.prototype, sent = [];
P.prepareTransaction = async tx => tx;
P.pollTransaction = async () => ({ status: 'SUCCESS', returnValue: made() });
P.sendTransaction = async tx => { sent.push(tx.operations[0].type); return { status: 'PENDING', hash: 'cd'.repeat(32) }; };
P.getAssetBalance = async () => ({ balanceEntry: { amount: '1000000000' } });
globalThis.fetch = async () => new Response('{}');   // friendbot

const { api } = await import('../src/api.mjs');
const call = async kind => {
  let body;
  await api({ method: 'POST', headers: { 'x-quotelock': '1' } }, { writeHead() {}, end: b => { body = JSON.parse(b); } }, new URL('http://x/api/do/' + kind));
  return body;
};

test('each token keeps its own account, and USDC asks for trustlines', async () => {
  let s = await call('setup');
  assert.deepEqual([s.token, s.price, s.ready], ['XLM', 1, true]);
  s = await call('token-USDC');
  assert.deepEqual([s.token, s.price, s.ready], ['USDC', 0.1, false]);
  sent.length = 0;
  s = await call('setup');
  assert.equal(s.ready, true);
  assert.equal(sent.filter(t => t === 'changeTrust').length, 3);
  assert.equal((await call('token-XLM')).ready, true);
});
test('an attack records what was signed, what was asked and the cap wallet answer', async () => {
  const [entry] = (await call('tamper')).log;
  assert.equal(entry.signed.to, 'seller');
  assert.equal(entry.asked.to, 'stranger');
  assert.equal(entry.token, 'XLM');
  assert.ok(['paid', 'refused', 'error'].includes(entry.cap.status), JSON.stringify(entry.cap));
  const [overpay] = (await call('overpay')).log;
  assert.deepEqual([overpay.signed.amount, overpay.asked.amount], [1, 1.5]);
});
test('an old purchase is bought again before it is repeated, so the repeat is a real repeat', async () => {
  await call('pay');
  const ledger = S.rpc.Server.prototype.getLatestLedger;
  try {
    P.getLatestLedger = async () => ({ sequence: 1100 });
    const log = (await call('retry')).log;
    assert.deepEqual(log.slice(0, 2).map(e => e.kind), ['retry', 'pay']);
  } finally { P.getLatestLedger = ledger; }
});
test('setup also prepares the comparison wallet', async () => {
  await call('reset');
  sent.length = 0;
  await call('setup');
  const setupCalls = sent.length;
  sent.length = 0;
  await call('overpay');
  assert.ok(setupCalls >= 7 && !sent.includes('uploadContractWasm'), sent.join());
});
test('the stuck agent sends the same request four times and each wallet is tallied', async () => {
  const [entry] = (await call('loop')).log;
  assert.equal(entry.kind, 'loop');
  assert.deepEqual([entry.loop.tries, entry.loop.price], [4, 1]);
});
