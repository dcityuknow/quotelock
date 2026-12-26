// Offline stand-in for Soroban RPC. It does NOT run the contract; contract rules are tested with cargo.
import * as S from '@stellar/stellar-sdk';
const XLM = S.Asset.native().contractId(S.Networks.TESTNET), P = S.rpc.Server.prototype;
P.getAccount = async k => new S.Account(k, '1');
P.sendTransaction = async () => ({ status: 'PENDING', hash: 'ab'.repeat(32) });
P.pollTransaction = P.getTransaction = async () => ({ status: 'SUCCESS' });
P.getLatestLedger = async () => ({ sequence: 1000 });
P.getLedgers = async () => ({ ledgers: [{ sequence: 999, ledgerCloseTime: '100' }, { sequence: 1000, ledgerCloseTime: '105' }] });
P.simulateTransaction = async tx => {
  const args = tx.operations[0].func.invokeContract.args;
  if (S.scValToNative(args[2]) > 10_000_000n) return { _parsed: true, latestLedger: 1000, error: 'HostError: Error(Contract, #3)' };
  const events = [{ event: { type: { name: 'contract' }, contractId: new S.Address(XLM).toScAddress().contractId,
    body: { v0: { topics: [S.xdr.ScVal.scvSymbol('transfer'), args[0], args[1]], data: args[2] } } } }];
  return { _parsed: true, latestLedger: 1000, minResourceFee: '100', events, transactionData: new S.SorobanDataBuilder(), result: { auth: [], retval: S.xdr.ScVal.scvVoid() } };
};
