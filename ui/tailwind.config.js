const v = n => `rgb(var(--${n}) / <alpha-value>)`;
export default { content: ['./src/**/*.jsx'], theme: { extend: {
  colors: Object.fromEntries(['bg','card','ink','mute','line','brand','ok','no','warn','sun'].map(n => [n, v(n)])),
  fontFamily: { sans: ['"Segoe UI Variable Display"','"Segoe UI"','Inter','system-ui','sans-serif'], mono: ['"Cascadia Mono"','Consolas','ui-monospace','monospace'] },
} } };
