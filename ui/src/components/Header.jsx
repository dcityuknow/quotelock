import React from 'react';
import { langs } from '../i18n.js';
import { Icon, Logo } from './ui.jsx';

export default function Header({ t, lang, setLang, dark, setDark, onGuide, onReset, busy }) {
  // On the hosted page web/wallet.mjs provides the wallet; the local server sends you to that page to connect.
  const wallet = globalThis.quotelockWallet, address = wallet?.address();
  return <header className="top-0 z-30 sm:sticky border-b border-line bg-bg/70 backdrop-blur-xl">
    <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
      <Logo className="h-10 w-10 rounded-xl shadow-glow" />
      <div className="mr-auto min-w-0"><div className="flex items-center gap-2"><h1 className="text-lg font-extrabold leading-tight">QuoteLock</h1><span className="chip text-mute">{t('network')}</span></div>
        <p className="text-sm text-mute">{t('tagline')}</p></div>
      <button className="btn primary order-last" disabled={busy} title={address} onClick={() => wallet ? wallet.connect() : location.assign('/wallet')}>
        {address ? `${address.slice(0, 4)}…${address.slice(-4)}` : t('walletLink')}</button>
      <button className="btn" disabled={busy} onClick={onReset}>{t('reset')}</button>
      <button className="btn" onClick={onGuide}>{t('guide')}</button>
      <select className="btn" aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}>{langs.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <button className="btn" aria-label={t('theme')} title={t('theme')} onClick={() => setDark(!dark)}><Icon name="moon" /></button>
    </div>
  </header>;
}
