// Deploy, owner calls and seller quotes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as S from '@stellar/stellar-sdk';
import { RPC, XLM, PRICE, ROOT, st, save, kp, reqHash, sha, WASM } from './context.mjs';
import { quoteHash, bytes, addr, i128 } from './lib.mjs';
const { Keypair, Operation, TransactionBuilder, Networks, Address, hash } = S;

export let progress = 0;
export const resetProgress = () => { progress = 0; };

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
export const call = (source, contract, fn, ...args) => submit(source, Operation.invokeContractFunction({ contract, function: fn, args }));

export async function setup() {
  if (st.ready) return;
  progress = 5;
  st.keys ??= Object.fromEntries(['owner', 'facilitator', 'agent', 'seller', 'merchant', 'attacker'].map(n => [n, Keypair.random().secret()]));
  save();
  for (const [i, n] of ['owner', 'facilitator', 'merchant', 'attacker'].entries()) {
    const r = await fetch(`https://friendbot.stellar.org?addr=${kp(n).publicKey()}`);
    if (!r.ok && r.status !== 400) throw new Error(`friendbot ${r.status}`);   // 400: already funded
    progress = 15 + i * 10;
  }
  const owner = kp('owner'), wasm = fs.readFileSync(path.join(ROOT, 'quotelock.wasm'));
  await submit(owner, Operation.uploadContractWasm({ wasm }));
  progress = 60;
  const made = await submit(owner, Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: hash(wasm), salt: crypto.randomBytes(32),
    constructorArgs: [addr(owner.publicKey()), bytes(kp('agent').rawPublicKey()), addr(XLM), i128(PRICE * 20n)] }));
  st.contract = Address.fromScVal(made.value).toString(); st.deployTx = made.hash;
  progress = 75;
  await call(owner, XLM, 'transfer', addr(owner.publicKey()), addr(st.contract), i128(PRICE * 200n));
  progress = 88;
  await call(owner, st.contract, 'set_seller', bytes(kp('seller').rawPublicKey()), addr(kp('merchant').publicKey()), i128(PRICE * 2n));
  st.wasm = WASM; st.ready = true; st.revoked = false; progress = 100;
  st.log.unshift({ kind: 'deploy', ok: true, hash: made.hash }); save();
}

export async function makeQuote(path, signer = kp('seller'), payTo = kp('merchant').publicKey(), amount = PRICE, data = '', buyer = st.contract) {
  const { sequence } = await RPC.getLatestLedger();
  const quote = { buyer, response: sha(data), seller: Buffer.from(signer.rawPublicKey()).toString('hex'), payTo, token: XLM, amount: String(amount),
    request: reqHash(path), expires: sequence + 40, id: crypto.randomBytes(32).toString('hex') };
  return { quote, sellerSig: Buffer.from(signer.sign(quoteHash(quote))).toString('base64') };
}

