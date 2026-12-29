// One step for the agent demo (menu.bat, option 3): set up the wallet, start an ordinary x402 seller, approve it, keep it running.
import * as context from '../src/context.mjs';
import { setup } from '../src/chain.mjs';
import { addVendor } from '../src/vendors.mjs';
import { startPlainSeller } from './plain-seller.mjs';

console.log('Setting up the account (skipped if it exists)...');
await setup();
const { st, token, kp } = context, payTo = kp('merchant').publicKey(), { id, price } = token();
const seller = await startPlainSeller({ port: 4059, payTo, amount: price, asset: id, facilitatorSecret: st.keys.facilitator });
console.log('Owner: approving this seller for the agent...');
await addVendor({ url: seller.url, payTo, price: String(Number(price) / 1e7), daily: String(Number(price) * 3 / 1e7) });
console.log(`\nReady. Keep this window open. Ask your agent to buy from:\n  ${seller.url}`);
