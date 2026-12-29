import React from 'react';
import { Card, Icon } from './ui.jsx';
import { isPayment, outcome } from '../lib/model.js';

const NODES = [['user', 'flow1'], ['spark', 'flow2'], ['lock', 'flow3'], ['check', 'flow4']];
const BUSY_KINDS = ['pay', 'overpay', 'tamper', 'fake', 'retry', 'invent', 'loop', 'ai'];

/** The payment path, lit by what just happened: travelling, delivered, or stopped at the smart account. */
export default function Flow({ t, busy, last }) {
  let state = 'idle';
  if (BUSY_KINDS.includes(busy)) state = 'busy';
  else if (!busy && last && isPayment(last)) state = outcome(last) === 'ok' && last.hash ? 'ok' : outcome(last) === 'blocked' ? 'blocked' : 'idle';

  return <Card className={`flow flow-${state} orbit px-4 py-5`} aria-hidden="true">
    <div key={(last?.at ?? '') + state} className="flex items-start">{NODES.map(([icon, label], i) => {
      const lit = state === 'ok' || (state === 'blocked' && i < 2), stop = state === 'blocked' && i === 2;
      return <React.Fragment key={label}>
        {i > 0 && <div className={`wire ${state === 'ok' || (state === 'blocked' && i <= 2) ? 'wire-lit' : ''} ${state === 'blocked' && i === 3 ? 'wire-cut' : ''}`} style={{ '--d': `${(i - 1) * .25}s` }}><span className="packet" /></div>}
        <div className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center sm:w-28">
          <span className={`node ${lit ? 'node-ok' : ''} ${stop ? 'node-no' : ''} ${state === 'busy' ? 'node-busy' : ''}`} style={{ '--d': `${i * .25}s` }}>
            <Icon name={stop ? 'x' : icon} className="h-5 w-5" />
            {stop && <><i className="ring" /><i className="ring" style={{ animationDelay: '.5s' }} /></>}
            {state === 'ok' && i === 3 && <>{Array.from({ length: 10 }, (_, n) => <b key={n} className="spark" style={{ '--a': `${n * 36}deg` }} />)}</>}
          </span>
          <span className={`text-[11px] font-semibold leading-tight ${stop ? 'text-no' : lit ? 'text-ok' : 'text-mute'}`}>{stop && last.code ? `${t('rule')} #${last.code}` : t(label)}</span>
        </div></React.Fragment>;
    })}</div>
  </Card>;
}
