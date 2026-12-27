import React from 'react';
import { Card, Icon, Spinner, Title } from './ui.jsx';

const ATTACKS = [['tamper', 'tamperRule', 'bolt', 3], ['fake', 'fakeRule', 'user', 2], ['retry', 'retryRule', 'redo', 6]];

export function BuyCard({ t, off, busy, ready, run }) {
  return <Card id="s2" className="p-4">
    <Title>{t('buyTitle')}</Title><p className="mt-1 text-sm text-mute">{t('buyText')}</p>
    <ol className="mt-3 grid grid-cols-4 gap-2">{[1, 2, 3, 4].map(i => <li key={i} className={`border-t-2 pt-2 text-xs font-semibold ${busy === 'pay' ? 'scan border-accent text-accent' : 'border-line text-mute'}`} style={{ animationDelay: `${i * .15}s` }}>{t('flow' + i)}</li>)}</ol>
    <button className="btn primary mt-3 w-full py-2.5 text-base" disabled={off} onClick={() => run('pay')}>{busy === 'pay' ? <Spinner /> : <Icon name="lock" />}{t('pay')}</button>
    {!ready && <p className="mt-2 text-center text-xs text-mute">{t('locked')}</p>}
  </Card>;
}

export function AttackDeck({ t, off, busy, ready, revoked, hasAi, paidOnce, run }) {
  return <Card id="s3" className="p-4">
    <Title>{t('attackTitle')}</Title><p className="mt-1 text-sm text-mute">{t('attackText')}</p>
    {revoked && <p className="mt-3 rounded-lg bg-no/10 px-3 py-2 text-sm font-semibold text-no">{t('revokedNote')}</p>}

    <div className={`ai-border mt-3 rounded-2xl p-px ${busy === 'ai' ? 'ai-live' : ''}`}><div className="flex flex-wrap items-center gap-4 rounded-2xl bg-card p-3">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand to-accent text-white"><Icon name="spark" /></span>
      <div className="min-w-[200px] flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{t('ai')}</h3><span className="chip text-accent">{t('liveModel')}</span></div>
        <p className="mt-1 text-sm text-mute">{t('aiText')}</p>{ready && !hasAi && <p className="mt-1 text-xs text-warn">{t('aiNoKey')}</p>}</div>
      <button className="btn primary px-5" disabled={off || !hasAi} onClick={() => run('ai')}>{busy === 'ai' ? <Spinner /> : t('attack')}</button>
    </div></div>

    <div className="mt-3 grid gap-3 sm:grid-cols-3">{ATTACKS.map(([id, rule, icon, code]) =>
      <button key={id} className="attack group" disabled={off || (id === 'retry' && !paidOnce)} onClick={() => run(id)}>
        <span className="flex w-full items-center justify-between text-warn"><Icon name={icon} className="h-6 w-6 transition-transform group-hover:scale-110" /><span className="flex items-center gap-1.5">{id === 'tamper' && <span className="chip text-mute">{t('scripted')}</span>}<span className="chip border-warn/40 font-mono">#{code}</span></span></span>
        <span className="mt-1 block font-bold leading-snug">{t(id)}</span>
        <span className="mt-1 block flex-1 text-sm text-mute">{t(rule)}</span>
        <span className="mt-2 flex items-center gap-2 text-sm font-bold text-warn">{busy === id ? <Spinner /> : <Icon name="bolt" className="h-4 w-4" />}
          {!ready ? t('locked') : id === 'retry' && !paidOnce ? t('needPay') : t('attack')}</span>
      </button>)}</div>
  </Card>;
}
