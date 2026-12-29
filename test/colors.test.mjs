import test from 'node:test';
import assert from 'node:assert/strict';
import { colorize } from '../src/colors.mjs';

const bare = text => text.replace(/\x1b\[[\d;]*m/g, '');

test('colours add nothing to the text, and tell paid from refused', () => {
  const lines = '\n1. Buying...\n   PAID. https://example.test/tx/1\n   REFUSED: price guard\nplain';
  assert.equal(bare(colorize(lines)), lines);
  assert.match(colorize('   PAID'), /\x1b\[92/);
  assert.match(colorize('   REFUSED: no'), /\x1b\[91/);
  assert.equal(colorize('plain'), 'plain');
});
