import React, { useRef, useState } from 'react';
import { Icon } from './ui.jsx';

const ZIP = 'https://github.com/dcityuknow/quotelock/archive/refs/heads/main.zip';
const SERVER = { command: 'node', args: ['C:/path/to/quotelock-main/mcp.mjs'] };
const json = value => JSON.stringify(value, null, 2);
const COMMON = json({ mcpServers: { quotelock: SERVER } });
/** Same server, each tool's own file and shape: [name, where to paste, text]. */
const CLIENTS = [
  ['Claude Desktop', 'Settings → Developer → Edit Config', COMMON],
  ['Cursor', '~/.cursor/mcp.json', COMMON],
  ['VS Code', 'Command Palette → MCP: Open User Configuration', json({ servers: { quotelock: { type: 'stdio', ...SERVER } } })],
  ['Codex', '~/.codex/config.toml', `[mcp_servers.quotelock]\ncommand = "${SERVER.command}"\nargs = ${JSON.stringify(SERVER.args)}`],
  ['Gemini CLI', '~/.gemini/settings.json', COMMON],
];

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
  const [client, setClient] = useState(0), [name, where, config] = CLIENTS[client];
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
            <p className={note}>{t('agCfgText')}</p>
            <div role="group" className="mt-3 flex flex-wrap gap-2">{CLIENTS.map(([label], i) =>
              <button key={label} type="button" aria-pressed={client === i} onClick={() => setClient(i)} className={`chip ${client === i ? 'border-accent text-accent' : 'text-mute hover:text-ink'}`}>{label}</button>)}</div>
            <p className="mt-2 font-mono text-xs">{where}</p>
            <Snippet key={name} t={t} text={config} /><p className={note}>{t('agCfgNode')}</p><p className={note}>{t('agCfgMore')}</p></Step>
          <Step n="4" title={t('agAsk')}>
            <p className={note}>{t('agAskText')}</p><Snippet t={t} text={t('agPrompt')} wrap /></Step>
        </ol>
      </div>
    </dialog>
  </>;
}
