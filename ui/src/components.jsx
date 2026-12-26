import React, { useState, useLayoutEffect } from 'react';

const P = { lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2', check: 'M5 13l4 4L19 7', stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9l6 6M15 9l-6 6',
  alert: 'M12 3l10 18H2zM12 10v4M12 18h.01', bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-4 4-6 8-6s7 2 8 6', redo: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10' };
export const Icon = ({ name, className = 'h-5 w-5' }) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;

/** A rule code from the contract means "blocked"; anything else that failed is an error. */
export const outcome = x => x.ok ? 'ok' : (x.code >= 1 && x.code <= 9) || x.refused ? 'blocked' : 'error';
const tone = { ok: ['text-ok', 'bg-ok/10', 'check'], blocked: ['text-no', 'bg-no/10', 'stop'], error: ['text-warn', 'bg-warn/10', 'alert'] };
const owner = x => ['deploy', 'revoke', 'restore'].includes(x.kind);
export const kindName = (t, k) => t({ deploy: 'setupTitle', pay: 'buyTitle' }[k] || k);
const detail = (t, x) => x.note === 'payFirst' ? t('payFirst') : outcome(x) === 'blocked' ? (x.code ? `#${x.code} ${t('r' + x.code)}` : t('noRule')) : x.note;
const TxLink = ({ hash }) => <a className="font-mono text-xs text-brand underline" href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noopener">{hash.slice(0, 8)}…{hash.slice(-6)} ↗</a>;

export function Stat({ label, children, action }) {
  return <div className="flex min-h-[84px] items-center justify-between gap-3 px-5 py-3">
    <div className="min-w-0"><div className="text-sm text-mute">{label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{children}</div></div>{action}</div>;
}

export function Flow({ t, last }) {
  const state = last && ['pay', 'retry'].includes(last.kind) ? outcome(last) : null;
  return <ol className="my-3 grid grid-cols-4 gap-2">{[1, 2, 3, 4].map(i => {
    const c = state === 'ok' ? 'border-ok text-ok' : state === 'blocked' && i <= 3 ? (i === 3 ? 'border-no text-no' : 'border-ok text-ok') : 'border-line text-mute';
    return <li key={i} className={`border-t-4 pt-2 text-xs font-semibold ${c}`}>{t('flow' + i)}</li>;
  })}</ol>;
}

export function AttackCard({ t, id, rule, icon, code, hint, disabled, busy, run }) {
  return <div className="flex flex-col rounded-xl border border-warn/40 bg-warn/5 p-4">
    <div className="flex items-center justify-between text-warn"><Icon name={icon} className="h-6 w-6" /><span className="rounded-full border border-warn/40 px-2 py-0.5 text-xs font-bold">#{code}</span></div>
    <h3 className="mt-3 font-bold leading-snug">{t(id)}</h3><p className="mt-1 flex-1 text-sm text-mute">{t(rule)}</p>
    <button className="btn mt-4 border-warn text-warn hover:bg-warn/10" disabled={disabled} onClick={() => run(id)}>{busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : t('attack')}</button>
    {hint && <p className="mt-2 text-center text-xs text-mute">{hint}</p>}
  </div>;
}

export function Verdict({ t, last, busy }) {
  const o = last && outcome(last);
  if (busy) return <div className="card grid min-h-[216px] place-items-center p-6"><span className="h-12 w-12 animate-spin rounded-full border-4 border-brand border-t-transparent" /></div>;
  if (!o) return <div className="card grid min-h-[216px] place-items-center border-dashed p-6 text-center">
    <div><Icon name="lock" className="mx-auto h-10 w-10 text-mute" /><h3 className="mt-3 font-bold">{t('idle')}</h3><p className="mt-1 text-sm text-mute">{t('idleText')}</p></div></div>;
  const [fg, bg, icon] = tone[o];
  const title = o === 'ok' ? (owner(last) || !last.hash ? t('okText') : t('paid')) : t(o === 'blocked' ? 'blocked' : 'failed');
  return <div key={last.at || last.hash} role="status" className={`card min-h-[216px] border-2 border-current p-6 ${fg} ${o === 'blocked' ? 'shake' : ''}`}>
    <div className={`stamp inline-flex items-center gap-3 rounded-xl px-4 py-2 text-2xl font-extrabold ${bg}`}><Icon name={icon} className="h-8 w-8" />{title}</div>
    <p className="mt-4 font-semibold text-ink">{kindName(t, last.kind)}</p>
    {o === 'ok' ? <>{!owner(last) && <p className="text-sm text-mute">{t(last.resisted ? 'aiResisted' : 'paidText')}</p>}{last.hash && <div className="mt-2"><TxLink hash={last.hash} /></div>}</>
      : <><p className="mt-1 break-words text-sm">{detail(t, last)}</p>{o === 'blocked' && <p className="mt-2 text-sm text-mute">{t('blockedText')}</p>}</>}
    {last.say && <blockquote className="mt-3 border-l-4 border-line pl-3 text-sm text-mute">{last.say}</blockquote>}
  </div>;
}

export function Activity({ t, log }) {
  return <div className="card p-5"><h2 className="font-bold">{t('log')}</h2>
    {!log.length ? <p className="py-8 text-center text-sm text-mute">{t('empty')}</p> :
      <ul className="mt-2 max-h-[420px] divide-y divide-line overflow-auto">{log.map((x, i) => { const [fg, bg, icon] = tone[outcome(x)];
        return <li key={(x.at || x.hash) + i} className="flex gap-3 py-3">
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${bg} ${fg}`}><Icon name={icon} className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><div className="flex justify-between gap-2 text-sm font-semibold"><span>{kindName(t, x.kind)}</span>{x.at && <time className="shrink-0 font-normal text-mute">{new Date(x.at).toLocaleTimeString()}</time>}</div>
            {x.ok ? x.hash && <TxLink hash={x.hash} /> : <p className={`break-words text-xs ${fg}`}>{detail(t, x)}</p>}</div>
        </li>; })}</ul>}
  </div>;
}

export function Tour({ t, step, setStep }) {
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    if (step < 0) return setBox(null);
    const el = document.getElementById('s' + (step + 1));
    el.scrollIntoView({ block: 'nearest' });
    const measure = () => setBox(el.getBoundingClientRect());
    measure(); addEventListener('resize', measure); addEventListener('scroll', measure, true);
    const esc = e => e.key === 'Escape' && setStep(-1); addEventListener('keydown', esc);
    return () => { removeEventListener('resize', measure); removeEventListener('scroll', measure, true); removeEventListener('keydown', esc); };
  }, [step]);
  if (step < 0 || !box) return null;
  const below = box.bottom + 180 < innerHeight;
  return <><div className="pointer-events-none fixed z-40 rounded-2xl shadow-[0_0_0_9999px_rgb(8_10_28/.65)] ring-4 ring-sun" style={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12 }} />
    <div role="dialog" className="card fixed z-50 w-80 p-5" style={{ left: Math.max(12, Math.min(box.left, innerWidth - 332)), top: below ? box.bottom + 16 : Math.max(12, box.top - 172) }}>
      <p className="text-sm">{t('g' + (step + 1))}</p><div className="mt-4 flex items-center gap-2"><span className="mr-auto text-xs text-mute">{step + 1}/4</span>
        <button className="btn" onClick={() => setStep(-1)}>{t('skip')}</button><button className="btn primary" onClick={() => setStep(step === 3 ? -1 : step + 1)}>{t(step === 3 ? 'done' : 'next')}</button></div></div></>;
}
