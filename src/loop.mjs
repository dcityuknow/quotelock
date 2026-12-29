// A stuck agent: the same request, again and again, to both wallets.
import crypto from 'node:crypto';
import { kp, token } from './context.mjs';
import { purchase } from './actions.mjs';
import { compare } from './duel.mjs';

export const LOOP = 4;

/** `bought` is called for every request that did pay; `step` before each request. */
export async function runLoop({ bought, step }) {
  const path = `/api/data?loop=${crypto.randomBytes(4).toString('hex')}`;
  const tally = { tries: LOOP, price: Number(token().price) / 1e7, paid: 0, refused: 0, capPaid: 0 };
  let code, note;
  for (let i = 1; i <= LOOP; i++) {
    step(i);
    try { bought(await purchase(path)); tally.paid++; }
    catch (e) {
      if (e.code || e.refused) { tally.refused++; code = e.code; }
      else note = e.message.split('\n')[0].slice(0, 160);
    }
    if ((await compare(kp('merchant').publicKey(), token().price)).status === 'paid') tally.capPaid++;
  }
  return { ok: false, code, refused: !!tally.refused, note, loop: tally };
}
