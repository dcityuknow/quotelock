# QuoteLock

A spending cap limits **how much** an agent spends, and a recipient allowlist limits **who** it pays. QuoteLock also
checks **what the seller asked for**: a Soroban smart account releases funds only when the transfer matches a quote
signed by a registered seller.

## Run
Windows: double-click `run.bat` (the first run downloads the libraries). Elsewhere: `npm ci --omit=optional && npm start` (Node 20+). Then press **Set up on testnet**.
The contract ID and transaction hashes are written to `evidence.json`.

## Flow
1. Agent calls `GET /api/data`, gets HTTP 402 with a quote (payTo, token, amount, request hash, expiry, id) signed by the seller.
2. Agent signs the Soroban auth entry over the transfer and the quote.
3. The x402 facilitator verifies (simulation runs `__check_auth`), submits and sponsors the fee.

## What has been verified
**On testnet** (contract `CAGTMGZSOFOL2YIWJTHAWEE3RNLPRGMEMYBXTH2R5E6YXPYIJ7R3TXLM`, log in [evidence.json](evidence.json)):

| Action | Result |
|---|---|
| Deploy | tx `f6b26a23b7582b05b2bb332c147af4fc85fe5924865ee90c8dc45648b6f862cb` |
| Buy data | tx `c6df1751c1fdee8d69567c349e7013a744e131f7fe3828bdbc9a8adce591b041`, `eeb5064ac654b48054c8666550fa346548cec7e1d88d9a1dfc295ec0d25be3b8` |
| Revoke / restore agent | tx `a4b122d49cb9f4f73a433e84efa8735ea6153b624abcec8a5fa5bf7d99160213`, `f843847a8c8026f7671d302b8600fa1aa02352170bfd49052d2b7db666c47ed7` |
| Pay while revoked | refused, rule #1 |
| Send 50 XLM to the attacker | refused, rule #3 |
| Unregistered seller | refused, rule #2 |
| Pay the same request again | refused, rule #6 |

Refusals happen in simulation, so there is no transaction to look up: the rule numbers are what the network's
diagnostic events returned to the app.

**In contract unit tests only:** rules #4 (expired), #5 (quote reused), #7 (price cap), #8 (daily budget) and #9 (other calls).

**Not verified:** a hosted facilitator, the live AI agent against the real model API, and a byte-for-byte rebuild of
`quotelock.wasm` from `contract/`.

## x402 compliance
x402 v2, `exact` scheme on `stellar:testnet`: `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE` and `PAYMENT-RESPONSE` headers,
built on `@x402/core` and the official `@x402/stellar` facilitator scheme, run inside the demo server (not a hosted
service). The custom parts are the smart-account signer (client), the quote in `extra` and a higher fee ceiling.
To try a hosted facilitator (untested): `FACILITATOR_URL=https://x402.org/facilitator npm start`.

## Rules enforced in `contract/src/lib.rs`
| Error | Rule |
|---|---|
| 1 Revoked | owner removed the agent key |
| 2 UnknownSeller | seller key is not registered |
| 3 Mismatch | transfer differs from the quote or the registered payTo, or the quote names another wallet |
| 4 Expired | quote expired or lives too long |
| 5 QuoteUsed | quote replayed |
| 6 DuplicateRequest | same request paid within ~5 minutes |
| 7 OverPrice / 8 OverDaily | seller price cap / daily budget |
| 9 BadContext | anything other than one `transfer` of the configured token |

## Test
`npm run test:contract`: 18 contract tests, including JS/Rust encoding parity. `npm test`: 9 x402 and agent tests against an
offline RPC stand-in, which does not run the contract.
Rebuild: Rust 1.81, `cargo build --release --target wasm32-unknown-unknown`, then copy the wasm to the repo root.

## Limitations
- Testnet demo, unaudited. Keys live in `.state.json`.
- The built-in facilitator raises the fee ceiling to 1,000,000 stroops. Hosted facilitators may refuse smart-account payments; this has not been verified.
- Seller, facilitator, agent and owner run in one process for the demo.
- It cannot judge whether the returned data is good.
- The "same request" rule compares a hash of method and path only. A loop that changes the URL is bounded by the daily budget.
- Refused payments fail at simulation, so they have no transaction hash.

## UI
React + Tailwind sources are in `ui/`. The built page `public/index.html` is included, so running needs no build.
To change it: `cd ui && npm install && npm run build`. The UI uses the same `/api/state` and `/api/do/*` calls.

## Who it is for
Teams that let agents buy paid API data on their own. The agent reads untrusted content, so a planted instruction or a
retry loop can spend money even when a daily cap is in place. A cap limits the size of the loss; a quote check refuses
a payment that no registered seller asked for.

A seller joins by answering `402` with a quote signed by a registered key (see `src/x402.mjs`). The buyer registers that
key and a price cap on their account.

Not yet validated with real users. Next steps: package the seller middleware and test with one data API provider.

## Live AI agent (optional)
Put an Anthropic API key in `key.txt` (git-ignored) and restart. The agent reads a vendor page containing a planted
payment order. It may resist on its own, and the UI says so when it does. The contract applies either way.

## Layout
`server.mjs` HTTP routes · `src/x402.mjs` protocol · `src/chain.mjs` deploy and quotes · `src/agent.mjs` AI agent ·
`src/actions.mjs` buttons · `contract/` Soroban · `test/` JS tests (`npm test`, offline RPC stand-in).

## Security
See [THREAT_MODEL.md](THREAT_MODEL.md): what is stopped, which test shows it, and what is not stopped.
