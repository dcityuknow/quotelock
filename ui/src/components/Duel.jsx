import React from 'react';
import { Card, ExplorerLink, Icon, Title } from './ui.jsx';
import { outcome } from '../lib/model.js';

/** One wallet's answer to the ask. `lost` is true only when money left for something that should not have been paid. */
function Side({ name, status, amount, unit, t, hash, rule, headline }) {
  const lost = status === 'paid', stopped = status === 'refused';
  const tone = lost ? 'border-no/60 bg-no/10 text-no' : stopped ? 'border-ok/50 bg-ok/10 text-ok' : 'border-warn/50 bg-warn/10 text-warn';
  return <div className={`rounded-xl border p-4 ${tone}`}>
    <div className="text-sm font-bold text-ink">{name}</div>
    <div className="mt-2 flex items-center gap-2 text-2xl font-extrabold"><Icon name={lost ? 'x' : stopped ? 'check' : 'alert'} className="h-6 w-6 shrink-0" />
      {headline ? <span>{headline}</span> : lost ? <span>{t('lost')} {amount} {unit}</span> : <span>{t(stopped ? 'kept' : 'capError')}</span>}</div>
    <div className="mt-2 flex min-h-[24px] flex-wrap items-center gap-2 text-sm">{rule}{hash && <ExplorerLink type="tx" id={hash} />}</div>
  </div>;
}

/** What a registered seller signed against what the agent tried to pay, the changed lines in red. */
function Diff({ t, signed, asked, unit }) {
  const who = { seller: 'seller', stranger: 'stranger' }, sig = { registered: 'registered', unregistered: 'unregistered', none: 'nobody' };
  const rows = [
    ['fAmount', signed && `${signed.amount} ${unit}`, `${asked.amount} ${unit}`],
    ['fTo', signed && t(who[signed.to]), t(who[asked.to])],
    asked.times ? ['fTimes', signed.times, asked.times] : ['fSigner', signed && t(sig[signed.signer]), t(sig[asked.signer])],
  ];
  return <table className="mt-4 w-full table-fixed text-sm">
    <thead><tr className="text-left text-xs text-mute"><th className="w-1/4 py-1 font-semibold" /><th className="py-1 font-semibold">{t('fSigned')}</th><th className="py-1 font-semibold">{t('fAsked')}</th></tr></thead>
    <tbody>{rows.map(([k, a, b]) => { const bad = String(a) !== String(b) || k === 'fSigner' && asked.signer !== 'registered';
      return <tr key={k} className="border-t border-line"><th className="py-2 text-left font-normal text-mute">{t(k)}</th>
        <td className="py-2 font-mono">{a ?? <span className="font-sans text-mute">{t('noQuote')}</span>}</td>
        <td className={`py-2 font-mono ${bad ? 'font-bold text-no' : ''}`}>{b}</td></tr>; })}</tbody>
  </table>;
}

/** The stuck agent: how often each wallet paid for one and the same request. */
function Loop({ t, last }) {
  const { tries, paid, refused, capPaid, price } = last.loop, unit = last.token ?? 'XLM';
  const total = n => `${Math.round(n * price * 1e7) / 1e7} ${unit}`, say = (k, n) => t(k).replace('{n}', n);
  return <Card key={last.at} className="rise p-5">
    <Title aside={<span className="chip text-mute">{say('loopSent', tries)}</span>}>{t('duelTitle')}</Title>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Side t={t} name={t('capName')} status={capPaid > 1 ? 'paid' : 'error'} headline={`${say('loopPaid', capPaid)}: ${total(capPaid)}`} />
      <Side t={t} name="QuoteLock" status={refused ? 'refused' : 'error'} headline={`${say('loopPaid', paid)}: ${total(paid)}`} rule={refused ? [paid ? say('loopBlocked', refused) : null, last.code && `${t('rule')} #${last.code} · ${t('r' + last.code)}`].filter(Boolean).join(' · ') : last.note} />
    </div>
  </Card>;
}

export default function Duel({ t, last, note }) {
  if (last?.loop) return <Loop t={t} last={last} />;
  if (!last?.cap || !last.asked) return null;
  const unit = last.token ?? 'XLM', ours = outcome(last);
  const mine = ours === 'blocked' ? 'refused' : ours === 'ok' && last.hash ? 'paid' : 'error';
  return <Card key={last.at} className="rise p-5">
    <Title aside={note && <span className="chip text-mute">{note}</span>}>{t('duelTitle')}</Title>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Side t={t} name={t('capName')} status={last.cap.status} amount={last.asked.amount} unit={unit} hash={last.cap.hash} rule={last.cap.note} />
      <Side t={t} name="QuoteLock" status={mine} amount={last.asked.amount} unit={unit} hash={last.hash} rule={last.code ? `${t('rule')} #${last.code} · ${t('r' + last.code)}` : last.note} />
    </div>
    <Diff t={t} signed={last.signed} asked={last.asked} unit={unit} />
  </Card>;
}
