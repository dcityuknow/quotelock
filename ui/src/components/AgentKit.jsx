import React, { useRef, useState } from 'react';
import { Icon } from './ui.jsx';

const ZIP = 'https://github.com/dcityuknow/quotelock/archive/refs/heads/main.zip';
const CONFIG = JSON.stringify({ mcpServers: { quotelock: { command: 'node', args: ['C:/path/to/quotelock-main/mcp.mjs'] } } }, null, 2);

function Snippet({ t, text, wrap }) {
  const [copied, setCopied] = useState(false), ref = useRef(null);
  // A page without clipboard access selects the text instead, so Ctrl+C still works.
  const copy = () => Promise.resolve().then(() => navigator.clipboard.writeText(text))
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => getSelection().selectAllChildren(ref.current));
  return <div className="mt-2 rounded-xl border border-line bg-bg/60 p-3">
    <pre ref={ref} className={`font-mono text-xs leading-relaxed ${wrap ? 'whitespace-pre-wrap break-words' : 'overflow-x-auto'}`}>{text}</pre>
    <div className="mt-2 flex justify-end"><button type="button" className="btn px-3 py-1 text-xs" aria-live="polite" onClick={copy}>{copied ? t('copied') : t('copy')}</button></div>
  </div>;
}

const Step = ({ n, title, children }) => <li className="mt-5">
  <h3 className="flex items-center gap-2 font-bold"><span className="chip text-accent">{n}</span>{title}</h3>{children}</li>;

/** Button plus panel: how to point the visitor's own MCP agent at QuoteLock. Text only, nothing runs from here. */
export default function AgentKit({ t }) {
  const ref = useRef(null);
  const close = () => ref.current.close();
  const note = 'mt-2 text-sm text-mute';
  return <>
    <button type="button" className="btn py-3" aria-haspopup="dialog" onClick={() => ref.current.showModal()}><Icon name="spark" />{t('agBtn')}</button>
    <dialog ref={ref} aria-labelledby="ag-title" onClick={e => e.target === e.currentTarget && close()}
      className="max-h-[90vh] w-[min(640px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-line bg-card p-0 text-left text-ink backdrop:bg-black/70">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3"><h2 id="ag-title" className="text-lg font-bold">{t('agTitle')}</h2>
          <button type="button" className="btn px-2" aria-label={t('agClose')} title={t('agClose')} onClick={close}><Icon name="x" className="h-4 w-4" /></button></div>
        <p className={note}>{t('agIntro')}</p>
        <ol>
          <Step n="1" title={t('agGet')}>
            <a className="btn primary mt-2" href={ZIP}><Icon name="out" className="h-4 w-4" />{t('agZip')}</a><p className={note}>{t('agUnzip')}</p></Step>
          <Step n="2" title={t('agRun')}>
            <p className={note}>{t('agRunText')}</p><p className={note}>{t('agRunOther')} <code className="font-mono text-ink">npm ci --omit=optional && npm start</code></p></Step>
          <Step n="3" title={t('agCfg')}>
            <p className={note}>{t('agCfgText')}</p><Snippet t={t} text={CONFIG} /><p className={note}>{t('agCfgNode')}</p></Step>
          <Step n="4" title={t('agAsk')}>
            <p className={note}>{t('agAskText')}</p><Snippet t={t} text={t('agPrompt')} wrap /></Step>
        </ol>
      </div>
    </dialog>
  </>;
}
