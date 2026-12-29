// Owner's command: approve ordinary x402 sellers for the agent.
//   node vendor.mjs add <url> <pay-to address> <price> <daily budget> [GET|POST]
//   node vendor.mjs list
//   node vendor.mjs remove <url>
import { addVendor, removeVendor, listVendors } from './src/vendors.mjs';

const [command, url, payTo, price, daily, method] = process.argv.slice(2);
try {
  if (command === 'add' && daily) { await addVendor({ url, payTo, price, daily, method }); console.log(`Approved ${url} at ${price}, at most ${daily} a day.`); }
  else if (command === 'remove' && url) { await removeVendor(url); console.log(`Removed ${url}.`); }
  else if (command === 'list') console.table(listVendors().map(v => ({ ...v, price: Number(v.price) / 1e7, daily: Number(v.daily) / 1e7 })));
  else { console.log('usage: node vendor.mjs add <url> <pay-to> <price> <daily> [GET|POST] | list | remove <url>'); process.exitCode = 1; }
} catch (e) { console.error(e.message); process.exitCode = 1; }
