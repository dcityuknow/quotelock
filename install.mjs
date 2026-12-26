// First run only: install the libraries pinned in package-lock.json and show the percentage.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const lock = JSON.parse(fs.readFileSync('package-lock.json'));
const total = Object.entries(lock.packages).filter(([k, v]) => k && !v.optional && !v.dev).length;
const seen = new Set();
let tail = '', rest = '';
const show = p => process.stdout.write(`\r  Downloading libraries: ${String(p).padStart(3)}%  [${'#'.repeat(p / 4 | 0).padEnd(25, '.')}]`);
const npm = spawn('npm ci --omit=optional --no-audit --no-fund --loglevel=http', { shell: true });
const read = chunk => {
  const lines = (rest + chunk).split('\n'); rest = lines.pop();
  for (const line of lines) {
    tail = (tail + line + '\n').slice(-2000);
    const url = /https?:\/\/\S+\.tgz/.exec(line)?.[0];
    if (url) { seen.add(url); show(Math.min(99, Math.floor(seen.size / total * 100))); }
  }
};
show(0);
npm.stdout.on('data', read);
npm.stderr.on('data', read);
npm.on('close', code => {
  if (code !== 0) { console.error(`\n\n${tail}\nInstall failed. Check your Internet connection and run again.`); process.exit(1); }
  show(100); console.log('\n  Libraries ready.');
  fs.writeFileSync('node_modules/.ok', '');
});
