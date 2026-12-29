import test from 'node:test';
import assert from 'node:assert/strict';
import { sendWhenFree } from '../src/retry.mjs';

const rpc = (...answers) => { let n = 0; return { sendTransaction: async () => ({ status: answers[Math.min(n++, answers.length - 1)] }), calls: () => n }; };

test('a busy network is asked again, anything else is not', async () => {
  const busy = rpc('TRY_AGAIN_LATER', 'TRY_AGAIN_LATER', 'PENDING');
  assert.equal((await sendWhenFree(busy, {}, { wait: 0 })).status, 'PENDING');
  assert.equal(busy.calls(), 3);
  const bad = rpc('ERROR');
  assert.equal((await sendWhenFree(bad, {}, { wait: 0 })).status, 'ERROR');
  assert.equal(bad.calls(), 1);
  const stuck = rpc('TRY_AGAIN_LATER');
  await sendWhenFree(stuck, {}, { wait: 0 });
  assert.equal(stuck.calls(), 4);
});
