// The whole demo in one browser tab: calls the UI (and the agent) make to /api/ are answered here, not by a server.
import { api } from '../src/api.mjs';
import { mountOwnerPanel } from './wallet.mjs';

// Visitors to the hosted page start in English, and without the live-AI card: it needs a key file a web page does not have.
try { localStorage.lang ??= 'en'; } catch {}
document.head.append(Object.assign(document.createElement('style'), { textContent: '.ai-border{display:none!important}' }));

mountOwnerPanel();

const network = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  const local = url.origin === location.origin || url.origin === 'http://127.0.0.1:4021';
  if (!local || !url.pathname.startsWith('/api/')) return network(input, init);
  const headers = Object.fromEntries(new Headers(init.headers));
  const req = { url: url.pathname + url.search, method: init.method ?? 'GET', headers, socket: { remoteAddress: 'this-tab' },
    async *[Symbol.asyncIterator]() { if (init.body) yield Buffer.from(init.body); } };
  return new Promise(async done => {
    let status = 200, head = {};
    const res = { writeHead: (code, h) => { status = code; head = h; }, end: body => done(new Response(body, { status, headers: head })) };
    try { await api(req, res, url); }
    catch (e) { console.error(e); done(new Response(JSON.stringify({ error: e.message }), { status: 500 })); }
  });
};
