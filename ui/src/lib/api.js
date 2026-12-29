// The only place that talks to the backend. Paths and formats are the server's.
export const getState = async () => (await fetch('/api/state')).json();

export const getProgress = async () => (await fetch('/api/progress')).json();

export async function doAction(kind) {
  const r = await fetch('/api/do/' + kind, { method: 'POST', headers: { 'x-quotelock': '1' } }), body = await r.json();
  if (!r.ok) throw Error(body.error);
  return body;
}

export async function checkReceipt(receipt, tamper) {
  const r = await fetch('/api/verify', { method: 'POST', headers: { 'x-quotelock': '1' }, body: JSON.stringify({ receipt, tamper }) }), body = await r.json();
  if (!r.ok) throw Error(body.error);
  return body;
}

/** Save a receipt as a file that verify-receipt.mjs reads. */
export function downloadReceipt(receipt) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' })),
    download: `quotelock-receipt-${receipt.txHash.slice(0, 8)}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** The seller's 402 answer for a new request. Nothing is paid. */
export async function getQuote(contract) {
  const r = await fetch('/api/data?preview=' + Math.random().toString(36).slice(2), { headers: { 'x-buyer': contract } });
  return (await r.json()).accepts?.[0]?.extra?.quote ?? null;
}
