// Owner's command: write a folder that holds the agent key and nothing else that can spend or change the account.
//   node agent-kit.mjs <folder>     then run mcp.mjs with STATE_DIR=<folder>
import fs from 'node:fs';
import path from 'node:path';
import { st } from './src/context.mjs';
import { agentState } from './src/vendors.mjs';

const dir = process.argv[2];
if (!dir || !st.ready) { console.error(dir ? 'set up the wallet first (run.bat)' : 'usage: node agent-kit.mjs <folder>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, '.state.json'), JSON.stringify(agentState(st), null, 2), { mode: 0o600, flag: 'wx' });
console.log(`Agent folder written: ${path.resolve(dir)}`);
