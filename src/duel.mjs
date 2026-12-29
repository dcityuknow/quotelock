// The control for prove.mjs and for the on-screen comparison: the same agent key behind a cap + allowlist wallet (baseline/), attacked the same way.
import { step } from './progress.mjs';
import * as S from '@stellar/stellar-sdk';
const { Networks } = S;
import { NETWORK, RPC, st, kp, token } from './context.mjs';
import { deploy, call } from './chain.mjs';
import { send, unsignedTx } from './x402.mjs';
import { requirements } from './paywall.mjs';
import { authEntry, addr, i128, bytes } from './lib.mjs';

/** Same limits as QuoteLock in the demo: 2 XLM per payment, 20 XLM a day, only the merchant. Funded with `calls` payments. */
export async function deployCapWallet(calls = 10n) {
  const { id: asset, price } = token();
  const owner = kp('owner'), merchant = kp('merchant').publicKey();
  const wallet = await deploy('capwallet.wasm', [bytes(kp('agent').rawPublicKey()), addr(asset), addr(merchant), i128(price * 2n), i128(price * 20n)]);
  await call(owner, asset, 'transfer', addr(owner.publicKey()), addr(wallet.id), i128(price * calls));
  return wallet;
}

/** The agent pays from the cap wallet through the same x402 facilitator. */
export async function capPay(account, to, amount) {
  const { id: asset } = token();
  const args = [addr(account), addr(to), i128(amount)];
  const entry = authEntry({ account, token: asset, fn: 'transfer', args, expiration: (await RPC.getLatestLedger()).sequence + 10,
    sign: payload => bytes(kp('agent').sign(payload)) });
  const required = requirements({ network: NETWORK, asset }, to, amount);
  const body = { x402Version: 2, payload: { transaction: unsignedTx(asset, 'transfer', args, entry) } };
  return (await send({ ...body, accepted: required }, required)).transaction;
}

/** The demo's own comparison wallet: funded for 20 payments, as many as its daily budget lets through. */
const freshCapWallet = async () => { step('pCapNew'); st.cap = (await deployCapWallet(20n)).id; delete st.capFirst; };
/** Deployed during setup so the first attack is not kept waiting. A failure is retried by that attack. */
export async function prepareCompare() {
  try { if (!st.cap) await freshCapWallet(); } catch (e) { console.warn('comparison wallet:', e.message); }
}

const OVER_DAILY = 3;   // CapWallet's own error code, see baseline/src/lib.rs
async function ask(to, amount) {
  const held = BigInt((await RPC.getAssetBalance(st.cap, token().asset, Networks.TESTNET)).balanceEntry.amount);
  if (held < amount) return { status: 'spent' };
  try { return { status: 'paid', hash: await capPay(st.cap, to, amount) }; }
  catch (e) {
    if (e.code === OVER_DAILY) return { status: 'spent' };
    return e.code || e.refused ? { status: 'refused', code: e.code } : { status: 'error', note: e.message.slice(0, 120) };
  }
}

/** The same ask, sent to the cap + allowlist wallet, so the screen can show both answers. Never throws. */
export async function compare(to, amount) {
  try {
    if (!st.cap) await freshCapWallet();
    step('pCap');
    let answer = await ask(to, amount);
    // A used-up budget would look like the wallet stopping the attack. Start a new one with the same limits.
    if (answer.status === 'spent') { await freshCapWallet(); answer = await ask(to, amount); }
    return answer.status === 'spent' ? { status: 'error', note: 'comparison wallet is out of test funds: press Start over' } : answer;
  } catch (e) { return { status: 'error', note: e.message.slice(0, 120) }; }
}
