// The owner's price guard as its own process. It holds the guard keys; the agent only asks it for approval.
// Run it where the agent cannot read files (another OS user or machine), then give the agent QUOTELOCK_GUARD_URL.
//   GUARD_DIR: folder with vendors.json. GUARD_PORT: default 4060.
import { startGuard } from './src/guard-service.mjs';

const port = Number(process.env.GUARD_PORT || 4060);
await startGuard({ dir: process.env.GUARD_DIR || import.meta.dirname, port });
console.log(`Price guard on http://127.0.0.1:${port}`);
