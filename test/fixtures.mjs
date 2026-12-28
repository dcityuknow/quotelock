// Signs payments with the real JavaScript client code, for contract/src/test/wasm.rs to run
// against quotelock.wasm on the Soroban host. Regenerate: node test/fixtures.mjs
import fs from 'node:fs';
import * as S from '@stellar/stellar-sdk';
import { signCall, authEntry, quoteHash, addr, i128, bytes } from '../src/lib.mjs';
import { signQuote } from '../src/quote.mjs';

const key = n => S.Keypair.fromRawEd25519Seed(Buffer.alloc(32, n));
const contract = n => S.StrKey.encodeContract(Buffer.alloc(32, n));
const account = contract(3), token = contract(4), payTo = contract(5), thief = contract(6);
const agent = key(1), seller = key(2), outsider = key(8), X = 10_000_000n;
// Math.random picks the nonce; a fixed sequence keeps this file identical between runs.
let n = 0; Math.random = () => ++n / 1000;

const cases = {};
function add(name, { fn = 'transfer', to = payTo, amount = X, quoted = X, signer = seller, path = `/t/${name}`, expires = 1040, id = name } = {}) {
  const offer = signQuote({ signer, buyer: account, payTo: to, amount: quoted, token, path, expires });
  offer.quote.id = Buffer.from(S.hash(Buffer.from(id))).toString('hex');
  offer.sellerSig = Buffer.from(signer.sign(quoteHash(offer.quote))).toString('base64');   // the id changed, so sign again
  const args = fn === 'transfer' ? [addr(account), addr(to), i128(amount)] : [addr(account), addr(thief), i128(amount), S.xdr.ScVal.scvU32(2000)];
  cases[name] = signCall({ account, token, fn, args, ...offer, agent, expiration: 1100 }).toXDR('base64');
}
add('paid');
add('paid_again', { id: 'paid', path: '/t/paid' });
add('same_request', { path: '/t/paid' });
add('other_recipient', { to: thief });
add('other_amount', { amount: X * 2n });
add('unknown_seller', { signer: outsider });
add('expired', { expires: 999 });
add('over_price', { amount: X * 3n, quoted: X * 3n });
add('approve', { fn: 'approve' });
// The control wallet (baseline/) at contract 8: agent signature only.
for (const [name, to, amount] of [['cap_overpay', payTo, X * 3n / 2n], ['cap_again', payTo, X], ['cap_stranger', thief, X], ['cap_over', payTo, X * 5n]])
  cases[name] = authEntry({ account: contract(8), token, fn: 'transfer', args: [addr(contract(8)), addr(to), i128(amount)], expiration: 1100,
    sign: payload => bytes(agent.sign(payload)) }).toXDR('base64');
const json = JSON.stringify(cases, null, 1) + '\n';
if (process.argv.includes('--stdout')) process.stdout.write(json);
else fs.writeFileSync(new URL('../contract/src/test/fixtures.json', import.meta.url), json);
