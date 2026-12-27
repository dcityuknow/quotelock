// The only place that talks to the backend. Paths and formats are the server's.
export const getState = async () => (await fetch('/api/state')).json();

export async function doAction(kind) {
  const r = await fetch('/api/do/' + kind, { method: 'POST', headers: { 'x-quotelock': '1' } }), body = await r.json();
  if (!r.ok) throw Error(body.error);
  return body;
}

/** The seller's 402 answer for a new request. Nothing is paid. */
export async function getQuote(contract) {
  const r = await fetch('/api/data?preview=' + Math.random().toString(36).slice(2), { headers: { 'x-buyer': contract } });
  return (await r.json()).accepts?.[0]?.extra?.quote ?? null;
}
