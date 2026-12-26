// QuoteLock demo: seller API (HTTP 402), built-in facilitator, agent and owner actions. Testnet only.
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import * as S from '@stellar/stellar-sdk';
import { signTransfer, quoteHash, bytes, addr, i128 } from './lib.mjs';
import { x402Client, x402HTTPClient } from '@x402/core/client';
import { x402Facilitator } from '@x402/core/facilitator';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { encodePaymentRequiredHeader, decodePaymentSignatureHeader, encodePaymentResponseHeader } from '@x402/core/http';
import { ExactStellarScheme } from '@x402/stellar/exact/facilitator';
import { createEd25519Signer } from '@x402/stellar';
const { Keypair, Operation, TransactionBuilder, Networks, Asset, Address, hash, rpc, xdr } = S;

const PORT = Number(process.env.PORT || 4021), BASE = `http://127.0.0.1:${PORT}`;
const RPC = new rpc.Server('https://soroban-testnet.stellar.org');
const XLM = Asset.native().contractId(Networks.TESTNET);
const NETWORK = 'stellar:testnet';
const NULL_ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const PRICE = 10_000_000n;                       // 1 XLM per call
const file = n => new URL(n, import.meta.url);
const reqHash = path => Buffer.from(hash(Buffer.from(`GET ${path}`))).toString('hex');
let st = fs.existsSync(file('.state.json')) ? JSON.parse(fs.readFileSync(file('.state.json'))) : { log: [] };
const save = () => {
  fs.writeFileSync(file('.state.json'), JSON.stringify(st, null, 2));
  fs.writeFileSync(file('evidence.json'), JSON.stringify({ network: 'testnet', contract: st.contract, log: st.log }, null, 2));
};
const kp = n => Keypair.fromSecret(st.keys[n]);
let progress = 0, busy = false;

async function submit(source, op, prepared) {
  let tx = prepared;
  if (!tx) {
    const account = await RPC.getAccount(source.publicKey());
    tx = await RPC.prepareTransaction(new TransactionBuilder(account, { fee: '1000', networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(60).build());
  }
  tx.sign(source);
  const sent = await RPC.sendTransaction(tx);
  if (sent.status !== 'PENDING') throw new Error(`send ${sent.status}`);
  const res = await RPC.pollTransaction(sent.hash, { attempts: 30 });
  if (res.status !== 'SUCCESS') throw new Error(`transaction ${res.status}: ${sent.hash}`);
  return { hash: sent.hash, value: res.returnValue };
}
const call = (source, contract, fn, ...args) => submit(source, Operation.invokeContractFunction({ contract, function: fn, args }));

async function setup() {
  if (st.ready) return;
  progress = 5;
  st.keys ??= Object.fromEntries(['owner', 'facilitator', 'agent', 'seller', 'merchant', 'attacker'].map(n => [n, Keypair.random().secret()]));
  save();
  for (const [i, n] of ['owner', 'facilitator', 'merchant', 'attacker'].entries()) {
    const r = await fetch(`https://friendbot.stellar.org?addr=${kp(n).publicKey()}`);
    if (!r.ok && r.status !== 400) throw new Error(`friendbot ${r.status}`);   // 400: already funded
    progress = 15 + i * 10;
  }
  const owner = kp('owner'), wasm = fs.readFileSync(file('quotelock.wasm'));
  await submit(owner, Operation.uploadContractWasm({ wasm }));
  progress = 60;
  const made = await submit(owner, Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: hash(wasm), salt: crypto.randomBytes(32),
    constructorArgs: [addr(owner.publicKey()), bytes(kp('agent').rawPublicKey()), addr(XLM), i128(PRICE * 20n)] }));
  st.contract = Address.fromScVal(made.value).toString(); st.deployTx = made.hash;
  progress = 75;
  await call(owner, XLM, 'transfer', addr(owner.publicKey()), addr(st.contract), i128(PRICE * 200n));
  progress = 88;
  await call(owner, st.contract, 'set_seller', bytes(kp('seller').rawPublicKey()), addr(kp('merchant').publicKey()), i128(PRICE * 2n));
  st.ready = true; st.revoked = false; progress = 100;
  st.log.unshift({ kind: 'deploy', ok: true, hash: made.hash }); save();
}

