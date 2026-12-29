// MCP server: lets any MCP-capable agent pay x402 paywalls from the QuoteLock wallet. The agent never sees a key,
// and the contract, not the model, decides what may be paid. Testnet demo; set up the wallet first (run.bat).
// Config: {"mcpServers":{"quotelock":{"command":"node","args":["<this folder>/mcp.mjs"]}}}
import readline from 'node:readline';
import * as S from '@stellar/stellar-sdk';
import { BASE, RPC, st, load, token } from './src/context.mjs';
import { buyFrom } from './src/x402.mjs';
import { findVendor, listVendors, buyVendor } from './src/vendors.mjs';

// Only these origins are fetched, so a prompt cannot point the tool at other hosts on your network.
const ALLOWED = (process.env.QUOTELOCK_ALLOW_ORIGINS || BASE).split(',').map(s => s.trim());
const TOOLS = [
  { name: 'quotelock_status', description: 'Wallet address, token balance, whether the owner has revoked this agent, and the ordinary x402 sellers the owner approved.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'quotelock_buy', description: `Buy data from an x402 paywall. Pays only if the seller signed a quote for this exact request and the wallet contract accepts it. Allowed origins: ${ALLOWED.join(', ')}. The demo paywall is ${BASE}/api/data. Ordinary x402 sellers listed by quotelock_status can also be paid, at their exact URL and method, at the price the owner approved.`,
    inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' }, method: { type: 'string', enum: ['GET', 'POST'] }, body: { type: 'string' } } } },
];

async function call(name, args = {}) {
  load();
  if (!st.ready) throw new Error('the wallet is not set up: run the demo server and press Set up first');
  if (name === 'quotelock_status') {
    const b = await RPC.getAssetBalance(st.contract, token().asset, S.Networks.TESTNET);
    return { network: 'testnet', wallet: st.contract, token: token().code, balance: Number(b.balanceEntry.amount) / 1e7, ...(st.keys.owner && { revoked: !!st.revoked }),   // an agent-only folder cannot know; the contract decides
      approvedSellers: (await listVendors()).map(v => ({ url: v.url, method: v.method, price: Number(v.price) / 1e7 })) };
  }
  if (name === 'quotelock_buy') {
    const url = new URL(args.url);
    const method = args.method ?? 'GET';
    const vendor = await findVendor(url.href, method);
    if (!vendor && !ALLOWED.includes(url.origin)) throw new Error(`origin not allowed: ${url.origin}`);
    if (!['GET', 'POST'].includes(method)) throw new Error('method must be GET or POST');
    if (method === 'GET' && args.body) throw new Error('a GET request has no body');
    // An approved ordinary seller signs nothing, so there is no receipt.
    if (vendor) return { paid: true, ...await buyVendor(vendor, args.body) };   // data is from the seller: untrusted
    const out = await buyFrom(url.href, { method, body: args.body });
    return { paid: true, txHash: out.txHash, data: out.data, receipt: out.receipt };   // data is from the seller: treat it as untrusted
  }
  throw new Error(`unknown tool ${name}`);
}

const reply = (id, body) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...body }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', async line => {
  let msg;
  try { msg = JSON.parse(line); } catch { return reply(null, { error: { code: -32700, message: 'parse error' } }); }
  const { id, method, params } = msg ?? {};
  if (id === undefined) return;   // notifications need no answer
  if (method === 'initialize') return reply(id, { result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'quotelock', version: '1.0.0' } } });
  if (method === 'ping') return reply(id, { result: {} });
  if (method === 'tools/list') return reply(id, { result: { tools: TOOLS } });
  if (method !== 'tools/call') return reply(id, { error: { code: -32601, message: 'method not found' } });
  try { reply(id, { result: { content: [{ type: 'text', text: JSON.stringify(await call(params?.name, params?.arguments)) }] } }); }
  catch (e) {
    const rule = e.code > 0 ? ` (contract rule #${e.code})` : '';
    reply(id, { result: { isError: true, content: [{ type: 'text', text: `${e.message.startsWith('paid') ? '' : 'failed: '}${e.message.split('\n')[0].slice(0, 200)}${rule}` }] } });
  }
});
