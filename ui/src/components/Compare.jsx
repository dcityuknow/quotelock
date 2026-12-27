import React from 'react';
import { Card, Icon, Title } from './ui.jsx';

// Which mechanism alone stops the situation: cap, allowlist, signed quote.
const ROWS = [['cmp1', 1, 0, 1], ['cmp2', 0, 1, 1], ['cmp3', 0, 0, 1], ['cmp4', 0, 0, 1], ['cmp5', 0, 0, 1]];
const Mark = ({ yes }) => <td className="px-2 py-2 text-center"><span className={`inline-grid h-6 w-6 place-items-center rounded-full ${yes ? 'bg-ok/15 text-ok' : 'bg-no/10 text-no'}`}>
  <Icon name={yes ? 'check' : 'x'} className="h-3.5 w-3.5" /><span className="sr-only">{yes ? 'yes' : 'no'}</span></span></td>;

export function Compare({ t }) {
  return <Card className="p-5"><Title>{t('cmpTitle')}</Title>
    <p className="mt-2 text-base font-bold">{t('slogan')}</p>
    <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="border-b border-line text-xs text-mute"><th className="py-2 text-left font-semibold">{t('cmpThreat')}</th>
        <th className="px-2 font-semibold">{t('cmpCap')}</th><th className="px-2 font-semibold">{t('cmpAllow')}</th><th className="rounded-t-lg bg-brand/10 px-2 font-bold text-ink">{t('cmpQuote')}</th></tr></thead>
      <tbody>{ROWS.map(([k, cap, allow, quote]) => <tr key={k} className="border-b border-line/60 last:border-0"><td className="py-2 pr-2">{t(k)}</td><Mark yes={cap} /><Mark yes={allow} /><Mark yes={quote} /></tr>)}</tbody>
    </table></div>
    <p className="mt-2 text-xs text-mute">{t('cmpNote')}</p>
  </Card>;
}

const CODE = `set_seller(key, payTo, cap, daily)

const paywall = createPaywall({ signer, payTo, price, ... });
http.createServer((req, res) => paywall(req, res, data));`;

export function SellerPath({ t }) {
  return <Card className="p-5"><Title aside={<span className="chip font-mono text-accent">paywall.mjs</span>}>{t('sellerTitle')}</Title>
    <p className="mt-2 text-sm text-mute">{t('sellerText')}</p>
    <ol className="mt-3 space-y-2">{['sl1', 'sl2', 'sl3'].map((k, i) => <li key={k} className="flex gap-3 text-sm"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand/20 font-mono text-xs font-bold">{i + 1}</span>{t(k)}</li>)}</ol>
    <pre className="mt-3 overflow-x-auto rounded-xl border border-line bg-bg/70 p-3 font-mono text-[11px] leading-relaxed text-accent">{CODE}</pre>
  </Card>;
}
