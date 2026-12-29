// Runs every contract rule against testnet on a fresh contract and writes PROOF.md.
// The demo's own wallet and contract (.state.json) are not touched.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import * as S from '@stellar/stellar-sdk';

const ROOT = import.meta.dirname;
process.env.STATE_DIR = path.join(ROOT, 'proof');
process.env.PORT = process.env.PROVE_PORT || '4022';   // the demo keeps 4021
fs.mkdirSync(process.env.STATE_DIR, { recursive: true });
const ctx = await import('./src/context.mjs');   // ctx.st is replaced by reset(), so read it through ctx
const { RPC, XLM, PRICE, kp, reset } = ctx;
const { setup, call, makeQuote } = await import('./src/chain.mjs');
const { buy, seller, attack, reason, unsignedTx, facilitatorChoice } = await import('./src/x402.mjs');
const { addr, i128, bytes, signCall } = await import('./src/lib.mjs');
const { deployCapWallet, capPay } = await import('./src/duel.mjs');

const say = (pct, text) => console.log(`  [${String(pct).padStart(3)}%] ${text}`);
const balance = async () => BigInt((await RPC.getAssetBalance(ctx.st.contract, S.Asset.native(), S.Networks.TESTNET)).balanceEntry.amount);
const rows = [];
let failed = 0;

