// Re-checks every testnet transaction cited in README.md and PROOF.md against Horizon.
import fs from 'node:fs';

const horizon = process.env.HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
const text = ['README.md', 'PROOF.md'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
const hashes = [...new Set([...text.matchAll(/\/testnet\/tx\/([0-9a-f]{64})/g)].map(m => m[1]))];
let bad = 0;

for (const hash of hashes) {
  let result;
  try {
    const res = await fetch(`${horizon}/transactions/${hash}`, { signal: AbortSignal.timeout(15000) });
    result = res.ok ? ((await res.json()).successful ? 'ok' : 'FAILED on chain') : `NOT CONFIRMED (HTTP ${res.status})`;
  } catch (e) { result = `NOT CHECKED (${e.message})`; }
  if (result !== 'ok') bad++;
  console.log(`${hash.slice(0, 8)}  ${result}`);
}
console.log(`${hashes.length - bad}/${hashes.length} transactions confirmed successful on ${horizon}`);
process.exitCode = bad || !hashes.length ? 1 : 0;
