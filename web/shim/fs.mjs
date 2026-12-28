// The few file calls the demo makes, for a browser: the contract is embedded, the state lives in localStorage.
import wasm from '../../quotelock.wasm';
const memory = new Map(), KEY = 'quotelock-demo:';
const name = p => String(p).split('/').pop();
const stored = n => { try { return localStorage.getItem(KEY + n); } catch { return null; } };
const read = n => memory.get(n) ?? (n === '.state.json' ? stored(n) : null);
export default {
  existsSync: p => name(p) === 'quotelock.wasm' || read(name(p)) != null,
  readFileSync(p) {
    const n = name(p);
    if (n === 'quotelock.wasm') return Buffer.from(wasm);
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
