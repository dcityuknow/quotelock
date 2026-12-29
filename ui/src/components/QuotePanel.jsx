import React, { useCallback, useEffect, useState } from 'react';
import { Card, Spinner, Title } from './ui.jsx';
import { getQuote } from '../lib/api.js';
import { short } from '../lib/model.js';

export default function QuotePanel({ t, unit, contract, ready }) {
  const [quote, setQuote] = useState(null), [loading, setLoading] = useState(false);
  const load = useCallback(() => { setLoading(true); getQuote(contract).then(setQuote).catch(() => setQuote(null)).finally(() => setLoading(false)); }, [contract]);
  useEffect(() => { if (ready) load(); else setQuote(null); }, [ready, load]);
  if (!ready) return null;
  const rows = quote && [['qAmount', `${Number(quote.amount) / 1e7} ${unit}`], ['qTo', short(quote.payTo)], ['qRequest', short(quote.request, 8)], ['qExpires', quote.expires], ['qSeller', short(quote.seller ?? '', 8)]];
  return <Card className="p-5">
    <Title aside={<button className="chip text-accent hover:border-accent" disabled={loading} onClick={load}>{loading && <Spinner className="h-3 w-3" />}{t('quoteBtn')}</button>}>{t('quoteTitle')}</Title>
    <p className="mt-1 text-xs text-mute">{t('quoteText')}</p>
    {rows && <dl key={quote.id} className="rise mt-3 space-y-1.5 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-mute">{t(k)}</dt><dd className="font-mono">{v}</dd></div>)}</dl>}
  </Card>;
}
