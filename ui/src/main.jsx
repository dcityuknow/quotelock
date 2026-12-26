import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { langs, translator } from './i18n.js';
import { Icon, Stat, Flow, AttackCard, Verdict, Activity, Tour } from './components.jsx';

const load = (k, d) => { try { return localStorage[k] ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage[k] = v; } catch {} };
const getState = async () => (await fetch('/api/state')).json();
const ATTACKS = [['tamper', 'tamperRule', 'bolt', 3], ['fake', 'fakeRule', 'user', 2], ['retry', 'retryRule', 'redo', 6]];

function App() {
  const [data, setData] = useState({ log: [] });
  const [lang, setLang] = useState(() => langs.some(l => l[0] === load('lang')) ? load('lang') : 'vi');
  const [dark, setDark] = useState(load('theme') === 'dark');
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState(load('toured') ? -1 : 0);
  const [copied, setCopied] = useState(false);
  const t = translator(lang), { ready, revoked, contract, balance, log } = data, last = log[0];

  useEffect(() => { getState().then(setData).catch(e => setData({ log: [{ kind: 'setup', ok: false, note: e.message }] })); }, []);
  useEffect(() => { document.documentElement.lang = lang; keep('lang', lang); }, [lang]);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); keep('theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { if (step < 0) keep('toured', 1); }, [step]);

  // Same calls as before: POST /api/do/<action>, and poll /api/state during setup.
  async function run(kind) {
    setBusy(kind); setProgress(0);
    const poll = kind === 'setup' && setInterval(() => getState().then(s => setProgress(s.progress)).catch(() => {}), 700);
    try {
      const r = await fetch('/api/do/' + kind, { method: 'POST', headers: { 'x-quotelock': '1' } }), j = await r.json();
      if (!r.ok) throw Error(j.error);
      setData(j);
    } catch (e) { setData(d => ({ ...d, log: [{ kind, ok: false, note: e.message, at: new Date().toISOString() }, ...d.log] })); }
    finally { clearInterval(poll); setBusy(null); }
  }
  const off = !ready || !!busy, paidOnce = log.some(x => x.kind === 'pay' && x.ok);

  return <div className="min-h-screen bg-bg font-sans text-ink">
    <header className="border-b border-line bg-card"><div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink text-sun dark:bg-sun dark:text-bg"><Icon name="lock" /></span>
      <span className="text-xl font-extrabold">QuoteLock</span><span className="mr-auto rounded-full border border-line px-3 py-1 text-xs font-semibold text-mute">{t('network')}</span>
      <button className="btn" onClick={() => setStep(0)}>{t('guide')}</button>
      <select className="btn" aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}>{langs.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <button className="btn" aria-label={t('theme')} title={t('theme')} onClick={() => setDark(!dark)}><Icon name="moon" /></button>
    </div></header>
    <main className="mx-auto max-w-[1360px] px-6 pb-16">
      <div className="py-5"><h1 className="text-3xl font-extrabold tracking-tight xl:text-4xl">{t('headline')}</h1><p className="mt-2 text-base text-mute">{t('sub')}</p></div>
      <section className="card grid divide-line md:grid-cols-3 md:divide-x">
        <Stat label={t('contract')} action={contract && <button className="btn" onClick={() => navigator.clipboard.writeText(contract).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{t(copied ? 'copied' : 'copy')}</button>}>
          {contract ? <a className="font-mono text-lg hover:underline" href={`https://stellar.expert/explorer/testnet/contract/${contract}`} target="_blank" rel="noopener">{contract.slice(0, 6)}…{contract.slice(-6)}</a> : <span className="text-mute">—</span>}</Stat>
        <Stat label={t('balance')}>{balance ?? <span className="text-mute">—</span>} <span className="text-base text-mute">XLM</span></Stat>
        <Stat label={t('agent')} action={ready && <button className={`btn ${revoked ? 'primary' : 'text-no'}`} disabled={off} onClick={() => run(revoked ? 'restore' : 'revoke')}>{t(revoked ? 'restore' : 'revoke')}</button>}>
          <span className={`flex items-center gap-2 text-xl ${!ready ? 'text-mute' : revoked ? 'text-no' : 'text-ok'}`}><span className="h-3 w-3 rounded-full bg-current" />{t(!ready ? 'offline' : revoked ? 'revoked' : 'active')}</span></Stat>
      </section>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <section id="s1" className="card px-5 py-3"><div className="flex flex-wrap items-center gap-4">
            <div className="mr-auto"><h2 className="flex items-center gap-2 text-lg font-bold">{ready && <Icon name="check" className="h-5 w-5 text-ok" />}{t(ready ? 'ready' : 'setupTitle')}</h2>{!ready && <p className="text-sm text-mute">{t('setupText')}</p>}</div>
            {!ready && <button className="btn primary px-6 py-3" disabled={!!busy} onClick={() => run('setup')}>{t('setup')}</button>}
            <button className="btn" disabled={!!busy} onClick={() => run('reset')}>{t('reset')}</button></div>
            {busy === 'setup' && <div className="mt-4" aria-live="polite"><div className="flex justify-between text-sm"><span>{t('wait')}</span><b>{progress}%</b></div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: progress + '%' }} /></div></div>}
          </section>
          <section id="s2" className="card p-5"><h2 className="text-lg font-bold">{t('buyTitle')}</h2><p className="text-sm text-mute">{t('buyText')}</p>
            <Flow t={t} last={last} />
            <button className="btn primary w-full py-3 text-base" disabled={off} onClick={() => run('pay')}>{busy === 'pay' && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}{t('pay')}</button>
            {!ready && <p className="mt-2 text-center text-xs text-mute">{t('locked')}</p>}
          </section>
          <section id="s3" className="card p-5"><h2 className="text-lg font-bold">{t('attackTitle')}</h2><p className="text-sm text-mute">{t('attackText')}</p>
            {revoked && <p className="mt-3 rounded-lg bg-no/10 px-3 py-2 text-sm font-semibold text-no">{t('revokedNote')}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand/40 bg-brand/5 p-4">
              <div className="min-w-[220px] flex-1"><h3 className="font-bold">{t('ai')}</h3><p className="text-sm text-mute">{t('aiText')}</p>{ready && !data.ai && <p className="text-xs text-warn">{t('aiNoKey')}</p>}</div>
              <button className="btn primary" disabled={off || !data.ai} onClick={() => run('ai')}>{busy === 'ai' ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : t('attack')}</button></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">{ATTACKS.map(([id, rule, icon, code]) =>
              <AttackCard key={id} {...{ t, id, rule, icon, code, run }} busy={busy === id} disabled={off || (id === 'retry' && !paidOnce)} hint={!ready ? t('locked') : id === 'retry' && !paidOnce ? t('needPay') : ''} />)}</div>
          </section>
        </div>
        <aside id="s4" className="space-y-4 lg:sticky lg:top-6 lg:col-span-5"><h2 className="sr-only">{t('verdict')}</h2>
          <Verdict t={t} last={last} busy={busy && !['setup', 'reset'].includes(busy)} /><Activity t={t} log={log} /></aside>
      </div>
    </main>
    <Tour t={t} step={step} setStep={setStep} />
  </div>;
}
createRoot(document.getElementById('root')).render(<App />);
