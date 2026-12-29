import React, { useState } from 'react';
import { Card, ExplorerLink, Spinner } from './ui.jsx';
import { spentToday } from '../lib/model.js';
import { useCountUp } from '../lib/effects.js';

const Stat = ({ label, note, children }) => <div className="px-5 py-3">
  <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-mute">{label}</div>
  <div className="mt-1 flex min-h-[32px] flex-wrap items-center gap-2 text-2xl font-bold tabular-nums">{children}</div>
  {note && <div className="mt-1 text-xs text-mute">{note}</div>}</div>;

export default function StatusBar({ t, data, busy, progress, run }) {
  const { ready, revoked, contract, balance, log } = data;
  const [copied, setCopied] = useState(false);
  const shownBalance = useCountUp(balance), spent = useCountUp(spentToday(log, data.price));
  const copy = () => navigator.clipboard.writeText(contract).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  return <Card id="s1" className="overflow-hidden">
    {ready && <div className="grid divide-y divide-line md:grid-cols-4 md:divide-x md:divide-y-0">
      <Stat label={t('contract')}>{contract ? <><ExplorerLink type="contract" id={contract} /><button className="chip text-mute hover:text-ink" onClick={copy}>{t(copied ? 'copied' : 'copy')}</button></> : <span className="text-mute">—</span>}</Stat>
      <Stat label={t('agent')}>
        <span className={`flex items-center gap-2 text-lg ${!ready ? 'text-mute' : revoked ? 'text-no' : 'text-ok'}`}><span className={`h-2.5 w-2.5 rounded-full bg-current ${ready && !revoked ? 'pulse' : ''}`} />{t(!ready ? 'offline' : revoked ? 'revoked' : 'active')}</span>
        {ready && <button className={`btn ml-auto py-1 ${revoked ? 'primary' : 'text-no'}`} disabled={!!busy} onClick={() => run(revoked ? 'restore' : 'revoke')}>{['revoke', 'restore'].includes(busy) && <Spinner />}{t(revoked ? 'restore' : 'revoke')}</button>}</Stat>
      <Stat label={t('balance')}><span key={balance} className="pop number">{balance == null ? <span className="text-mute">—</span> : shownBalance}</span><span className="text-sm text-mute">{data.token ?? 'XLM'}</span></Stat>
      <Stat label={t('spent')} note={t('spentNote')}><span className="number">{ready ? spent : '—'}</span><span className="text-sm text-mute">{data.token ?? 'XLM'}</span></Stat>
    </div>}
    {!ready && <div className="flex flex-col items-center gap-3 px-5 py-6 text-center">
      <p className="text-sm text-mute">{t('startNote')}</p>
      <button className="btn primary px-6 py-2.5" disabled={!!busy} onClick={() => run('setup')}>{busy === 'setup' && <Spinner />}{t('startDemo')}</button>
    </div>}
    {busy === 'setup' && <div className="px-5 pb-4" aria-live="polite">
      <div className="flex justify-between text-sm"><span>{t('wait')}</span><b className="font-mono">{progress}%</b></div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-gradient-to-r from-brand to-accent transition-all duration-500" style={{ width: progress + '%' }} /></div></div>}
  </Card>;
}
