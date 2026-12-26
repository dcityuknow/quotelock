import * as S from '@stellar/stellar-sdk';
const { xdr, Address, hash, nativeToScVal, Networks } = S;
export const sym = k => xdr.ScVal.scvSymbol(k);
export const bytes = b => xdr.ScVal.scvBytes(Buffer.from(b));
export const addr = a => new Address(a).toScVal();
export const i128 = v => nativeToScVal(BigInt(v), { type: 'i128' });
// Keys must be in alphabetical order, the same layout Soroban uses for structs.
const struct = o => xdr.ScVal.scvMap(Object.keys(o).sort().map(k => new xdr.ScMapEntry({ key: sym(k), val: o[k] })));
export const quoteVal = q => struct({ amount: i128(q.amount), buyer: addr(q.buyer), expires: xdr.ScVal.scvU32(q.expires), id: bytes(Buffer.from(q.id, 'hex')),
  pay_to: addr(q.payTo), request: bytes(Buffer.from(q.request, 'hex')),
  response: bytes(Buffer.from(q.response, 'hex')), seller: bytes(Buffer.from(q.seller, 'hex')), token: addr(q.token) });
export const quoteHash = q => hash(quoteVal(q).toXDR());

/** Build a smart-account auth entry for token.transfer, signed by the agent over payload + quote. */
export function signTransfer({ account, token, to, amount, quote, sellerSig, agent, expiration }) {
  const invocation = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
      contractAddress: new Address(token).toScAddress(), functionName: 'transfer', args: [addr(account), addr(to), i128(amount)] })),
    subInvocations: [] });
  const nonce = xdr.Int64.fromString(String(Math.floor(Math.random() * 9e15)));
  const payload = hash(xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(new xdr.HashIdPreimageSorobanAuthorization({
    networkId: hash(Buffer.from(Networks.TESTNET)), nonce, signatureExpirationLedger: expiration, invocation })).toXDR());
  const signature = struct({ agent_sig: bytes(agent.sign(hash(Buffer.concat([payload, quoteHash(quote)])))),
    quote: quoteVal(quote), seller_sig: bytes(Buffer.from(sellerSig, 'base64')) });
  return new xdr.SorobanAuthorizationEntry({ rootInvocation: invocation,
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({
      address: new Address(account).toScAddress(), nonce, signatureExpirationLedger: expiration, signature })) });
}