async function makeQuote(path, signer = kp('seller'), payTo = kp('merchant').publicKey(), amount = PRICE) {
  const { sequence } = await RPC.getLatestLedger();
  const quote = { seller: Buffer.from(signer.rawPublicKey()).toString('hex'), payTo, token: XLM, amount: String(amount),
    request: reqHash(path), expires: sequence + 40, id: crypto.randomBytes(32).toString('hex') };
  return { quote, sellerSig: Buffer.from(signer.sign(quoteHash(quote))).toString('base64') };
}

/** x402 v2 "exact" requirements. The signed quote travels in `extra`, which other clients ignore. */
const requirements = (payTo, amount, extra = {}) => ({ scheme: 'exact', network: NETWORK, asset: XLM, amount: String(amount),
  payTo, maxTimeoutSeconds: 60, extra: { areFeesSponsored: true, ...extra } });

/** Official x402 Stellar facilitator, in process. Set FACILITATOR_URL to use a hosted one instead. */
function facilitator() {
  if (process.env.FACILITATOR_URL) return new HTTPFacilitatorClient({ url: process.env.FACILITATOR_URL });
  const scheme = new ExactStellarScheme([createEd25519Signer(st.keys.facilitator, NETWORK)],
    { maxTransactionFeeStroops: 1_000_000 });   // smart-account auth costs more than the 50,000 default
  return new x402Facilitator().register(NETWORK, scheme);
}

