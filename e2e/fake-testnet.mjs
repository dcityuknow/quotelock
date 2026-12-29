// Puts the local chain (chain/) behind the RPC and friendbot calls the demo makes. Nothing leaves this machine.
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import * as S from '@stellar/stellar-sdk';

const ROOT = path.resolve(import.meta.dirname, '..'), CRATE = path.join(import.meta.dirname, 'chain');
const { Networks, Asset, StrKey, Address, xdr } = S;
const XLM = Asset.native().contractId(Networks.TESTNET);
const USDC = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5').contractId(Networks.TESTNET);
const sc = v => v.toXDR('base64');
const amount = v => sc(S.nativeToScVal(BigInt(v), { type: 'i128' })), who = a => sc(new Address(a).toScVal());

/** Build the chain once, start it, and patch the network calls. `skip(n)` jumps n ledgers ahead. */
export async function startFakeTestnet() {
  execFileSync('cargo', ['build', '--release', '--locked'], { cwd: CRATE, stdio: 'inherit' });
  const child = spawn(path.join(CRATE, 'target/release/chain'), [], { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = [];
  readline.createInterface({ input: child.stdout }).on('line', line => waiting.shift()(line));
  const raw = line => new Promise(done => { waiting.push(done); child.stdin.write(line + '\n'); });
  const started = Date.now();
  let skipped = 0;
  const sequence = () => 1000 + Math.floor((Date.now() - started) / 5000) + skipped;
  const send = async line => { await raw(`ledger ${sequence()} ${Math.floor(Date.now() / 1000) + skipped * 5}`); return raw(line); };
  for (const id of [XLM, USDC]) await send('token ' + id);

  const wasm = new Map(['quotelock.wasm', 'capwallet.wasm'].map(f => [crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex'), f]));
  const run = (mode, op) => {
    const call = op.func.invokeContract, auth = op.auth?.find(a => a.credentials.type === 'sorobanCredentialsAddress');
    return send([mode, Address.fromScAddress(call.contractAddress).toString(), call.functionName.toString(), auth ? sc(auth) : '-', ...call.args.map(sc)].join(' '));
  };
  const results = new Map(), funded = new Set();
  const P = S.rpc.Server.prototype;
  P.getAccount = async key => new S.Account(key, '1');
  P.prepareTransaction = async tx => tx;
  P.getLatestLedger = async () => ({ sequence: sequence() });
  P.getLedgers = async () => ({ ledgers: [{ sequence: sequence() - 1, ledgerCloseTime: '100' }, { sequence: sequence(), ledgerCloseTime: '105' }] });
  P.sendTransaction = async tx => {
    const op = tx.operations[0], hash = crypto.randomBytes(32).toString('hex');
    const result = { status: 'SUCCESS', envelopeXdr: xdr.TransactionEnvelope.fromXDR(tx.toXDR(), 'base64') };
    if (op.type === 'pathPaymentStrictReceive') await send(`invoke ${USDC} mint - ${who(op.destination)} ${amount(Math.round(Number(op.destAmount) * 1e7))}`);
    else if (op.func?.type === 'hostFunctionTypeCreateContractV2') {
      const c = op.func.createContractV2, id = StrKey.encodeContract(crypto.randomBytes(32));
      const file = wasm.get(Buffer.from(c.executable.wasmHash?.value ?? c.executable.wasmHash).toString('hex'));
      const out = await send(['create', id, file, ...c.constructorArgs.map(sc)].join(' '));
      if (out !== 'ok') throw new Error('fake testnet could not create the contract: ' + out);
      result.returnValue = new Address(id).toScVal();
    } else if (op.func?.type === 'hostFunctionTypeInvokeContract' && !(await run('invoke', op)).startsWith('ok')) result.status = 'FAILED';
    results.set(hash, result);
    return { status: 'PENDING', hash };
  };
  P.pollTransaction = P.getTransaction = async hash => results.get(hash) ?? { status: 'NOT_FOUND' };
  P.simulateTransaction = async tx => {
    const op = tx.operations[0], out = await run('sim', op), latestLedger = sequence();
    if (!out.startsWith('ok')) {
      const rule = Number(out.split(' ')[1]);
      return { _parsed: true, latestLedger, error: rule ? `HostError: Error(Contract, #${rule})` : 'HostError: Error(Auth, InvalidAction)' };
    }
    const { contractAddress, args } = op.func.invokeContract;
    const events = [{ event: { type: { name: 'contract' }, contractId: contractAddress.contractId,
      body: { v0: { topics: [xdr.ScVal.scvSymbol('transfer'), args[0], args[1]], data: args[2] } } } }];
    return { _parsed: true, latestLedger, minResourceFee: '100', events, transactionData: new S.SorobanDataBuilder(), result: { auth: [], retval: xdr.ScVal.scvVoid() } };
  };
  P.getAssetBalance = async (address, asset) => {
    const out = await send(`sim ${asset.contractId(Networks.TESTNET)} balance - ${who(address)}`);
    return { balanceEntry: { amount: String(S.scValToNative(xdr.ScVal.fromXDR(out.slice(3), 'base64'))) } };
  };
  const network = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    const url = new URL(input?.url ?? input);
    if (url.host !== 'friendbot.stellar.org') return network(input, init);
    const address = url.searchParams.get('addr');
    if (funded.has(address)) return new Response('{}', { status: 400 });
    funded.add(address);
    await send(`invoke ${XLM} mint - ${who(address)} ${amount(100_000_000_000n)}`);
    return new Response('{}');
  };
  return { skip: ledgers => { skipped += ledgers; }, stop: () => child.stdin.end() };
}
