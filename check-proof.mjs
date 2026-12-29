// Fails unless PROOF.md shows every rule behaving as expected for the committed wasm.
import fs from 'node:fs';
import crypto from 'node:crypto';

const read = f => fs.readFileSync(new URL(f, import.meta.url));
let proof = '';
try { proof = String(read('PROOF.md')); } catch {}
const wasm = crypto.createHash('sha256').update(read('quotelock.wasm')).digest('hex');
const control = crypto.createHash('sha256').update(read('capwallet.wasm')).digest('hex');
const problems = [
  proof && !proof.includes(control) && 'PROOF.md has no side-by-side run for this capwallet.wasm',
  !proof && 'PROOF.md is missing: run npm run prove, or menu.bat option 4',
  proof && !proof.includes(wasm) && 'PROOF.md is for a different quotelock.wasm',
  proof && !proof.includes('every step behaved as expected') && 'PROOF.md reports unexpected steps',
  proof && proof.includes('not verified') && 'the response hash was not verified',
  ...Array.from({ length: 10 }, (_, i) => proof && !proof.includes(`| #${i + 1} | #${i + 1} |`) && `rule #${i + 1} has no passing row`),
].filter(Boolean);
console.log(problems.length ? problems.join('\n') : 'PROOF.md matches this build and covers rules #1 to #10.');
process.exitCode = problems.length ? 1 : 0;