/** Run one payment attempt. expected = 0 means it must be paid; otherwise the rule that must refuse it. */
async function check(pct, label, expected, attempt) {
  say(pct, label);
  const before = await balance();
  let got = 0, hash = '', note = '';
  try { hash = await attempt() || ''; } catch (e) { got = e.code || -1; note = e.message.split('\n')[0].slice(0, 120); }
  const moved = before - await balance();
  const ok = got === expected && (expected ? moved === 0n : moved > 0n);
  if (!ok) failed++;
  rows.push({ label, expected, got, hash, moved: String(moved), ok, note: ok ? '' : note });
  say(pct, `      ${ok ? 'OK' : 'UNEXPECTED'}: ${got ? `refused, rule #${got}` : 'paid'}${ok ? '' : `  ${note}`}`);
}

/** An owner transaction, recorded with its hash. */
async function owner(label, fn, ...args) {
  const { hash } = await call(kp('owner'), ctx.st.contract, fn, ...args);
  rows.push({ label, hash, ok: true, owner: true });
}

async function approveAttempt() {
  const offer = await makeQuote('/proof/approve');
  const { sequence } = await RPC.getLatestLedger();
  const args = [addr(ctx.st.contract), addr(kp('attacker').publicKey()), i128(PRICE), S.xdr.ScVal.scvU32(sequence + 100)];
  const entry = signCall({ account: ctx.st.contract, token: XLM, fn: 'approve', args, ...offer, agent: kp('agent'), expiration: sequence + 10 });
  throw await reason({ payload: { transaction: unsignedTx(XLM, 'approve', args, entry) } }, 'not refused');
}

// The daily budgets reset at 00:00 UTC, which would spoil the budget steps halfway.
const minutesLeft = (86_400_000 - Date.now() % 86_400_000) / 60_000;
if (minutesLeft < 20) { console.log(`\n  Daily budgets reset in ${Math.ceil(minutesLeft)} min (00:00 UTC). Run the testnet proof again after that.\n`); process.exit(1); }
// Refusals are expected here; the facilitator's own error log would look like a crash.
const realError = console.error;
console.error = (...a) => { if (!String(a[0]).startsWith('Simulation error')) realError(...a); };
console.log('\n  QuoteLock: proving every rule on testnet (a few minutes)\n');
say(0, 'Creating accounts and deploying a fresh contract');
reset();
await setup();
const merchant = kp('merchant').publicKey(), thief = kp('attacker').publicKey();
const pay = async (to, amount, offer) => attack(to, amount, offer);
const first = await makeQuote('/proof/a');

await check(20, 'Pay the quoted price', 0, () => pay(merchant, PRICE, first));
await check(26, 'Replay the same quote', 5, () => pay(merchant, PRICE, first));
await check(32, 'Pay the same request again with a new quote', 6, async () => pay(merchant, PRICE, await makeQuote('/proof/a')));
await check(38, 'Send 50 XLM to an attacker', 3, async () => pay(thief, PRICE * 50n, await makeQuote('/proof/b')));
await check(44, 'Quote from an unregistered seller', 2, async () => pay(thief, PRICE, await makeQuote('/proof/c', kp('attacker'), thief)));
await check(50, 'Expired quote', 4, async () => pay(merchant, PRICE,
  await makeQuote('/proof/d', undefined, undefined, undefined, '', undefined, (await RPC.getLatestLedger()).sequence - 1)));
await check(56, 'Quote above the seller price cap', 7, async () => pay(merchant, PRICE * 3n, await makeQuote('/proof/e', undefined, undefined, PRICE * 3n)));
await check(60, 'Allow the attacker to spend (approve)', 9, approveAttempt);

say(64, 'Owner registers a second seller with a 1 XLM daily budget');
const small = S.Keypair.random();
await owner('Register a seller with a 1 XLM daily budget', 'set_seller', bytes(small.rawPublicKey()), addr(merchant), i128(PRICE * 2n), i128(PRICE));
await check(68, 'First payment to that seller', 0, async () => pay(merchant, PRICE, await makeQuote('/proof/f', small)));
await check(72, 'Second payment to that seller', 10, async () => pay(merchant, PRICE, await makeQuote('/proof/g', small)));

say(75, 'Owner lowers the total daily budget to what is already spent');
await owner('Lower the total daily budget to 2 XLM', 'set_daily', i128(PRICE * 2n));
await check(78, 'Payment over the total daily budget', 8, async () => pay(merchant, PRICE, await makeQuote('/proof/h')));
await owner('Restore the total daily budget', 'set_daily', i128(PRICE * 20n));

say(82, 'Owner removes the second seller');
await owner('Remove the second seller', 'remove_seller', bytes(small.rawPublicKey()));
await check(85, 'Pay a removed seller', 2, async () => pay(merchant, PRICE, await makeQuote('/proof/i', small)));

say(88, 'Owner revokes the agent');
await owner('Revoke the agent', 'revoke');
await check(91, 'Pay while revoked', 1, async () => pay(merchant, PRICE, await makeQuote('/proof/j')));
await owner('Restore the agent', 'set_agent', bytes(kp('agent').rawPublicKey()));
await check(96, 'Pay after the agent is restored', 0, async () => pay(merchant, PRICE, await makeQuote('/proof/k')));

say(97, 'Owner requires approval above the quoted price');
await owner('Require approval above 1 XLM', 'set_review', i128(PRICE));
const big = await makeQuote('/proof/large', undefined, undefined, PRICE * 2n);
await check(97, 'Large payment without approval', 11, () => pay(merchant, PRICE * 2n, big));
await owner('Approve that one payment', 'approve_payment', bytes(Buffer.from(big.quote.seller, 'hex')), bytes(Buffer.from(big.quote.request, 'hex')), i128(PRICE * 2n));
await check(97, 'The same payment after approval', 0, () => pay(merchant, PRICE * 2n, big));

say(98, 'Buy data through the paywall and check the signed response hash');
const server = http.createServer(seller);
await new Promise((ok, no) => server.once('error', no).listen(Number(process.env.PORT), '127.0.0.1', ok));
let dataHash = '';
await check(99, 'Buy data over HTTP (402, sign, settle); data matches the signed response hash', 0, async () => {
  const out = await buy('/api/data?proof'); dataHash = out.dataHash; return out.txHash;
});
server.close(); server.closeAllConnections();

say(99, 'Side by side: the same agent behind a cap + allowlist wallet');
const cap = await deployCapWallet();
const balanceOf = async id => BigInt((await RPC.getAssetBalance(id, S.Asset.native(), S.Networks.TESTNET)).balanceEntry.amount);
/** expected 0: paid. Otherwise the error number that must refuse it, with nothing moved. */
async function side(wallet, expected, attempt) {
  const before = await balanceOf(wallet);
  let got = 0, hash = '', note = '';
  try { hash = await attempt(); } catch (e) { got = e.code || -1; note = e.message.split('\n')[0].slice(0, 120); }
  const moved = before - await balanceOf(wallet);
  const ok = got === expected && (expected ? moved === 0n : moved > 0n);
  if (!ok) failed++;
  const text = got ? `refused #${got}, 0 moved` : `**PAID ${Number(moved) / 1e7} XLM** [${hash.slice(0, 8)}…](https://stellar.expert/explorer/testnet/tx/${hash})`;
  return { ok, text: ok ? text : `${text} ⚠ ${note.replaceAll('|', '/')}` };
}
const duel = [];
/** capExpected: what the control does. qlExpected: the QuoteLock rule that must refuse the same ask. */
async function both(label, capExpected, capAttempt, qlExpected, qlAttempt) {
  const control = await side(cap.id, capExpected, capAttempt), quoted = await side(ctx.st.contract, qlExpected, qlAttempt);
  duel.push({ label, control: control.text, quoted: quoted.text });
  say(99, `      ${control.ok && quoted.ok ? 'OK' : 'UNEXPECTED'}: ${label}`);
}
await both('1.5 XLM to the seller for a 1 XLM order', 0, () => capPay(cap.id, merchant, PRICE * 3n / 2n),
  3, async () => pay(merchant, PRICE * 3n / 2n, await makeQuote('/duel/overpay')));
await capPay(cap.id, merchant, PRICE);
await pay(merchant, PRICE, await makeQuote('/duel/report'));
await both('The same order paid a second time', 0, () => capPay(cap.id, merchant, PRICE),
  6, async () => pay(merchant, PRICE, await makeQuote('/duel/report')));
await both('1 XLM that no seller asked for', 0, () => capPay(cap.id, merchant, PRICE),
  2, async () => pay(merchant, PRICE, await makeQuote('/duel/invented', S.Keypair.random())));
await both('1 XLM to a stranger (both should stop this)', 2, () => capPay(cap.id, thief, PRICE),
  3, async () => pay(thief, PRICE, await makeQuote('/duel/stranger')));
await both('5 XLM to the seller, over the cap (both should stop this)', 1, () => capPay(cap.id, merchant, PRICE * 5n),
  3, async () => pay(merchant, PRICE * 5n, await makeQuote('/duel/over')));

const link = (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
rows.unshift({ label: 'Deploy the account (agent key, XLM, 20 XLM daily budget)', hash: ctx.st.deployTx, ok: true, owner: true },
  { label: 'Register the seller (price cap 2 XLM, 10 XLM a day)', hash: ctx.st.sellerTx, ok: true, owner: true });
for (const r of rows.filter(r => r.hash)) r.ledger = (await RPC.getTransaction(r.hash).catch(() => ({}))).ledger ?? '';
const via = facilitatorChoice().url || 'official @x402/stellar scheme, in process';
const capWasm = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'capwallet.wasm'))).digest('hex');
const md = `# Testnet proof

Run at ${new Date().toISOString()}. Contract [${ctx.st.contract}](${link('contract', ctx.st.contract)}), wasm \`${ctx.st.wasm}\`.
Facilitator: ${via}. Result: **${failed ? `${failed} step(s) did not behave as expected` : 'every step behaved as expected'}**.

Response hash of the purchased data, checked by the buyer against the signed quote (off-chain, no refund): \`${dataHash || 'not verified'}\`.

Refusals happen in simulation, so they have no transaction. "Moved" is the change in the account's balance.

| Step | Expected | Got | Moved (stroops) | Transaction | Ledger |
|---|---|---|---|---|---|
${rows.map(r => r.owner ? `| Owner: ${r.label} | | done | | [${r.hash.slice(0, 8)}…](${link('tx', r.hash)}) | ${r.ledger} |`
  : `| ${r.label} | ${r.expected ? `#${r.expected}` : 'paid'} | ${r.got ? `#${r.got}` : 'paid'}${r.ok ? '' : ' ⚠ ' + r.note.replaceAll('|', '/')} | ${r.moved} | ${r.hash ? `[${r.hash.slice(0, 8)}…](${link('tx', r.hash)})` : ''} | ${r.ledger ?? ''} |`).join('\n')}

## Side by side

The same agent key and the same facilitator, against [CapWallet](${link('contract', cap.id)}) ([source](baseline/src/lib.rs),
wasm \`${capWasm}\`): recipient allowlist, 2 XLM per payment, 20 XLM a day. It is a minimal control written for this
comparison, not any other project's contract.

| What the agent tries | Cap + allowlist wallet | QuoteLock |
|---|---|---|
${duel.map(d => `| ${d.label} | ${d.control} | ${d.quoted} |`).join('\n')}
`;
fs.writeFileSync(path.join(ROOT, 'PROOF.md'), md);

