// Check a QuoteLock receipt without the demo: node verify-receipt.mjs receipt.json [seller key in hex]
import fs from 'node:fs';
import * as S from '@stellar/stellar-sdk';
import { verifyReceipt } from './src/receipt.mjs';

const [file, seller] = process.argv.slice(2);
if (!file) { console.error('usage: node verify-receipt.mjs receipt.json [seller key in hex]'); process.exit(2); }
const receipt = JSON.parse(fs.readFileSync(file, 'utf8'));
const result = await verifyReceipt(receipt, { rpc: new S.rpc.Server('https://soroban-testnet.stellar.org'), seller });
const word = v => v === null ? 'NOT CHECKED (RPC has no record)' : v ? 'ok' : 'FAILED';
console.log(`seller signed this quote for this request: ${word(result.signed)}
data is what the quote promised:           ${word(result.data)}
transaction carried this quote:            ${word(result.chain)}
seller key: ${receipt.quote?.seller}${seller ? '' : '  (compare with the key you registered)'}`);
process.exitCode = result.signed && result.data && result.chain !== false ? 0 : 1;