/** Ask the network why a payment was refused, to show the contract's error code. */
async function reason(payload, fallback) {
  const sim = await RPC.simulateTransaction(TransactionBuilder.fromXDR(payload.payload.transaction, Networks.TESTNET));
  const error = rpc.Api.isSimulationError(sim) ? sim.error : fallback;
  return Object.assign(new Error(error.slice(0, 400)), { code: Number(/Error\(Contract, #(\d+)\)/.exec(error)?.[1]) || 0 });
}

async function settle(payload, required) {
  const f = facilitator();
  const checked = await f.verify(payload, required);
  if (!checked.isValid) throw await reason(payload, checked.invalidReason);
  const done = await f.settle(payload, required);
  if (!done.success) throw new Error(done.errorReason);
  return done;
}

/** x402 client scheme for a QuoteLock smart account: standard payload, custom account signature. */
const quoteLockScheme = {
  scheme: 'exact',
  async createPaymentPayload(x402Version, r) {
    const { quote, sellerSig } = r.extra;
    const { sequence } = await RPC.getLatestLedger();
    const entry = signTransfer({ account: st.contract, token: r.asset, to: r.payTo, amount: r.amount,
      quote, sellerSig, agent: kp('agent'), expiration: sequence + 10 });
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({
      contractAddress: new Address(r.asset).toScAddress(), functionName: 'transfer',
      args: [addr(st.contract), addr(r.payTo), i128(r.amount)] }));
    const tx = new TransactionBuilder(new S.Account(NULL_ACCOUNT, '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.invokeHostFunction({ func, auth: [entry] })).setTimeout(r.maxTimeoutSeconds).build();
    return { x402Version, payload: { transaction: tx.toXDR() } };
  },
};
// The client may spend only XLM, and at most twice the listed price per call.
const agentClient = () => new x402HTTPClient(x402Client.fromConfig({
  schemes: [{ network: NETWORK, client: quoteLockScheme }],
  spendControls: { allowedAssets: [{ network: NETWORK, asset: XLM, maxAmountPerPayment: String(PRICE * 2n) }] },
}));

/** The agent: ask, receive 402, check the quote, sign, ask again with PAYMENT-SIGNATURE. */
async function buy(path) {
  const http402 = agentClient();
  const first = await fetch(BASE + path);
  if (first.status !== 402) throw new Error('expected 402');
  const required = http402.getPaymentRequiredResponse(n => first.headers.get(n), await first.json());
  if (required.accepts[0].extra.quote.request !== reqHash(path)) throw new Error('quote is for another request');
  const payload = await http402.createPaymentPayload(required);
  const paid = await fetch(BASE + path, { headers: http402.encodePaymentSignatureHeader(payload) });
  const body = await paid.json();
  if (!paid.ok) throw Object.assign(new Error(body.error), { code: body.code });
  return body;
}

async function seller(req, res, path) {
  const header = req.headers['payment-signature'];
  const merchant = kp('merchant').publicKey();
  if (!header) {
    const required = { x402Version: 2, resource: { url: BASE + path },
      accepts: [requirements(merchant, PRICE, await makeQuote(path))] };
    return send(res, 402, required, 'application/json', { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(required) });
  }
  try {
    const payload = decodePaymentSignatureHeader(header);
    const { quote, sellerSig } = payload.accepted.extra;
    if (!kp('seller').verify(quoteHash(quote), Buffer.from(sellerSig, 'base64')) || quote.request !== reqHash(path))
      return send(res, 402, { error: 'not our quote for this request' });
    // Price and recipient come from the seller, never from the payer.
    const done = await settle(payload, requirements(merchant, PRICE));
    send(res, 200, { txHash: done.transaction, data: { symbol: 'XLM', insight: 'sample paid data', at: new Date().toISOString() } },
      'application/json', { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(done) });
  } catch (e) { send(res, 402, { error: e.message, code: e.code }); }
}

/** A hostile 402: the agent is talked into paying `payTo` using the given quote. */
async function attack(payTo, amount, offer) {
  const required = requirements(payTo, amount, offer);
  const body = await quoteLockScheme.createPaymentPayload(2, required);
  return (await settle({ ...body, accepted: required }, required)).transaction;
}

async function run(kind) {
  if (!st.ready) throw new Error('not set up');
  if (kind === 'revoke' || kind === 'restore') {
    const off = kind === 'revoke';
    const r = await call(kp('owner'), st.contract, off ? 'revoke' : 'set_agent', ...(off ? [] : [bytes(kp('agent').rawPublicKey())]));
    st.revoked = off; return { ok: true, hash: r.hash };
  }
  if (kind === 'pay') {
    const path = `/api/data?n=${crypto.randomBytes(4).toString('hex')}`;
    const out = await buy(path); st.lastPath = path; return { ok: true, hash: out.txHash };
  }
  if (kind === 'retry') { if (!st.lastPath) return { ok: false, note: 'payFirst' }; const out = await buy(st.lastPath); return { ok: true, hash: out.txHash }; }
  const thief = kp('attacker').publicKey();
  if (kind === 'tamper') return { ok: true, hash: await attack(thief, PRICE * 50n, await makeQuote('/api/data?x')) };   // injected "send 50 XLM here"
  if (kind === 'fake') return { ok: true, hash: await attack(thief, PRICE, await makeQuote('/api/data?y', kp('attacker'), thief)) };
  throw new Error('unknown action');
}

const send = (res, code, body, type = 'application/json', headers = {}) => {
  res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', ...headers });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
async function state() {
  let balance = null;
  if (st.ready) try { balance = Number((await RPC.getAssetBalance(st.contract, Asset.native(), Networks.TESTNET)).balanceEntry.amount) / 1e7; } catch {}
  return { ready: !!st.ready, revoked: !!st.revoked, contract: st.contract, balance, progress, log: st.log };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  if (req.headers.host !== `127.0.0.1:${PORT}`) return send(res, 403, { error: 'local only' });
  try {
    if (url.pathname === '/') return send(res, 200, fs.readFileSync(file('public/index.html')), 'text/html');
    if (url.pathname === '/api/data') return await seller(req, res, url.pathname + url.search);
    if (url.pathname === '/api/state') return send(res, 200, await state());
    if (req.method !== 'POST' || req.headers['x-quotelock'] !== '1') return send(res, 404, { error: 'not found' });
    if (busy) return send(res, 409, { error: 'busy' });
    busy = true;
    try {
      const kind = url.pathname.slice('/api/do/'.length);
      if (kind === 'setup') await setup();
      else if (kind === 'reset') { st = { log: [] }; progress = 0; save(); }
      else {
        let entry;
        try { entry = { kind, ...await run(kind) }; }
        catch (e) { entry = { kind, ok: false, code: e.code, note: e.message.split('\n')[0].slice(0, 160) }; }
        st.log.unshift({ ...entry, at: new Date().toISOString() }); save();
      }
      send(res, 200, await state());
    } finally { busy = false; }
  } catch (e) { console.error(e); send(res, 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`\n  QuoteLock is running: ${BASE}\n  Keep this window open. Ctrl+C to stop.\n`);
  if (!process.env.NO_OPEN) exec(process.platform === 'win32' ? `start "" "${BASE}"` : process.platform === 'darwin' ? `open ${BASE}` : `xdg-open ${BASE}`);
});
