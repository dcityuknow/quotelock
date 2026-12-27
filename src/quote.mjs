// The quote a seller signs. No demo state here: sellers import this.
import crypto from 'node:crypto';
import * as S from '@stellar/stellar-sdk';
import { quoteHash } from './lib.mjs';

const sha = text => Buffer.from(S.hash(Buffer.from(text))).toString('hex');
export const reqHash = path => sha(`GET ${path}`);

export function signQuote({ signer, buyer, payTo, amount, token, path, data = '', expires }) {
  const quote = { buyer, response: sha(data), seller: Buffer.from(signer.rawPublicKey()).toString('hex'), payTo, token,
    amount: String(amount), request: reqHash(path), expires, id: crypto.randomBytes(32).toString('hex') };
  return { quote, sellerSig: Buffer.from(signer.sign(quoteHash(quote))).toString('base64') };
}
