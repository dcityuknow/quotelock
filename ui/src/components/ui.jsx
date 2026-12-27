import React from 'react';
import { explorer, short } from '../lib/model.js';

const PATHS = { lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2', check: 'M5 13l4 4L19 7', x: 'M6 6l12 12M18 6L6 18', alert: 'M12 3l10 18H2zM12 10v4M12 18h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-4 4-6 8-6s7 2 8 6', redo: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6' };

export const Icon = ({ name, className = 'h-5 w-5' }) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
export const Spinner = ({ className = 'h-4 w-4' }) => <span role="progressbar" className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;

export const Card = ({ className = '', children, ...props }) => <section className={`glass ${className}`} {...props}>{children}</section>;
export const Title = ({ children, aside }) => <div className="flex items-center justify-between gap-3"><h2 className="text-xs font-bold uppercase tracking-[0.14em] text-mute">{children}</h2>{aside}</div>;

/** A visible, clickable link to stellar.expert. `type` is 'tx' or 'contract'. */
export const ExplorerLink = ({ type, id, label }) => <a className="chip font-mono text-accent hover:border-accent" href={explorer(type, id)} target="_blank" rel="noopener" title={id}>
  {label ?? short(id)}<Icon name="out" className="h-3.5 w-3.5" /></a>;

/** The QuoteLock mark: a padlock carrying quote marks. Same drawing as docs/logo.svg. */
export function Logo({ className }) {
  return <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="ql-logo" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#7c6cff" /><stop offset="1" stopColor="#22d3ee" /></linearGradient></defs>
    <rect width="64" height="64" rx="15" fill="url(#ql-logo)" />
    <path d="M22 29v-8a10 10 0 0 1 20 0v8" fill="none" stroke="#fff" strokeWidth="5" />
    <rect x="14" y="28" width="36" height="25" rx="7" fill="#fff" />
    {[23, 34].map(x => <path key={x} d={`M${x} 36h7v7q0 5-6 6l-1-3q3-1 3-4h-3z`} fill="#1b1f4a" />)}
  </svg>;
}
