// Deploy, owner calls and seller quotes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as S from '@stellar/stellar-sdk';
import { RPC, XLM, PRICE, ROOT, st, save, kp, WASM } from './context.mjs';
import { bytes, addr, i128 } from './lib.mjs';
import { signQuote } from './quote.mjs';
const { Keypair, Operation, TransactionBuilder, Networks, Address, hash } = S;

export let progress = 0;
export const resetProgress = () => { progress = 0; };

async function submit(source, op, prepared) {
  let tx = prepared;
  if (!tx) {
    const account = await RPC.getAccount(source.publicKey());
    tx = await RPC.prepareTransaction(new TransactionBuilder(account, { fee: '1000', networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(source.signXdr ? 300 : 60).build());   // a person needs time to approve
  }
  if (source.signXdr) tx = TransactionBuilder.fromXDR(await source.signXdr(tx.toXDR()), Networks.TESTNET);
  else tx.sign(source);
  const sent = await RPC.sendTransaction(tx);
  if (sent.status !== 'PENDING') throw new Error(`send ${sent.status}`);
  const res = await RPC.pollTransaction(sent.hash, { attempts: 30 });
  if (res.status !== 'SUCCESS') throw new Error(`transaction ${res.status}: ${sent.hash}`);
  return { hash: sent.hash, value: res.returnValue };
}
/** Upload a wasm file from the repository root and create one contract from it. */
export async function deploy(file, args, source = kp('owner')) {
  const wasm = fs.readFileSync(path.join(ROOT, file));
  await submit(source, Operation.uploadContractWasm({ wasm }));
  const made = await submit(source, Operation.createCustomContract({ address: new Address(source.publicKey()), wasmHash: hash(wasm),
    salt: crypto.randomBytes(32), constructorArgs: args }));
  return { id: Address.fromScVal(made.value).toString(), hash: made.hash };
}
export const call = (source, contract, fn, ...args) => submit(source, Operation.invokeContractFunction({ contract, function: fn, args }));

export async function setup() {
  if (st.ready) return;
  progress = 5;
  st.keys ??= Object.fromEntries(['owner', 'facilitator', 'agent', 'seller', 'merchant', 'attacker'].map(n => [n, Keypair.random().secret()]));
  save();
  for (const [i, n] of ['owner', 'facilitator', 'merchant', 'attacker'].entries()) {
    let r;
    for (let attempt = 1; attempt <= 4; attempt++) {   // friendbot rate-limits now and then
      r = await fetch(`https://friendbot.stellar.org?addr=${kp(n).publicKey()}`);
      if (r.ok || r.status === 400) break;
      await new Promise(done => setTimeout(done, attempt * 3000));
    }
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
  const registered = await call(owner, st.contract, 'set_seller', bytes(kp('seller').rawPublicKey()), addr(kp('merchant').publicKey()), i128(PRICE * 2n), i128(PRICE * 10n));
  st.sellerTx = registered.hash; st.wasm = WASM; st.ready = true; st.revoked = false; progress = 100;
  st.log.unshift({ kind: 'deploy', ok: true, hash: made.hash }); save();
}

export async function makeQuote(path, signer = kp('seller'), payTo = kp('merchant').publicKey(), amount = PRICE, data = '', buyer = st.contract, expires) {
  expires ??= (await RPC.getLatestLedger()).sequence + 40;
  return signQuote({ signer, buyer, payTo, amount, token: XLM, path, data, expires });
}
