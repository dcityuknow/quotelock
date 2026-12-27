const v = n => `rgb(var(--${n}) / <alpha-value>)`;
export default { content: ['./src/**/*.jsx'], theme: { extend: {
  colors: Object.fromEntries(['bg','card','ink','mute','line','brand','accent','ok','no','warn'].map(n => [n, v(n)])),
  boxShadow: { glow: '0 8px 28px -10px rgb(var(--accent) / .7)' },
  fontFamily: { sans: ['"Segoe UI Variable Display"','"Segoe UI"','Inter','system-ui','sans-serif'], mono: ['"Cascadia Mono"','Consolas','ui-monospace','monospace'] },
} } };
