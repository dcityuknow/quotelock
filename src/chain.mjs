// Deploy, owner calls and seller quotes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as S from '@stellar/stellar-sdk';
import { RPC, ROOT, st, save, kp, WASM, token } from './context.mjs';
import { bytes, addr, i128 } from './lib.mjs';
import { signQuote } from './quote.mjs';
import { sendWhenFree } from './retry.mjs';
const { Keypair, Operation, TransactionBuilder, Networks, Address, hash } = S;

export let progress = 0;
export const resetProgress = () => { progress = 0; };

/** `classic` operations (trustline, path payment) are sent as built; contract calls are simulated first. */
async function submit(source, op, classic = false) {
  const account = await RPC.getAccount(source.publicKey());
  let tx = new TransactionBuilder(account, { fee: '1000', networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(source.signXdr ? 300 : 60).build();   // a person needs time to approve
  if (!classic) tx = await RPC.prepareTransaction(tx);
  if (source.signXdr) tx = TransactionBuilder.fromXDR(await source.signXdr(tx.toXDR()), Networks.TESTNET);
  else tx.sign(source);
  const sent = await sendWhenFree(RPC, tx);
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

/** The demo's throwaway testnet keys, made once. */
export function ensureKeys() {
  st.keys ??= Object.fromEntries(['owner', 'facilitator', 'agent', 'seller', 'merchant', 'attacker'].map(n => [n, Keypair.random().secret()]));
  save();
}

const decimal = units => (Number(units) / 1e7).toFixed(7);
async function held(address, asset) {
  try { return BigInt((await RPC.getAssetBalance(address, asset, Networks.TESTNET)).balanceEntry?.amount ?? 0); } catch { return 0n; }
}
/** Trustlines for everyone who holds USDC, then make sure the owner has enough: testnet DEX first, faucet if that fails. */
async function prepareUsdc(need) {
  const { asset } = token();
  for (const n of ['owner', 'merchant', 'attacker']) await submit(kp(n), Operation.changeTrust({ asset }), true);
  const owner = kp('owner');
  if (await held(owner.publicKey(), asset) >= need) return;
  try {
    await submit(owner, Operation.pathPaymentStrictReceive({ sendAsset: S.Asset.native(), sendMax: '5000',
      destination: owner.publicKey(), destAsset: asset, destAmount: decimal(need) }), true);
  } catch {
    throw new Error(`No USDC on the testnet DEX right now. Get testnet USDC at https://faucet.circle.com (Stellar Testnet) for ${owner.publicKey()} , then press Set up again.`);
  }
}

/** `also` runs once the account is funded, so anything else the demo needs is ready before the first click. */
export async function setup(also) {
  if (st.ready) return;
  const { code, id: asset, price } = token();
  progress = 5;
  ensureKeys();
  for (const [i, n] of ['owner', 'facilitator', 'merchant', 'attacker'].entries()) {
    let r;
    for (let attempt = 1; attempt <= 4; attempt++) {   // friendbot rate-limits now and then
      r = await fetch(`https://friendbot.stellar.org?addr=${kp(n).publicKey()}`);
      if (r.ok || r.status === 400) break;
      await new Promise(done => setTimeout(done, attempt * 3000));
    }
    if (!r.ok && r.status !== 400) throw new Error(`the testnet faucet is busy (friendbot ${r.status}): try again in a minute`);   // 400: already funded
    progress = 15 + i * 10;
  }
  if (code === 'USDC') await prepareUsdc(price * 150n);   // 100 calls for the account, 50 for the comparison wallet
  const owner = kp('owner'), wasm = fs.readFileSync(path.join(ROOT, 'quotelock.wasm'));
  await submit(owner, Operation.uploadContractWasm({ wasm }));
  progress = 60;
  const made = await submit(owner, Operation.createCustomContract({ address: new Address(owner.publicKey()), wasmHash: hash(wasm), salt: crypto.randomBytes(32),
    constructorArgs: [addr(owner.publicKey()), bytes(kp('agent').rawPublicKey()), addr(asset), i128(price * 20n)] }));
  st.contract = Address.fromScVal(made.value).toString(); st.deployTx = made.hash;
  progress = 75;
  await call(owner, asset, 'transfer', addr(owner.publicKey()), addr(st.contract), i128(price * (code === 'USDC' ? 100n : 200n)));
  progress = 88;
  const registered = await call(owner, st.contract, 'set_seller', bytes(kp('seller').rawPublicKey()), addr(kp('merchant').publicKey()), i128(price * 2n), i128(price * 10n));
  st.sellerTx = registered.hash; progress = 92;
  await also?.();
  st.wasm = WASM; st.ready = true; st.revoked = false; progress = 100;
  st.log.unshift({ kind: 'deploy', token: code, ok: true, hash: made.hash }); save();
}

export async function makeQuote(path, signer = kp('seller'), payTo = kp('merchant').publicKey(), amount = token().price, data = '', buyer = st.contract, expires) {
  expires ??= (await RPC.getLatestLedger()).sequence + 40;
  return signQuote({ signer, buyer, payTo, amount, token: token().id, path, data, expires });
}
