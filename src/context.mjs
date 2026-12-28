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
export const ROOT = path.resolve(import.meta.dirname, '..');
export const DIR = process.env.STATE_DIR || ROOT, STATE = path.join(DIR, '.state.json');

export let st = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE)) : { log: [] };
// A state saved for an older contract build is dropped (keys are kept), so setup deploys the new one.
export const WASM = Buffer.from(hash(fs.readFileSync(path.join(ROOT, 'quotelock.wasm')))).toString('hex');
if (st.ready && st.wasm !== WASM) st = { log: [], keys: st.keys };
/** For long-lived readers (the MCP server): pick up a setup, revoke or reset made by the demo server. */
export const load = () => { if (fs.existsSync(STATE)) st = JSON.parse(fs.readFileSync(STATE)); };
export const reset = () => { st = { log: [] }; save(); };
export function save() {
  fs.writeFileSync(STATE, JSON.stringify(st, null, 2));
  fs.writeFileSync(path.join(DIR, 'evidence.json'), JSON.stringify({ network: 'testnet', contract: st.contract, log: st.log }, null, 2));
}
let walletSign;
/** The hosted page lets a browser wallet own the account: sign(xdr) returns the signed xdr. */
export const useOwner = sign => { walletSign = sign; };
export const kp = n => n === 'owner' && st.wallet ? { publicKey: () => st.wallet, signXdr: walletSign } : Keypair.fromSecret(st.keys[n]);
export const sha = text => Buffer.from(hash(Buffer.from(text))).toString('hex');
