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

// One account pays the fees, so two settlements at once would take the same sequence number: run them in turn.
let lane = Promise.resolve();
const inTurn = job => { const run = lane.then(job); lane = run.catch(() => {}); return run; };

/** Submit only what verifies. `explain(payload, why)` turns a refusal into the error to throw. */
export const submit = (...args) => inTurn(() => settleOne(...args));
async function settleOne(facilitator, payload, required, explain = (_, why) => new Error(why)) {
  const checked = await facilitator.verify(payload, required);
  if (!checked.isValid) throw await explain(payload, checked.invalidReason);
  const done = await facilitator.settle(payload, required);
  if (!done.success) throw new Error(done.errorReason);
  return done;
}
