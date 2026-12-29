// A purchase receipt anyone can check: what the seller signed, what arrived, and what the chain executed.
import * as S from '@stellar/stellar-sdk';
import { quoteHash } from './lib.mjs';
import { reqHash } from './quote.mjs';

const { Keypair, StrKey, TransactionBuilder, Networks, hash } = S;
const sha = data => Buffer.from(hash(Buffer.from(data)));

/** The quote hash inside the account signature of a submitted transaction, or null if it carries none. */
function quoteOnChain(envelope) {
  let tx = TransactionBuilder.fromXDR(envelope.toXDR('base64'), Networks.TESTNET);
  tx = tx.innerTransaction ?? tx;   // a hosted facilitator may wrap it in a fee bump
  for (const auth of tx.operations[0].auth ?? []) {
    const quote = auth.credentials.address?.signature.map?.find(e => String(e.key.sym) === 'quote');
    if (quote) return sha(Buffer.concat([Buffer.from('QuoteLock/quote/v2'), quote.val.toXDR()]));
  }
  return null;
}

/**
 * Three independent checks, each true, false or null (could not be checked):
 *  signed: `seller` (hex key; defaults to the one named in the quote) signed this quote for this request.
 *  data:   what arrived is what the quote promised.
 *  chain:  the transaction succeeded and carried this very quote. RPC keeps transactions only for a few days.
 */
export async function verifyReceipt(receipt, { rpc, seller } = {}) {
  const result = { signed: false, data: false, chain: null };
  try {
    const { quote, sellerSig, method = 'GET', path, body = '', data, txHash } = receipt;
    const key = Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(Buffer.from(quote.seller, 'hex')));
    result.signed = key.verify(quoteHash(quote), Buffer.from(sellerSig, 'base64'))
      && (!seller || seller === quote.seller)
      && quote.request === reqHash(path, method, Buffer.from(body));
    result.data = sha(data).toString('hex') === quote.response;
    if (rpc) {
      const found = await rpc.getTransaction(txHash).catch(() => null);
      if (found?.status === 'FAILED') result.chain = false;
      if (found?.status === 'SUCCESS') result.chain = !!quoteOnChain(found.envelopeXdr)?.equals(Buffer.from(quoteHash(quote)));
    }
  } catch { /* a malformed receipt fails the checks it did not reach */ }
  return result;
}
