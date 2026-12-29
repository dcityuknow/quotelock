// Colours the terminal output of the .bat scripts. Loaded with `node --import`; does nothing when output is not a terminal.
const paint = (code, text) => `\x1b[${code}m${text}\x1b[0m`;

/** The first matching rule colours the whole line. Order matters. */
const LINES = [
  [/should not happen/, '97;41;1'],                       // white on red: something is wrong
  [/\bREFUSED\b|\bFailed\b|failed|Error:(?!.*Contract)/, '91;1'],   // red
  [/Contract, #\d+/, '93;1'],                             // yellow: the contract rule that fired
  [/\bPAID\b|\bReady\b|Libraries ready|is running|behaved as expected/, '92;1'],   // green
  [/^\s*\d\. /, '96;1'],                                  // cyan: numbered steps
  [/^\s*Owner:/, '95'],                                   // magenta: owner actions
  [/^\s*\[\s*\d+%\]/, '36'],                              // progress
  [/Setting up|Keep this window/, '90'],                  // grey
];

export function colorize(text) {
  return String(text).split('\n').map(line => {
    if (!line.trim()) return line;
    const rule = LINES.find(([pattern]) => pattern.test(line));
    const body = rule ? paint(rule[1], line) : line;
    // Links keep their own colour, so they are easy to find and click.
    return body.replace(/https?:\/\/[^\s\x1b]+/g, url => `\x1b[0m${paint('94;4', url)}${rule ? `\x1b[${rule[1]}m` : ''}`);
  }).join('\n');
}

if (process.stdout.isTTY && !process.env.NO_COLOR) {
  for (const name of ['log', 'error', 'warn']) {
    const plain = console[name].bind(console);
    console[name] = (...args) => plain(...args.map(a => typeof a === 'string' ? colorize(a) : a));
  }
}
