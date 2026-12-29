// Constants and persisted demo state.
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
const { Keypair, Networks, Asset, hash, rpc } = S;

export const PORT = Number(process.env.PORT || 4021), BASE = `http://127.0.0.1:${PORT}`;
export const RPC = new rpc.Server('https://soroban-testnet.stellar.org');
export const XLM = Asset.native().contractId(Networks.TESTNET);
export const NETWORK = 'stellar:testnet';
export const PRICE = 10_000_000n;   // 1 XLM per call
/** Testnet tokens the demo can pay in. Each has its own QuoteLock account: the contract holds one token and one set of budgets. */
export const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';   // Circle, testnet
const TOKENS = { XLM: { asset: Asset.native(), price: PRICE }, USDC: { asset: new Asset('USDC', USDC_ISSUER), price: 1_000_000n } };
/** The token in use now: code, classic asset, contract id and price per call (7 decimals). */
export function token() {
  const code = st.token ?? 'XLM', { asset, price } = TOKENS[code];
  return { code, asset, price, id: asset.contractId(Networks.TESTNET) };
}
const PER_TOKEN = ['contract', 'ready', 'revoked', 'cap', 'capFirst', 'lastPath', 'lastPaidLedger', 'deployTx', 'sellerTx', 'wasm'];
/** Put this token's account aside and bring back the other one. Keys and the log are shared. */
export function switchToken(code) {
  if (!TOKENS[code]) throw new Error('unknown token');
  const from = st.token ?? 'XLM';
  if (code === from) return;
  st.stash ??= {};
  st.stash[from] = Object.fromEntries(PER_TOKEN.map(k => [k, st[k]]));
  for (const k of PER_TOKEN) delete st[k];
  const kept = st.stash[code];
  if (kept && (!kept.ready || kept.wasm === WASM)) Object.assign(st, kept);
  st.token = code;
  save();
}
export const ROOT = path.resolve(import.meta.dirname, '..');
export const DIR = process.env.STATE_DIR || ROOT, STATE = path.join(DIR, '.state.json');

export let st = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE)) : { log: [] };
// A state saved for an older contract build is dropped (keys are kept), so setup deploys the new one.
export const WASM = Buffer.from(hash(fs.readFileSync(path.join(ROOT, 'quotelock.wasm')))).toString('hex');
if (st.ready && st.wasm !== WASM) st = { log: [], keys: st.keys, token: st.token };
/** For long-lived readers (the MCP server): pick up a setup, revoke or reset made by the demo server. */
export const load = () => { if (fs.existsSync(STATE)) st = JSON.parse(fs.readFileSync(STATE)); };
export const reset = () => { st = { log: [], token: st.token }; save(); };
export function save() {
  fs.writeFileSync(STATE, JSON.stringify(st, null, 2));
  fs.writeFileSync(path.join(DIR, 'evidence.json'), JSON.stringify({ network: 'testnet', contract: st.contract, log: st.log }, null, 2));
}
let walletSign;
/** The hosted page lets a browser wallet own the account: sign(xdr) returns the signed xdr. */
export const useOwner = sign => { walletSign = sign; };
export const kp = n => n === 'owner' && st.wallet ? { publicKey: () => st.wallet, signXdr: walletSign } : Keypair.fromSecret(st.keys[n]);
export const sha = text => Buffer.from(hash(Buffer.from(text))).toString('hex');
