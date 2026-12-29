// On testnet: a QuoteLock account pays an ordinary x402 seller (plain-seller.mjs) through the owner's price guard.
// Run `npm run plain` (Windows: menu.bat, option 2). Uses the demo's account, setting it up first if needed.
import * as S from '@stellar/stellar-sdk';
import * as context from '../src/context.mjs';
import { setup, call } from '../src/chain.mjs';
import { createGuard } from '../src/guard.mjs';
import { createSigner } from '../src/signer.mjs';
import { bytes, addr, i128 } from '../src/lib.mjs';
import { startPlainSeller } from './plain-seller.mjs';
import { reason } from '../src/x402.mjs';

// The library prints its own "Simulation error" line; the rule number below says the same thing clearly.
const printError = console.error;
console.error = (...a) => { if (!String(a[0]).startsWith('Simulation error')) printError(...a); };

const { RPC, NETWORK, kp } = context;
const tx = hash => `https://stellar.expert/explorer/testnet/tx/${hash}`;
console.log('Setting up the account (skipped if it exists)...');
await setup();
const { st } = context, token = context.token(), merchant = kp('merchant').publicKey();
const vendor = await startPlainSeller({ port: 4059, payTo: merchant, amount: token.price, asset: token.id, facilitatorSecret: st.keys.facilitator });
const guardKey = S.Keypair.random();   // the owner's; the agent never holds it
const latestLedger = async () => (await RPC.getLatestLedger()).sequence;
try {
  console.log('Owner: registering the price guard for this vendor...');
  await call(kp('owner'), st.contract, 'set_seller', bytes(guardKey.rawPublicKey()), addr(merchant), i128(token.price), i128(token.price * 3n));
  const guard = createGuard({ signer: guardKey, payTo: merchant, prices: { [`GET ${vendor.url}`]: token.price }, network: NETWORK, asset: token.id, latestLedger });
  const client = createSigner({ account: st.contract, agent: kp('agent'), network: NETWORK, asset: token.id, maxAmount: token.price * 2n, latestLedger });

  console.log('\n1. Buying from the ordinary seller...');
  const out = await client.payPlain(vendor.url, guard);
  console.log(`   PAID. Data: ${out.data}\n   ${tx(out.txHash)}`);
  const unexpected = e => { console.log(`   Failed for an unexpected reason: ${e.message.slice(0, 200)}`); process.exitCode = 1; };
  const paidTwice = out => { console.log(`   PAID, which should not happen: ${tx(out.txHash)}`); process.exitCode = 1; };

  console.log('\n2. The same request again...');
  const sent = vendor.seen.length;
  try { paidTwice(await client.payPlain(vendor.url, guard)); }
  catch (e) {
    // The seller only says "simulation failed". Ask the network which rule of the account refused.
    const why = vendor.seen.length > sent ? await reason(vendor.seen.at(-1), e.message) : e;
    if (why.code === 6) console.log('   REFUSED by the account: Error(Contract, #6), this request was already paid');
    else unexpected(why);
  }

  console.log('\n3. The seller doubles its price...');
  vendor.price = String(token.price * 2n);
  try { paidTwice(await client.payPlain(vendor.url, guard)); }
  catch (e) {
    if (e.message.startsWith('price guard:')) console.log(`   REFUSED: ${e.message}`);
    else unexpected(e);
  }
  console.log('\nOwner: removing the price guard...');
  await call(kp('owner'), st.contract, 'remove_seller', bytes(guardKey.rawPublicKey()));
} catch (e) { console.error(`\nFailed: ${e.message}`); process.exitCode = 1; }
finally { vendor.stop(); }
