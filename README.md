# QuoteLock

Other agent wallets limit **how much** an agent spends. QuoteLock also limits **what it pays for**:
a Soroban smart account releases funds only for a quote signed by a registered seller.

## Run
Windows: double-click `run.bat` (the first run downloads the libraries). Elsewhere: `npm ci --omit=optional && npm start` (Node 20+). Then press **Set up on testnet**.
The contract ID and transaction hashes are written to `evidence.json`.

## Flow
1. Agent calls `GET /api/data`, gets HTTP 402 with a quote (payTo, token, amount, request hash, expiry, id) signed by the seller.
2. Agent signs the Soroban auth entry over the transfer and the quote.
3. The x402 facilitator verifies (simulation runs `__check_auth`), submits and sponsors the fee.

## x402 compliance
x402 v2, `exact` scheme on `stellar:testnet`: `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE` and `PAYMENT-RESPONSE` headers,
built on `@x402/core` and the official `@x402/stellar` facilitator scheme. The only custom parts are the smart-account
signer (client) and the quote in `extra`. To try a hosted facilitator: `FACILITATOR_URL=https://x402.org/facilitator npm start`.

## Rules enforced in `contract/src/lib.rs`
| Error | Rule |
|---|---|
| 1 Revoked | owner removed the agent key |
| 2 UnknownSeller | seller key is not registered |
| 3 Mismatch | transfer differs from the quote or the registered payTo |
| 4 Expired | quote expired or lives too long |
| 5 QuoteUsed | quote replayed |
| 6 DuplicateRequest | same request paid within ~5 minutes |
| 7 OverPrice / 8 OverDaily | seller price cap / daily budget |

## Test
`cargo test` in `contract/` (7 tests, including JS/Rust encoding parity).
Rebuild: Rust 1.81, `cargo build --release --target wasm32-unknown-unknown`, then copy the wasm to the repo root.

## Limitations
- Testnet demo, unaudited. Keys live in `.state.json`.
- The built-in facilitator raises the fee ceiling to 1,000,000 stroops. Hosted facilitators may refuse smart-account payments; this has not been verified.
- Seller, facilitator, agent and owner run in one process for the demo.
- It cannot judge whether the returned data is good.
- Refused payments fail at simulation, so they have no transaction hash.

## UI
React + Tailwind sources are in `ui/`. The built page `public/index.html` is included, so running needs no build.
To change it: `cd ui && npm install && npm run build`. The UI uses the same `/api/state` and `/api/do/*` calls.
