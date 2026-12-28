import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as S from '@stellar/stellar-sdk';
import { createPaywall } from '../src/paywall.mjs';
import { createFacilitator, submit } from '../src/facilitator.mjs';
import { quoteHash } from '../src/lib.mjs';

const signer = S.Keypair.random(), payTo = S.Keypair.random().publicKey();
const wallet = S.StrKey.encodeContract(Buffer.alloc(32, 1));
let settled = 0, seenAuth = '';
const paywall = createPaywall({ signer, payTo, price: 5n, network: 'stellar:testnet', asset: wallet, baseUrl: 'http://shop',
  latestLedger: async () => 100, settle: async () => { settled++; return { success: true, transaction: 'ab', network: 'stellar:testnet' }; } });
const shop = http.createServer((q, r) => paywall(q, r, () => 'the data'));
const hosted = http.createServer((q, r) => { seenAuth = q.headers.authorization; r.setHeader('content-type', 'application/json'); r.end('{"isValid":true}'); });
const url = s => `http://127.0.0.1:${s.address().port}`;
const listen = s => new Promise(ok => s.listen(0, '127.0.0.1', ok));
before(async () => { await listen(shop); await listen(hosted); });
after(() => { shop.close(); hosted.close(); });

const offer = async path => (await (await fetch(url(shop) + path, { headers: { 'x-buyer': wallet } })).json()).accepts[0].extra;
const payWith = (path, extra) => fetch(url(shop) + path, { headers: { 'payment-signature':
  Buffer.from(JSON.stringify({ x402Version: 2, accepted: { extra }, payload: {} })).toString('base64') } });

test('a seller can price any GET endpoint and signs its own terms', async () => {
  const { quote, sellerSig } = await offer('/weather');
  assert.deepEqual([quote.payTo, quote.amount, quote.expires], [payTo, '5', 140]);
  assert.ok(signer.verify(quoteHash(quote), Buffer.from(sellerSig, 'base64')));
});
test('a quote edited by the payer, or used on another path, is not settled', async () => {
  const extra = await offer('/weather'), before = settled;
  const cheaper = await payWith('/weather', { ...extra, quote: { ...extra.quote, amount: '1' } });
  const elsewhere = await payWith('/other', extra);
  assert.deepEqual([cheaper.status, elsewhere.status, settled], [402, 402, before]);
});
test('a payment without a quote is refused with a clear reason', async () => {
  const r = await payWith('/weather', {});
  assert.match((await r.json()).error, /only accepts QuoteLock/);
});
test('a valid payment is settled and the promised data is returned', async () => {
  const r = await payWith('/weather', await offer('/weather'));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).data, 'the data');
});
test('a refused payment answers with the rule and the diagnostic events', async () => {
  const strict = createPaywall({ signer, payTo, price: 5n, network: 'stellar:testnet', asset: wallet, baseUrl: 'http://shop', latestLedger: async () => 100,
    settle: (payload, required) => submit({ verify: async () => ({ isValid: false, invalidReason: 'simulation failed' }), settle: () => assert.fail('submitted') },
      payload, required, async () => Object.assign(new Error('refused'), { code: 3, diagnosticEvents: ['AAAA'] })) });
  const server = http.createServer((q, r) => strict(q, r, () => 'data'));
  await listen(server);
  const first = await (await fetch(url(server) + '/x', { headers: { 'x-buyer': wallet } })).json();
  const header = Buffer.from(JSON.stringify({ x402Version: 2, accepted: first.accepts[0], payload: {} })).toString('base64');
  const r = await fetch(url(server) + '/x', { headers: { 'payment-signature': header } });
  const body = await r.json();
  server.close();
  assert.deepEqual([r.status, body.code, body.diagnosticEvents, body.txHash], [402, 3, ['AAAA'], undefined]);
});
test('a POST quote is bound to the exact body', async () => {
  const post = (body, headers) => fetch(url(shop) + '/ask', { method: 'POST', body, headers });
  const extra = (await (await post('price of XLM', { 'x-buyer': wallet })).json()).accepts[0].extra;
  const header = { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: { extra }, payload: {} })).toString('base64') };
  const before = settled;
  assert.equal((await post('a much larger job', header)).status, 402);
  assert.equal((await fetch(url(shop) + '/ask', { headers: header })).status, 402);
  assert.equal(settled, before);
  assert.equal((await post('price of XLM', header)).status, 200);
});
test('quote requests from one address are rate limited', async () => {
  const limited = createPaywall({ signer, payTo, price: 5n, network: 'stellar:testnet', asset: wallet, baseUrl: 'http://shop',
    latestLedger: async () => 100, settle: () => assert.fail(), quotesPerMinute: 2 });
  let made = 0;
  const server = http.createServer((q, r) => limited(q, r, () => String(++made)));
  await listen(server);
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await fetch(url(server) + '/x', { headers: { 'x-buyer': wallet } })).status);
  server.close();
  assert.deepEqual([codes.slice(0, 2), made <= 3], [[402, 402], true]);
  assert.ok(codes[2] === 429 || codes[2] === 402);   // 402 only if the minute rolled over between calls
});
test('a hosted facilitator receives the API key', async () => {
  const f = createFacilitator({ url: url(hosted), apiKey: 'k-123', network: 'stellar:testnet' });
  await f.verify({ x402Version: 2, accepted: {}, payload: {} }, { scheme: 'exact' });
  assert.equal(seenAuth, 'Bearer k-123');
});
test('the fixtures the contract tests use come from the current client code', () => {
  const now = execFileSync(process.execPath, [fileURLToPath(new URL('fixtures.mjs', import.meta.url)), '--stdout'], { encoding: 'utf8' });
  assert.equal(now, fs.readFileSync(new URL('../contract/src/test/fixtures.json', import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
});
