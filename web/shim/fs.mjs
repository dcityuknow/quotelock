// The few file calls the demo makes, for a browser: the two contracts are embedded, the state lives in localStorage.
import wasm from '../../quotelock.wasm';
import capWasm from '../../capwallet.wasm';
const embedded = { 'quotelock.wasm': wasm, 'capwallet.wasm': capWasm };
const memory = new Map(), KEY = 'quotelock-demo:';
const name = p => String(p).split('/').pop();
const stored = n => { try { return localStorage.getItem(KEY + n); } catch { return null; } };
const read = n => memory.get(n) ?? (n === '.state.json' ? stored(n) : null);
export default {
  existsSync: p => name(p) in embedded || read(name(p)) != null,
  readFileSync(p) {
    const n = name(p);
    if (n in embedded) return Buffer.from(embedded[n]);
    const data = read(n);
    if (data == null) throw new Error(`no such file: ${n}`);
    return data;
  },
  writeFileSync(p, data) {
    memory.set(name(p), String(data));
    if (name(p) === '.state.json') try { localStorage.setItem(KEY + name(p), String(data)); } catch {}
  },
  appendFileSync() {},
};
