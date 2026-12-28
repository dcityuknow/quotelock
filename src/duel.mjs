// The control for prove.mjs: the same agent key behind a cap + allowlist wallet (baseline/), attacked the same way.
import { XLM, NETWORK, PRICE, RPC, st, kp } from './context.mjs';
import { deploy, call } from './chain.mjs';
import { settle, unsignedTx } from './x402.mjs';
import { requirements } from './paywall.mjs';
import { authEntry, addr, i128, bytes } from './lib.mjs';

/** Same limits as QuoteLock in the demo: 2 XLM per payment, 20 XLM a day, only the merchant. Funded with 10 XLM. */
export async function deployCapWallet() {
  const owner = kp('owner'), merchant = kp('merchant').publicKey();
  const wallet = await deploy('capwallet.wasm', [bytes(kp('agent').rawPublicKey()), addr(XLM), addr(merchant), i128(PRICE * 2n), i128(PRICE * 20n)]);
  await call(owner, XLM, 'transfer', addr(owner.publicKey()), addr(wallet.id), i128(PRICE * 10n));
  return wallet;
}

/** The agent pays from the cap wallet through the same x402 facilitator. */
export async function capPay(account, to, amount) {
  const args = [addr(account), addr(to), i128(amount)];
  const entry = authEntry({ account, token: XLM, fn: 'transfer', args, expiration: (await RPC.getLatestLedger()).sequence + 10,
    sign: payload => bytes(kp('agent').sign(payload)) });
  const required = requirements({ network: NETWORK, asset: XLM }, to, amount);
  const body = { x402Version: 2, payload: { transaction: unsignedTx(XLM, 'transfer', args, entry) } };
  return (await settle({ ...body, accepted: required }, required)).transaction;
}
