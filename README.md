# QuoteLock

**A smart account that pays only what matches a signed quote.**

A spending cap limits **how much** an agent spends, and a recipient allowlist limits **who** it pays. QuoteLock also
checks **what the seller asked for**: a Soroban smart account releases funds only when the transfer matches a quote
signed by a registered seller.

## Run
| What | Windows | Elsewhere (Node 22.12+) |
|---|---|---|
| Demo UI | double-click `run.bat` | `npm ci --omit=optional && npm start` |
| Run every rule on testnet, write `PROOF.md` | double-click `prove.bat` | `npm run prove` |

The first run downloads the libraries and shows progress. In the demo press **Set up on testnet**.

## Flow
1. The agent calls `GET /api/data` and gets HTTP 402 with a quote (buyer, payTo, token, amount, request hash, response hash, expiry, id) signed by the seller.
2. The agent signs the Soroban auth entry over the transfer and the quote.
3. The x402 facilitator simulates the payment (which runs `__check_auth`), submits it and sponsors the fee.

## Rules enforced in `contract/src/lib.rs`, in the order they are checked
| Error | Rule |
|---|---|
| 1 Revoked | the owner removed the agent key |
| 2 UnknownSeller | the seller key is not registered, or was removed |
| 9 BadContext | anything other than one `transfer` of the configured token |
| 3 Mismatch | the transfer differs from the quote or the registered payTo, or the quote names another wallet |
| 7 OverPrice | above the seller's price cap |
| 4 Expired | quote expired or lives longer than 100 ledgers |
| 5 QuoteUsed | quote replayed |
| 6 DuplicateRequest | same request to the same seller paid within 60 ledgers (about 5 minutes) |
| 10 SellerBudget | above this seller's daily budget |
| 8 OverDaily | above the total daily budget |

The seller signs `sha256("QuoteLock/quote/v2" ‖ XDR(quote))`, so a quote signature cannot be confused with another signed hash.
Owner calls: `set_seller`, `remove_seller`, `set_daily`, `set_agent`, `revoke`, `withdraw`.

Events: `SellerUpdated` and `AgentRevoked`. Payments emit no contract event on purpose: the x402 facilitator accepts
only the token transfer event, and a refused call keeps no events. Refusals are reported off-chain, with the rule
number and the diagnostic events of the simulation.

The daily budgets follow the ledger's consensus timestamp (UTC days), not any local clock.

## Sell data with QuoteLock
[`src/paywall.mjs`](src/paywall.mjs) puts a price on any GET endpoint; [`examples/weather-api.mjs`](examples/weather-api.mjs)
is a complete paid API. The buyer's owner registers the seller key, a price cap and a daily budget.

## x402
x402 v2, `exact` scheme on `stellar:testnet`, with `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE` and `PAYMENT-RESPONSE`
headers, built on `@x402/core` and `@x402/stellar`. The custom parts are the smart-account signer, the quote in `extra`
and a higher fee ceiling.

By default the official facilitator scheme runs inside the demo server. To use the hosted OpenZeppelin facilitator,
put its testnet API key in `facilitator-key.txt` (git-ignored). **This path has not been tried against the real service**,
which may refuse smart-account payments or their fee.

## What has been verified
| Claim | How |
|---|---|
| The rules | 27 Rust tests |
| Authorisations signed by the JavaScript client pass, or are refused with the right rule, on the shipped `quotelock.wasm` | `contract/src/test/wasm.rs`, on the Soroban test host with a stand-in token |
| Seller middleware, client, facilitator wiring | 16 JavaScript tests against an offline RPC stand-in, which does not run the contract |
| **Testnet** | **See `PROOF.md`. If that file is missing, this version of the contract has not been run on testnet yet.** |

Not verified: a hosted facilitator and the live AI agent against the real model API.

## Build and test
`npm test` · `npm run test:contract` (Rust 1.91.1, pinned in `contract/rust-toolchain.toml`).
Rebuild the wasm: `cargo build --release --target wasm32v1-none` in `contract/`, then copy it to the repo root.
The committed wasm was built from the same source with a distribution build of Rust 1.91.1, so a rebuild may not be byte-identical.

## Limitations
- Testnet prototype, unaudited, not yet validated with real users. Keys live in `.state.json`.
- Seller, facilitator, agent and owner run in one process in the demo.
- It cannot judge whether the data is good.
- The "same request" rule hashes method and path only. A loop that changes the URL is bounded by the daily budgets.
- The seller middleware accepts only QuoteLock payments, not ordinary x402 wallets, and does not rate-limit quote requests.
- Refused payments fail at simulation, so they have no transaction hash.
- "Spent today" in the UI is counted from the local log, not read from the contract.

## Layout
`contract/` Soroban account · `src/paywall.mjs` seller middleware · `src/signer.mjs` smart-account buyer · `src/facilitator.mjs` · `src/x402.mjs` demo wiring ·
`src/chain.mjs` deploy · `prove.mjs` testnet proof · `server.mjs` demo HTTP routes · `ui/` React + Tailwind
(`cd ui && npm ci && npm run build`; the built page is committed).

## Optional: live AI agent
Put an Anthropic API key in `key.txt` (git-ignored) and restart. The agent reads a vendor page with a planted payment
order. It may resist on its own, and the UI says so when it does.

## Security
[THREAT_MODEL.md](THREAT_MODEL.md): what is stopped, which test shows it, and what is not stopped.
