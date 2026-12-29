// Owner side: require approval above a limit, then approve single payments.
//   node approve.mjs limit <amount>
//   node approve.mjs pay <path> <amount> [seller key, hex]     e.g. node approve.mjs pay "/api/data?proof" 2
import { st, kp } from './src/context.mjs';
import { call } from './src/chain.mjs';
import { bytes, i128 } from './src/lib.mjs';
import { reqHash } from './src/quote.mjs';

const [command, ...args] = process.argv.slice(2);
const stroops = text => {
  if (!/^\d+(\.\d{1,7})?$/.test(text ?? '')) throw new Error(`not an amount: ${text}`);
  const [whole, part = ''] = text.split('.');
  return BigInt(whole + part.padEnd(7, '0'));
};
if (!st.contract) throw new Error('set up the wallet first: npm start');

if (command === 'limit') {
  const { hash } = await call(kp('owner'), st.contract, 'set_review', i128(stroops(args[0])));
  console.log(`Payments above ${args[0]} now need approval. ${hash}`);
} else if (command === 'pay') {
  const [path, amount, seller = kp('seller').rawPublicKey().toString('hex')] = args;
  const { hash } = await call(kp('owner'), st.contract, 'approve_payment', bytes(Buffer.from(seller, 'hex')), bytes(Buffer.from(reqHash(path), 'hex')), i128(stroops(amount)));
  console.log(`Approved ${amount} for GET ${path}, once, for about an hour. ${hash}`);
} else console.log('usage: node approve.mjs limit <amount> | pay <path> <amount> [seller]');
