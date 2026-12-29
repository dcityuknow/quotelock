// HTTP face of the price guard. Imports no demo state, so it needs neither the agent's key nor the owner's.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as S from '@stellar/stellar-sdk';
import { createGuard } from './guard.mjs';
import { send } from './http.mjs';

const MAX = 16 * 1024;
export const shown = ({ guard, ...entry }) => entry;

export async function startGuard({ dir, port, rpcUrl = 'https://soroban-testnet.stellar.org' }) {
  const rpc = new S.rpc.Server(rpcUrl), file = path.join(dir, 'vendors.json');
  const vendors = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : [];
  const latestLedger = async () => (await rpc.getLatestLedger()).sequence;

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/vendors') return send(res, 200, vendors().map(shown));
      if (req.method !== 'POST' || req.url !== '/approve' || req.headers['content-type'] !== 'application/json') return send(res, 404, { error: 'not found' });
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > MAX) return send(res, 413, { error: 'request too large' });
        chunks.push(chunk);
      }
      const ask = JSON.parse(Buffer.concat(chunks)), method = ask.method ?? 'GET';
      const v = vendors().find(x => x.url === ask.url && x.method === method && x.account === ask.buyer);
      if (!v) return send(res, 403, { error: 'price guard: this request is not on the price list' });
      const approve = createGuard({ signer: S.Keypair.fromSecret(v.guard), payTo: v.payTo, prices: { [`${v.method} ${v.url}`]: v.price },
        network: 'stellar:testnet', asset: v.asset, latestLedger });
      send(res, 200, await approve(ask));
    } catch (e) { send(res, 403, { error: e.message }); }
  });
  await new Promise((done, failed) => server.once('error', failed).listen(port, '127.0.0.1', done));
  return server;
}
