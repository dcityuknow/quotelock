import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as S from '@stellar/stellar-sdk';

const file = p => fileURLToPath(new URL(p, import.meta.url)), mock = new URL('mock-rpc.mjs', import.meta.url).href;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-mcp-')), PORT = '4932';
const keys = Object.fromEntries(['owner', 'facilitator', 'agent', 'seller', 'merchant', 'attacker'].map(n => [n, S.Keypair.random().secret()]));
const wasm = Buffer.from(S.hash(fs.readFileSync(file('../quotelock.wasm')))).toString('hex');
fs.writeFileSync(path.join(dir, '.state.json'), JSON.stringify({ keys, wasm, ready: true, contract: S.StrKey.encodeContract(Buffer.alloc(32, 9)), log: [] }));
const env = { ...process.env, PORT, STATE_DIR: dir, NO_OPEN: '1', FACILITATOR_URL: '', FACILITATOR_API_KEY: '' };
const run = script => spawn(process.execPath, ['--import', mock, file(script)], { env, stdio: ['pipe', 'pipe', 'inherit'] });

test('an MCP client lists the tools, buys through the demo paywall and is kept to allowed origins', async t => {
  const shop = run('../server.mjs'), mcp = run('../mcp.mjs');
  t.after(() => { shop.kill(); mcp.kill(); });
  await new Promise(ok => shop.stdout.once('data', ok));
  const lines = readline.createInterface({ input: mcp.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const ask = async (method, params) => {
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    return JSON.parse((await lines.next()).value).result;
  };
  assert.equal((await ask('initialize', {})).serverInfo.name, 'quotelock');
  assert.deepEqual((await ask('tools/list')).tools.map(x => x.name), ['quotelock_status', 'quotelock_buy']);
  const bought = await ask('tools/call', { name: 'quotelock_buy', arguments: { url: `http://127.0.0.1:${PORT}/api/data?mcp` } });
  assert.equal(bought.isError, undefined, bought.content[0].text);
  assert.equal(JSON.parse(bought.content[0].text).txHash.length, 64);
  const outside = await ask('tools/call', { name: 'quotelock_buy', arguments: { url: 'http://169.254.169.254/latest' } });
  assert.match(outside.content[0].text, /origin not allowed/);
});
