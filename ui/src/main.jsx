import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { langs, translator } from './i18n.js';
import { doAction, getProgress, getState } from './lib/api.js';
import Header from './components/Header.jsx';
import StatusBar from './components/StatusBar.jsx';
import { AttackDeck, BuyCard } from './components/Actions.jsx';
import Duel from './components/Duel.jsx';
import Receipt from './components/Receipt.jsx';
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

/** Shown before setup so a first visitor sees the point at once. Labelled as an illustration: nothing was sent. */
const example = token => { const price = token === 'USDC' ? 0.1 : 1, quoted = { amount: price, to: 'seller', signer: 'registered' };
  return { ok: false, code: 3, token, signed: quoted, asked: { ...quoted, amount: price * 3 / 2 }, cap: { status: 'paid' } }; };

function App() {
  const [data, setData] = useState({ log: [] });
  const [lang, setLang] = useState(() => langs.some(l => l[0] === load('lang')) ? load('lang') : 'en');
  const [dark, setDark] = useState(load('ql-theme') !== 'light');
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState(-1);
  const [running, setRunning] = useState({ steps: [], round: 0 });
  const [tab, setTab] = useState('tabDemo');
  const { ready, revoked, contract, token = 'XLM' } = data, log = data.log.filter(x => (x.token ?? 'XLM') === token), last = log[0];
  const bought = log.find(x => x.receipt);   // stays on screen while attacks run after it
  const t = translator(lang, token);
  useSpotlight();

  // A first visit sets itself up, so the only thing left to do is try it. A failure leaves the button for a retry.
  useEffect(() => { open().catch(e => setData({ log: [{ kind: 'setup', ok: false, note: e.message }] })); }, []);
  useEffect(() => { document.documentElement.lang = lang; keep('lang', lang); }, [lang]);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); keep('ql-theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { if (step < 0) keep('toured', 1); }, [step]);

  async function open() {
    let s = await getState();
    // Reloaded while a setup is still running: follow that one instead of starting another.
    if (s.settingUp) {
      setBusy('setup');
      while (s.settingUp) { setData(s); setProgress(s.progress); await new Promise(done => setTimeout(done, 700)); s = await getState(); }
      setBusy(null);
    }
    setData(s);
    if (!s.ready && !s.log.length) run('setup');
  }

  async function run(kind) {
    setBusy(kind); setProgress(0);
    setRunning({ steps: [], round: 0 });
    let live = true;
    const poll = setInterval(() => getProgress().then(p => { if (live) { setRunning(p); if (kind === 'setup') setProgress(p.percent); } }).catch(() => {}), 500);
    try { setData(await doAction(kind)); }
    catch (e) { setData(d => ({ ...d, log: [{ kind, ok: false, note: e.message, at: new Date().toISOString() }, ...d.log] })); }
    finally { live = false; clearInterval(poll); setBusy(null); }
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
      {(tab === 'tabDemo' || tab === 'tabOwner') && <>
        <div className="flex items-center justify-end gap-2 text-sm"><span className="text-mute">{t('payWith')}</span>
          <div role="group" className="inline-flex rounded-xl border border-line p-1">{['XLM', 'USDC'].map(c => <button key={c} aria-pressed={token === c} disabled={!!busy} onClick={() => token !== c && run('token-' + c)}
            className={`rounded-lg px-4 py-1 font-bold transition ${token === c ? 'bg-brand text-white' : 'text-mute hover:text-ink'}`}>{c}</button>)}</div></div>
        <StatusBar {...{ t, data: { ...data, log }, busy, progress, run }} />
      </>}
      {/* The hosted page puts its wallet controls here (web/wallet.mjs), so this element always stays mounted. */}
      <div id="owner-panel" hidden={tab !== 'tabOwner'} />
      {/* The local server has no wallet controls of its own: they live on /wallet. */}
      {tab === 'tabOwner' && !globalThis.quotelockWallet && <div className="text-center"><a className="btn primary inline-block" href="/wallet">{t('walletLink')}</a></div>}
      {tab === 'tabDemo' && ready && !busy && <Duel t={t} last={last} />}
      {tab === 'tabDemo' && !ready && <Duel t={t} note={t('example')} last={example(token)} />}
      {tab === 'tabDemo' && ready && <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <BuyCard {...actions} />
          <AttackDeck {...actions} loopStep={running.round} revoked={revoked} hasAi={data.ai} paidOnce={log.some(x => x.kind === 'pay' && x.ok)} />
        </div>
        <aside id="s4" className="flex flex-col gap-4 lg:col-span-5">
          <Verdict t={t} unit={token} last={last} busy={['setup', 'reset'].includes(busy) ? null : busy} running={running} />
          {bought && <Receipt key={bought.at} t={t} receipt={bought.receipt} />}
          <QuotePanel key={token} t={t} unit={token} contract={contract} ready={ready} />
        </aside>
      </div>}
      {tab === 'tabLog' && <Evidence t={t} log={data.log} />}
      {tab === 'tabHow' && <><Compare t={t} /><SellerPath t={t} /><RuleGrid t={t} active={0} /><ThreatModel t={t} /></>}
    </main>
    <Tour t={t} step={step} setStep={setStep} />
  </div>;
}
createRoot(document.getElementById('root')).render(<App />);
