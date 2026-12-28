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
  const [step, setStep] = useState(-1);
  const [tab, setTab] = useState('tabDemo');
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
    <Header {...{ t, lang, setLang, dark, setDark }} onGuide={() => { setTab('tabDemo'); setStep(0); }} onReset={() => run('reset')} busy={!!busy} />
    <nav className="mx-auto flex max-w-[1100px] gap-1 overflow-x-auto border-b border-line px-4 sm:px-6">
      {['tabDemo', 'tabOwner', 'tabLog', 'tabHow'].map(k => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}
        className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-bold transition ${tab === k ? 'border-accent text-ink' : 'border-transparent text-mute hover:text-ink'}`}>{t(k)}</button>)}
    </nav>
    <main className="mx-auto max-w-[1100px] space-y-4 px-4 py-5 sm:px-6">
      {tab === 'tabDemo' && <div className="space-y-4">
        {!ready && <div className="text-center"><p className="hero text-2xl font-extrabold tracking-tight sm:text-3xl">{t('headline')}</p><p className="mx-auto mt-2 max-w-2xl text-sm text-mute">{t('sub')}</p></div>}
        <Flow t={t} busy={busy} last={last} />
      </div>}
      {(tab === 'tabDemo' || tab === 'tabOwner') && <StatusBar {...{ t, data, busy, progress, run }} />}
      {/* The hosted page puts its wallet controls here (web/wallet.mjs), so this element always stays mounted. */}
      <div id="owner-panel" hidden={tab !== 'tabOwner'} />
      {tab === 'tabDemo' && ready && <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <BuyCard {...actions} />
          <AttackDeck {...actions} revoked={revoked} hasAi={data.ai} paidOnce={log.some(x => x.kind === 'pay' && x.ok)} />
        </div>
        <aside id="s4" className="space-y-4 lg:sticky lg:top-24 lg:col-span-5">
          <Verdict t={t} last={last} busy={busy && !['setup', 'reset'].includes(busy)} />
        </aside>
      </div>}
      {tab === 'tabLog' && <><Evidence t={t} log={log} /><QuotePanel t={t} contract={contract} ready={ready} /></>}
      {tab === 'tabHow' && <><Compare t={t} /><SellerPath t={t} /><RuleGrid t={t} active={0} /><ThreatModel t={t} /></>}
    </main>
    <Tour t={t} step={step} setStep={setStep} />
  </div>;
}
createRoot(document.getElementById('root')).render(<App />);
