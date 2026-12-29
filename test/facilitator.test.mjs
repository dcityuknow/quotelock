import test from 'node:test';
import assert from 'node:assert/strict';
import { submit } from '../src/facilitator.mjs';

test('settlements run one at a time, and a failed one does not block the next', async () => {
  let running = 0, most = 0;
  const facilitator = {
    verify: async payload => ({ isValid: payload !== 'bad', invalidReason: 'refused' }),
    settle: async payload => {
      most = Math.max(most, ++running);
      await new Promise(done => setTimeout(done, 10));
      running--;
      return { success: true, transaction: payload };
    },
  };
  const results = await Promise.allSettled(['a', 'bad', 'b', 'c'].map(p => submit(facilitator, p)));
  assert.equal(most, 1);
  assert.deepEqual(results.map(r => r.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
});
