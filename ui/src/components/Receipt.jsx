import React, { useState } from 'react';
import { Card, Icon, Spinner, Title } from './ui.jsx';
import { checkReceipt, downloadReceipt } from '../lib/api.js';

const CHECKS = [['signed', 'rcSigned'], ['data', 'rcData'], ['chain', 'rcChain']];

/** The proof of one purchase, checked on request: as received, or with one character of the data altered. */
export default function Receipt({ t, receipt }) {
  const [result, setResult] = useState(null), [busy, setBusy] = useState(false);
  async function check(tamper) {
    setBusy(true);
    try { setResult({ tamper, ...await checkReceipt(receipt, tamper) }); }
    catch (e) { setResult({ error: e.message }); }
    finally { setBusy(false); }
  }
  return <Card className="p-5">
    <Title aside={busy && <Spinner />}>{t('rcTitle')}</Title>
    <p className="mt-1 text-xs text-mute">{t('rcText')}</p>
    <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-line bg-bg/70 p-3 font-mono text-[11px] text-accent">{result?.tamper ? receipt.data.replace('sample', 'sampIe') : receipt.data}</pre>
    <div className="mt-3 flex flex-wrap gap-2">
      <button className="btn primary" disabled={busy} onClick={() => check(false)}>{t('rcVerify')}</button>
      <button className="btn" disabled={busy} onClick={() => check(true)}>{t('rcTamper')}</button>
      <button className="btn" onClick={() => downloadReceipt(receipt)}>{t('rcDownload')}</button>
    </div>
    {result?.error && <p className="mt-3 text-sm text-warn">{result.error}</p>}
    {result && !result.error && <div className="mt-3 text-sm" role="status">
      {result.tamper && <p className="mb-1 font-semibold text-warn">{t('rcAltered')}</p>}
      <ul className="space-y-1">{CHECKS.map(([k, label]) => { const v = result[k];
        return <li key={k} className={`flex items-center gap-2 ${v === null ? 'text-warn' : v ? 'text-ok' : 'font-bold text-no'}`}>
          <Icon name={v === null ? 'alert' : v ? 'check' : 'x'} className="h-4 w-4 shrink-0" />{t(label)}{v === null && ` (${t('rcUnknown')})`}{v === false && `: ${t('rcFailed')}`}</li>; })}</ul></div>}
  </Card>;
}
