import React from 'react';
import { Card, Icon, Title } from './ui.jsx';
import { RULES } from '../lib/model.js';

/** All rules; the one that refused the latest payment lights up. */
export function RuleGrid({ t, active }) {
  return <Card className="p-5"><Title>{t('rulesTitle')}</Title>
    <ul className="mt-3 grid grid-cols-2 gap-2">{RULES.map(r => <li key={r} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${active === r ? 'glow-no border-no bg-no/10 font-bold text-no' : 'border-line text-mute'}`}>
      <span className="font-mono font-bold">#{r}</span>{t('r' + r)}</li>)}</ul>
  </Card>;
}

export function ThreatModel({ t }) {
  const list = (keys, icon, color) => <ul className="space-y-2">{keys.map(k => <li key={k} className="flex gap-2 text-sm"><Icon name={icon} className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} />{t(k)}</li>)}</ul>;
  return <details className="glass group p-5">
    <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-bold uppercase tracking-[0.14em] text-mute">{t('tmTitle')}<span className="text-lg transition-transform group-open:rotate-45">+</span></summary>
    <div className="rise mt-4 grid gap-5 sm:grid-cols-2">{list(['tms1', 'tms2', 'tms3', 'tms4'], 'check', 'text-ok')}{list(['tml1', 'tml2', 'tml3', 'tml4'], 'alert', 'text-warn')}</div>
  </details>;
}
