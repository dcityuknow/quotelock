// Builds the server-less demo for GitHub Pages: ../docs/demo/index.html. Run `npm run build:web` (needs ui/ installed).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = path.resolve(import.meta.dirname, '..'), at = p => path.join(root, p);
const { build } = createRequire(at('ui/package.json'))('esbuild');

export const options = {
  bundle: true, minify: true, write: false, format: 'iife', platform: 'browser', target: 'es2022',
  inject: [at('web/shim/inject.mjs')], loader: { '.wasm': 'binary' },
  alias: { buffer: createRequire(at('ui/package.json')).resolve('buffer/'), '@stellar/freighter-api': createRequire(at('ui/package.json')).resolve('@stellar/freighter-api'), 'node:fs': at('web/shim/fs.mjs'), 'node:path': at('web/shim/path.mjs'), 'node:crypto': at('web/shim/crypto.mjs') },
  define: { 'import.meta.dirname': '"/app"', global: 'globalThis' },
};

if (process.argv[1] === import.meta.filename) {
  const js = (await build({ ...options, entryPoints: [at('web/main.mjs')] })).outputFiles[0].text;
  const note = '<p style="margin:0;padding:16px;text-align:center;font:12px system-ui;opacity:.6">Testnet demo running in this tab with throwaway keys. <a href="https://github.com/dcityuknow/quotelock" style="color:inherit">Source and testnet proof</a></p>';
  const page = fs.readFileSync(at('public/index.html'), 'utf8');
  const mark = '<div id="root"></div>';
  if (!page.includes(mark)) throw new Error('public/index.html changed shape');
  // Function replacements: the bundle contains "$&" sequences that a replacement string would expand.
  fs.mkdirSync(at('docs/demo'), { recursive: true });
  fs.writeFileSync(at('docs/demo/index.html'), page.replace(mark, () => `${mark}${note}<script>${js.replaceAll('</script', '<\\/script')}</script>`));
  console.log('built docs/demo/index.html');
}
