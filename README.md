# <img src="docs/logo.svg" width="36" alt=""> QuoteLock

**A Soroban smart account that pays only what a registered seller signed, not only up to a spending cap.**

## What it does
QuoteLock protects AI agent payments on Stellar. An agent buys data over x402; the money sits in a smart account that
releases it only when the token transfer matches a quote signed by a seller its owner registered. A prompt-injected or
looping agent holds a valid key, and still cannot change the recipient or the amount of a signed quote.

1. The agent calls `GET /api/data` and gets HTTP 402 with a quote (buyer, payTo, token, amount, request hash, response hash, expiry, id) signed by the seller.
2. The agent signs the Soroban auth entry over the transfer and the quote.
3. The x402 facilitator simulates the payment (which runs `__check_auth`), submits it and sponsors the fee.

## Why not only a spending cap
**A cap limits how much you lose. QuoteLock refuses every ask no seller signed.**

| Situation | Cap only | Allowlist only | Signed quote |
|---|---|---|---|
| Spending past the limit | stops | does not | stops (budgets) |
| Paying an unknown address | does not | stops | stops |
| Right payee, wrong amount, under the cap | does not | does not | stops |
| Same request paid twice within ~5 minutes | does not | does not | stops |
| A payment no seller asked for | does not | does not | stops |

This compares each mechanism on its own; real products may combine them. A registered seller can still sign a bad
price, up to its price cap.

## How to run
Node 22.12+. On Windows, double-click `run.bat` (demo) or `prove.bat` (testnet proof).

```
npm ci --omit=optional
npm start          # demo UI, then press "Set up on testnet"
npm run prove      # run every rule on testnet, write PROOF.md
```

## Verified on testnet
<!-- proof:start -->
**This version of the contract has no recorded testnet run in this repository yet.** `npm run prove` deploys a fresh
contract, runs each step and fills this section with the contract id and transaction links.
<!-- proof:end -->

## Rules enforced
All in [`contract/src/lib.rs`](contract/src/lib.rs), listed in the order they are checked. Tests are in [`contract/src/test.rs`](contract/src/test.rs).

| # | Refused when | Rust test |
|---|---|---|
| 1 Revoked | the owner removed the agent key | `revoke_stops_agent` |
| 2 UnknownSeller | the seller key is not registered, or was removed | `rejects_unregistered_seller`, `owner_can_remove_a_seller` |
| 9 BadContext | it is anything other than one `transfer` of the configured token | `rejects_other_token_function_or_extra_calls` |
| 3 Mismatch | the transfer differs from the quote or the registered payTo, or the quote names another wallet | `rejects_changed_amount`, `rejects_other_recipient`, `rejects_recipient_not_registered_for_seller`, `rejects_quote_for_another_wallet` |
| 7 OverPrice | the amount is above the seller's price cap, zero or negative | `rejects_over_price`, `rejects_zero_and_negative` |
| 4 Expired | the quote expired or lives longer than 100 ledgers | `quote_lifetime_bounds` |
| 5 QuoteUsed | the quote is replayed | `rejects_replay_and_retry` |
| 6 DuplicateRequest | the same request to the same seller was paid within 60 ledgers (about 5 minutes) | `rejects_replay_and_retry`, `retry_window_edges` |
| 10 SellerBudget | it is above this seller's daily budget | `seller_budget_is_separate_from_the_total` |
| 8 OverDaily | it is above the total daily budget | `enforces_daily_budget`, `daily_budget_resets_next_utc_day` |

The seller signs `sha256("QuoteLock/quote/v2" ‖ XDR(quote))`, so a quote signature cannot be confused with another signed hash
(`rejects_quote_signed_without_the_domain_prefix`, `rejects_wrong_signatures`).
Owner calls: `set_seller`, `remove_seller`, `set_daily`, `set_agent`, `revoke`, `withdraw`.

Events: `SellerUpdated` and `AgentRevoked`. Payments emit no contract event on purpose: the x402 facilitator accepts
only the token transfer event, and a refused call keeps no events. Refusals are reported off-chain, with the rule
number and the diagnostic events of the simulation.

The daily budgets follow the ledger's consensus timestamp (UTC days), not any local clock.

## Threat model
[THREAT_MODEL.md](THREAT_MODEL.md): what is stopped, which test shows it, and what is not stopped.

## Limitations
- Testnet prototype, unaudited, not yet validated with real users. Keys live in `.state.json`.
- Seller, facilitator, agent and owner run in one process in the demo.
- It cannot judge whether the data is good.
- The "same request" rule hashes method and path only. A loop that changes the URL is bounded by the daily budgets.
- The seller middleware accepts only QuoteLock payments, not ordinary x402 wallets, and does not rate-limit quote requests.
- Refused payments fail at simulation, so they have no transaction hash.
- "Spent today" in the UI is counted from the local log, not read from the contract.

## What else has been checked
| Claim | How |
|---|---|
| The rules | 27 Rust tests |
| Authorisations signed by the JavaScript client pass, or are refused with the right rule, on the shipped `quotelock.wasm` | `contract/src/test/wasm.rs`, on the Soroban test host with a stand-in token |
| Seller middleware, client, facilitator wiring | 16 JavaScript tests against an offline RPC stand-in, which does not run the contract |

Not verified: a hosted facilitator and the live AI agent against the real model API.

## Sell data with QuoteLock
[`src/paywall.mjs`](src/paywall.mjs) puts a price on any GET endpoint; [`examples/weather-api.mjs`](examples/weather-api.mjs)
is a complete paid API. The buyer's owner registers the seller key, a price cap and a daily budget.

## Response hash
The quote carries the hash of the data the seller promises. After paying, the buyer hashes what arrived and compares.
A match is stored in the log (and in `PROOF.md`); a mismatch is reported. This happens off-chain: there is no refund.

## x402
x402 v2, `exact` scheme on `stellar:testnet`, with `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE` and `PAYMENT-RESPONSE`
headers, built on `@x402/core` and `@x402/stellar`. The custom parts are the smart-account signer, the quote in `extra`
and a higher fee ceiling.

By default the official facilitator scheme runs inside the demo server. To use the hosted OpenZeppelin facilitator,
put its testnet API key in `facilitator-key.txt` (git-ignored). **This path has not been tried against the real service**,
which may refuse smart-account payments or their fee.

## Build and test
`npm test` · `npm run test:contract` · `npm run check-proof` (fails until `PROOF.md` matches the wasm)
· (Rust 1.91.1, pinned in `contract/rust-toolchain.toml`).
Rebuild the wasm: `cargo build --release --target wasm32v1-none` in `contract/`, then copy it to the repo root.
The committed wasm was built from the same source with a distribution build of Rust 1.91.1, so a rebuild may not be byte-identical.

## Layout
`contract/` Soroban account · `src/paywall.mjs` seller middleware · `src/signer.mjs` smart-account buyer · `src/facilitator.mjs` · `src/x402.mjs` demo wiring ·
`src/chain.mjs` deploy · `prove.mjs` testnet proof · `server.mjs` demo HTTP routes · `ui/` React + Tailwind
(`cd ui && npm ci && npm run build`; the built page is committed).

## Optional: live AI agent
Put an Anthropic API key in `key.txt` (git-ignored) and restart. The agent reads a vendor page with a planted payment
order. It may resist on its own, and the UI says so when it does.
