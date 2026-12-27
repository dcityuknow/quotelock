// The x402 facilitator: the official Stellar scheme in process, or a hosted service.
import { x402Facilitator } from '@x402/core/facilitator';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { ExactStellarScheme } from '@x402/stellar/exact/facilitator';
import { createEd25519Signer } from '@x402/stellar';

export function createFacilitator({ url, apiKey, secret, network }) {
  if (url) {
    const auth = { Authorization: `Bearer ${apiKey}` };
    return new HTTPFacilitatorClient({ url, ...(apiKey && { createAuthHeaders: async () => ({ verify: auth, settle: auth, supported: auth }) }) });
  }
  const scheme = new ExactStellarScheme([createEd25519Signer(secret, network)],
    { maxTransactionFeeStroops: 1_000_000 });   // smart-account auth costs more than the 50,000 default
  return new x402Facilitator().register(network, scheme);
}
