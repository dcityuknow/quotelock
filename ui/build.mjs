// Builds the UI into one static file that server.mjs already serves: ../public/index.html
import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { complete } from './src/i18n.js';
if (!complete) throw new Error('a translation is missing or extra');
const js = (await build({ entryPoints: ['src/main.jsx'], bundle: true, minify: true, write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } })).outputFiles[0].text;
const css = execSync('npx tailwindcss -c tailwind.config.js -i src/styles.css --minify', { encoding: 'utf8' });
const icon = encodeURIComponent(fs.readFileSync('../docs/logo.svg', 'utf8'));
fs.writeFileSync('../public/index.html', `<!doctype html><html lang="en" class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QuoteLock</title><link rel="icon" href="data:image/svg+xml,${icon}"><style>${css}</style></head><body><div id="root"></div><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`);
console.log('built public/index.html');
