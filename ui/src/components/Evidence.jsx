import React from 'react';
import { Card, ExplorerLink, Icon, Title } from './ui.jsx';
import { kindName, outcome, reasonText } from '../lib/model.js';
import { downloadReceipt } from '../lib/api.js';

const TONE = { ok: ['text-ok', 'bg-ok/10', 'check'], blocked: ['text-no', 'bg-no/10', 'x'], error: ['text-warn', 'bg-warn/10', 'alert'] };

export default function Evidence({ t, log }) {
  return <Card className="p-5"><Title aside={<span className="chip font-mono text-mute">{log.length}</span>}>{t('evidence')}</Title>
    {!log.length ? <p className="py-8 text-center text-sm text-mute">{t('empty')}</p> :
      <ul className="mt-2 max-h-[420px] divide-y divide-line overflow-auto">{log.map(x => { const [fg, bg, icon] = TONE[outcome(x)];
        return <li key={x.at || x.hash} className="rise flex items-center gap-3 rounded-lg px-1 py-2.5 transition-colors hover:bg-brand/5">
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${bg} ${fg}`}><Icon name={icon} className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{kindName(t, x.kind)}</div>
            {!x.ok && <p className={`break-words text-xs ${fg}`}>{x.code ? `#${x.code} · ` : ''}{reasonText(t, x)}</p>}</div>
          {x.dataHash && <span className="chip hidden text-ok sm:inline-flex" title={`${t('dataOk')}: ${x.dataHash}`}><Icon name="check" className="h-3 w-3" />hash</span>}
          {x.receipt && <button className="chip text-mute hover:text-ink" onClick={() => downloadReceipt(x.receipt)}>{t('rcDownload')}</button>}
          {x.ok && x.hash && <ExplorerLink type="tx" id={x.hash} />}
          {x.at && <time className="shrink-0 font-mono text-xs text-mute">{new Date(x.at).toLocaleTimeString()}</time>}
        </li>; })}</ul>}
  </Card>;
}