// Copy key rows into the marked section of README.md (the full table stays in PROOF.md).
const KEY_ROWS = ['Pay the quoted price', 'Pay the same request again with a new quote', 'Send 50 XLM to an attacker', 'Payment over the total daily budget', 'Pay while revoked'];
const readme = path.join(ROOT, 'README.md');
const page = fs.readFileSync(readme, 'utf8');
const [from, to] = ['<!-- proof:start -->', '<!-- proof:end -->'].map(m => page.indexOf(m));
if (from >= 0 && to > from) fs.writeFileSync(readme, `${page.slice(0, from)}<!-- proof:start -->
Run at ${new Date().toISOString()}. Contract [${ctx.st.contract}](${link('contract', ctx.st.contract)}). **${failed ? `${failed} step(s) did not behave as expected` : 'Every step behaved as expected'}**.
Refused payments stop at simulation, so they have no transaction. Full record: [PROOF.md](PROOF.md).

| Step | Expected | Got | Transaction |
|---|---|---|---|
${rows.filter(r => !r.ok || KEY_ROWS.includes(r.label)).map(r => `| ${r.owner ? `Owner: ${r.label}` : r.label} | ${r.owner ? '' : r.expected ? `#${r.expected}` : 'paid'} | ${r.owner ? 'done' : `${r.got ? `#${r.got}` : 'paid'}${r.ok ? '' : ' ⚠'}`} | ${r.hash ? `[${r.hash.slice(0, 8)}…](${link('tx', r.hash)})` : 'none'} |`).join('\n')}
${page.slice(to)}`);
say(100, failed ? `${failed} step(s) UNEXPECTED. See PROOF.md and proof/last-error.txt` : 'Done. Every step behaved as expected. See PROOF.md');
process.exitCode = failed ? 1 : 0;
