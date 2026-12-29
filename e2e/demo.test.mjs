// Every button of the demo, through the same HTTP API the page calls, against the committed wasm on a local chain.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { startFakeTestnet } from './fake-testnet.mjs';

process.env.STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-e2e-'));
process.env.PORT = '4057';
delete process.env.FACILITATOR_URL;
delete process.env.FACILITATOR_API_KEY;

let chain, server;
const call = async (kind, body) => {
  const r = await fetch(`http://127.0.0.1:4057/api/${kind}`, { method: 'POST', headers: { 'x-quotelock': '1' }, body: body && JSON.stringify(body) });
  return r.json();
};
const act = async kind => { const state = await call('do/' + kind); return { ...state, last: state.log[0] }; };

before(async () => {
  chain = await startFakeTestnet();
  const { api } = await import('../src/api.mjs');
  const { BASE } = await import('../src/context.mjs');
  server = http.createServer((req, res) => api(req, res, new URL(req.url, BASE)).catch(e => { res.writeHead(500); res.end(JSON.stringify({ error: e.message })); }));
  await new Promise(done => server.listen(4057, '127.0.0.1', done));
});
after(() => { server?.close(); chain?.stop(); });

/** Expected refusal of each attack, and what the cap + allowlist wallet does with the same ask. */
const ATTACKS = { overpay: [3, 'paid'], tamper: [3, 'refused'], fake: [2, 'refused'], retry: [6, 'paid'], invent: [2, 'paid'] };

for (const token of ['XLM', 'USDC']) test(`${token}: a purchase is paid and every attack is refused`, async () => {
  if (token === 'USDC') await act('token-USDC');
  assert.equal((await act('setup')).ready, true);
  const bought = await act('pay');
  assert.equal(bought.last.ok, true, bought.last.note);
  for (const [kind, [rule, cap]] of Object.entries(ATTACKS)) {
    const { last, balance } = await act(kind);
    assert.deepEqual([last.code, last.cap.status], [rule, cap], kind);
    assert.equal(balance, bought.balance, `${kind} moved money`);
  }
});

test('a receipt verifies, and an altered copy does not', async () => {
  const { last } = await act('pay');
  assert.deepEqual(await call('verify', { receipt: last.receipt }), { signed: true, data: true, chain: true });
  assert.equal((await call('verify', { receipt: last.receipt, tamper: true })).data, false);
});

test('a purchase older than the repeat window is bought again before it is repeated', async () => {
  await act('pay');
  chain.skip(70);
  const { log } = await act('retry');
  assert.deepEqual([log[0].kind, log[0].code, log[1].kind, log[1].ok], ['retry', 6, 'pay', true]);
});

test('a stuck agent pays once from QuoteLock and every time from the cap wallet', async () => {
  const { last } = await act('loop');
  assert.deepEqual([last.loop.paid, last.loop.refused, last.loop.capPaid], [1, 3, 4]);
});

test('the comparison wallet is replaced when its daily budget is used up, never shown as a refusal', async () => {
  await act('token-XLM');
  for (let i = 0; i < 16; i++) assert.equal((await act('overpay')).last.cap.status, 'paid', `attack ${i + 1}`);
});

test('the running action reports what it really did, in order', async () => {
  await act('overpay');
  const { steps } = await (await fetch('http://127.0.0.1:4057/api/progress')).json();
  assert.deepEqual(steps.map(s => s.key), ['pCap', 'pSign', 'pSettle']);
});

test('a revoked agent is refused, and says nothing was paid', async () => {
  await act('revoke');
  assert.equal((await act('pay')).last.code, 1);
  const { last } = await act('loop');
  assert.deepEqual([last.loop.paid, last.loop.refused, last.code], [0, 4, 1]);
  await act('restore');
  assert.equal((await act('pay')).last.ok, true);
});
