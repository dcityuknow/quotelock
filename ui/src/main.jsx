import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { langs, translator } from './i18n.js';
import { doAction, getState } from './lib/api.js';
import Header from './components/Header.jsx';
import StatusBar from './components/StatusBar.jsx';
import { AttackDeck, BuyCard } from './components/Actions.jsx';
import Verdict from './components/Verdict.jsx';
import QuotePanel from './components/QuotePanel.jsx';
import Evidence from './components/Evidence.jsx';
import { RuleGrid, ThreatModel } from './components/Rules.jsx';
import Tour from './components/Tour.jsx';
import { Compare, SellerPath } from './components/Compare.jsx';
import Flow from './components/Flow.jsx';
import Backdrop from './components/Backdrop.jsx';
import { useSpotlight } from './lib/effects.js';

const load = (k, d) => { try { return localStorage[k] ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage[k] = v; } catch {} };

function App() {
  const [data, setData] = useState({ log: [] });
  const [lang, setLang] = useState(() => langs.some(l => l[0] === load('lang')) ? load('lang') : 'vi');
  const [dark, setDark] = useState(load('ql-theme') !== 'light');
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState(load('toured') ? -1 : 0);
  const t = translator(lang), { ready, revoked, contract, log } = data, last = log[0];
  useSpotlight();

  useEffect(() => { getState().then(setData).catch(e => setData({ log: [{ kind: 'setup', ok: false, note: e.message }] })); }, []);
  useEffect(() => { document.documentElement.lang = lang; keep('lang', lang); }, [lang]);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); keep('ql-theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { if (step < 0) keep('toured', 1); }, [step]);

  async function run(kind) {
    setBusy(kind); setProgress(0);
    const poll = kind === 'setup' && setInterval(() => getState().then(s => setProgress(s.progress)).catch(() => {}), 700);
    try { setData(await doAction(kind)); }
    catch (e) { setData(d => ({ ...d, log: [{ kind, ok: false, note: e.message, at: new Date().toISOString() }, ...d.log] })); }
    finally { clearInterval(poll); setBusy(null); }
  }
  const actions = { t, run, busy, ready, off: !ready || !!busy };

  return <div className="min-h-screen font-sans text-ink">
    <Backdrop />
    <Header {...{ t, lang, setLang, dark, setDark }} onGuide={() => setStep(0)} onReset={() => run('reset')} busy={!!busy} />
    <main className="mx-auto max-w-[1360px] space-y-3 px-4 py-3 sm:px-6">
      <div className="enter grid items-center gap-3 lg:grid-cols-12">
        <div className="lg:col-span-5"><p className="hero text-2xl font-extrabold tracking-tight xl:text-[34px] xl:leading-[1.15]">{t('headline')}</p><p className="mt-1 text-sm text-mute">{t('sub')}</p></div>
        <div className="lg:col-span-7"><Flow t={t} busy={busy} last={last} /></div>
      </div>
      <div className="enter" style={{ animationDelay: '.08s' }}><StatusBar {...{ t, data, busy, progress, run }} /></div>
      <div className="enter grid items-start gap-4 lg:grid-cols-12" style={{ animationDelay: '.16s' }}>
        <div className="space-y-4 lg:col-span-7">
          <BuyCard {...actions} />
          <AttackDeck {...actions} revoked={revoked} hasAi={data.ai} paidOnce={log.some(x => x.kind === 'pay' && x.ok)} />
        </div>
        <aside id="s4" className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
          <Verdict t={t} last={last} busy={busy && !['setup', 'reset'].includes(busy)} />
          <QuotePanel t={t} contract={contract} ready={ready} />
        </aside>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7"><Compare t={t} /></div>
        <div className="lg:col-span-5"><SellerPath t={t} /></div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7"><Evidence t={t} log={log} /></div>
        <div className="space-y-4 lg:col-span-5"><RuleGrid t={t} active={!busy && last && !last.ok ? last.code : 0} /><ThreatModel t={t} /></div>
      </div>
    </main>
    <Tour t={t} step={step} setStep={setStep} />
  </div>;
}
createRoot(document.getElementById('root')).render(<App />);
