import React, { useEffect, useRef, useState } from 'react';
import { Card, ExplorerLink, Icon, Spinner } from './ui.jsx';
import { CHECKS, isOwnerAction, isPayment, kindName, outcome, reasonText } from '../lib/model.js';

const TONE = { ok: ['text-ok', 'bg-ok/10', 'border-ok/50 glow-ok', 'check'], blocked: ['text-no', 'bg-no/10', 'border-no/50 glow-no shake', 'x'], error: ['text-warn', 'bg-warn/10', 'border-warn/50', 'alert'] };

/** The contract's checks in order: passed, the one that refused, and the ones never reached. */
function Checklist({ t, code }) {
  const stop = code ? CHECKS.indexOf(code) : CHECKS.length;
  return <div className="mt-4 border-t border-line pt-3"><p className="text-xs font-semibold text-mute">{t('checks')}</p>
    <ol className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">{CHECKS.map((c, i) => {
      const [color, icon] = i < stop ? ['text-ok', 'check'] : i === stop ? ['text-no font-bold', 'x'] : ['text-mute opacity-40', null];
      return <li key={c} className={`rise flex items-center gap-2 text-xs ${color}`} style={{ animationDelay: `${i * .05}s` }}>
        {icon ? <Icon name={icon} className="h-3.5 w-3.5 shrink-0" /> : <span className="mx-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}{t('c' + c)}</li>;
    })}</ol></div>;
}

/** What the running action is doing, step by step, so nobody is left watching a bare spinner. */
function Running({ t, kind, running: { steps }, className }) {
  const [seconds, setSeconds] = useState(0), box = useRef(null);
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const started = Date.now(), tick = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(tick);
  }, []);
  const shown = steps.length ? steps.slice(-6) : [{ key: 'pStart' }];
  return <Card className={className}><div ref={box} className="scroll-mt-32" role="status" aria-live="polite">
    <div className="flex items-center justify-between gap-3">
      <p className="flex items-center gap-3 font-bold"><Spinner />{kindName(t, kind)}</p>
      <span className="chip font-mono text-mute">{seconds}s</span>
    </div>
    <ol className="mt-4 space-y-2 text-sm">{shown.map((s, i) => { const now = i === shown.length - 1;
      return <li key={steps.length - shown.length + i} className={`rise flex items-start gap-2 ${now ? 'font-semibold text-accent' : 'text-mute'}`}>
        {now ? <span className="mx-1 mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-current" /> : <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-ok" />}
        <span>{s.round && <b className="mr-1 font-mono">{s.round}/4</b>}{t(s.key)}</span></li>; })}</ol>
    <p className="mt-4 text-xs text-mute">{t('pHint')}</p>
  </div></Card>;
}

export default function Verdict({ t, unit, last, busy, running }) {
  const shell = 'min-h-[300px] flex-1 p-6';   // fills the column beside the buttons
  if (busy) return <Running t={t} kind={busy} running={running} className={shell} />;
  if (!last) return <Card className={`${shell} grid place-items-center text-center`}>
    <div><div className="vault"><i /><i /><i /><Icon name="lock" className="h-9 w-9" /></div><h3 className="mt-3 font-bold">{t('idle')}</h3><p className="mt-1 text-sm text-mute">{t('idleText')}</p></div></Card>;

  const o = outcome(last), [fg, bg, frame, icon] = TONE[o];
  const title = o === 'blocked' ? t('rejected') : o === 'error' ? t('failed') : isPayment(last) && last.hash ? t('matched') : t('okText');
  return <Card key={last.at || last.hash} role="status" className={`${shell} border ${frame}`}>
    <div className="flex items-start justify-between gap-3">
      <div className={`stamp inline-flex items-center gap-3 rounded-xl px-4 py-2 text-2xl font-extrabold ${bg} ${fg}`}><Icon name={icon} className="h-7 w-7" />{title}</div>
      {o === 'blocked' && last.code && <div className={`text-right ${fg}`}><div className="text-[11px] font-bold uppercase tracking-widest">{t('rule')}</div><div className="font-mono text-4xl font-extrabold leading-none">#{last.code}</div></div>}
    </div>
    <p className="mt-4 text-sm text-mute">{kindName(t, last.kind)}</p>
    {o === 'ok' ? <>{!isOwnerAction(last) && <p className="font-semibold">{t(last.resisted ? 'aiResisted' : 'paidText')}</p>}{last.dataHash && <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-ok"><Icon name="check" className="h-4 w-4 shrink-0" />{t('dataOk')}</p>}{last.hash && <div className="mt-2"><ExplorerLink type="tx" id={last.hash} label={t('explorer')} /></div>}</>
      : <><p className="break-words text-lg font-semibold">{reasonText(t, last)}</p>{o === 'blocked' && <p className="mt-1 text-sm text-mute">{t(last.loop?.paid ? 'loopText' : 'blockedText')}</p>}{o === 'blocked' && [8, 10].includes(last.code) && <p className="mt-2 text-sm font-semibold text-warn">{t('budgetHint')}</p>}</>}
    {isPayment(last) && last.before != null && last.after != null && <p className="mt-3 rounded-lg border border-line px-3 py-2 font-mono text-sm">
      <span className="font-sans text-mute">{t('walletBal')}: </span>{last.before} → <b>{last.after}</b> {unit}{last.before === last.after && <b className="ml-2 font-sans text-ok">{t('unchanged')}</b>}</p>}
    {last.say && <blockquote className="mt-3 border-l-2 border-accent pl-3 text-sm text-mute">{last.say}</blockquote>}
    {isPayment(last) && ((o === 'ok' && last.hash) || (o === 'blocked' && last.code)) && <Checklist t={t} code={last.code} />}
  </Card>;
}
