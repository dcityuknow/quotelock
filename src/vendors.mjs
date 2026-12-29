// The owner's approved ordinary x402 sellers, and buying from them through the price guard.
// vendors.json holds one guard key per seller URL. The owner writes it; no tool gives the agent its content.
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import * as context from './context.mjs';
import { call } from './chain.mjs';
import { createGuard } from './guard.mjs';
import { createSigner } from './signer.mjs';
import { bytes, addr, i128 } from './lib.mjs';

const { RPC, DIR, NETWORK, kp, token } = context;
const FILE = path.join(process.env.GUARD_DIR || DIR, 'vendors.json');
/** Set on the agent's side: the guard runs elsewhere and this process never reads vendors.json. */
const remote = () => process.env.QUOTELOCK_GUARD_URL;
const all = () => fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : [];
const write = list => fs.writeFileSync(FILE, JSON.stringify(list, null, 2), { mode: 0o600 });
const latestLedger = async () => (await RPC.getLatestLedger()).sequence;
const same = url => v => v.url === url && v.account === context.st.contract;
const ready = () => { if (!context.st.ready) throw new Error('the wallet is not set up'); };

/** "1.5" -> 15000000n. Both tokens have 7 decimals. */
export function units(text) {
  const m = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(String(text));
  const n = m ? BigInt(m[1]) * 10_000_000n + BigInt((m[2] ?? '').padEnd(7, '0')) : 0n;
  if (n <= 0n) throw new Error(`not a positive amount: ${text}`);
  return n;
}

async function guardAsk(route, body) {
  const res = await fetch(remote() + route, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const answer = await res.json();
  if (!res.ok) throw new Error(answer.error);
  return answer;
}
const known = async () => (remote() ? await guardAsk('/vendors') : all()).filter(v => v.account === context.st.contract);

/** Approved sellers of the current account, without their keys. */
export const listVendors = async () => (await known()).map(({ guard, account, ...shown }) => shown);
export const findVendor = async (url, method) => (await known()).find(v => v.url === url && v.method === method);

/** What the agent's machine needs, and nothing more: no owner, seller or facilitator key. */
export const agentState = ({ keys, contract, wasm, token: code }) => ({ keys: { agent: keys.agent }, contract, wasm, token: code, ready: true, log: [] });

/** Owner: approve one exact URL at one price, and register its guard key on the account. */
export async function addVendor({ url, payTo, price, daily, method = 'GET' }) {
  ready();
  const href = new URL(url).href, amount = units(price), budget = units(daily);
  if (!S.StrKey.isValidEd25519PublicKey(payTo) && !S.StrKey.isValidContract(payTo)) throw new Error('pay-to is not a Stellar address');
  if (!['GET', 'POST'].includes(method)) throw new Error('method must be GET or POST');
  if (budget < amount) throw new Error('the daily budget is below the price');
  const old = all().find(same(href));
  const guard = old ? S.Keypair.fromSecret(old.guard) : S.Keypair.random();
  const entry = { url: href, method, payTo, price: String(amount), daily: String(budget), asset: token().id, account: context.st.contract, guard: guard.secret() };
  write([...all().filter(v => !same(href)(v)), entry]);   // saved first, so a registered key is never lost
  await call(kp('owner'), context.st.contract, 'set_seller', bytes(guard.rawPublicKey()), addr(payTo), i128(amount), i128(budget));
}

/** Owner: remove the seller from the account, then from the list. */
export async function removeVendor(url) {
  ready();
  const href = new URL(url).href, found = all().find(same(href));
  if (!found) throw new Error('not an approved seller');
  await call(kp('owner'), context.st.contract, 'remove_seller', bytes(S.Keypair.fromSecret(found.guard).rawPublicKey()));
  write(all().filter(v => !same(href)(v)));
}

/** Agent: pay an approved seller. The price and recipient come from the owner's entry, never from the 402. */
export async function buyVendor(vendor, body) {
  ready();
  const terms = { network: NETWORK, asset: token().id, latestLedger };
  // The URL travels to a remote guard; the request body does too, because the quote is bound to it.
  const guard = remote() ? ask => guardAsk('/approve', ask)
    : createGuard({ ...terms, signer: S.Keypair.fromSecret(vendor.guard), payTo: vendor.payTo, prices: { [`${vendor.method} ${vendor.url}`]: vendor.price } });
  const client = createSigner({ ...terms, account: context.st.contract, agent: kp('agent'), maxAmount: BigInt(vendor.price) });
  return client.payPlain(vendor.url, guard, { method: vendor.method, body });
}
